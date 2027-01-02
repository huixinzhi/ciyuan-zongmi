// 可信证据引擎：
// 1) createEvidenceStore：JSONL 存证，sha256 哈希链 + HMAC-SHA256 签名；
// 2) collectEvidence：从 tools/result 的 exec/result 采集记录输入（不执行命令）；
// 3) verifyRecord：校验单条记录 id/prevHash/hash/sig；
// 4) gateTaskAcceptance：验收门禁，只认通过校验的真实采集 evidenceId。
// 兼容段：旧版「命令真实执行采集器」导出（scripts/collect-evidence.mjs 依赖），collectEvidence 按入参分发。
import { createHash, createHmac, timingSafeEqual, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync, appendFileSync, openSync, closeSync, unlinkSync } from 'node:fs'
import { resolve, isAbsolute, join } from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import { homedir } from 'node:os'

export function sha256(data) { return createHash('sha256').update(data).digest('hex') }

// ---------------------------------------------------------------- 可信证据引擎（新）
const WRITE_TOOLS = new Set(['write', 'edit', 'write_file', 'edit_file', 'apply_patch', 'copy_file', 'move_file', 'rename_file'])
const CHAIN_FIELDS = ['id', 'at', 'prevHash', 'hash', 'sig']
export const EVIDENCE_TIERS = Object.freeze(['execution', 'artifact', 'acceptance'])
function tierForKind(kind) {
  const k = String(kind || '')
  if (k === 'artifact') return 'artifact'
  if (k === 'acceptance') return 'acceptance'
  return 'execution'
}
function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch {} }
function acquireFileLock(lockFile, { timeoutMs = 8000, staleMs = 15000 } = {}) {
  const start = Date.now()
  for (;;) {
    try {
      const fd = openSync(lockFile, 'wx')
      try { writeFileSync(fd, String(process.pid) + ' ' + Date.now(), 'utf8') } catch {}
      closeSync(fd)
      return () => { try { unlinkSync(lockFile) } catch {} }
    } catch (e) {
      if (e && e.code !== 'EEXIST') throw e
      try {
        const st = statSync(lockFile)
        if (Date.now() - st.mtimeMs > staleMs) { try { unlinkSync(lockFile) } catch {}; continue }
      } catch {}
      if (Date.now() - start > timeoutMs) throw new Error('证据存储锁等待超时：' + lockFile)
      sleepSync(2 + Math.floor(Math.random() * 8))
    }
  }
}

function canonicalize(value) {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(canonicalize)
  const out = {}
  for (const k of Object.keys(value).sort()) out[k] = canonicalize(value[k])
  return out
}
function canonicalJson(value) { return JSON.stringify(canonicalize(value)) }

function computeChainHash(prevHash, record) {
  const { hash: _hash, sig: _sig, ...rest } = record
  return sha256(String(prevHash ?? '') + canonicalJson(rest))
}

function safeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

// 单条记录校验：重算 hash（prevHash + canonical(去 hash/sig)）与 HMAC-SHA256(secret, hash)，再比对。
export function verifyRecord(record, secret) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return { ok: false, reason: '记录格式无效' }
  if (record.tier !== undefined && !EVIDENCE_TIERS.includes(record.tier)) return { ok: false, reason: '证据级别无效' }
  if (typeof record.hash !== 'string' || !/^[0-9a-f]{64}$/.test(record.hash)) return { ok: false, reason: '记录缺少合法 hash' }
  if (typeof record.sig !== 'string' || !/^[0-9a-f]{64}$/.test(record.sig)) return { ok: false, reason: '记录缺少合法 sig' }
  const expected = computeChainHash(record.prevHash ?? '', record)
  if (!safeEqualHex(expected, record.hash)) return { ok: false, reason: 'hash 校验失败：记录内容被篡改' }
  const expectedSig = createHmac('sha256', String(secret ?? '')).update(record.hash).digest('hex')
  if (!safeEqualHex(expectedSig, record.sig)) return { ok: false, reason: 'sig 校验失败：HMAC 密钥不匹配或签名被篡改' }
  return { ok: true, reason: '' }
}

function readEvidenceFile(file) {
  if (!existsSync(file)) return []
  let raw = ''
  try { raw = readFileSync(file, 'utf8') } catch { return [] }
  const out = []
  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim()
    if (!text) continue
    try {
      const rec = JSON.parse(text)
      if (rec && typeof rec === 'object' && !Array.isArray(rec)) out.push(rec)
    } catch {}
  }
  return out
}

function nextEvidenceId(records) {
  let max = 0
  for (const rec of records) {
    const m = /^E(\d+)$/.exec(typeof rec?.id === 'string' ? rec.id : '')
    if (m) max = Math.max(max, Number(m[1]))
  }
  return 'E' + (max + 1)
}

// 逐条重读文件校验 prevHash 链接、hash 与 sig；空行忽略，坏行/断裂定位到 brokenAt（第几条非空记录，1 起）。
function verifyEvidenceChain(file, secret) {
  try {
    if (!existsSync(file)) return { ok: true }
    const raw = readFileSync(file, 'utf8')
    const lines = raw.split(/\r?\n/)
    if (lines.length && lines[lines.length - 1] === '') lines.pop()
    let prevHash = ''
    let seq = 0
    for (let i = 0; i < lines.length; i++) {
      const text = lines[i].trim()
      if (!text) continue
      seq++
      let rec
      try { rec = JSON.parse(text) } catch { return { ok: false, brokenAt: seq, reason: '第 ' + seq + ' 条记录不是合法 JSON' } }
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return { ok: false, brokenAt: seq, reason: '第 ' + seq + ' 条记录格式无效' }
      const prev = typeof rec.prevHash === 'string' ? rec.prevHash : ''
      if (prev !== prevHash) return { ok: false, brokenAt: seq, reason: '哈希链断裂：第 ' + seq + ' 条的 prevHash 与前一条 hash 不一致' }
      const v = verifyRecord(rec, secret)
      if (!v.ok) return { ok: false, brokenAt: seq, reason: v.reason }
      prevHash = rec.hash
    }
    return { ok: true }
  } catch (e) {
    return { ok: false, brokenAt: 0, reason: '读取证据链失败：' + String(e?.message || e) }
  }
}

// 可信证据存储：<dir>/evidence.jsonl；record() 补 id（E1、E2…从文件恢复）、at、prevHash、hash、sig。
export function createEvidenceStore({ dir, secret } = {}) {
  if (typeof dir !== 'string' || !dir.trim()) throw new Error('createEvidenceStore 需要 dir（证据存储目录）')
  if (typeof secret !== 'string' || !secret) throw new Error('createEvidenceStore 需要 secret（HMAC 密钥）')
  const storeDir = resolve(dir)
  const file = join(storeDir, 'evidence.jsonl')
  mkdirSync(storeDir, { recursive: true })

  function record(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('record 需要记录对象')
    const release = acquireFileLock(file + '.lock')
    try {
      const records = readEvidenceFile(file)
      const last = records[records.length - 1]
      const prevHash = last && typeof last.hash === 'string' ? last.hash : ''
      const clean = { ...input }
      for (const k of CHAIN_FIELDS) delete clean[k]
      const tier = clean.tier === undefined ? tierForKind(clean.kind) : clean.tier
      if (!EVIDENCE_TIERS.includes(tier)) throw new Error('证据级别无效：' + String(tier))
      const id = nextEvidenceId(records)
      const at = new Date().toISOString()
      const body = { ...clean, id, at, prevHash, tier }
      const hash = computeChainHash(prevHash, body)
      const sig = createHmac('sha256', secret).update(hash).digest('hex')
      const full = { ...body, hash, sig }
      appendFileSync(file, JSON.stringify(full) + '\n', 'utf8')
      const after = readEvidenceFile(file)
      const written = after[after.length - 1]
      if (!written || written.id !== id || written.hash !== hash) throw new Error('证据写入后校验失败：最后一条记录不匹配')
      return full
    } finally { release() }
  }

  function get(id) {
    if (typeof id !== 'string' || !id) return null
    return readEvidenceFile(file).find((r) => r.id === id) || null
  }

  function list({ sessionId } = {}) {
    const records = readEvidenceFile(file)
    if (sessionId === undefined || sessionId === null) return records
    return records.filter((r) => r.sessionId === sessionId)
  }

  return {
    dir: storeDir,
    file,
    record,
    get,
    list,
    verifyChain: () => verifyEvidenceChain(file, secret),
    verifyRecord: (rec) => verifyRecord(rec, secret),
  }
}

// ---------------------------------------------------------------- 工具结果采集（新）
function contentToText(content) {
  if (content == null) return ''
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    const parts = []
    for (const c of content) {
      if (typeof c === 'string') parts.push(c)
      else if (c && typeof c === 'object' && typeof c.text === 'string') parts.push(c.text)
      else if (c != null) {
        try { parts.push(JSON.stringify(c)) } catch { parts.push(String(c)) }
      }
    }
    return parts.join('\n')
  }
  if (typeof content === 'object') {
    if (typeof content.text === 'string') return content.text
    try { return JSON.stringify(content) } catch { return String(content) }
  }
  return String(content)
}

function resolveExitCode(result) {
  if (typeof result?.exitCode === 'number' && Number.isFinite(result.exitCode)) return result.exitCode
  const m = /\[exit code:\s*(-?\d+)\]/.exec(contentToText(result?.content))
  return m ? Number(m[1]) : null
}

function pickCmd(args) {
  const direct = args?.command ?? args?.cmd
  if (typeof direct === 'string' && direct) return direct.slice(0, 2000)
  if (Array.isArray(direct)) return direct.map(String).join(' ').slice(0, 2000)
  try {
    const s = JSON.stringify(args ?? {})
    return (typeof s === 'string' ? s : String(s ?? '')).slice(0, 500)
  } catch {
    return String(args ?? '').slice(0, 500)
  }
}

function gitHeadOf(dir) {
  try {
    if (typeof dir !== 'string' || !dir || !existsSync(dir) || !statSync(dir).isDirectory()) return null
    const out = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { timeout: 800, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
    return out || null
  } catch {
    return null
  }
}

function fileShaFor(tool, args, workdir) {
  if (!WRITE_TOOLS.has(String(tool || '').toLowerCase())) return null
  const p = args?.file_path ?? args?.path
  if (typeof p !== 'string' || !p) return null
  try {
    const abs = isAbsolute(p) ? p : resolve(workdir || process.cwd(), p)
    if (!statSync(abs).isFile()) return null
    return sha256(readFileSync(abs))
  } catch {
    return null
  }
}

function pickString(...vals) {
  for (const v of vals) if (typeof v === 'string' && v) return v
  return null
}

function collectToolEvidence({ exec, result, startedAt = null, cwd = null } = {}) {
  const ex = exec && typeof exec === 'object' ? exec : {}
  const res = result && typeof result === 'object' ? result : {}
  const args = ex.arguments && typeof ex.arguments === 'object' && !Array.isArray(ex.arguments) ? ex.arguments : {}
  const tool = ex.name ?? null
  const sessionId = pickString(ex.sessionId, ex.agent?.session?.id, ex.agent?.sessionId, ex.scope?.sessionId)
  const text = contentToText(res.content)
  const workdir = cwd != null && cwd !== '' ? String(cwd) : (typeof args.workdir === 'string' && args.workdir ? args.workdir : null)
  const start = startedAt == null || startedAt === '' ? NaN : Number(startedAt instanceof Date ? startedAt.getTime() : startedAt)
  return {
    tool,
    sessionId,
    cmd: pickCmd(args),
    isError: !!res.isError,
    exitCode: resolveExitCode(res),
    durationMs: Number.isFinite(start) ? Math.max(0, Date.now() - start) : null,
    cwd: workdir,
    outputSha256: sha256(text),
    outputPreview: text.slice(0, 200),
    gitSha: workdir ? gitHeadOf(workdir) : null,
    fileSha256: fileShaFor(tool, args, workdir),
    kind: 'tool-result',
  }
}

// 返回记录输入（不含 id/at/prevHash/hash/sig），交给 store.record() 存证。
// 兼容旧版命令采集器：入参有非空 cmd 且无 exec/result 时走真实执行采集（返回已签名记录）。
export function collectEvidence(input = {}) {
  if (input && typeof input === 'object' && typeof input.cmd === 'string' && input.cmd && input.exec === undefined && input.result === undefined) {
    return runCommandEvidence(input)
  }
  const { exec, result, startedAt = null, cwd = null } = input && typeof input === 'object' ? input : {}
  return collectToolEvidence({ exec, result, startedAt, cwd })
}

// 验收门禁：只认真实采集的 evidenceId；纯文本（如「126 pass」）一律拒绝。
export function gateTaskAcceptance({ evidenceId, evidence, store, sessionId } = {}) {
  const fail = (reason) => ({ ok: false, reason, record: null })
  const id = typeof evidenceId === 'string' ? evidenceId.trim() : ''
  if (!id) {
    const hasText = typeof evidence === 'string' && evidence.trim()
    return fail('验收必须挂真实执行证据的 evidenceId' + (hasText ? '；纯文本证据（如「126 pass」）不算' : '') + '：请先用工具执行采集并落盘记录')
  }
  if (!store || typeof store.get !== 'function') return fail('缺少证据存储 store，无法校验 evidenceId')
  let record
  try { record = store.get(id) } catch (e) { return fail('读取证据记录失败：' + String(e?.message || e)) }
  if (!record || typeof record !== 'object') return fail('evidenceId 不存在：' + id + '（没有对应的真实执行采集记录）')
  let vr
  try {
    vr = typeof store.verifyRecord === 'function' ? store.verifyRecord(record) : verifyRecord(record, store.secret)
  } catch (e) {
    return fail('证据校验异常：' + String(e?.message || e))
  }
  if (!vr || !vr.ok) return fail('证据校验失败：' + (vr?.reason || '记录不可信'))
  if (record.isError === true) return fail('证据来自失败的执行（isError）：不算通过')
  if (typeof record.exitCode === 'number' && record.exitCode !== 0) return fail(`证据的命令退出码非 0（${record.exitCode}）：不算通过`)
  if (typeof store.verifyChain !== 'function') return fail('证据存储缺少 verifyChain，无法校验哈希链')
  let chain
  try { chain = store.verifyChain() } catch (e) { return fail('证据链校验异常：' + String(e?.message || e)) }
  if (!chain || !chain.ok) return fail('证据哈希链校验失败：' + (chain?.reason || ('断裂于第 ' + (chain?.brokenAt ?? '?') + ' 条')))
  if (record.sessionId && typeof sessionId === 'string' && sessionId && record.sessionId !== sessionId) {
    return fail('证据会话不匹配：证据属于会话 ' + record.sessionId + '，当前会话 ' + sessionId)
  }
  return { ok: true, reason: '', record }
}

// ---------------------------------------------------------------- 兼容段：命令真实执行采集器
// 记录含：命令/退出码/耗时/工作目录/Git HEAD/输出与文件 SHA256/过期时间/自校验哈希。
// 以下导出保留给 scripts/collect-evidence.mjs 及旧调用方。
const home = () => process.env.DSH_HOME || join(homedir(), '.dsh')
export function evidenceDir() { return join(home(), 'ciyuan-zongmi', 'evidence') }

export function stableStringify(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj)
  if (Array.isArray(obj)) return '[' + obj.map(stableStringify).join(',') + ']'
  const keys = Object.keys(obj).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(obj[k])).join(',') + '}'
}

// 证据签名密钥：env（ZONGMI_EVIDENCE_SECRET）优先，否则 $DSH_HOME/ciyuan-zongmi/evidence/evidence.key。
// create=false 时只读不创建（校验路径不得产生写副作用）；create=true 时原子创建（flag wx，并发下重读）。
export function evidenceSigningKey({ create = false, dir } = {}) {
  try {
    const env = process.env.ZONGMI_EVIDENCE_SECRET
    if (typeof env === 'string' && env.trim()) return env.trim()
    const base = typeof dir === 'string' && dir.trim() ? resolve(dir) : evidenceDir()
    const p = join(base, 'evidence.key')
    if (existsSync(p)) { const k = readFileSync(p, 'utf8').trim(); if (k) return k }
    if (!create) return ''
    mkdirSync(base, { recursive: true })
    const k = randomBytes(32).toString('hex')
    try { writeFileSync(p, k, { mode: 0o600, flag: 'wx' }) } catch (e) {
      try { const k2 = readFileSync(p, 'utf8').trim(); if (k2) return k2 } catch {}
      throw e
    }
    return k
  } catch { return '' }
}

// 签名文本绑定 sigAlg（算法域），防止去掉 sigAlg 后降级为无密钥 sha256 自签。
function signatureText(body) { return stableStringify({ ...body, sigAlg: 'hmac-sha256' }) }

export function signRecord(record) {
  const { sig, sigAlg, ...body } = record || {}
  const key = evidenceSigningKey({ create: true })
  if (!key) throw new Error('证据签名失败：无法取得签名密钥（检查 ZONGMI_EVIDENCE_SECRET 或 $DSH_HOME/ciyuan-zongmi/evidence 是否可写）')
  return { ...body, sigAlg: 'hmac-sha256', sig: createHmac('sha256', key).update(signatureText(body)).digest('hex') }
}

// 只接受 HMAC-SHA256 记录；不再回退无密钥 sha256 自签（会被降级绕过）。
export function verifyRecordSignature(record, key = evidenceSigningKey()) {
  if (!record || typeof record !== 'object' || typeof record.sig !== 'string' || record.sigAlg !== 'hmac-sha256') return false
  const { sig, sigAlg, ...body } = record
  if (!key) return false
  const expected = createHmac('sha256', key).update(signatureText(body)).digest('hex')
  try { return timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex')) } catch { return false }
}

// 仅供历史记录只读展示/迁移；不作为验收可信证据。
export function verifyLegacySignature(record) {
  if (!record || typeof record !== 'object' || typeof record.sig !== 'string' || record.sigAlg) return false
  const { sig, ...body } = record
  return sha256(stableStringify(body)) === sig
}

export function gitHead(cwd) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch { return '' }
}

export function newEvidenceId(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
  return `${stamp}-${Math.random().toString(36).slice(2, 8)}`
}

// 旧版真实执行采集：跑命令（bash -lc），记录退出码、耗时、输出哈希、cwd、git HEAD、文件哈希。
function runCommandEvidence({ cmd, cwd = process.cwd(), timeoutMs = 120000, files = [], id = '' } = {}) {
  const startedAt = new Date().toISOString()
  const t0 = Date.now()
  const cwdAbs = resolve(cwd)
  let stdout = ''
  let stderr = ''
  let exitCode = 1
  try {
    const r = spawnSync('bash', ['-lc', String(cmd || '')], { cwd: cwdAbs, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 })
    stdout = r.stdout || ''
    stderr = r.stderr || (r.error ? String(r.error.message || r.error) : '')
    exitCode = typeof r.status === 'number' ? r.status : (r.error ? 1 : 0)
  } catch (e) {
    stderr = String(e?.message || e)
    exitCode = 1
  }
  const durationMs = Date.now() - t0
  const fileList = (Array.isArray(files) ? files : [])
    .map((f) => String(f || '').trim()).filter(Boolean)
    .map((f) => {
      const abs = isAbsolute(f) ? f : resolve(cwdAbs, f)
      let hash = ''
      try { hash = sha256(readFileSync(abs)) } catch { hash = '' }
      return { path: abs, sha256: hash }
    })
  const record = {
    v: 1,
    id: id || newEvidenceId(),
    kind: 'command',
    at: startedAt,
    cmd: String(cmd || '').slice(0, 500),
    cwd: cwdAbs,
    gitSha: gitHead(cwdAbs),
    exitCode,
    durationMs,
    stdoutSha256: sha256(stdout),
    stderrSha256: sha256(stderr),
    stdoutTail: stdout.slice(-600),
    stderrTail: stderr.slice(-400),
    files: fileList,
    expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
  }
  return signRecord(record)
}

export function writeEvidence(record, dir = evidenceDir()) {
  mkdirSync(dir, { recursive: true })
  const path = join(dir, `${record.id}.json`)
  const tmp = path + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2)
  try {
    writeFileSync(tmp, JSON.stringify(record, null, 2))
    renameSync(tmp, path)
  } catch (e) {
    try { unlinkSync(tmp) } catch {}
    throw e
  }
  return path
}

function resolveRecord(ref, { cwd = process.cwd(), storeDir = evidenceDir() } = {}) {
  if (ref && typeof ref === 'object') return { record: ref }
  const text = String(ref ?? '').trim()
  if (!text) return { error: '证据为空' }
  if (text.startsWith('evidence:')) {
    const id = text.slice('evidence:'.length).trim().replace(/[^A-Za-z0-9._-]/g, '')
    const p = join(storeDir, id + '.json')
    if (!existsSync(p)) return { error: `证据记录不存在：${p}` }
    try { return { record: JSON.parse(readFileSync(p, 'utf8')) } } catch { return { error: '证据文件不是合法 JSON' } }
  }
  if (text.startsWith('{')) {
    try { return { record: JSON.parse(text) } } catch { return { error: '证据 JSON 不合法' } }
  }
  const p = isAbsolute(text) ? text : resolve(cwd, text)
  if (!existsSync(p)) return { error: `证据文件不存在：${p}` }
  try { return { record: JSON.parse(readFileSync(p, 'utf8')) } } catch { return { error: '证据文件不是合法 JSON' } }
}

// 校验证据记录：签名自洽、未过期、与当前 Git HEAD 一致、退出码为 0、文件哈希一致。
export function verifyEvidence(ref, opts = {}) {
  const { cwd = process.cwd(), now = Date.now(), maxAgeMs = 24 * 3600 * 1000, requireGit = true, requirePass = true, storeDir = evidenceDir() } = opts
  const r = resolveRecord(ref, { cwd, storeDir })
  if (r.error) return { ok: false, code: 'not-found', reason: r.error }
  const rec = r.record
  if (!rec || typeof rec !== 'object' || rec.v !== 1) return { ok: false, code: 'invalid', reason: '证据格式无效（v 必须为 1）' }
  if (!rec.sigAlg || rec.sigAlg !== 'hmac-sha256') return { ok: false, code: 'legacy-signature', reason: '旧式无密钥自签证据不再作为可信验收证据：用 node scripts/collect-evidence.mjs --cmd "<验证命令>" 重新采集 HMAC 签名记录' }
  if (!verifyRecordSignature(rec)) return { ok: false, code: 'signature-mismatch', reason: '证据签名校验失败：内容被改动过，或签名密钥已更换（ZONGMI_EVIDENCE_SECRET / evidence.key）' }
  const at = Date.parse(rec.at || '')
  if (!Number.isFinite(at)) return { ok: false, code: 'invalid', reason: '证据缺少有效时间' }
  if (now - at > maxAgeMs) return { ok: false, code: 'expired', reason: `证据已过期（超过 ${Math.round(maxAgeMs / 1000)} 秒）` }
  if (rec.expiresAt && Date.parse(rec.expiresAt) < now) return { ok: false, code: 'expired', reason: '证据已过期（expiresAt 已到）' }
  if (requirePass && rec.kind === 'command' && rec.exitCode !== 0) return { ok: false, code: 'failed', reason: `命令退出码非 0（${rec.exitCode}）：真实执行未通过` }
  if (requireGit) {
    const gitCwd = rec.cwd && existsSync(rec.cwd) ? rec.cwd : cwd
    const head = gitHead(gitCwd)
    if (!rec.gitSha || !head || rec.gitSha !== head) {
      return { ok: false, code: 'stale', reason: `证据与当前代码版本不一致（证据 ${String(rec.gitSha || '').slice(0, 8) || '无'} / 当前 ${head.slice(0, 8) || '无 git'}）：重新采集` }
    }
  }
  for (const f of Array.isArray(rec.files) ? rec.files : []) {
    if (!f || !f.path) return { ok: false, code: 'file-invalid', reason: '证据里的文件项缺路径' }
    try {
      const st = statSync(f.path)
      if (!st.isFile()) return { ok: false, code: 'file-invalid', reason: `证据文件不是普通文件：${f.path}` }
      const hash = sha256(readFileSync(f.path))
      if (hash !== f.sha256) return { ok: false, code: 'file-mismatch', reason: `文件哈希不一致：${f.path}` }
    } catch { return { ok: false, code: 'file-missing', reason: `证据文件不存在：${f.path}` } }
  }
  return { ok: true, record: rec }
}

// 任务验收专用：只接受结构化执行证据（证据文件路径 / evidence:<id> / JSON）；纯文本一律拒绝。
export function verifyTaskEvidence(evidence, opts = {}) {
  const text = String(evidence ?? '').trim()
  if (!text) return { ok: false, code: 'empty', reason: '验收必须有可信证据：先运行 node scripts/collect-evidence.mjs --cmd "<验证命令>" 生成证据记录' }
  const structured = text.startsWith('{') || text.startsWith('evidence:') || /\.json$/i.test(text) || (isAbsolute(text) && existsSync(text))
  if (!structured) {
    return {
      ok: false,
      code: 'untrusted-text',
      reason: '纯文本证据不算可信证据（模型可伪造日志）：用 node scripts/collect-evidence.mjs --cmd "<验证命令>" 真实执行并生成证据记录，再把 evidence 填为 evidence:<id> 或 .json 路径',
    }
  }
  return verifyEvidence(text, opts)
}

export function summarizeEvidence(record) {
  if (!record || typeof record !== 'object') return '（无记录）'
  const parts = [`证据 ${record.id || '?'}`, `命令：${String(record.cmd || '').slice(0, 80)}`, `退出码 ${record.exitCode}`, `耗时 ${record.durationMs}ms`, `git ${String(record.gitSha || '').slice(0, 8) || '无'}`]
  return parts.join(' · ')
}

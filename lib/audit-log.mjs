// 不可篡改审计日志：追加写入 JSONL，每条记录带 seq / prevHash / hash 构成哈希链。
// 追加只用同步 fs.appendFileSync，保持串行、避免异步写入竞态；verify() 重读文件逐条校验。
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

// 按 key 递归排序的规范化 JSON：同一对象无论键插入顺序如何，哈希都一致。
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    const s = JSON.stringify(value)
    return s === undefined ? 'null' : s
  }
  if (Array.isArray(value)) {
    return '[' + value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']'
  }
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}'
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function createAuditLog({ dir } = {}) {
  if (!dir) throw new Error('createAuditLog 需要 dir 参数')
  const file = path.join(dir, 'audit.jsonl')
  let seq = 0
  let lastHash = 'genesis'
  let loaded = false
  let needLeadingNewline = false

  // 首次使用时从已有日志末尾续接 seq 与 prevHash（重启后追加仍保持链条连续）。
  function load() {
    if (loaded) return
    loaded = true
    if (!fs.existsSync(file)) return
    const raw = fs.readFileSync(file, 'utf8')
    if (raw.length > 0 && !raw.endsWith('\n')) needLeadingNewline = true
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try {
        const rec = JSON.parse(line)
        if (rec && typeof rec === 'object' && Number.isFinite(rec.seq) && typeof rec.hash === 'string') {
          seq = rec.seq
          lastHash = rec.hash
        }
      } catch { /* 损坏行留给 verify 报告，不阻断续写 */ }
    }
  }

  // 追加一条记录：{ seq, at, type, ...payload, prevHash, hash }。
  // payload 为除 seq/at/type/prevHash/hash 外的调用方字段；hash 覆盖 prevHash 与排序后的 payload。
  function append(entry = {}) {
    load()
    fs.mkdirSync(dir, { recursive: true })
    const e = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {}
    const { type = 'event', at, seq: _seq, hash: _hash, prevHash: _prevHash, ...rest } = e
    const nextSeq = seq + 1
    const payload = { seq: nextSeq, at: at ?? new Date().toISOString(), type, ...rest }
    const hash = sha256(lastHash + '\n' + canonicalJson(payload))
    const record = { ...payload, prevHash: lastHash, hash }
    fs.appendFileSync(file, (needLeadingNewline ? '\n' : '') + JSON.stringify(record) + '\n', 'utf8')
    needLeadingNewline = false
    seq = nextSeq
    lastHash = hash
    return record
  }

  // 重读文件，返回所有可解析的记录（损坏行跳过，由 verify 报告）。
  function all() {
    if (!fs.existsSync(file)) return []
    const raw = fs.readFileSync(file, 'utf8')
    const out = []
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      try {
        const rec = JSON.parse(line)
        if (rec && typeof rec === 'object' && !Array.isArray(rec)) out.push(rec)
      } catch { /* 损坏行不进结果 */ }
    }
    return out
  }

  // 返回最后 n 条记录（默认 20；n <= 0 返回空数组）。
  function tail(n = 20) {
    const list = all()
    const k = Math.floor(Number(n))
    if (!Number.isFinite(k) || k <= 0) return []
    return list.slice(-k)
  }

  // 重读文件逐条校验 prevHash、seq 与 hash；损坏行同样判失败。
  function verify() {
    if (!fs.existsSync(file)) return { ok: true, count: 0 }
    const raw = fs.readFileSync(file, 'utf8')
    const lines = raw.split('\n').filter((l) => l.trim() !== '')
    let prev = 'genesis'
    let count = 0
    for (let i = 0; i < lines.length; i++) {
      const broken = () => ({ ok: false, count, brokenAt: i + 1 })
      let rec
      try {
        rec = JSON.parse(lines[i])
      } catch {
        return broken()
      }
      if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return broken()
      if (typeof rec.hash !== 'string' || typeof rec.prevHash !== 'string') return broken()
      if (rec.prevHash !== prev) return broken()
      if (rec.seq !== i + 1) return broken()
      const { hash, prevHash, ...payload } = rec
      if (sha256(prev + '\n' + canonicalJson(payload)) !== hash) return broken()
      prev = rec.hash
      count++
    }
    return { ok: true, count }
  }

  return { append, all, tail, verify }
}

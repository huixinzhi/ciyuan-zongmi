// 可信证据引擎测试：临时目录验证采集、HMAC 签名、哈希链、验收门禁。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createEvidenceStore,
  collectEvidence,
  verifyRecord,
  gateTaskAcceptance,
  verifyEvidence,
  verifyRecordSignature,
  verifyLegacySignature,
  signRecord,
  stableStringify,
  writeEvidence,
} from '../lib/evidence.mjs'

const sha256 = (s) => createHash('sha256').update(s).digest('hex')
const SECRET = 'test-secret-0123456789'
const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function tempStore(secret = SECRET) {
  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-'))
  const store = createEvidenceStore({ dir, secret })
  return { dir, store, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('采集：文本 [exit code: 0] 解析为 exitCode=0，返回记录输入（无 id/hash/sig）', () => {
  const output = 'tests 126 pass\n[exit code: 0]'
  const input = collectEvidence({
    exec: { name: 'bash', arguments: { command: 'node --test', workdir: join(tmpdir(), 'no-such-cwd-xyz') }, sessionId: 's1' },
    result: { content: output },
    startedAt: Date.now() - 5,
  })
  assert.equal(input.kind, 'tool-result')
  assert.equal(input.tool, 'bash')
  assert.equal(input.sessionId, 's1')
  assert.equal(input.cmd, 'node --test')
  assert.equal(input.isError, false)
  assert.equal(input.exitCode, 0)
  assert.equal(input.cwd, join(tmpdir(), 'no-such-cwd-xyz'))
  assert.equal(input.outputSha256, sha256(output))
  assert.equal(input.outputPreview, output)
  assert.equal(input.fileSha256, null)
  assert.equal(input.gitSha, null)
  assert.equal(typeof input.durationMs, 'number')
  assert.ok(input.durationMs >= 0)
  assert.equal('id' in input, false)
  assert.equal('hash' in input, false)
  assert.equal('sig' in input, false)
})

test('采集：isError 记录、数字 exitCode 优先、数组/对象内容解析 [exit code: N]', () => {
  const a = collectEvidence({
    exec: { name: 'bash', arguments: { cmd: 'false' } },
    result: { isError: true, content: [{ type: 'text', text: 'boom\n[exit code: 2]' }] },
  })
  assert.equal(a.isError, true)
  assert.equal(a.exitCode, 2)
  assert.equal(a.cmd, 'false')
  assert.equal(a.sessionId, null)
  assert.equal(a.cwd, null)
  assert.equal(a.durationMs, null)
  assert.equal(a.outputSha256, sha256('boom\n[exit code: 2]'))

  const b = collectEvidence({ exec: { name: 'bash', arguments: { command: 'x' } }, result: { exitCode: 7, content: '[exit code: 0]' } })
  assert.equal(b.exitCode, 7)

  const c = collectEvidence({ exec: { name: 'bash', arguments: { command: 'x' } }, result: { content: { text: 'object content [exit code: 3]' } } })
  assert.equal(c.exitCode, 3)
  assert.equal(c.outputSha256, sha256('object content [exit code: 3]'))

  const d = collectEvidence({ exec: { name: 'search', arguments: { query: 'hello' } }, result: { content: 'no exit' } })
  assert.match(d.cmd, /"query":"hello"/)
  assert.equal(d.exitCode, null)
})

test('采集：写入类工具的 fileSha256（临时文件）；apply_patch 的 patch 文本不算，缺失文件为 null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-file-'))
  try {
    const f = join(dir, 'a.txt')
    writeFileSync(f, 'hello evidence\n')
    const w = collectEvidence({ exec: { name: 'write', arguments: { file_path: f } }, result: { content: 'ok' } })
    assert.equal(w.fileSha256, sha256('hello evidence\n'))
    const e = collectEvidence({ exec: { name: 'edit_file', arguments: { path: f } }, result: { content: 'ok' } })
    assert.equal(e.fileSha256, sha256('hello evidence\n'))
    const p = collectEvidence({ exec: { name: 'apply_patch', arguments: { patch: '*** Begin Patch\n*** Update File: ' + f + '\n+hi\n*** End Patch' } }, result: { content: 'ok' } })
    assert.equal(p.fileSha256, null)
    const m = collectEvidence({ exec: { name: 'write_file', arguments: { file_path: join(dir, 'missing.txt') } }, result: { content: 'ok' } })
    assert.equal(m.fileSha256, null)
    const r = collectEvidence({ exec: { name: 'read', arguments: { file_path: f } }, result: { content: 'ok' } })
    assert.equal(r.fileSha256, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('采集：cwd 优先于 arguments.workdir、gitSha、输出预览截断到 200 字、sessionId 回退', () => {
  const long = 'x'.repeat(300)
  const input = collectEvidence({
    exec: { name: 'bash', arguments: { command: 'git rev-parse HEAD', workdir: '/nonexistent-workdir' }, agent: { session: { id: 'agent-session' } } },
    result: { content: long },
    cwd: PROJECT_ROOT,
  })
  assert.equal(input.cwd, PROJECT_ROOT)
  assert.equal(input.sessionId, 'agent-session')
  assert.equal(input.outputPreview.length, 200)
  assert.equal(input.outputPreview, long.slice(0, 200))
  assert.equal(input.outputSha256, sha256(long))
  assert.ok(input.gitSha === null || /^[0-9a-f]{7,64}$/.test(input.gitSha))

  const scopeSession = collectEvidence({ exec: { name: 'bash', arguments: { command: 'x' }, scope: { sessionId: 'scope-session' } }, result: { content: 'ok' } })
  assert.equal(scopeSession.sessionId, 'scope-session')

  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-git-'))
  try {
    const noGit = collectEvidence({ exec: { name: 'bash', arguments: { command: 'x' } }, result: { content: 'ok' }, cwd: dir })
    assert.equal(noGit.cwd, dir)
    assert.equal(noGit.gitSha, null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('存证：E1/E2 递增、prevHash 衔接、从文件恢复编号、get/list 过滤与 verifyChain 通过', () => {
  const t = tempStore()
  try {
    assert.equal(t.store.verifyChain().ok, true)
    assert.equal(t.store.get('E1'), null)
    assert.deepEqual(t.store.list(), [])
    const r1 = t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'echo 1', exitCode: 0, isError: false, kind: 'tool-result' })
    const r2 = t.store.record({ tool: 'bash', sessionId: 's2', cmd: 'echo 2', exitCode: 0, isError: false, kind: 'tool-result' })
    assert.equal(r1.id, 'E1')
    assert.equal(r2.id, 'E2')
    assert.equal(r1.prevHash, '')
    assert.equal(r2.prevHash, r1.hash)
    assert.match(r1.hash, /^[0-9a-f]{64}$/)
    assert.match(r1.sig, /^[0-9a-f]{64}$/)
    assert.equal(Number.isNaN(Date.parse(r1.at)), false)
    assert.equal(t.store.get('E2').cmd, 'echo 2')
    assert.equal(t.store.list().length, 2)
    assert.deepEqual(t.store.list({ sessionId: 's1' }).map((x) => x.id), ['E1'])
    assert.equal(t.store.verifyChain().ok, true)
    assert.equal(verifyRecord(r1, SECRET).ok, true)

    const s2 = createEvidenceStore({ dir: t.dir, secret: SECRET })
    const r3 = s2.record({ tool: 'bash', sessionId: 's1', cmd: 'echo 3', exitCode: 0, isError: false, kind: 'tool-result' })
    assert.equal(r3.id, 'E3')
    assert.equal(r3.prevHash, r2.hash)
    assert.equal(s2.verifyChain().ok, true)
    assert.equal(verifyRecord(r3, SECRET).ok, true)
  } finally {
    t.cleanup()
  }
})

test('篡改记录：verifyRecord 与 verifyChain 失败并定位 brokenAt', () => {
  const t = tempStore()
  try {
    const rec = t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'echo ok', exitCode: 0, isError: false, kind: 'tool-result' })
    const bad = { ...rec, cmd: 'echo hacked' }
    const v = verifyRecord(bad, SECRET)
    assert.equal(v.ok, false)
    assert.match(v.reason, /hash/)
    assert.equal(t.store.verifyChain().ok, true)

    const file = join(t.dir, 'evidence.jsonl')
    writeFileSync(file, JSON.stringify(bad) + '\n')
    const chain = t.store.verifyChain()
    assert.equal(chain.ok, false)
    assert.equal(chain.brokenAt, 1)
    assert.equal(t.store.list()[0].cmd, 'echo hacked')
    assert.equal(t.store.verifyChain().ok, false)
  } finally {
    t.cleanup()
  }
})

test('哈希链断裂检测：删掉中间记录后 verifyChain 失败', () => {
  const t = tempStore()
  try {
    t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'a', kind: 'tool-result' })
    t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'b', kind: 'tool-result' })
    t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'c', kind: 'tool-result' })
    const file = join(t.dir, 'evidence.jsonl')
    const lines = readFileSync(file, 'utf8').trim().split('\n')
    assert.equal(lines.length, 3)
    writeFileSync(file, [lines[0], lines[2]].join('\n') + '\n')
    const chain = t.store.verifyChain()
    assert.equal(chain.ok, false)
    assert.equal(chain.brokenAt, 2)
    assert.match(chain.reason, /prevHash|断裂/)
  } finally {
    t.cleanup()
  }
})

test('验收门禁：纯文本证据（伪造的「126 pass」测试日志）无 evidenceId 一律拒绝', () => {
  const t = tempStore()
  try {
    for (const evidence of ['126 pass\n[exit code: 0]', '全部通过', 'tests 126 pass, 0 fail']) {
      const gate = gateTaskAcceptance({ evidence, store: t.store, sessionId: 's1' })
      assert.equal(gate.ok, false)
      assert.match(gate.reason, /evidenceId/)
      assert.equal(gate.record, null)
    }
    assert.equal(gateTaskAcceptance({ store: t.store, sessionId: 's1' }).ok, false)
    assert.equal(gateTaskAcceptance().ok, false)
  } finally {
    t.cleanup()
  }
})

test('验收门禁：伪造或不存在的 evidenceId 拒绝', () => {
  const t = tempStore()
  try {
    const g1 = gateTaskAcceptance({ evidenceId: 'E999', store: t.store, sessionId: 's1' })
    assert.equal(g1.ok, false)
    assert.match(g1.reason, /不存在/)
    assert.equal(g1.record, null)
    assert.equal(t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'echo ok', kind: 'tool-result' }).id, 'E1')
    const g2 = gateTaskAcceptance({ evidenceId: 'E1-fake', store: t.store, sessionId: 's1' })
    assert.equal(g2.ok, false)
    assert.match(g2.reason, /不存在/)
    const g3 = gateTaskAcceptance({ evidenceId: 'E1', sessionId: 's1' })
    assert.equal(g3.ok, false)
  } finally {
    t.cleanup()
  }
})

test('验收门禁：真实采集记录同会话通过，会话不匹配拒绝', () => {
  const t = tempStore()
  try {
    const rec = t.store.record(collectEvidence({
      exec: { name: 'bash', arguments: { command: 'node --test test/evidence.test.mjs' }, sessionId: 's1' },
      result: { content: 'pass [exit code: 0]' },
      startedAt: Date.now() - 10,
    }))
    assert.equal(rec.id, 'E1')
    const bad = gateTaskAcceptance({ evidenceId: 'E1', store: t.store, sessionId: 's2' })
    assert.equal(bad.ok, false)
    assert.match(bad.reason, /会话/)
    assert.equal(bad.record, null)
    const good = gateTaskAcceptance({ evidenceId: 'E1', store: t.store, sessionId: 's1' })
    assert.equal(good.ok, true)
    assert.equal(good.reason, '')
    assert.equal(good.record.id, 'E1')
    assert.equal(good.record.hash, rec.hash)
    assert.equal(gateTaskAcceptance({ evidenceId: 'E1', store: t.store }).ok, true)
    t.store.record({ tool: 'bash', cmd: 'no session', kind: 'tool-result' })
    assert.equal(gateTaskAcceptance({ evidenceId: 'E2', store: t.store, sessionId: 'other' }).ok, true)
  } finally {
    t.cleanup()
  }
})

test('签名与链校验：错误密钥、篡改 sig、哈希链断裂都拒绝验收', () => {
  const t = tempStore()
  try {
    const rec = t.store.record(collectEvidence({
      exec: { name: 'bash', arguments: { command: 'echo ok' }, sessionId: 's1' },
      result: { content: '[exit code: 0]' },
    }))
    assert.equal(verifyRecord(rec, SECRET).ok, true)
    const wrongKey = verifyRecord(rec, 'wrong-secret')
    assert.equal(wrongKey.ok, false)
    assert.match(wrongKey.reason, /sig/)

    const wrongStore = createEvidenceStore({ dir: t.dir, secret: 'wrong-secret' })
    assert.equal(wrongStore.verifyChain().ok, false)
    const wg = gateTaskAcceptance({ evidenceId: 'E1', store: wrongStore, sessionId: 's1' })
    assert.equal(wg.ok, false)
    assert.match(wg.reason, /校验失败|签名|sig/)

    const badSig = { ...rec, sig: '0'.repeat(64) }
    assert.equal(verifyRecord(badSig, SECRET).ok, false)

    t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'b', kind: 'tool-result' })
    t.store.record({ tool: 'bash', sessionId: 's1', cmd: 'c', kind: 'tool-result' })
    const file = join(t.dir, 'evidence.jsonl')
    const lines = readFileSync(file, 'utf8').trim().split('\n')
    writeFileSync(file, [lines[0], lines[2]].join('\n') + '\n')
    const g = gateTaskAcceptance({ evidenceId: 'E1', store: t.store, sessionId: 's1' })
    assert.equal(g.ok, false)
    assert.match(g.reason, /链/)
  } finally {
    t.cleanup()
  }
})

test('verifyRecord：非对象或缺少 hash/sig 时拒绝', () => {
  assert.equal(verifyRecord(null, SECRET).ok, false)
  assert.equal(verifyRecord({}, SECRET).ok, false)
  assert.equal(verifyRecord({ hash: 'x', sig: 'y' }, SECRET).ok, false)
})

test('兼容路线：collectEvidence({cmd}) 真实执行命令并自签，verifyEvidence 校验通过/篡改拒绝', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-cmd-'))
  try {
    const rec = collectEvidence({ cmd: 'echo hello-evidence', cwd: dir })
    assert.equal(rec.v, 1)
    assert.equal(rec.kind, 'command')
    assert.equal(rec.exitCode, 0)
    assert.equal(rec.cmd, 'echo hello-evidence')
    assert.match(rec.stdoutTail, /hello-evidence/)
    assert.match(rec.sig, /^[0-9a-f]{64}$/)
    assert.equal(verifyRecordSignature(rec), true)

    // 篡改旧命令记录后签名校验失败
    const tampered = { ...rec, exitCode: 1 }
    assert.equal(verifyRecordSignature(tampered), false)
    const vt = verifyEvidence(tampered, { requireGit: false })
    assert.equal(vt.ok, false)
    assert.match(vt.reason, /改动/)

    // 临时目录不是 git 仓库：默认 requireGit 判 stale；requireGit:false 通过
    assert.equal(verifyEvidence(rec, { requireGit: false }).ok, true)
    assert.equal(verifyEvidence(rec).ok, false)
    assert.equal(verifyEvidence(rec).code, 'stale')

    // 落盘 + 按 evidence:<id> 校验
    const storeDir = join(dir, 'ev-store')
    const p = writeEvidence(rec, storeDir)
    assert.equal(existsSync(p), true)
    assert.equal(verifyEvidence('evidence:' + rec.id, { requireGit: false, storeDir }).ok, true)

    // 非 0 退出码：签名自洽但默认 requirePass 拒绝
    const failRec = collectEvidence({ cmd: 'exit 3', cwd: dir })
    assert.equal(failRec.exitCode, 3)
    assert.equal(verifyRecordSignature(failRec), true)
    const failed = verifyEvidence(failRec, { requireGit: false })
    assert.equal(failed.ok, false)
    assert.equal(failed.code, 'failed')
    assert.equal(verifyEvidence(failRec, { requireGit: false, requirePass: false }).ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('HMAC 防降级：去 sigAlg 重算旧式自签不得通过验收；校验不创建密钥', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-hmac-'))
  const oldHome = process.env.DSH_HOME
  const oldSecret = process.env.ZONGMI_EVIDENCE_SECRET
  try {
    delete process.env.ZONGMI_EVIDENCE_SECRET
    process.env.DSH_HOME = dir
    const rec = collectEvidence({ cmd: 'echo hmac', cwd: dir })
    assert.equal(rec.sigAlg, 'hmac-sha256')
    assert.equal(verifyRecordSignature(rec), true)
    assert.equal(verifyEvidence(rec, { requireGit: false }).ok, true)

    // 篡改后改用无密钥 sha256 自签（去掉 sigAlg）：legacy 可识别但验收必须拒绝
    const { sig: _s, sigAlg: _a, ...body } = rec
    const forgedBody = { ...body, cmd: 'echo forged' }
    const forged = { ...forgedBody, sig: sha256(stableStringify(forgedBody)) }
    assert.equal(verifyLegacySignature(forged), true)
    assert.equal(verifyRecordSignature(forged), false)
    const vf = verifyEvidence(forged, { requireGit: false })
    assert.equal(vf.ok, false)
    assert.equal(vf.code, 'legacy-signature')

    // 保留 sigAlg 改 body：HMAC 不匹配
    const tampered = { ...rec, cmd: 'echo tampered' }
    assert.equal(verifyRecordSignature(tampered), false)
    const vt = verifyEvidence(tampered, { requireGit: false })
    assert.equal(vt.ok, false)
    assert.equal(vt.code, 'signature-mismatch')

    // 校验路径不创建密钥文件
    const home2 = mkdtempSync(join(tmpdir(), 'ciyuan-evidence-hmac2-'))
    process.env.DSH_HOME = home2
    process.env.ZONGMI_EVIDENCE_SECRET = 'probe-secret'
    const rec2 = collectEvidence({ cmd: 'echo probe', cwd: home2 })
    delete process.env.ZONGMI_EVIDENCE_SECRET
    assert.equal(verifyRecordSignature(rec2), false)
    assert.equal(existsSync(join(home2, 'ciyuan-zongmi', 'evidence', 'evidence.key')), false)
    rmSync(home2, { recursive: true, force: true })

    // 密钥不可用：签名必须抛错，不得静默降级为 sha256
    const blocker = join(dir, 'not-a-dir')
    writeFileSync(blocker, 'x')
    process.env.DSH_HOME = blocker
    assert.throws(() => signRecord({ v: 1 }), /证据签名失败/)
  } finally {
    process.env.DSH_HOME = oldHome
    if (oldSecret === undefined) delete process.env.ZONGMI_EVIDENCE_SECRET
    else process.env.ZONGMI_EVIDENCE_SECRET = oldSecret
    rmSync(dir, { recursive: true, force: true })
  }
})

test('index.js 证据存储按 env 密钥签名（与兼容段同一规则）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ciyuan-index-evidence-'))
  const oldHome = process.env.DSH_HOME
  const oldSecret = process.env.ZONGMI_EVIDENCE_SECRET
  try {
    process.env.DSH_HOME = dir
    process.env.ZONGMI_EVIDENCE_SECRET = 'index-env-secret-123'
    const { apply } = await import('../index.js')
    const { makeHost, makeStorage } = await import('../scripts/mock-host.mjs')
    const h = makeHost(makeStorage(join(dir, 'store.json')))
    apply(h.ctx, {})
    const onResult = (h.handlers.get('tools/result') || [])[0]
    assert.ok(onResult, 'tools/result 未注册')
    onResult({ name: 'bash', arguments: { command: 'echo hi' }, agent: { session: { id: 'env-main' } } }, { content: [{ type: 'text', text: 'ok' }], isError: false })
    const file = join(dir, 'ciyuan-zongmi', 'evidence', 'evidence.jsonl')
    assert.equal(existsSync(file), true)
    const recs = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    assert.ok(recs.length >= 1)
    assert.equal(verifyRecord(recs[recs.length - 1], 'index-env-secret-123').ok, true)
    assert.equal(verifyRecord(recs[recs.length - 1], 'another-secret').ok, false)
  } finally {
    process.env.DSH_HOME = oldHome
    if (oldSecret === undefined) delete process.env.ZONGMI_EVIDENCE_SECRET
    else process.env.ZONGMI_EVIDENCE_SECRET = oldSecret
    rmSync(dir, { recursive: true, force: true })
  }
})

// 审计日志与原子状态检查点测试：哈希链、篡改检测、seq、tail、checkpoint 往返、CAS 冲突、损坏与非法 sid。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createAuditLog, canonicalJson } from '../lib/audit-log.mjs'
import { createStateStore, safeSid } from '../lib/state-store.mjs'

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ciyuan-audit-state-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('审计日志：哈希链连续且 verify 通过，重启后续接', (t) => {
  const dir = tmpDir(t)
  const log = createAuditLog({ dir })
  const r1 = log.append({ type: 'open', actor: 'alice', value: 1 })
  const r2 = log.append({ type: 'close', actor: 'bob', value: 2 })
  const r3 = log.append({ type: 'note', actor: 'carol', value: 3 })

  assert.equal(r1.seq, 1)
  assert.equal(r1.prevHash, 'genesis')
  assert.equal(r2.prevHash, r1.hash)
  assert.equal(r3.prevHash, r2.hash)
  assert.match(r1.hash, /^[0-9a-f]{64}$/)
  assert.equal(r1.type, 'open')
  assert.equal(r1.actor, 'alice')
  assert.equal(typeof r1.at, 'string')
  assert.deepEqual(log.verify(), { ok: true, count: 3 })

  const all = log.all()
  assert.equal(all.length, 3)
  assert.equal(all[2].hash, r3.hash)

  // 新实例读回同一文件继续追加：seq、prevHash 与哈希链保持连续
  const log2 = createAuditLog({ dir })
  const r4 = log2.append({ type: 'resume' })
  assert.equal(r4.seq, 4)
  assert.equal(r4.prevHash, r3.hash)
  assert.deepEqual(log2.verify(), { ok: true, count: 4 })
})

test('审计日志：篡改字段、改写 hash、损坏行、删行都会 verify 失败', (t) => {
  const dir = tmpDir(t)
  const log = createAuditLog({ dir })
  log.append({ type: 'a', n: 1 })
  log.append({ type: 'b', n: 2 })
  log.append({ type: 'c', n: 3 })
  const file = path.join(dir, 'audit.jsonl')
  const original = fs.readFileSync(file, 'utf8')
  const restore = () => fs.writeFileSync(file, original, 'utf8')

  // 改第 2 条字段：哈希对不上
  const lines = original.trim().split('\n').map((l) => JSON.parse(l))
  lines[1].n = 222
  fs.writeFileSync(file, lines.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  assert.deepEqual(log.verify(), { ok: false, count: 1, brokenAt: 2 })
  restore()

  // 改 type 字段：第 1 条就断
  const lines2 = original.trim().split('\n').map((l) => JSON.parse(l))
  lines2[0].type = 'evil'
  fs.writeFileSync(file, lines2.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  assert.deepEqual(log.verify(), { ok: false, count: 0, brokenAt: 1 })
  restore()

  // 篡改第 1 条并重算它自己的 hash：第 1 条能过，第 2 条 prevHash 断链
  const lines3 = original.trim().split('\n').map((l) => JSON.parse(l))
  lines3[0].n = 111
  {
    const { hash: _h, prevHash: _p, ...payload } = lines3[0]
    lines3[0].hash = createHash('sha256').update(lines3[0].prevHash + '\n' + canonicalJson(payload), 'utf8').digest('hex')
  }
  fs.writeFileSync(file, lines3.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8')
  assert.deepEqual(log.verify(), { ok: false, count: 1, brokenAt: 2 })
  restore()

  // 损坏行（非法 JSON）：第 3 行报错
  const bad = original.trim().split('\n')
  bad[2] = '{not-json'
  fs.writeFileSync(file, bad.join('\n') + '\n', 'utf8')
  assert.deepEqual(log.verify(), { ok: false, count: 2, brokenAt: 3 })
  restore()

  // 删掉中间一行：后面的 prevHash 对不上
  const cut = original.trim().split('\n')
  cut.splice(1, 1)
  fs.writeFileSync(file, cut.join('\n') + '\n', 'utf8')
  assert.deepEqual(log.verify(), { ok: false, count: 1, brokenAt: 2 })
  restore()

  // 还原后重新校验通过
  assert.deepEqual(log.verify(), { ok: true, count: 3 })
})

test('审计日志：seq 从 1 单调递增', (t) => {
  const dir = tmpDir(t)
  const log = createAuditLog({ dir })
  const seqs = []
  for (let i = 0; i < 10; i++) seqs.push(log.append({ type: 'tick', i }).seq)
  assert.deepEqual(seqs, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.ok(log.all().every((r, i) => r.seq === i + 1))
  assert.deepEqual(log.verify(), { ok: true, count: 10 })
})

test('审计日志：tail 取末尾 n 条，空日志与边界安全', (t) => {
  const dir = tmpDir(t)
  const empty = createAuditLog({ dir: path.join(dir, 'none') })
  assert.deepEqual(empty.all(), [])
  assert.deepEqual(empty.tail(3), [])
  assert.deepEqual(empty.verify(), { ok: true, count: 0 })

  const log = createAuditLog({ dir })
  for (let i = 1; i <= 5; i++) log.append({ type: 't', i })
  assert.deepEqual(log.tail(2).map((r) => r.i), [4, 5])
  assert.deepEqual(log.tail(0), [])
  assert.deepEqual(log.tail(-1), [])
  assert.deepEqual(log.tail(99).map((r) => r.i), [1, 2, 3, 4, 5])
  assert.deepEqual(log.tail().map((r) => r.i), [1, 2, 3, 4, 5])
})

test('审计日志：canonicalJson 对键顺序不敏感', () => {
  const a = canonicalJson({ b: 1, a: { d: 2, c: [3, { y: 1, x: 2 }] } })
  const b = canonicalJson({ a: { c: [3, { x: 2, y: 1 }], d: 2 }, b: 1 })
  assert.equal(a, b)
  assert.equal(canonicalJson({ a: 1, skip: undefined }), '{"a":1}')
})

test('状态检查点：写入后回读一致，list 与 remove 正常', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  const state = { nested: { a: 1, b: [1, 2, 3] }, text: '中文', flag: true, nil: null }

  assert.deepEqual(store.writeCheckpoint('sess-1', state), { ok: true, rev: 1 })
  const cp = store.readCheckpoint('sess-1')
  assert.ok(cp)
  assert.equal(cp.rev, 1)
  assert.equal(cp.sid, 'sess-1')
  assert.equal(typeof cp.at, 'string')
  assert.deepEqual(cp.state, state)
  assert.notEqual(cp.state, state)
  assert.equal(store.readCheckpoint('missing'), null)

  assert.deepEqual(store.writeCheckpoint('sess-1', { n: 2 }), { ok: true, rev: 2 })
  assert.deepEqual(store.readCheckpoint('sess-1').state, { n: 2 })

  store.writeCheckpoint('sess-2', { x: 'y' })
  const list = store.listCheckpoints()
  assert.equal(list.length, 2)
  assert.deepEqual(list.map((c) => c.sid).sort(), ['sess-1', 'sess-2'])
  const cp1 = list.find((c) => c.sid === 'sess-1')
  assert.equal(cp1.rev, 2)
  assert.deepEqual(cp1.state, { n: 2 })

  assert.equal(store.removeCheckpoint('sess-1'), true)
  assert.equal(store.removeCheckpoint('sess-1'), false)
  assert.equal(store.readCheckpoint('sess-1'), null)
  assert.deepEqual(store.listCheckpoints().map((c) => c.sid), ['sess-2'])
  assert.ok(fs.existsSync(path.join(dir, 'state-sess-2.json')))
})

test('状态检查点：expectedRev 冲突时不覆盖已有状态', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })

  assert.deepEqual(store.writeCheckpoint('s', { v: 1 }), { ok: true, rev: 1 })
  assert.deepEqual(store.writeCheckpoint('s', { v: 2 }, { expectedRev: 1 }), { ok: true, rev: 2 })

  // 过期 expectedRev：冲突，rev 与 state 都保持原样
  assert.deepEqual(store.writeCheckpoint('s', { v: 'bad' }, { expectedRev: 1 }), { ok: false, conflict: true, rev: 2 })
  const cp = store.readCheckpoint('s')
  assert.equal(cp.rev, 2)
  assert.deepEqual(cp.state, { v: 2 })

  // 正确 expectedRev 继续递增
  assert.deepEqual(store.writeCheckpoint('s', { v: 3 }, { expectedRev: 2 }), { ok: true, rev: 3 })
  // 不传 expectedRev 则无条件写入
  assert.deepEqual(store.writeCheckpoint('s', { v: 4 }), { ok: true, rev: 4 })
  // 不存在的 sid 首次写：没有已有 rev，不冲突
  assert.deepEqual(store.writeCheckpoint('fresh', { a: 1 }, { expectedRev: 9 }), { ok: true, rev: 1 })
})

test('状态检查点：损坏文件读回 null，write 可覆盖重建', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  const file = path.join(dir, 'state-bad.json')

  fs.writeFileSync(file, '{oops 不是 JSON', 'utf8')
  assert.equal(store.readCheckpoint('bad'), null)
  assert.deepEqual(store.listCheckpoints(), [])

  // 损坏时视作无已有 rev，从 1 重新开始并覆盖
  assert.deepEqual(store.writeCheckpoint('bad', { ok: 1 }), { ok: true, rev: 1 })
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.deepEqual(Object.keys(raw).sort(), ['at', 'rev', 'sid', 'state'])
  assert.equal(raw.rev, 1)
  assert.equal(raw.sid, 'bad')
  assert.deepEqual(store.readCheckpoint('bad').state, { ok: 1 })

  // 非对象 JSON、rev 非数字也视为损坏
  fs.writeFileSync(file, JSON.stringify([1, 2, 3]), 'utf8')
  assert.equal(store.readCheckpoint('bad'), null)
  fs.writeFileSync(file, JSON.stringify({ rev: 'x', sid: 'bad', state: 1 }), 'utf8')
  assert.equal(store.readCheckpoint('bad'), null)
})

test('状态检查点：不合法 sid 被净化，不会逃出目标目录', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  const weird = '../../etc/passwd*?<>| 中文'
  const safe = safeSid(weird)

  assert.match(safe, /^[A-Za-z0-9._-]+$/)
  assert.ok(!safe.includes('/'))
  assert.equal(safeSid('a b/c'), 'a_b_c')
  assert.equal(safeSid('ok.sid-1_x'), 'ok.sid-1_x')
  assert.equal(safeSid(''), '')

  assert.deepEqual(store.writeCheckpoint(weird, { a: 1 }), { ok: true, rev: 1 })
  const cp = store.readCheckpoint(weird)
  assert.equal(cp.sid, weird)
  assert.deepEqual(cp.state, { a: 1 })
  const files = fs.readdirSync(dir)
  assert.deepEqual(files, [`state-${safe}.json`])
  assert.match(files[0], /^state-[A-Za-z0-9._-]+\.json$/)
  // 目录外没有产生任何文件
  const parent = path.dirname(dir)
  assert.deepEqual(fs.readdirSync(parent).filter((n) => n.includes('passwd') || n === 'evil'), [])
  assert.deepEqual(store.listCheckpoints().map((c) => c.sid), [weird])

  // '..' 也是合法文件名片段，但前缀 state- 保证仍落在目录内
  assert.equal(store.writeCheckpoint('..', { dot: true }).ok, true)
  assert.deepEqual(store.readCheckpoint('..').state, { dot: true })
  assert.ok(fs.readdirSync(dir).includes('state-...json'))
  assert.ok(fs.existsSync(path.join(dir, 'state-...json')))
})

test('状态检查点：原 state 对象不被回写修改，后续改动不影响落盘内容', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  const state = { a: 1, nested: { list: [1, 2, { deep: true }] } }
  const snapshot = JSON.parse(JSON.stringify(state))

  assert.deepEqual(store.writeCheckpoint('imm', state), { ok: true, rev: 1 })
  assert.deepEqual(state, snapshot)
  assert.equal(Object.hasOwn(state, 'rev'), false)
  assert.equal(Object.hasOwn(state, 'sid'), false)

  // 写入后再改原 state，已存检查点不变
  state.a = 999
  state.nested.list.push(4)
  const cp = store.readCheckpoint('imm')
  assert.deepEqual(cp.state, snapshot)

  // 多次写入仍不改原对象
  store.writeCheckpoint('imm', state)
  assert.equal(state.a, 999)
  assert.equal(Object.hasOwn(state, 'rev'), false)
  assert.equal(Object.hasOwn(state, 'sid'), false)
})

test('状态检查点：原子写完成后不残留 .tmp 文件', (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  for (let i = 0; i < 5; i++) {
    const r = store.writeCheckpoint('atomic', { i }, { expectedRev: i === 0 ? undefined : i })
    assert.deepEqual(r, { ok: true, rev: i + 1 })
  }
  const files = fs.readdirSync(dir)
  assert.deepEqual(files, ['state-atomic.json'])
  assert.ok(!files.some((f) => f.endsWith('.tmp')))
  assert.equal(store.readCheckpoint('atomic').rev, 5)
})

test('状态检查点：多 sid 连续并发写互不干扰', async (t) => {
  const dir = tmpDir(t)
  const store = createStateStore({ dir })
  await Promise.all(
    Array.from({ length: 8 }, (_, i) => Promise.resolve().then(() => store.writeCheckpoint(`s${i}`, { i }))),
  )
  const list = store.listCheckpoints()
  assert.equal(list.length, 8)
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(store.readCheckpoint(`s${i}`).state, { i })
  }
  assert.deepEqual(store.listCheckpoints().map((c) => c.sid).sort(), ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7'])
})

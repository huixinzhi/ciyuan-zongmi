import assert from 'node:assert/strict'
import test from 'node:test'
import { createMetrics, serialize, deserialize } from '../lib/metrics.mjs'
import {
  MEMORY_KINDS, MEMORY_LIMIT, normalizeMemories, addMemory, expireMemories,
  correctMemory, filterMemories, memoryStats, scopeMatches,
} from '../lib/memory-store.mjs'

// ---------------------------------------------------------------- 指标

test('空指标 snapshot：无数据时成功率为 null', () => {
  const s = createMetrics().snapshot()
  assert.equal(s.toolCalls, 0)
  assert.equal(s.toolErrors, 0)
  assert.equal(s.toolSuccessRate, null)
  assert.equal(s.avgMs, 0)
  assert.equal(s.slowestTool, null)
  assert.deepEqual(s.denied, [])
  assert.deepEqual(s.deniedTop, [])
  assert.equal(s.reviews.total, 0)
  assert.equal(s.agents.total, 0)
  assert.equal(s.tasks.total, 0)
  assert.equal(s.updatedAt, '')
})

test('工具调用统计：成功率 / 平均耗时 / 最慢工具', () => {
  const m = createMetrics()
  m.recordTool({ name: 'alpha', durationMs: 10, ok: true })
  m.recordTool({ name: 'beta', durationMs: 30, ok: false })
  m.recordTool({ name: 'alpha', durationMs: 20, ok: true })
  const s = m.snapshot()
  assert.equal(s.toolCalls, 3)
  assert.equal(s.toolErrors, 1)
  assert.equal(s.toolSuccessRate, 66.7)
  assert.equal(s.avgMs, 20)
  assert.deepEqual(s.slowestTool, { name: 'beta', avgMs: 30, calls: 1, maxMs: 30 })
  assert.match(s.updatedAt, /^\d{4}-\d{2}-\d{2}T/)
})

test('工具调用明细只保留最近 200 条（累计值仍准）', () => {
  const m = createMetrics()
  m.recordTool({ name: 'oldTool', durationMs: 5000, ok: true })
  for (let i = 0; i < 200; i += 1) m.recordTool({ name: 'fastTool', durationMs: 1, ok: true })
  const s = m.snapshot()
  assert.equal(s.toolCalls, 201)
  assert.equal(s.toolErrors, 0)
  assert.equal(s.toolSuccessRate, 100)
  assert.equal(s.avgMs, 25.9) // (5000 + 200) / 201 ≈ 25.87
  assert.equal(s.slowestTool.name, 'fastTool') // oldTool 已被挤出最近 200 条
  assert.equal(m.toJSON().calls.length, 200)
})

test('拦截统计：最近 100 条与 deniedTop', () => {
  const m = createMetrics()
  m.recordDenied({ tool: 'bash', reason: '危险命令' })
  m.recordDenied({ tool: 'bash', reason: '危险命令' })
  m.recordDenied({ tool: 'bash', reason: '危险命令' })
  m.recordDenied({ tool: 'write', reason: '写受保护文件' })
  for (let i = 0; i < 100; i += 1) m.recordDenied({ tool: 'other', reason: 'r' })
  const s = m.snapshot()
  assert.equal(s.denied.length, 100)
  assert.equal(s.deniedTotal, 104)
  assert.deepEqual(s.deniedTop, [{ tool: 'other', count: 100 }])
  assert.ok(!s.deniedTop.some((d) => d.tool === 'bash'))
})

test('复核统计：verdict 分项与 items 去重汇总', () => {
  const m = createMetrics()
  assert.equal(m.recordReview({ verdict: 'pass' }), true)
  assert.equal(m.recordReview({ verdict: 'pass' }), true)
  assert.equal(m.recordReview({ verdict: 'conditional', items: ['补测试', '补测试'] }), true)
  assert.equal(m.recordReview({ verdict: 'reject', items: ['超时'] }), true)
  assert.equal(m.recordReview({ verdict: 'bogus', items: ['忽略'] }), false)
  const r = m.snapshot().reviews
  assert.equal(r.total, 4)
  assert.equal(r.pass, 2)
  assert.equal(r.conditional, 1)
  assert.equal(r.reject, 1)
  assert.deepEqual(r.items, ['补测试', '超时'])
})

test('子代理与任务统计', () => {
  const m = createMetrics()
  m.recordAgent({ name: 'a', ok: true })
  m.recordAgent({ name: 'a', ok: true })
  m.recordAgent({ name: 'a', ok: false })
  m.recordAgent({ name: 'b', ok: true })
  m.recordTask({ ok: true })
  m.recordTask({ ok: false })
  const s = m.snapshot()
  assert.deepEqual(s.agents, {
    total: 4, ok: 3, fail: 1,
    byName: { a: { calls: 3, ok: 2, fail: 1 }, b: { calls: 1, ok: 1, fail: 0 } },
  })
  assert.deepEqual(s.tasks, { total: 2, ok: 1, fail: 1 })
})

test('serialize / deserialize 往返保留统计，且只带少量明细', () => {
  const m = createMetrics()
  m.recordTool({ name: 'slow', durationMs: 20, ok: true })
  m.recordTool({ name: 'slow', durationMs: 10, ok: false })
  m.recordDenied({ tool: 'bash', reason: '危险' })
  m.recordReview({ verdict: 'conditional', items: ['缺测试'] })
  m.recordAgent({ name: 'worker', ok: true })
  m.recordTask({ ok: false })

  const out = serialize(m)
  assert.equal(typeof out, 'object')
  assert.equal(out.calls.length, 2)

  const back = deserialize(JSON.parse(JSON.stringify(out)))
  const s = back.snapshot()
  assert.equal(s.toolCalls, 2)
  assert.equal(s.toolErrors, 1)
  assert.equal(s.toolSuccessRate, 50)
  assert.equal(s.avgMs, 15)
  assert.deepEqual(s.slowestTool, { name: 'slow', avgMs: 15, calls: 2, maxMs: 20 })
  assert.deepEqual(s.deniedTop, [{ tool: 'bash', count: 1 }])
  assert.equal(s.deniedTotal, 1)
  assert.equal(s.reviews.total, 1)
  assert.equal(s.reviews.conditional, 1)
  assert.deepEqual(s.reviews.items, ['缺测试'])
  assert.equal(s.agents.total, 1)
  assert.equal(s.tasks.fail, 1)
  assert.equal(s.updatedAt, m.snapshot().updatedAt)
  // 反序列化后还能继续记录
  back.recordTool({ name: 'slow', durationMs: 5, ok: true })
  assert.equal(back.snapshot().toolCalls, 3)

  // 明细上限：序列化只带最近 30 条调用 / 20 条拦截
  const big = createMetrics()
  for (let i = 0; i < 50; i += 1) big.recordTool({ name: 't', durationMs: 1, ok: true })
  for (let i = 0; i < 30; i += 1) big.recordDenied({ tool: 'x', reason: 'r' })
  const small = serialize(big)
  assert.equal(small.calls.length, 30)
  assert.equal(small.denied.length, 20)
  // serialize 也能接收 snapshot 形状
  assert.equal(serialize(big.snapshot()).toolCalls, 50)
})

test('deserialize 对脏数据容错：不抛错、字段归一', () => {
  const dirty = {
    toolCalls: 'abc',
    toolErrors: -5,
    avgMs: 'x',
    calls: [null, 'str', { name: 123, durationMs: 'NaN', ok: 1 }, { name: 'okTool', durationMs: -3, ok: true }],
    denied: 'oops',
    reviews: { total: -1, pass: 'x', conditional: null, reject: 2, items: ['a', 1, '', 'a'] },
    agents: { total: 'x', ok: -1, fail: 2, byName: { a: { calls: 2, ok: 1, fail: 1 }, bad: null } },
    tasks: null,
    updatedAt: 123,
  }
  const m = deserialize(dirty)
  const s = m.snapshot()
  assert.equal(s.toolCalls, 0)
  assert.equal(s.toolErrors, 0)
  assert.equal(s.toolSuccessRate, null)
  assert.equal(s.avgMs, 0)
  assert.equal(s.slowestTool.name, '123') // 两条归一后的 calls 都合法，按最近明细聚合
  assert.deepEqual(s.denied, [])
  assert.deepEqual(s.deniedTop, [])
  assert.equal(s.reviews.total, 2)
  assert.equal(s.reviews.pass, 0)
  assert.equal(s.reviews.conditional, 0)
  assert.equal(s.reviews.reject, 2)
  assert.deepEqual(s.reviews.items, ['a', '1'])
  assert.deepEqual(s.agents, { total: 2, ok: 1, fail: 1, byName: { a: { calls: 2, ok: 1, fail: 1 } } })
  assert.deepEqual(s.tasks, { total: 0, ok: 0, fail: 0 })
  assert.equal(s.updatedAt, '')
  assert.equal(m.toJSON().calls.length, 2)
  assert.equal(m.toJSON().calls[0].name, '123')
  assert.equal(m.toJSON().calls[0].ok, true)

  // 非对象 / 坏 JSON 字符串 / 空值都退回空实例
  for (const bad of [null, undefined, 42, '{}', 'not json', '', [], true]) {
    const empty = deserialize(bad).snapshot()
    assert.equal(empty.toolCalls, 0)
    assert.equal(empty.toolSuccessRate, null)
  }
  // 合法 JSON 字符串里的数字仍保留
  const ok = deserialize('{"toolCalls":3,"toolErrors":2,"reviews":"bad","calls":"bad"}').snapshot()
  assert.equal(ok.toolCalls, 3)
  assert.equal(ok.toolSuccessRate, 33.3)
  assert.equal(ok.reviews.total, 0)
})

test('指标实例相互隔离', () => {
  const a = createMetrics()
  const b = createMetrics()
  a.recordTool({ name: 'x', durationMs: 5, ok: true })
  assert.equal(b.snapshot().toolCalls, 0)
  assert.equal(a.snapshot().toolCalls, 1)
})

// ---------------------------------------------------------------- 记忆

const T = Date.parse('2026-01-01T00:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const iso = (ms) => new Date(ms).toISOString()

test('normalizeMemories 容错：补字段 / 非法 kind 归 task / 重复 id 重新分配 / 丢弃无效条目', () => {
  assert.deepEqual(normalizeMemories(null), [])
  assert.deepEqual(normalizeMemories('x'), [])
  const raw = [
    null, 'x', { text: '' }, { text: '   ' },
    { text: '第一条', kind: 'bad', tags: 'nope', source: '', projectId: '', expiresAt: 'bad', at: 'bad', supersededBy: ' ' },
    { id: 'M9', text: '第二条', kind: 'decision', tags: ['a', 'a', ' b ', 3], at: '2025-12-31T00:00:00.000Z', expiresAt: '2026-12-31T00:00:00.000Z', projectId: 'p1', source: 'user' },
    { id: 'M9', text: '第三条', kind: 'preference' },
  ]
  const list = normalizeMemories(raw, T)
  assert.equal(list.length, 3)
  assert.deepEqual(list[0], {
    id: 'M1', text: '第一条', kind: 'task', tags: [], source: 'agent',
    at: iso(T), expiresAt: null, projectId: null, supersededBy: null,
    provenance: 'agent', confidence: 0.5, status: 'active',
  })
  assert.deepEqual(list[1], {
    id: 'M9', text: '第二条', kind: 'decision', tags: ['a', 'b', '3'], source: 'user',
    at: '2025-12-31T00:00:00.000Z', expiresAt: '2026-12-31T00:00:00.000Z', projectId: 'p1', supersededBy: null,
    provenance: 'user', confidence: 0.5, status: 'active',
  })
  assert.equal(list[2].id, 'M2') // 重复的 M9 被重新分配
  assert.equal(list[2].kind, 'preference')
  assert.equal(list[2].at, iso(T))
})

test('addMemory：id 递增、字段默认值、ttlDays 计算 expiresAt、纯函数不改原数组', () => {
  const base = []
  const r1 = addMemory(base, { source: 'user', text: '  记住这件事  ', tags: ['a', 'a', ' b '], now: T })
  assert.equal(base.length, 0)
  assert.equal(r1.item.id, 'M1')
  assert.equal(r1.item.text, '记住这件事')
  assert.equal(r1.item.kind, 'task')
  assert.deepEqual(r1.item.tags, ['a', 'b'])
  assert.equal(r1.item.source, 'user')
  assert.equal(r1.item.projectId, null)
  assert.equal(r1.item.expiresAt, null)
  assert.equal(r1.item.supersededBy, null)
  assert.equal(r1.item.at, iso(T))
  assert.equal(r1.list.length, 1)

  const r2 = addMemory(r1.list, { text: '带期限', kind: 'decision', source: 'user', ttlDays: 2, projectId: 'proj-a', now: T })
  assert.equal(r2.item.id, 'M2')
  assert.equal(r2.item.kind, 'decision')
  assert.equal(r2.item.source, 'user')
  assert.equal(r2.item.projectId, 'proj-a')
  assert.equal(r2.item.expiresAt, iso(T + 2 * DAY))
  assert.equal(r1.list.length, 1) // 原数组未变
  assert.equal(r2.list.length, 2)

  // ttlDays 非法 / 非正数视为无期限
  const r3 = addMemory(r2.list, { source: 'user', text: '无期限', ttlDays: 0, now: T })
  assert.equal(r3.item.expiresAt, null)
  assert.equal(r3.item.id, 'M3')
})

test('addMemory：text 必填与 kind 校验', () => {
  assert.throws(() => addMemory([], { source: 'user', text: '  ' }), /不能为空/)
  assert.throws(() => addMemory([], { source: 'user',}), /不能为空/)
  assert.throws(() => addMemory([], { source: 'user', text: 'x', kind: 'note' }), /kind 无效/)
  assert.deepEqual(MEMORY_KINDS, ['preference', 'project', 'task', 'decision'])
  let list = []
  for (const kind of MEMORY_KINDS) {
    const r = addMemory(list, { source: 'user', text: kind + ' 记忆', kind, now: T })
    assert.equal(r.item.kind, kind)
    list = r.list
  }
  assert.deepEqual(list.map((m) => m.id), ['M1', 'M2', 'M3', 'M4'])
})

test('expireMemories：移除已过期条目并计数（<= now 即过期，不改原数组）', () => {
  let list = []
  list = addMemory(list, { source: 'user', text: '一天后过期', ttlDays: 1, now: T }).list
  list = addMemory(list, { source: 'user', text: '十天后过期', ttlDays: 10, now: T }).list
  list = addMemory(list, { source: 'user', text: '永不过期', now: T }).list
  const snapshotBefore = JSON.stringify(list)

  // 到期前 1ms 不算过期
  const early = expireMemories(list, T + DAY - 1)
  assert.equal(early.expiredCount, 0)
  assert.equal(early.list.length, 3)

  // 刚好等于 expiresAt 即过期
  const atDue = expireMemories(list, T + DAY)
  assert.equal(atDue.expiredCount, 1)
  assert.deepEqual(atDue.list.map((m) => m.id), ['M2', 'M3'])

  const later = expireMemories(list, T + 2 * DAY)
  assert.equal(later.expiredCount, 1)
  assert.deepEqual(later.list.map((m) => m.id), ['M2', 'M3'])
  assert.equal(JSON.stringify(list), snapshotBefore) // 原数组没被修改
})

test('correctMemory：原条标 supersededBy，新条继承字段并标记 correction', () => {
  const r1 = addMemory([], { text: '旧说法', kind: 'decision', tags: ['规则'], ttlDays: 5, projectId: 'proj-a', source: 'user', now: T })
  const r2 = correctMemory(r1.list, { id: 'M1', text: '新说法', reason: '改口', now: T + 1000 })
  assert.equal(r2.error, undefined)
  assert.equal(r2.item.id, 'M2')
  assert.equal(r2.item.text, '新说法')
  assert.equal(r2.item.kind, 'decision')
  assert.deepEqual(r2.item.tags, ['规则', 'correction'])
  assert.equal(r2.item.source, 'correction')
  assert.equal(r2.item.projectId, 'proj-a')
  assert.equal(r2.item.expiresAt, r1.item.expiresAt)
  assert.equal(r2.item.supersededBy, null)
  assert.equal(r2.item.at, iso(T + 1000))
  assert.equal(r2.correctedId, 'M1')
  assert.equal(r2.reason, '改口')
  assert.equal(r2.list.length, 2)
  assert.equal(r2.list.find((m) => m.id === 'M1').supersededBy, 'M2')
  assert.equal(r1.list[0].supersededBy, null) // 原数组未变

  // 错误场景不抛错，返回 error 与原 list
  const missing = correctMemory(r2.list, { id: 'M99', text: 'x' })
  assert.match(missing.error, /不存在/)
  assert.equal(missing.item, null)
  assert.equal(missing.list.length, 2)
  const noText = correctMemory(r2.list, { id: 'M1', text: '  ' })
  assert.match(noText.error, /不能为空/)
  const noId = correctMemory(r2.list, { text: 'x' })
  assert.match(noId.error, /缺少/)
})

test('correctMemory：纠正链沿最新版本继续，不产生分叉', () => {
  let list = addMemory([], { source: 'user', text: 'v1', kind: 'project', now: T }).list
  // 第一次纠正 M1 → M2
  let r = correctMemory(list, { id: 'M1', text: 'v2', now: T + 1000 })
  list = r.list
  assert.equal(r.item.id, 'M2')
  // 再纠正 M1（旧 id）：应落到链尾 M2 上，生成 M3
  r = correctMemory(list, { id: 'M1', text: 'v3', now: T + 2000 })
  list = r.list
  assert.equal(r.correctedId, 'M2')
  assert.equal(r.item.id, 'M3')
  assert.equal(r.item.kind, 'project')
  assert.deepEqual(r.item.tags, ['correction']) // 不重复追加
  assert.equal(list.find((m) => m.id === 'M1').supersededBy, 'M2')
  assert.equal(list.find((m) => m.id === 'M2').supersededBy, 'M3')
  assert.equal(list.find((m) => m.id === 'M3').supersededBy, null)
  // 再纠正 M2 → 生成 M4，链 M1→M2→M3→M4
  r = correctMemory(list, { id: 'M2', text: 'v4', now: T + 3000 })
  list = r.list
  assert.equal(r.correctedId, 'M3')
  assert.equal(r.item.id, 'M4')
  assert.equal(list.find((m) => m.id === 'M3').supersededBy, 'M4')
  // 只看现行有效清单只剩最后一条
  const active = filterMemories(list, { includeSuperseded: false, now: T })
  assert.deepEqual(active.map((m) => m.id), ['M4'])
  assert.equal(active[0].text, 'v4')
})

test('filterMemories 与 scopeMatches：项目隔离（全局可见 + 项目各自可见）', () => {
  let list = []
  list = addMemory(list, { source: 'user', text: '全局规则', kind: 'project', now: T }).list
  list = addMemory(list, { source: 'user', text: 'A 的任务', kind: 'task', projectId: 'proj-a', now: T }).list
  list = addMemory(list, { source: 'user', text: 'A 的决策', kind: 'decision', projectId: 'proj-a', now: T }).list
  list = addMemory(list, { source: 'user', text: 'B 的偏好', kind: 'preference', projectId: 'proj-b', now: T }).list

  assert.deepEqual(filterMemories(list, { projectId: 'proj-a', now: T }).map((m) => m.id), ['M1', 'M2', 'M3'])
  assert.deepEqual(filterMemories(list, { projectId: 'proj-b', now: T }).map((m) => m.id), ['M1', 'M4'])
  assert.deepEqual(filterMemories(list, { projectId: 'proj-c', now: T }).map((m) => m.id), ['M1'])
  assert.deepEqual(filterMemories(list, { projectId: null, now: T }).map((m) => m.id), ['M1'])
  assert.equal(filterMemories(list, { now: T }).length, 4)
  assert.deepEqual(filterMemories(list, { kind: 'task', now: T }).map((m) => m.id), ['M2'])
  assert.deepEqual(filterMemories(list, { projectId: 'proj-a', kind: 'decision', now: T }).map((m) => m.id), ['M3'])

  assert.equal(scopeMatches({ projectId: null }, 'proj-a'), true)
  assert.equal(scopeMatches({ projectId: '' }, null), true)
  assert.equal(scopeMatches({ projectId: 'proj-a' }, 'proj-a'), true)
  assert.equal(scopeMatches({ projectId: 'proj-a' }, 'proj-b'), false)
  assert.equal(scopeMatches({ projectId: 'proj-a' }, null), false)
  assert.equal(scopeMatches(null, 'proj-a'), false)
})

test('filterMemories：includeExpired 控制过期条目可见性', () => {
  let list = []
  list = addMemory(list, { source: 'user', text: '会过期', ttlDays: 1, now: T }).list
  list = addMemory(list, { source: 'user', text: '长期', now: T }).list
  assert.deepEqual(filterMemories(list, { now: T + 2 * DAY }).map((m) => m.id), ['M2'])
  assert.deepEqual(filterMemories(list, { now: T + 2 * DAY, includeExpired: true }).map((m) => m.id), ['M1', 'M2'])
  assert.deepEqual(filterMemories(list, { now: T }).map((m) => m.id), ['M1', 'M2'])
})

test('memoryStats：active / superseded / expired 与 byKind 计数', () => {
  const list = [
    { id: 'M1', text: 'a', kind: 'preference', at: iso(T) },
    { id: 'M2', text: 'b', kind: 'task', at: iso(T + 1000), supersededBy: 'M3' },
    { id: 'M3', text: 'b2', kind: 'task', at: iso(T + 2000), source: 'correction' },
    { id: 'M4', text: 'c', kind: 'decision', at: iso(T + 3000), expiresAt: iso(T + 4000) },
  ]
  const st = memoryStats(list, T + 5000)
  assert.equal(st.total, 4)
  assert.equal(st.active, 2) // M1、M3
  assert.equal(st.superseded, 1) // M2
  assert.equal(st.expired, 1) // M4
  assert.deepEqual(st.byKind, { preference: 1, project: 0, task: 2, decision: 1 })
  assert.equal(st.lastAt, iso(T + 3000))
  assert.deepEqual(memoryStats([], T), { total: 0, active: 0, superseded: 0, expired: 0, byKind: { preference: 0, project: 0, task: 0, decision: 0 }, lastAt: null })
})

test('200 条上限：addMemory 与 normalizeMemories 都只保留最近 200 条', () => {
  assert.equal(MEMORY_LIMIT, 200)
  let list = []
  for (let i = 1; i <= 205; i += 1) {
    const r = addMemory(list, { source: 'user', text: '记忆' + i, now: T + i * 1000 })
    list = r.list
    if (i === 205) assert.equal(r.item.id, 'M205')
  }
  assert.equal(list.length, 200)
  assert.equal(list[0].id, 'M6')
  assert.equal(list[199].id, 'M205')
  assert.equal(list[199].text, '记忆205')

  const raw = Array.from({ length: 205 }, (_, i) => ({ id: 'M' + (i + 1), text: '原始' + (i + 1), at: iso(T + i) }))
  const norm = normalizeMemories(raw, T)
  assert.equal(norm.length, 200)
  assert.equal(norm[0].id, 'M6')
  assert.equal(norm[199].id, 'M205')
})

test('200 条上限下纠正：被纠正链引用的旧条不会被挤掉', () => {
  let list = []
  for (let i = 1; i <= 200; i += 1) list = addMemory(list, { source: 'user', text: '记忆' + i, now: T + i * 1000 }).list
  const r = correctMemory(list, { id: 'M1', text: '纠正后的第一条', now: T + 300 * 1000 })
  assert.equal(r.item.id, 'M201')
  assert.equal(r.list.length, 200)
  const old = r.list.find((m) => m.id === 'M1')
  assert.ok(old, '被引用的旧条应保留')
  assert.equal(old.supersededBy, 'M201')
  assert.ok(r.list.some((m) => m.id === 'M201'))
  assert.ok(!r.list.some((m) => m.id === 'M2'), '未被引用的最旧条目被挤掉')
})

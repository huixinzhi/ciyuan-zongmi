import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validateDag,
  taskWaves,
  readyTasks,
  blockedTasks,
  canStartTask,
  nextStateAfterRetry,
  retryTask,
  cancelTask,
  checkpoint,
  restoreCheckpoint,
} from '../lib/task-graph.mjs'

test('validateDag：合法 DAG 通过', () => {
  const tasks = [
    { id: 'T1', state: 'done' },
    { id: 'T2', state: 'todo', dependsOn: ['T1'] },
    { id: 'T3', state: 'doing', dependsOn: ['T1', 'T2'] },
  ]
  assert.deepEqual(validateDag(tasks), {
    ok: true, cycles: [], unknownDeps: [], selfDeps: [], duplicateIds: [],
  })
  assert.equal(validateDag([]).ok, true)
  assert.equal(validateDag(null).ok, true)
})

test('validateDag：互依赖环被识别并规范化去重', () => {
  const two = validateDag([
    { id: 'T1', state: 'todo', dependsOn: ['T2'] },
    { id: 'T2', state: 'todo', dependsOn: ['T1'] },
  ])
  assert.equal(two.ok, false)
  assert.deepEqual(two.cycles, [['T1', 'T2', 'T1']])

  const three = validateDag([
    { id: 'a', state: 'todo', dependsOn: ['c'] },
    { id: 'b', state: 'todo', dependsOn: ['a'] },
    { id: 'c', state: 'todo', dependsOn: ['b'] },
    { id: 'tail', state: 'todo', dependsOn: ['a'] },
  ])
  assert.equal(three.ok, false)
  assert.deepEqual(three.cycles, [['a', 'c', 'b', 'a']])
})

test('validateDag：自依赖与未知依赖单列，重复 id 被拒绝', () => {
  const res = validateDag([
    { id: 'T1', state: 'todo', dependsOn: ['T1', 'NOPE'] },
    { id: 'D1', state: 'todo' },
    { id: 'D1', state: 'doing' },
    { id: 'T2', state: 'done', dependsOn: ['T1', 'T1'] },
  ])
  assert.equal(res.ok, false)
  assert.deepEqual(res.selfDeps, [{ taskId: 'T1', depId: 'T1' }])
  assert.deepEqual(res.unknownDeps, [{ taskId: 'T1', depId: 'NOPE' }])
  assert.deepEqual(res.duplicateIds, ['D1'])
  assert.deepEqual(res.cycles, [])
})

test('taskWaves：按依赖分层给出并行波次', () => {
  const tasks = [
    { id: 'T1', state: 'todo' },
    { id: 'T2', state: 'todo', dependsOn: [] },
    { id: 'T3', state: 'todo', dependsOn: ['T1'] },
    { id: 'T4', state: 'blocked', dependsOn: ['T1', 'T2'] },
    { id: 'T5', state: 'done', dependsOn: ['T4'] },
  ]
  assert.deepEqual(taskWaves(tasks), {
    waves: [['T1', 'T2'], ['T3', 'T4'], ['T5']],
    unscheduled: [],
  })
  assert.deepEqual(taskWaves([]), { waves: [], unscheduled: [] })
})

test('taskWaves：未知依赖、环及环下游不进入波次', () => {
  const tasks = [
    { id: 'T1', state: 'todo' },
    { id: 'D', state: 'todo', dependsOn: ['T1'] },
    { id: 'X', state: 'todo', dependsOn: ['MISSING'] },
    { id: 'A', state: 'todo', dependsOn: ['B'] },
    { id: 'B', state: 'todo', dependsOn: ['A'] },
    { id: 'C', state: 'todo', dependsOn: ['A'] },
    { id: 'S', state: 'todo', dependsOn: ['S'] },
    { id: 'R', state: 'todo' },
    { id: 'R', state: 'done' },
    { id: 'W', state: 'todo', dependsOn: ['R'] },
  ]
  const res = taskWaves(tasks)
  assert.deepEqual(res.waves, [['T1'], ['D']])
  assert.deepEqual(res.unscheduled, ['X', 'A', 'B', 'C', 'S', 'R', 'W'])
})

test('readyTasks：未知依赖与未完成上游都不算 ready', () => {
  const tasks = [
    { id: 'T1', state: 'todo' },
    { id: 'T2', state: 'todo', dependsOn: ['T1'] },
    { id: 'T3', state: 'todo', dependsOn: ['GHOST'] },
    { id: 'T4', state: 'done' },
    { id: 'T5', state: 'doing' },
    { id: 'T6', state: 'blocked' },
    { id: 'T7', state: 'todo', cancelled: true },
    { id: 'T8', state: 'review' },
  ]
  assert.deepEqual(readyTasks(tasks).map((t) => t.id), ['T1'])
})

test('readyTasks：上游全部 done 后下游 ready', () => {
  const tasks = [
    { id: 'T1', state: 'done' },
    { id: 'T2', state: 'done' },
    { id: 'T3', state: 'todo', dependsOn: ['T1', 'T2'] },
    { id: 'T4', state: 'todo', dependsOn: ['T1', 'GHOST'] },
    { id: 'T5', state: 'todo', dependsOn: ['T2'] },
    { id: 'T6', state: 'blocked', dependsOn: ['T1'] },
  ]
  const ready = readyTasks(tasks)
  assert.deepEqual(ready.map((t) => t.id), ['T3', 'T5'])
  assert.deepEqual(ready[0].dependsOn, ['T1', 'T2'])
  // 返回的是副本，改它不影响入参
  ready[0].state = 'done'
  assert.equal(tasks[2].state, 'todo')
})

test('blockedTasks：映射未完成任务尚未满足的依赖', () => {
  const tasks = [
    { id: 'T1', state: 'todo' },
    { id: 'T2', state: 'doing', dependsOn: ['T1'] },
    { id: 'T3', state: 'todo', dependsOn: ['T1', 'GHOST', 'T1'] },
    { id: 'T4', state: 'done', dependsOn: ['T1'] },
    { id: 'T5', state: 'todo' },
    { id: 'T6', state: 'blocked', dependsOn: ['T1'] },
    { id: 'T7', state: 'todo', dependsOn: ['T4'] },
  ]
  assert.deepEqual(blockedTasks(tasks), {
    T2: ['T1'],
    T3: ['T1', 'GHOST'],
    T6: ['T1'],
  })
  assert.deepEqual(blockedTasks([{ id: 'A', state: 'todo' }]), {})
})

test('canStartTask：校验存在性、完成状态与依赖是否齐全', () => {
  const tasks = [
    { id: 'T1', state: 'todo' },
    { id: 'T2', state: 'todo', dependsOn: ['T1'] },
    { id: 'T3', state: 'todo', dependsOn: ['T1', 'GHOST'] },
    { id: 'T4', state: 'done' },
    { id: 'T5', state: 'todo', dependsOn: ['T4'] },
    { id: 'T6', state: 'blocked', cancelled: true, dependsOn: ['T4'] },
    { id: 'T7', state: 'todo', dependsOn: ['T1', 'T1'] },
    { id: 'T8', state: 'doing', dependsOn: ['T4'] },
  ]
  assert.deepEqual(canStartTask(tasks, 'T1'), { ok: true, waiting: [], reason: '' })
  assert.deepEqual(canStartTask(tasks, 'T5'), { ok: true, waiting: [], reason: '' })
  assert.deepEqual(canStartTask(tasks, 'T8'), { ok: true, waiting: [], reason: '' })

  const wait = canStartTask(tasks, 'T2')
  assert.equal(wait.ok, false)
  assert.deepEqual(wait.waiting, ['T1'])
  assert.match(wait.reason, /依赖未完成/)

  const ghost = canStartTask(tasks, 'T3')
  assert.equal(ghost.ok, false)
  assert.deepEqual(ghost.waiting, ['T1', 'GHOST'])

  const done = canStartTask(tasks, 'T4')
  assert.equal(done.ok, false)
  assert.match(done.reason, /已完成/)

  const cancelled = canStartTask(tasks, 'T6')
  assert.equal(cancelled.ok, false)
  assert.match(cancelled.reason, /取消/)

  const missing = canStartTask(tasks, 'NOPE')
  assert.equal(missing.ok, false)
  assert.deepEqual(missing.waiting, [])
  assert.match(missing.reason, /不存在/)

  const self = canStartTask([{ id: 'S', state: 'todo', dependsOn: ['S'] }], 'S')
  assert.equal(self.ok, false)
  assert.deepEqual(self.waiting, ['S'])
})

test('nextStateAfterRetry：阻塞/失败/已取消回 todo，其它保持', () => {
  assert.equal(nextStateAfterRetry({ state: 'blocked' }), 'todo')
  assert.equal(nextStateAfterRetry({ state: 'failed' }), 'todo')
  assert.equal(nextStateAfterRetry({ state: 'blocked', cancelled: true }), 'todo')
  assert.equal(nextStateAfterRetry({ state: 'cancelled' }), 'todo')
  assert.equal(nextStateAfterRetry({ state: 'todo' }), 'todo')
  assert.equal(nextStateAfterRetry({ state: 'doing' }), 'doing')
  assert.equal(nextStateAfterRetry({ state: 'review' }), 'review')
  assert.equal(nextStateAfterRetry({ state: 'done' }), 'done')
  assert.equal(nextStateAfterRetry({}), 'todo')
  assert.equal(nextStateAfterRetry(null), null)
})

test('retryTask：阻塞/已取消任务回到 todo 并清除 cancelled', () => {
  const tasks = [
    { id: 'T1', state: 'blocked', cancelled: true, note: '已取消：等上游', dependsOn: ['T9'] },
    { id: 'T2', state: 'blocked', note: '卡住' },
    { id: 'T3', state: 'done' },
    { id: 'T4', state: 'todo' },
    { id: 'T5', state: 'doing' },
    { id: 'T6', state: 'failed', cancelled: true },
  ]
  const snapshot = structuredClone(tasks)

  const r1 = retryTask(tasks, 'T1')
  assert.equal(r1.ok, true)
  assert.equal(r1.reason, '')
  assert.equal(r1.task.state, 'todo')
  assert.equal('cancelled' in r1.task, false)
  assert.equal(r1.task.note, '已取消：等上游')
  assert.equal(r1.task, r1.tasks[0])
  assert.equal(r1.task.id, 'T1')
  assert.equal(r1.task.dependsOn[0], 'T9')
  assert.equal(tasks[0].state, 'blocked')
  assert.equal(tasks[0].cancelled, true)

  const r2 = retryTask(tasks, 'T2')
  assert.equal(r2.ok, true)
  assert.equal(r2.task.state, 'todo')
  assert.equal(r2.task.note, '卡住')

  const r6 = retryTask(tasks, 'T6')
  assert.equal(r6.ok, true)
  assert.equal(r6.task.state, 'todo')
  assert.equal('cancelled' in r6.task, false)

  for (const id of ['T3', 'T4', 'T5', 'NOPE']) {
    const res = retryTask(tasks, id)
    assert.equal(res.ok, false)
    assert.equal(res.task, null)
    assert.ok(res.reason.length > 0)
    assert.deepEqual(res.tasks, snapshot)
  }
  assert.deepEqual(tasks, snapshot)
})

test('cancelTask：未完成任务置 blocked + cancelled 并加 note 前缀，已完成/已取消拒绝', () => {
  const tasks = [
    { id: 'T1', state: 'todo', note: '原备注' },
    { id: 'T2', state: 'doing' },
    { id: 'T3', state: 'done' },
    { id: 'T4', state: 'blocked', cancelled: true, note: '已取消：先前取消' },
    { id: 'T5', state: 'blocked', note: '外部阻塞' },
    { id: 'T6', state: 'review' },
  ]
  const snapshot = structuredClone(tasks)

  const r1 = cancelTask(tasks, 'T1')
  assert.equal(r1.ok, true)
  assert.equal(r1.reason, '')
  assert.equal(r1.task.state, 'blocked')
  assert.equal(r1.task.cancelled, true)
  assert.equal(r1.task.note, '已取消：原备注')
  assert.equal(r1.task, r1.tasks[0])
  assert.equal(tasks[0].state, 'todo')
  assert.equal(tasks[0].cancelled, undefined)
  assert.equal(tasks[0].note, '原备注')

  const r2 = cancelTask(tasks, 'T2')
  assert.equal(r2.ok, true)
  assert.equal(r2.task.state, 'blocked')
  assert.equal(r2.task.note, '已取消：')

  const r5 = cancelTask(tasks, 'T5')
  assert.equal(r5.ok, true)
  assert.equal(r5.task.note, '已取消：外部阻塞')

  const r6 = cancelTask(tasks, 'T6')
  assert.equal(r6.ok, true)
  assert.equal(r6.task.state, 'blocked')
  assert.equal(r6.task.cancelled, true)

  for (const id of ['T3', 'T4', 'NOPE']) {
    const res = cancelTask(tasks, id)
    assert.equal(res.ok, false)
    assert.equal(res.task, null)
    assert.match(res.reason, /不能取消|已取消|不存在/)
  }
  assert.deepEqual(tasks, snapshot)

  // 取消后不再 ready，但可 retry 恢复
  const after = cancelTask([{ id: 'A', state: 'todo' }], 'A').tasks
  assert.deepEqual(readyTasks(after), [])
  const retried = retryTask(after, 'A')
  assert.equal(retried.ok, true)
  assert.equal(retried.task.state, 'todo')
  assert.equal(retried.task.cancelled, undefined)
  assert.equal(retried.task.note, '已取消：')
})

test('checkpoint 与 restoreCheckpoint：往返一致、深拷贝、缺 dependsOn 补 []', () => {
  const tasks = [
    { id: 'T1', state: 'done', dependsOn: [], note: '完成' },
    { id: 'T2', state: 'todo', dependsOn: ['T1'], meta: { a: 1 } },
  ]
  const snapshot = structuredClone(tasks)
  const cp = checkpoint(tasks)
  assert.equal(cp.v, 1)
  assert.equal(typeof cp.at, 'string')
  assert.equal(Number.isNaN(Date.parse(cp.at)), false)
  assert.deepEqual(cp.tasks, tasks)

  // checkpoint 深拷贝：改 cp 不影响原入参
  cp.tasks[0].state = 'todo'
  cp.tasks[1].dependsOn.push('T9')
  assert.deepEqual(tasks, snapshot)

  const fresh = checkpoint(tasks)
  const restored = restoreCheckpoint(fresh)
  assert.equal(restored.ok, true)
  assert.equal(restored.reason, '')
  assert.deepEqual(restored.tasks, tasks)
  assert.notEqual(restored.tasks, tasks)
  assert.notEqual(restored.tasks[1], tasks[1])
  assert.notEqual(restored.tasks[1].dependsOn, tasks[1].dependsOn)

  // restore 深拷贝：改恢复结果不影响检查点
  restored.tasks[1].meta.a = 2
  assert.equal(fresh.tasks[1].meta.a, 1)

  // 缺 dependsOn 补 []
  const patched = restoreCheckpoint({ v: 1, at: new Date().toISOString(), tasks: [{ id: 'A', state: 'todo' }] })
  assert.equal(patched.ok, true)
  assert.deepEqual(patched.tasks, [{ id: 'A', state: 'todo', dependsOn: [] }])
  // 直接改原 cp 也不会被恢复结果共享
  assert.deepEqual(restoreCheckpoint(fresh).tasks, tasks)
})

test('restoreCheckpoint：坏结构一律拒绝', () => {
  const bad = [
    null,
    undefined,
    [],
    'x',
    { v: 2, at: '', tasks: [] },
    { tasks: [] },
    { v: 1, at: '', tasks: 'nope' },
    { v: 1, at: '', tasks: [null] },
    { v: 1, at: '', tasks: [[]] },
    { v: 1, at: '', tasks: [{ state: 'todo' }] },
    { v: 1, at: '', tasks: [{ id: '', state: 'todo' }] },
    { v: 1, at: '', tasks: [{ id: 'T1', state: 1 }] },
    { v: 1, at: '', tasks: [{ id: 'T1', state: 'todo', dependsOn: 'T0' }] },
    { v: 1, at: '', tasks: [{ id: 'T1', state: 'todo', dependsOn: [1] }] },
  ]
  for (const cp of bad) {
    const res = restoreCheckpoint(cp)
    assert.equal(res.ok, false)
    assert.deepEqual(res.tasks, [])
    assert.match(res.reason, /.+/)
  }
})

test('不可变：所有函数不修改入参（冻结输入也可正常运行）', () => {
  const raw = [
    { id: 'T1', state: 'todo', dependsOn: [], note: 'a' },
    { id: 'T2', state: 'blocked', cancelled: true, dependsOn: ['T1'] },
    { id: 'T3', state: 'done', dependsOn: ['T1'] },
  ]
  for (const t of raw) {
    Object.freeze(t.dependsOn)
    Object.freeze(t)
  }
  Object.freeze(raw)
  const snapshot = JSON.parse(JSON.stringify(raw))

  assert.equal(validateDag(raw).ok, true)
  assert.deepEqual(taskWaves(raw).waves, [['T1'], ['T2', 'T3']])
  assert.deepEqual(readyTasks(raw).map((t) => t.id), ['T1'])
  assert.deepEqual(blockedTasks(raw), { T2: ['T1'] })
  assert.equal(canStartTask(raw, 'T2').ok, false)
  assert.equal(nextStateAfterRetry(raw[1]), 'todo')

  const retried = retryTask(raw, 'T2')
  assert.equal(retried.ok, true)
  assert.equal(retried.task.state, 'todo')
  assert.equal('cancelled' in retried.task, false)

  const cancelled = cancelTask(raw, 'T1')
  assert.equal(cancelled.ok, true)
  assert.equal(cancelled.task.cancelled, true)

  const cp = checkpoint(raw)
  assert.equal(cp.tasks.length, 3)
  const restored = restoreCheckpoint(cp)
  assert.equal(restored.ok, true)

  assert.deepEqual(raw, snapshot)
  assert.equal(raw[1].state, 'blocked')
  assert.equal(raw[1].cancelled, true)
  assert.equal(raw[0].state, 'todo')
  assert.equal(raw[0].note, 'a')
})

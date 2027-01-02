import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { canTaskTransition, taskTemplateFor, unmetDependencies } from '../lib/task-flow.mjs'
import { makeEvidence } from './evidence-helper.mjs'

function boot(sid, state = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-task-flow-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, ...state }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { ...h, storage }
}

test('S4：状态机允许正常流转、禁止从已完成退回', () => {
  assert.equal(canTaskTransition('todo', 'doing'), true)
  assert.equal(canTaskTransition('todo', 'done'), true)
  assert.equal(canTaskTransition('doing', 'review'), true)
  assert.equal(canTaskTransition('review', 'doing'), true)
  assert.equal(canTaskTransition('done', 'todo'), false)
  assert.equal(canTaskTransition('done', 'doing'), false)
  assert.equal(canTaskTransition('todo', 'weird'), false)
})

test('S4：阶段模板两档（简单 4 步 / 复杂 9 步）', () => {
  assert.deepEqual(taskTemplateFor('bug-fix').map((x) => x.phase), ['理解', '执行', '验证', '交付'])
  assert.deepEqual(taskTemplateFor('multi-phase').map((x) => x.phase), ['理解', '调查', '规划', '设计', '执行', '验证', '复核', '交付', '复盘'])
  assert.equal(unmetDependencies({ dependsOn: ['T1', 'T2'] }, [{ id: 'T1', state: 'done' }, { id: 'T2', state: 'todo' }]).length, 1)
})

test('S4：任务可带阶段/依赖/验收标准，非法状态转移被拒', async () => {
  const h = boot('tf-1')
  const add1 = await h.callTool('zongmi_task', { action: 'add', title: '理解需求', phase: '理解', acceptance: '列出 3 条验收点' }, 'tf-1')
  const id1 = /T\d+/.exec(add1)[0]
  const add2 = await h.callTool('zongmi_task', { action: 'add', title: '写实现', phase: '执行', dependsOn: [id1] }, 'tf-1')
  const id2 = /T\d+/.exec(add2)[0]
  // 依赖未完成，不能开始
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'update', id: id2, state: 'doing' }, 'tf-1'), /依赖未完成/)
  // 跳过 doing 直接置 done 的异常状态仍会被结项检查出依赖缺口
  await h.callTool('zongmi_task', { action: 'update', id: id2, state: 'done', evidence: makeEvidence() }, 'tf-1')
  const close = await h.callTool('zongmi_close', {}, 'tf-1')
  assert.match(close, /依赖未完成/)
  await h.callTool('zongmi_task', { action: 'review', id: id1, verdict: 'accept', evidence: makeEvidence() }, 'tf-1')
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'update', id: id1, state: 'todo' }, 'tf-1'))
})

test('S4：brief 输出阶段模板并按路由给任务阶段', async () => {
  const h = boot('tf-2')
  const out = await h.callTool('zongmi_brief', { goal: '分阶段迁移这个系统，先理解再执行' }, 'tf-2')
  assert.match(out, /阶段模板：理解 → 调查 → 规划/)
  const st = h.storage.raw()['s_tf-2__state']
  assert.ok(st.tasks.length >= 1)
  assert.equal(st.tasks[0].phase, '理解')
})

test('S4：已完成任务不能被 review 打回', async () => {
  const h = boot('tf-3')
  const add = await h.callTool('zongmi_task', { action: 'add', title: '完成任务' }, 'tf-3')
  const id = /T\d+/.exec(add)[0]
  await h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() }, 'tf-3')
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'review', id, verdict: 'reject' }, 'tf-3'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addStep, startStep, doneStep, requestVerify, verifyStep, failStep, retryStep, removeStep,
  renderSteps, stepProgress, normalizeSteps, validateSteps, checkpointSteps, restoreSteps, sortSteps, findStep, completeStepFromTask,
} from '../lib/steps.mjs'

test('树形步骤：顶层与子步骤编号 1 / 1.1 / 1.2 动态扩展', () => {
  let steps = []
  let r = addStep(steps, { title: '理解任务' })
  steps = r.steps
  assert.equal(r.step.id, '1')
  r = addStep(steps, { title: '执行任务' }); steps = r.steps
  assert.equal(r.step.id, '2')
  r = addStep(steps, { title: '分析需求', parent: '1' }); steps = r.steps
  assert.equal(r.step.id, '1.1')
  r = addStep(steps, { title: '检查现有资源', parent: '1' }); steps = r.steps
  assert.equal(r.step.id, '1.2')
  r = addStep(steps, { title: '拆细节', parent: '1.1' }); steps = r.steps
  assert.equal(r.step.id, '1.1.1')
  assert.equal(validateSteps(steps).length, 0)
  const ids = sortSteps(steps).map((s) => s.id)
  assert.deepEqual(ids, ['1', '1.1', '1.1.1', '1.2', '2'])
})

test('父步骤不存在与空标题被拒绝', () => {
  assert.throws(() => addStep([], { title: 'x', parent: '9' }), /父步骤 9 不存在/)
  assert.throws(() => addStep([], { title: '' }), /title 必填/)
})

test('开始子步骤会自动开始父步骤；重复执行被拒绝', () => {
  let steps = addStep([], { title: '第一步' }).steps
  steps = addStep(steps, { title: '子步骤', parent: '1' }).steps
  const r = startStep(steps, '1.1'); steps = r.steps
  assert.equal(findStep(steps, '1.1').status, 'doing')
  assert.equal(findStep(steps, '1').status, 'doing')
  assert.throws(() => startStep(steps, '1.1'), /已在执行中/)
  const done = doneStep(steps, '1.1'); steps = done.steps
  assert.equal(findStep(steps, '1.1').status, 'done')
  assert.throws(() => startStep(steps, '1.1'), /已完成/)
  assert.throws(() => doneStep(steps, '1.1'), /已完成（不重复交付）/)
})

test('子步骤未完成时父步骤不能完成或送验', () => {
  let steps = addStep([], { title: '第一步' }).steps
  steps = addStep(steps, { title: '子步骤', parent: '1' }).steps
  steps = startStep(steps, '1').steps
  assert.throws(() => doneStep(steps, '1'), /子步骤未完成/)
  assert.throws(() => requestVerify(steps, '1'), /子步骤未完成/)
})

test('验收流程：送验 → 通过需证据；不通过可打回重试', () => {
  let steps = addStep([], { title: '验收测试' }).steps
  steps = startStep(steps, '1').steps
  assert.throws(() => verifyStep(steps, '1'), /先把执行中的步骤送验/)
  steps = requestVerify(steps, '1').steps
  assert.equal(findStep(steps, '1').status, 'verify')
  assert.throws(() => verifyStep(steps, '1', { pass: true }), /必须有证据/)
  steps = verifyStep(steps, '1', { pass: false, note: '缺少测试输出' }).steps
  assert.equal(findStep(steps, '1').status, 'failed')
  const retried = retryStep(steps, '1'); steps = retried.steps
  assert.equal(findStep(steps, '1').status, 'doing')
  assert.equal(findStep(steps, '1').attempt, 2)
  steps = requestVerify(steps, '1').steps
  steps = verifyStep(steps, '1', { pass: true, evidence: 'node --test 通过' }).steps
  assert.equal(findStep(steps, '1').status, 'done')
  assert.equal(findStep(steps, '1').evidence, 'node --test 通过')
})

test('失败与重试', () => {
  let steps = addStep([], { title: '执行任务' }).steps
  steps = startStep(steps, '1').steps
  const f = failStep(steps, '1', { note: '超时' }); steps = f.steps
  assert.equal(findStep(steps, '1').status, 'failed')
  assert.equal(findStep(steps, '1').note, '超时')
  assert.throws(() => retryStep(steps, '2'), /步骤 2 不存在/)
  assert.throws(() => retryStep(addStep([], { title: 'a' }).steps, '1'), /只有失败才能重试/)
})

test('进度与渲染包含层级和状态', () => {
  let steps = addStep([], { title: '理解任务' }).steps
  steps = addStep(steps, { title: '分析需求', parent: '1' }).steps
  steps = startStep(steps, '1.1').steps
  steps = requestVerify(steps, '1.1').steps
  steps = verifyStep(steps, '1.1', { pass: true, evidence: '证据' }).steps
  const p = stepProgress(steps)
  assert.equal(p.total, 2)
  assert.equal(p.done, 1)
  assert.equal(p.doing, 1)
  const text = renderSteps(steps)
  assert.match(text, /\[1\] 理解任务（执行中）/)
  assert.match(text, /\[1\.1\] 分析需求（已完成）/)
  assert.match(text, /进度：1\/2 完成/)
})

test('删除保护：有子步骤或已完成不可删', () => {
  let steps = addStep([], { title: '父' }).steps
  steps = addStep(steps, { title: '子', parent: '1' }).steps
  assert.throws(() => removeStep(steps, '1'), /还有子步骤/)
  steps = startStep(steps, '1.1').steps
  steps = doneStep(steps, '1.1').steps
  assert.throws(() => removeStep(steps, '1.1'), /已完成/)
  let other = addStep(steps, { title: '可删叶子' }).steps
  other = removeStep(other, '2').steps
  assert.equal(findStep(other, '2'), null)
  assert.equal(findStep(other, '1').status, 'doing')
})

test('normalize / validate / checkpoint 恢复', () => {
  const raw = [
    { id: '1', parent: '', title: '一', status: 'todo' },
    { id: '1.1', parent: '1', title: '二', status: 'bogus' },
    { id: 'bad', title: '坏' },
    { id: '1', title: '重复' },
  ]
  const steps = normalizeSteps(raw)
  assert.equal(steps.length, 2)
  assert.equal(steps[0].status, 'todo')
  assert.equal(steps[1].status, 'todo')
  const cp = checkpointSteps(steps)
  const restored = restoreSteps(cp)
  assert.deepEqual(restored.map((s) => s.id), ['1', '1.1'])
  assert.equal(validateSteps(restored).length, 0)
})

test('任务验收联动步骤：自动开始、送验、凭证据通过；父步骤等子步骤完成', () => {
  let steps = addStep([], { title: '第一步' }).steps
  steps = addStep(steps, { title: '子任务', parent: '1' }).steps
  const blocked = completeStepFromTask(steps, '1', { evidence: 'x' })
  assert.equal(blocked.ok, false)
  assert.match(blocked.reason, /子步骤未完成/)
  const r = completeStepFromTask(steps, '1.1', { evidence: 'node --test 通过' })
  assert.equal(r.ok, true)
  assert.equal(findStep(r.steps, '1.1').status, 'done')
  assert.equal(findStep(r.steps, '1').status, 'doing')
  const parent = completeStepFromTask(r.steps, '1', { evidence: 'x' })
  assert.equal(parent.ok, true)
  assert.equal(findStep(parent.steps, '1').status, 'done')
  const missing = completeStepFromTask(r.steps, '9')
  assert.equal(missing.ok, false)
  assert.match(missing.reason, /不存在/)
})

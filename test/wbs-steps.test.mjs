// WBS 12 一级步骤：契约测试（先红后实现）。对应 docs/wbs-12-steps/DESIGN.md。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WBS_STEPS, WBS_TOP_COUNT, addStep, startStep, doneStep, requestVerify, verifyStep,
  normalizeSteps, validateSteps, ensureWbsSteps, wbsProgress, subtreeProgress,
  stepProgress, checkpointSteps, restoreSteps, renderSteps, findStep, completeStepFromTask,
} from '../lib/steps.mjs'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

const NAMES = ['理解需求', '调研现状', '方案设计', '任务拆解', '执行实施', '自测验证', '独立复核', '修复整改', '集成验证', '文档交付', '用户验收', '复盘归档']

test('WBS：12 个一级步骤固定（编号/名称/顺序）', () => {
  assert.equal(WBS_TOP_COUNT, 12)
  assert.equal(WBS_STEPS.length, 12)
  assert.deepEqual(WBS_STEPS.map((s) => String(s.id)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
  assert.deepEqual(WBS_STEPS.map((s) => s.title), NAMES)
})

test('WBS：第 13 个一级步骤被拒绝（无 parent 自动归父为子步骤 + validate 报编号越界）', () => {
  let steps = []
  for (let i = 1; i <= 12; i++) steps = addStep(steps, { title: '一级' + i }).steps
  assert.equal(steps.length, 12)
  const r = addStep(steps, { title: '第十三个' })
  assert.equal(r.steps.filter((s) => s.id.split('.').length === 1).length, 12, '不能产生第 13 个一级')
  assert.equal(r.step.parent, '5', '无 parent 且 12 已满 → 自动归到所属一级（默认 5 执行实施）')
  assert.ok(!r.steps.some((s) => s.id === '13'))
  const bad = [...steps, { id: '13', parent: '', title: '十三', status: 'todo' }]
  assert.ok(validateSteps(bad).some((e) => /13|1\.\.12/.test(e)), JSON.stringify(validateSteps(bad)))
})

test('WBS：二级/三级自动编号（1.1、1.2、1.1.1），四级被拒', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = addStep(steps, { title: '二级一', parent: '1' }).steps
  steps = addStep(steps, { title: '二级二', parent: '1' }).steps
  steps = addStep(steps, { title: '三级一', parent: '1.1' }).steps
  assert.equal(findStep(steps, '1').title, '一级')
  assert.equal(findStep(steps, '1.1').title, '二级一')
  assert.equal(findStep(steps, '1.2').title, '二级二')
  assert.equal(findStep(steps, '1.1.1').title, '三级一')
  assert.throws(() => addStep(steps, { title: '四级', parent: '1.1.1' }), /三级|层级/)
})

test('WBS：不拆分的一级作为工作包，可直接执行并验收（需证据）', () => {
  let steps = addStep([], { title: '理解需求' }).steps
  steps = startStep(steps, '1').steps
  steps = requestVerify(steps, '1').steps
  steps = verifyStep(steps, '1', { pass: true, evidence: '命令输出：ok' }).steps
  assert.equal(findStep(steps, '1').status, 'done')
  assert.equal(findStep(steps, '1').verified, true)
  const text = renderSteps(steps)
  assert.match(text, /不拆分，作为工作包/)
  assert.match(text, /一级进度：1\/12 完成/)
})

test('WBS：一级进度分母固定 12，只统计一级（子任务 done 不增加）', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = addStep(steps, { title: '子一', parent: '1' }).steps
  steps = startStep(steps, '1.1').steps
  steps = requestVerify(steps, '1.1').steps
  steps = verifyStep(steps, '1.1', { pass: true, evidence: 'e' }).steps
  let p = wbsProgress(steps)
  assert.equal(p.total, 12)
  assert.equal(p.done, 0)
  assert.equal(stepProgress(steps).total, 2)
  // 一级直接 done（未经 verify）不算“验收完成”
  let doneOnly = startStep(steps, '1').steps
  doneOnly = doneStep(doneOnly, '1').steps
  assert.equal(wbsProgress(doneOnly).done, 0)
  // 一级走完 验收（证据）才计入
  steps = startStep(steps, '1').steps
  steps = requestVerify(steps, '1').steps
  steps = verifyStep(steps, '1', { pass: true, evidence: 'e' }).steps
  p = wbsProgress(steps)
  assert.equal(p.total, 12)
  assert.equal(p.done, 1)
  assert.equal(p.percent, 8)
})

test('WBS：子树进度只统计该父步骤下的子任务', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = addStep(steps, { title: '子一', parent: '1' }).steps
  steps = addStep(steps, { title: '子二', parent: '1' }).steps
  steps = startStep(steps, '1.1').steps
  steps = doneStep(steps, '1.1').steps
  const sp = subtreeProgress(steps, '1')
  assert.equal(sp.total, 2)
  assert.equal(sp.done, 1)
  assert.equal(sp.percent, 50)
  const empty = subtreeProgress(steps, '2')
  assert.equal(empty.total, 0)
  assert.equal(empty.percent, 0)
})

test('WBS：父步骤有未完成子任务时拒绝完成/送验（逐层不得跳级）', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = addStep(steps, { title: '二级', parent: '1' }).steps
  steps = addStep(steps, { title: '三级', parent: '1.1' }).steps
  steps = startStep(steps, '1').steps
  steps = startStep(steps, '1.1').steps
  assert.throws(() => doneStep(steps, '1.1'), /子步骤未完成/)
  assert.throws(() => doneStep(steps, '1'), /子步骤未完成/)
  steps = startStep(steps, '1.1.1').steps
  assert.throws(() => requestVerify(steps, '1.1'), /子步骤未完成/)
  assert.throws(() => requestVerify(steps, '1'), /子步骤未完成/)
  steps = doneStep(steps, '1.1.1').steps
  steps = requestVerify(steps, '1.1').steps
  steps = verifyStep(steps, '1.1', { pass: true, evidence: '三级通过' }).steps
  steps = requestVerify(steps, '1').steps
  steps = verifyStep(steps, '1', { pass: true, evidence: '一二三级都通过' }).steps
  assert.equal(findStep(steps, '1').status, 'done')
  assert.equal(findStep(steps, '1.1').status, 'done')
  assert.equal(findStep(steps, '1.1.1').status, 'done')
})

test('WBS：验收通过缺证据被拒（工作包与分解型同规则）', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = startStep(steps, '1').steps
  steps = requestVerify(steps, '1').steps
  assert.throws(() => verifyStep(steps, '1', { pass: true }), /必须有证据/)
  assert.equal(findStep(steps, '1').status, 'verify')
})

test('WBS：新字段经 normalize/checkpoint/restore 不丢', () => {
  let steps = addStep([], { title: '一级', description: '具体工作内容', deliverable: '预期交付物', acceptance: '验收标准', dependsOn: ['1', '2'], decomposition: 'split' }).steps
  const cp = checkpointSteps(steps)
  const restored = restoreSteps(JSON.parse(JSON.stringify(cp)))
  const s = findStep(restored, '1')
  assert.equal(s.description, '具体工作内容')
  assert.equal(s.deliverable, '预期交付物')
  assert.equal(s.acceptance, '验收标准')
  assert.deepEqual(s.dependsOn, ['1', '2'])
  assert.equal(s.decomposition, 'split')
})

test('WBS：旧数据兼容（无新字段、只有 1/1.1）', () => {
  const raw = [
    { id: '1', title: '旧一级', status: 'todo' },
    { id: '1.1', parent: '1', title: '旧子', status: 'done' },
  ]
  const steps = normalizeSteps(raw)
  assert.equal(steps.length, 2)
  assert.equal(findStep(steps, '1').description, '')
  assert.deepEqual(findStep(steps, '1').dependsOn, [])
  assert.equal(findStep(steps, '1').decomposition, '')
  const full = ensureWbsSteps(steps)
  assert.equal(full.filter((s) => String(s.id).split('.').length === 1).length, 12)
  assert.equal(findStep(full, '1').title, '旧一级')
  assert.equal(findStep(full, '2').title, NAMES[1])
  assert.equal(wbsProgress(full).total, 12)
})

test('WBS：zongmi_steps 工具集成（add 新参数、update、list 12 一级与工作包标记、落盘）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-wbs-'))
  process.env.DSH_HOME = dir
  const sid = 'wbs-1'
  const storage = makeStorage(join(dir, 'store.json'))
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, steps: [] }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const list0 = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(list0, /一级进度：0\/12 完成/)
  assert.match(list0, /\[1\] 理解需求/)
  assert.match(list0, /\[12\] 复盘归档/)
  assert.match(list0, /不拆分，作为工作包/)
  await h.callTool('zongmi_steps', { action: 'add', title: '二级任务', parent: '1', description: '说明', deliverable: '交付物', acceptance: '验收', decomposition: 'split' }, sid)
  await h.callTool('zongmi_steps', { action: 'add', title: '调研现状', parent: '2', description: '盘点', deliverable: '清单', acceptance: '审查', dependsOn: ['1'], decomposition: 'work-package' }, sid)
  await h.callTool('zongmi_steps', { action: 'update', id: '2.1', acceptance: '更新后的验收' }, sid)
  const st = storage.raw()[`s_${sid}__state`]
  const s1 = st.steps.find((s) => s.id === '2.1')
  assert.equal(s1.title, '调研现状')
  assert.equal(s1.description, '盘点')
  assert.equal(s1.deliverable, '清单')
  assert.equal(s1.acceptance, '更新后的验收')
  assert.deepEqual(s1.dependsOn, ['1'])
  assert.equal(s1.decomposition, 'work-package')
  const s11 = st.steps.find((s) => s.id === '1.1')
  assert.equal(s11.description, '说明')
  assert.equal(s11.decomposition, 'split')
  const list = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(list, /一级进度：0\/12 完成/)
  assert.match(list, /\[1\.1\] 二级任务/)
})

test('WBS：单轮 12 步（AI 执行步数）不受 WBS 12 一级影响', () => {
  const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  assert.match(idx, /const TURN_STEP_CAP\s*=\s*12\b/)
  assert.match(idx, /const SUBSTEP_CAP\s*=\s*5\b/)
  assert.equal(WBS_TOP_COUNT, 12)
  assert.equal(wbsProgress([]).total, 12)
})

test('WBS：旧 done 动作结束后仍可补送验（一级进度可达 12/12）', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = startStep(steps, '1').steps
  steps = doneStep(steps, '1').steps
  assert.equal(findStep(steps, '1').verified, false)
  assert.equal(wbsProgress(steps).done, 0)
  steps = requestVerify(steps, '1').steps
  assert.equal(findStep(steps, '1').status, 'verify')
  steps = verifyStep(steps, '1', { pass: true, evidence: '补验证据' }).steps
  assert.equal(findStep(steps, '1').verified, true)
  assert.equal(wbsProgress(steps).done, 1)
  assert.throws(() => requestVerify(steps, '1'), /已验收通过/)
})

test('WBS：任务验收联动可对 done 但未验收的步骤补验', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = startStep(steps, '1').steps
  steps = doneStep(steps, '1').steps
  const r = completeStepFromTask(steps, '1', { evidence: '任务验收通过' })
  assert.equal(r.ok, true)
  assert.equal(findStep(r.steps, '1').verified, true)
  assert.equal(wbsProgress(r.steps).done, 1)
})

test('WBS：总节点上限 80 边界（80 可，81 被拒）', () => {
  let steps = []
  for (let i = 1; i <= 12; i++) steps = addStep(steps, { title: '一级' + i }).steps
  for (let i = 1; i <= 68; i++) steps = addStep(steps, { title: '子' + i, parent: '1' }).steps
  assert.equal(steps.length, 80)
  assert.equal(validateSteps(steps).length, 0)
  assert.throws(() => addStep(steps, { title: '再一个', parent: '2' }), /上限 80/)
  const over = [...steps.map((x) => ({ ...x })), { id: '2.1', parent: '2', title: '多', status: 'todo' }]
  assert.ok(validateSteps(over).some((e) => /上限 80/.test(e)))
})

test('WBS：verified 经 checkpoint/restore 不丢', () => {
  let steps = addStep([], { title: '一级' }).steps
  steps = startStep(steps, '1').steps
  steps = doneStep(steps, '1').steps
  const cp = checkpointSteps(steps)
  assert.equal(findStep(restoreSteps(JSON.parse(JSON.stringify(cp))), '1').verified, false)
  steps = requestVerify(steps, '1').steps
  steps = verifyStep(steps, '1', { pass: true, evidence: 'e' }).steps
  const cp2 = checkpointSteps(steps)
  assert.equal(findStep(restoreSteps(JSON.parse(JSON.stringify(cp2))), '1').verified, true)
})

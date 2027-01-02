// WBS 端到端：真实层级结构、12 个一级固定、子步骤挂父、结构校验/修复、进度、保存恢复。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WBS_STEPS, addStep, startStep, doneStep, requestVerify, verifyStep,
  validateSteps, ensureWbsStructure, wbsPanelItems, wbsProgress, subtreeProgress,
  checkpointSteps, restoreSteps, findStep,
} from '../lib/steps.mjs'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

const NAMES = ['理解需求', '调研现状', '方案设计', '任务拆解', '执行实施', '自测验证', '独立复核', '修复整改', '集成验证', '文档交付', '用户验收', '复盘归档']

function buildProject() {
  let steps = []
  for (const w of WBS_STEPS) steps = addStep(steps, { title: w.title }).steps
  // 每个一级放不同数量的子步骤（i % 4 个）；1 号再加一个三级
  for (let i = 1; i <= 12; i++) {
    const n = i % 4
    for (let j = 1; j <= n; j++) steps = addStep(steps, { title: `第${i}步子任务${j}`, parent: String(i) }).steps
  }
  steps = addStep(steps, { title: '三级细化', parent: '1.1' }).steps
  return steps
}

test('WBS 端到端：12 一级齐全、子步骤真实 parentId、编号合层级', () => {
  const steps = buildProject()
  const tops = steps.filter((s) => s.id.split('.').length === 1)
  assert.equal(tops.length, 12)
  assert.deepEqual(tops.map((s) => s.id), WBS_STEPS.map((s) => s.id))
  assert.deepEqual(tops.map((s) => s.title), NAMES)
  const kids = steps.filter((s) => s.id.split('.').length > 1)
  assert.ok(kids.length > 0)
  for (const s of kids) {
    assert.ok(s.parent, `子步骤 ${s.id} 必须有 parentId`)
    assert.equal(s.parent, s.id.split('.').slice(0, -1).join('.'))
    let cur = s
    while (cur && cur.parent) cur = findStep(steps, cur.parent)
    assert.ok(cur && cur.id.split('.').length === 1, `${s.id} 应归属于 1..12 的一级`)
  }
  assert.deepEqual(validateSteps(steps), [])
  const items = wbsPanelItems(steps)
  assert.equal(items.length, 12)
  assert.deepEqual(items[0].children.map((c) => c.id), ['1.1', '1.1.1'])
  assert.equal(items[3].workPackage, true, '4 号无子步骤 → 工作包')
})

test('WBS 端到端：保存/恢复后父子结构不变', () => {
  const steps = buildProject()
  const cp = checkpointSteps(steps)
  const restored = restoreSteps(JSON.parse(JSON.stringify(cp)))
  assert.deepEqual(restored.map((s) => [s.id, s.parent]), steps.map((s) => [s.id, s.parent]))
  assert.deepEqual(validateSteps(restored), [])
  const again = ensureWbsStructure(restored)
  assert.deepEqual(again.repairs, [])
  assert.deepEqual(again.steps.map((s) => [s.id, s.parent]), steps.map((s) => [s.id, s.parent]))
})

test('WBS 端到端：进度只统计 12 一级，子步骤完成更新子树进度', () => {
  let steps = buildProject()
  steps = startStep(steps, '1.1.1').steps
  steps = doneStep(steps, '1.1.1').steps
  assert.equal(subtreeProgress(steps, '1').done, 1)
  const p0 = wbsProgress(steps)
  assert.equal(p0.total, 12)
  assert.equal(p0.done, 0, '子步骤完成不计入一级进度')
  steps = startStep(steps, '4').steps
  steps = requestVerify(steps, '4').steps
  steps = verifyStep(steps, '4', { pass: true, evidence: '工作包完成' }).steps
  const p1 = wbsProgress(steps)
  assert.equal(p1.done, 1)
  assert.equal(p1.percent, 8)
})

test('WBS 端到端：新增子步骤不产生第 13 个一级（无 parent 自动挂到所属一级）', () => {
  const steps = buildProject()
  const r = addStep(steps, { title: '自测验证的补充检查', parent: '' })
  assert.equal(r.step.parent, '6')
  assert.match(r.step.id, /^6\.\d+$/)
  assert.equal(r.steps.filter((s) => s.id.split('.').length === 1).length, 12)
  assert.deepEqual(validateSteps(r.steps), [])
})

test('WBS 强制校验：孤儿/重复编号/越界一级/父不存在/循环 均明确报错', () => {
  assert.ok(validateSteps([{ id: '1', parent: '', title: '理解需求', status: 'todo' }, { id: '1.1', parent: '', title: '孤儿', status: 'todo' }]).some((e) => /孤儿/.test(e)))
  assert.ok(validateSteps([{ id: '1', parent: '', title: '理解需求', status: 'todo' }, { id: '1', parent: '', title: '重复', status: 'todo' }]).some((e) => /重复/.test(e)))
  assert.ok(validateSteps([{ id: '13', parent: '', title: '越界', status: 'todo' }]).some((e) => /1\.\.12|13/.test(e)))
  assert.ok(validateSteps([{ id: '1', parent: '', title: '理解需求', status: 'todo' }, { id: '1.1', parent: '1.2', title: '错父', status: 'todo' }]).some((e) => /前缀|父步骤不存在/.test(e)))
  const loop = [{ id: '1', parent: '', title: '理解需求', status: 'todo' }, { id: '1.1', parent: '1.1.1', title: '环A', status: 'todo' }, { id: '1.1.1', parent: '1.1', title: '环B', status: 'todo' }]
  assert.ok(validateSteps(loop).some((e) => /循环|前缀/.test(e)))
})

test('WBS 强制校验：ensureWbsStructure 修复孤儿/缺父/重复并返回报告', () => {
  const dirty = [
    { id: '1', parent: '', title: '理解需求', status: 'todo' },
    { id: '1.1', parent: '', title: '孤儿', status: 'todo' },
    { id: '2.1', parent: '2', title: '缺父的子', status: 'todo' },
    { id: '1', parent: '', title: '重复', status: 'todo' },
  ]
  const r = ensureWbsStructure(dirty)
  assert.equal(r.steps.filter((s) => s.id.split('.').length === 1).length, 12)
  assert.equal(findStep(r.steps, '1.1').parent, '1')
  assert.equal(findStep(r.steps, '2.1').parent, '2')
  assert.equal(findStep(r.steps, '2').title, '调研现状')
  assert.ok(r.repairs.some((x) => /重复编号/.test(x)))
  assert.ok(r.repairs.some((x) => /修正 parent/.test(x)))
  assert.deepEqual(validateSteps(r.steps), [])
})

test('WBS 端到端：zongmi_steps 落盘 → 结构校验通过、12 一级与父子关系保持', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-wbs-e2e-'))
  process.env.DSH_HOME = dir
  const sid = 'e2e-1'
  const storage = makeStorage(join(dir, 'store.json'))
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, steps: [] }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const out = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(out, /一级进度：0\/12/)
  for (let i = 1; i <= 12; i++) {
    const n = i % 4
    for (let j = 1; j <= n; j++) await h.callTool('zongmi_steps', { action: 'add', title: `第${i}步子任务${j}`, parent: String(i) }, sid)
  }
  await h.callTool('zongmi_steps', { action: 'add', title: '三级细化', parent: '1.1' }, sid)
  const st = storage.raw()[`s_${sid}__state`]
  const saved = JSON.parse(JSON.stringify(st.steps))
  assert.equal(saved.filter((s) => s.id.split('.').length === 1).length, 12)
  assert.deepEqual(validateSteps(saved), [])
  const kids = saved.filter((s) => s.id.includes('.'))
  assert.ok(kids.length > 0 && kids.every((s) => s.parent === s.id.split('.').slice(0, -1).join('.')))
  const restored = restoreSteps(saved)
  assert.deepEqual(validateSteps(restored), [])
  await h.callTool('zongmi_steps', { action: 'start', id: '1.1.1' }, sid)
  await h.callTool('zongmi_steps', { action: 'done', id: '1.1.1' }, sid)
  const st2 = storage.raw()[`s_${sid}__state`]
  assert.equal(subtreeProgress(st2.steps, '1').done, 1)
})

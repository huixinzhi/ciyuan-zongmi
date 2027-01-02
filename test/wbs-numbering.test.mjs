// 编号体系重构：一级永远 12 个（1..12）；旧 13+ 顶级迁移为层级编号；任务/状态/证据不丢；面板可展开子步骤。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  WBS_STEPS, WBS_TOP_COUNT, addStep, validateSteps, findStep, wbsParentFor,
  migrateLegacySteps, wbsPanelItems,
} from '../lib/steps.mjs'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

test('编号重构：旧 13/14/15 顶级步骤迁移为 1..12 下层级编号（数据不丢）', () => {
  const raw = []
  for (let i = 1; i <= 12; i++) raw.push({ id: String(i), title: '一级' + i, status: i === 1 ? 'done' : 'todo', evidence: i === 1 ? '证据A' : '' })
  raw.push({ id: '13', title: '调研现状补充', status: 'doing', note: 'n13', attempt: 2 })
  raw.push({ id: '13.1', parent: '13', title: '子任务甲', status: 'done', evidence: 'e131' })
  raw.push({ id: '13.1.1', parent: '13.1', title: '子任务甲一', status: 'todo' })
  raw.push({ id: '14', title: '执行实施补充', status: 'failed' })
  raw.push({ id: '15', title: '复盘归档补充', status: 'done', verified: false })
  raw.find((s) => s.id === '12').dependsOn = ['13']
  const mig = migrateLegacySteps(raw)
  assert.equal(mig.changed, true)
  const steps = mig.steps
  const tops = steps.filter((s) => String(s.id).split('.').length === 1)
  assert.equal(tops.length, WBS_TOP_COUNT)
  assert.ok(tops.every((s) => Number(s.id) >= 1 && Number(s.id) <= 12))
  assert.ok(!steps.some((s) => /^1[3-9](\.|$)/.test(String(s.id))), '不应再有 13+ 编号')
  assert.deepEqual(validateSteps(steps), [])
  const moved = steps.find((s) => s.legacyId === '13')
  assert.equal(moved.parent, '2')
  assert.equal(moved.status, 'doing'); assert.equal(moved.note, 'n13'); assert.equal(moved.attempt, 2)
  const child = steps.find((s) => s.legacyId === '13.1')
  assert.equal(child.parent, moved.id); assert.equal(child.status, 'done'); assert.equal(child.evidence, 'e131')
  const deep = steps.find((s) => s.legacyId === '13.1.1')
  assert.ok(deep && deep.id.split('.').length <= 3)
  const m14 = steps.find((s) => s.legacyId === '14'); assert.equal(m14.parent, '5'); assert.equal(m14.status, 'failed')
  const m15 = steps.find((s) => s.legacyId === '15'); assert.equal(m15.parent, '12'); assert.equal(m15.verified, false)
  assert.deepEqual(findStep(steps, '12').dependsOn, [moved.id])
  // 幂等
  const again = migrateLegacySteps(steps)
  assert.equal(again.changed, false)
  assert.deepEqual(again.steps.map((s) => s.id), steps.map((s) => s.id))
})

test('编号重构：旧 13+ 步骤的状态/证据经状态加载与保存不丢，任务 stepId 重映射', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-wbs-n1-'))
  process.env.DSH_HOME = dir
  const sid = 'num-1'
  const storage = makeStorage(join(dir, 'store.json'))
  const oldSteps = WBS_STEPS.map((w) => ({ id: w.id, title: w.title, status: 'todo' }))
  oldSteps.push({ id: '13', title: '执行补充任务', status: 'doing', note: 'keep13' })
  oldSteps.push({ id: '13.1', parent: '13', title: '子任务', status: 'done', evidence: 'ev-131' })
  storage.raw()[`s_${sid}__state`] = {
    bootstrapped: true,
    tasks: [
      { id: 'T1', title: '任务一', state: 'todo', stepId: '13' },
      { id: 'T2', title: '任务二', state: 'todo', stepId: '13.1' },
    ],
    vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, steps: oldSteps,
  }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const out = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(out, /一级进度：0\/12 完成/)
  assert.match(out, /\[5\.1\] 执行补充任务/)
  assert.match(out, /\[5\.1\.1\] 子任务/)
  await h.callTool('zongmi_steps', { action: 'start', id: '1' }, sid)
  const st = storage.raw()[`s_${sid}__state`]
  assert.equal(st.steps.filter((x) => String(x.id).split('.').length === 1).length, 12)
  assert.ok(st.steps.every((x) => Number(String(x.id).split('.')[0]) <= 12))
  assert.equal(findStep(st.steps, '5.1').note, 'keep13')
  assert.equal(findStep(st.steps, '5.1.1').evidence, 'ev-131')
  const t1 = st.tasks.find((t) => t.id === 'T1')
  assert.equal(t1.stepId, '5.1')
  assert.equal(st.tasks.find((t) => t.id === 'T2').stepId, '5.1.1')
})

test('编号重构：任意多子步骤都挂在一级之下，一级永远 12 个（没有 13+）', () => {
  let steps = []
  for (const w of WBS_STEPS) steps = addStep(steps, { title: w.title }).steps
  for (let i = 0; i < 20; i++) steps = addStep(steps, { title: '子任务' + (i + 1), parent: '1' }).steps
  const tops = steps.filter((s) => s.id.split('.').length === 1)
  assert.equal(tops.length, 12)
  assert.deepEqual(tops.map((s) => s.id), WBS_STEPS.map((s) => s.id))
  assert.equal(steps.filter((s) => /^1\.\d+$/.test(s.id)).length, 20)
  assert.ok(steps.every((s) => Number(String(s.id).split('.')[0]) >= 1 && Number(String(s.id).split('.')[0]) <= 12))
  assert.deepEqual(validateSteps(steps), [])
  const extra = addStep(steps, { title: '第十三个一级' })
  assert.equal(extra.steps.filter((s) => s.id.split('.').length === 1).length, 12, '无 parent 的新增自动归父，不产生第 13 个一级')
  assert.equal(extra.step.parent, '5')
  assert.ok(!extra.steps.some((s) => s.id === '13'))
  assert.equal(wbsPanelItems(steps).length, 12)
})

test('编号重构：面板项固定 12 个一级，各自带子步骤（折叠/展开数据），子进度独立', () => {
  let steps = addStep([], { title: '理解需求' }).steps
  steps = addStep(steps, { title: '调研现状' }).steps
  steps = addStep(steps, { title: '需求澄清', parent: '1' }).steps
  steps = addStep(steps, { title: '现状盘点', parent: '2' }).steps
  steps = addStep(steps, { title: '现状核实', parent: '2' }).steps
  const items = wbsPanelItems(steps)
  assert.equal(items.length, 12)
  assert.deepEqual(items.map((i) => i.id), WBS_STEPS.map((s) => s.id))
  assert.equal(items[0].workPackage, false)
  assert.equal(items[0].children[0].id, '1.1')
  assert.equal(items[1].children.length, 2)
  assert.equal(items[1].subProgress.total, 2)
  assert.equal(items[2].workPackage, true)
  assert.equal(items[0].subProgress.done, 0)
})

test('编号重构：zongmi_agents 登记的新步骤挂到 1..12 之一（不再追加为 13+ 一级）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-wbs-n2-'))
  process.env.DSH_HOME = dir
  const sid = 'num-2'
  const storage = makeStorage(join(dir, 'store.json'))
  const steps = WBS_STEPS.map((w) => ({ id: w.id, title: w.title, status: 'todo' }))
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, steps }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const out = await h.callTool('zongmi_agents', { action: 'plan', goal: '做三件小事', tasks: ['调研方案', '实现功能', '写文档说明'] }, sid)
  assert.match(out, /已登记计划/)
  await new Promise((r) => setTimeout(r, 60))
  const st = storage.raw()[`s_${sid}__state`]
  const tops = st.steps.filter((s) => String(s.id).split('.').length === 1)
  assert.equal(tops.length, 12)
  assert.ok(st.steps.every((s) => Number(String(s.id).split('.')[0]) >= 1 && Number(String(s.id).split('.')[0]) <= 12))
  assert.ok(st.tasks.length >= 3 && st.tasks.every((t) => t.stepId && st.steps.some((s) => s.id === t.stepId)))
  assert.equal(wbsParentFor('调研方案'), '2')
  assert.equal(wbsParentFor('实现功能'), '5')
})

test('编号重构：面板渲染用 collapsible 折叠子步骤，且无不带 parent 的顶层 addStep 调用', () => {
  const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  assert.match(idx, /type: 'collapsible'/)
  assert.match(idx, /expanded: false/)
  assert.match(idx, /wbsPanelItems\(/)
  assert.doesNotMatch(idx, /addStep\(s\.steps, \{ title: subject \}\)/)
})

test('编号重构：旧三级成员压平口径（13.1.1 迁移为一级直接子级，legacyId 可追溯）', () => {
  const raw = []
  for (let i = 1; i <= 12; i++) raw.push({ id: String(i), title: '一级' + i, status: 'todo' })
  raw.push({ id: '13', title: '调研现状补充', status: 'doing' })
  raw.push({ id: '13.1', parent: '13', title: '子任务甲', status: 'todo' })
  raw.push({ id: '13.1.1', parent: '13.1', title: '子任务甲一', status: 'todo' })
  const mig = migrateLegacySteps(raw)
  assert.deepEqual(validateSteps(mig.steps), [])
  const deep = mig.steps.find((s) => s.legacyId === '13.1.1')
  assert.ok(deep, '旧三级成员应保留（legacyId 可追溯）')
  assert.equal(deep.id.split('.').length, 2, '当前口径：三级压平为一级直接子级')
  assert.equal(deep.parent, mig.steps.find((s) => s.legacyId === '13').parent)
})

test('编号重构：旧数据缺 1..12 顶级时迁移补齐缺失一级（parent 不悬空）', () => {
  const mig = migrateLegacySteps([
    { id: '13', title: '调研现状补充', status: 'doing' },
    { id: '13.1', parent: '13', title: '子任务', status: 'todo' },
  ])
  assert.equal(mig.changed, true)
  assert.deepEqual(validateSteps(mig.steps), [])
  const moved = mig.steps.find((s) => s.legacyId === '13')
  assert.ok(moved)
  assert.ok(mig.steps.some((s) => s.id === moved.parent && s.parent === ''), '迁移后的父一级应存在')
  assert.equal(mig.steps.find((s) => s.id === moved.parent).title, '调研现状')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { makeEvidence } from './evidence-helper.mjs'
import { TASK_TYPES, SKILL_META, routeTask, skillMeta, WORKFLOWS } from '../lib/skill-router.mjs'
import { reflectReport, decisionRecord, correctPlan } from '../lib/reflect.mjs'

function boot(sid, state = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-full-req-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, ...state }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { ...h, storage }
}

test('元数据：24 条原则齐全、统一字段、架构类带工作流', () => {
  const principles = Object.keys(SKILL_META).filter((k) => k.startsWith('principle-'))
  assert.equal(principles.length, 24)
  for (const k of ['architect', 'arena', 'interrogate']) {
    const m = skillMeta(k)
    for (const f of ['name', 'purpose', 'when', 'notWhen', 'inputs', 'outputs', 'deps', 'needsAgent', 'needsApproval', 'needsReview', 'taskTypes', 'triggers']) assert.ok(f in m, `${k}.${f}`)
  }
  const r = routeTask('设计一个模块架构并比较方案')
  assert.equal(r.type, 'architecture')
  assert.ok(Array.isArray(r.workflow) && r.workflow.join(' ').includes('architect'))
  assert.ok(WORKFLOWS.review.join(' ').includes('interrogate'))
  assert.equal(TASK_TYPES.length, 12)
})

test('任务交付物 output 与阶段摘要生成/读取', async () => {
  const h = boot('fr-1')
  const add = await h.callTool('zongmi_task', { action: 'add', title: '实现路由', phase: '执行', output: '路由模块', acceptance: '测试通过' }, 'fr-1')
  const id = /T\d+/.exec(add)[0]
  await h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() }, 'fr-1')
  const st = h.storage.raw()['s_fr-1__state']
  assert.equal(st.tasks.find((t) => t.id === id).output, '路由模块')
  const stage = await h.callTool('zongmi_context', { action: 'stage' }, 'fr-1')
  assert.match(stage, /已完成/)
  assert.match(stage, /下一步/)
  const read = await h.callTool('zongmi_context', { action: 'stages' }, 'fr-1')
  assert.match(read, /阶段摘要/)
  assert.equal((h.storage.raw()['s_fr-1__state'].stageSummaries || []).length, 1)
})

test('结项输出复盘与决策记录；复核记录带 executor 与原始任务', async () => {
  const h = boot('fr-2', {
    decision: { at: '2027-01-01T00:00:00Z', goal: '做全 P0', text: '按原文清单补齐', status: 'active', source: 'zongmi_brief' },
    tasks: [{ id: 'T1', title: '甲', state: 'done', evidence: '', acceptance: '过' }],
  })
  // 已完成任务必须挂可信证据，复核收敛检查才通过
  h.storage.raw()['s_fr-2__state'].tasks[0].evidence = makeEvidence()
  const br = await h.callTool('zongmi_review', { action: 'brief' }, 'fr-2')
  assert.match(br, /B1/)
  const rec = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: '通过', briefId: 'B1', executor: 'lead', reviewer: 'team-reviewer', model: 'reviewer-model', executorModel: 'executor-model' }, 'fr-2')
  assert.match(rec, /复核已记录/)
  const st = h.storage.raw()['s_fr-2__state']
  const rv = st.reviews[st.reviews.length - 1]
  assert.equal(rv.executor, 'lead')
  assert.equal(rv.originalTask, '做全 P0')
  const close = await h.callTool('zongmi_close', {}, 'fr-2')
  assert.match(close, /复盘/)
  assert.match(close, /决策记录/)
  assert.match(reflectReport(st), /复盘/)
  assert.match(decisionRecord(st), /为什么做/)
})

test('Correct：纠偏按优先级阶梯并可并入复盘', () => {
  const p = correctPlan(['重复出现：测试漏写'])
  assert.match(p, /架构调整/)
  assert.match(p, /文档补充/)
  assert.match(p, /测试漏写/)
  assert.match(reflectReport({ tasks: [], reviews: [], predictions: [], stats: {}, amends: 0 }), /Correct/)
})

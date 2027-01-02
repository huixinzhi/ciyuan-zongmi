import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

function boot(sid, state = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-review-trace-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, ...state }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { ...h, storage }
}

test('S2：brief 生成任务单编号，record 关联 briefId 并保存材料/对象/修复记录', async () => {
  const h = boot('rt-1')
  const brief = await h.callTool('zongmi_review', { action: 'brief', focus: '看 diff' }, 'rt-1')
  assert.match(brief, /B1/)
  const rec = await h.callTool('zongmi_review', {
    action: 'record', verdict: 'pass', summary: '复核通过', reviewer: 'team-reviewer',
    executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model',
    briefId: 'B1', subject: 'commit abc123', materials: ['diff a..b', 'evidence.txt'], fixNote: '已修边界',
  }, 'rt-1')
  assert.match(rec, /复核已记录/)
  const st = h.storage.raw()['s_rt-1__state']
  const last = st.reviews[st.reviews.length - 1]
  assert.equal(last.briefId, 'B1')
  assert.equal(last.subject, 'commit abc123')
  assert.deepEqual(last.materials, ['diff a..b', 'evidence.txt'])
  assert.equal(last.fixNote, '已修边界')
  assert.equal(last.finalAccept, true)
})

test('S2：record 引用不存在的任务单编号会被拒', async () => {
  const h = boot('rt-2')
  await assert.rejects(() => h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 'x', briefId: 'B9' }, 'rt-2'))
})

test('S2：复核范围只限任务单范围，历史缺证任务不再拦新复核（R15 回归）', async () => {
  const h = boot('rt-3', { tasks: [{ id: 'T1', title: '历史任务', state: 'done', evidence: '' }] })
  const brief = await h.callTool('zongmi_review', { action: 'brief' }, 'rt-3')
  assert.match(brief, /本次范围任务/)
  const rec = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: '当前交付通过', briefId: 'B1', reviewer: 'team-reviewer', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' }, 'rt-3')
  assert.match(rec, /· pass/)
  assert.ok(!/· reject/.test(rec.split('\n')[0]), rec)
})

test('S2：不传 briefId 的旧调用仍可用且标 legacy', async () => {
  const h = boot('rt-4')
  const rec = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: '旧调用', reviewer: 'team-reviewer', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' }, 'rt-4')
  assert.match(rec, /legacy|未关联任务单/)
})

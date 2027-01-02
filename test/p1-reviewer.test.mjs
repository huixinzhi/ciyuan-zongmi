// P1 reviewer：身份检查来自可信宿主上下文（宿主 agent 身份优先于参数自报）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { reviewerIdentity } from '../lib/review-gates.mjs'

test('P1 reviewer：只认宿主上下文里的复核者身份', () => {
  const host = reviewerIdentity({ agent: { name: 'team-reviewer', session: { header: { agentName: 'team-reviewer' } } } })
  assert.equal(host.isReviewer, true)
  assert.equal(host.source, 'host-context')
  assert.equal(host.name, 'team-reviewer')
  const lead = reviewerIdentity({ agent: { name: 'lead', session: { header: {} } } })
  assert.equal(lead.isReviewer, false)
  assert.equal(reviewerIdentity({}).source, 'none')
})

function boot(sid) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-reviewer-'))
  process.env.DSH_HOME = dir
  const storage = makeStorage(join(dir, 'store.json'))
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { h, sid, storage }
}

test('P1 reviewer：无宿主身份时标记 self-reported，不冒充宿主认证', async () => {
  const sid = 'p1-reviewer-a'
  const { h, storage } = boot(sid)
  await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's', reviewer: 'team-reviewer', model: 'm2', executor: 'lead', executorModel: 'm1' }, sid)
  await new Promise((r) => setTimeout(r, 30))
  const st = storage.raw()[`s_${sid}__state`]
  const rec = st.reviews[st.reviews.length - 1]
  assert.ok(rec, '应写入复核记录')
  assert.equal(rec.reviewerSource, 'self-reported')
})

test('P1 reviewer：宿主上下文给出复核者身份时以宿主为准', async () => {
  const sid = 'p1-reviewer-b'
  const { h, storage } = boot(sid)
  const tool = h.tools.get('zongmi_review')
  await tool.execute(
    { action: 'record', verdict: 'pass', summary: 's2', reviewer: 'claimed-reviewer', model: 'm2', executor: 'lead', executorModel: 'm1' },
    { agent: { name: 'team-reviewer', session: { id: sid } } },
  )
  await new Promise((r) => setTimeout(r, 30))
  const st = storage.raw()[`s_${sid}__state`]
  const rec = st.reviews[st.reviews.length - 1]
  assert.equal(rec.reviewerSource, 'host-context')
  assert.equal(rec.reviewer, 'team-reviewer')
})

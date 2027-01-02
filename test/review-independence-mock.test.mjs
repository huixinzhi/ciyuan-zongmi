import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

function boot(sid) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-ind-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return h
}

test('mock 行为：brief 含 Interrogate 清单，同模型 pass 被拒', async () => {
  const sid = 'ind-1'
  const h = boot(sid)
  const brief = await h.callTool('zongmi_review', { action: 'brief', focus: 'x' }, sid)
  assert.match(brief, /反向审查（Interrogate）/)
  const bid = /B\d+/.exec(brief)[0]
  await assert.rejects(
    () => h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's', briefId: bid, reviewer: 'team-reviewer', model: 'X', executor: 'lead', executorModel: 'X' }, sid),
    /复核拒绝|独立复核/,
  )
})

test('mock 行为：同名复核者、未声明模型都被拒；独立声明后才可记录 pass', async () => {
  const sid = 'ind-2'
  const h = boot(sid)
  // 同名复核者不算独立复核
  await assert.rejects(
    () => h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's1', reviewer: 'lead', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' }, sid),
    /复核拒绝|独立复核/,
  )
  // 未声明模型（或未声明 executorModel）也算独立复核条件不足
  await assert.rejects(
    () => h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's2', reviewer: 'team-reviewer' }, sid),
    /复核拒绝|独立复核/,
  )
  // 明确声明独立模型与执行者后才允许记录 pass
  const ok = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's3', reviewer: 'team-reviewer', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' }, sid)
  assert.match(ok, /复核已记录/)
  assert.match(ok, /independent/)
})

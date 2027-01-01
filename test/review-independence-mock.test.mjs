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

test('mock 行为：brief 含 Interrogate 清单，同模型 pass 降级 conditional', async () => {
  const sid = 'ind-1'
  const h = boot(sid)
  const brief = await h.callTool('zongmi_review', { action: 'brief', focus: 'x' }, sid)
  assert.match(brief, /反向审查（Interrogate）/)
  const bid = /B\d+/.exec(brief)[0]
  const out = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's', briefId: bid, reviewer: 'team-reviewer', model: 'X', executor: 'lead', executorModel: 'X' }, sid)
  assert.match(out, /conditional/)
  assert.match(out, /same-model/)
})

test('mock 行为：同名复核者降级；未声明模型保持 pass 但标 model-undeclared', async () => {
  const sid = 'ind-2'
  const h = boot(sid)
  const out = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's1', reviewer: 'lead', executor: 'lead' }, sid)
  assert.match(out, /same-reviewer/)
  const out2 = await h.callTool('zongmi_review', { action: 'record', verdict: 'pass', summary: 's2', reviewer: 'team-reviewer' }, sid)
  assert.match(out2, /model-undeclared/)
  assert.match(out2, /（可交付）/)
})

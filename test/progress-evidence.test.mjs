import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

function boot(dir, sid = 'main-e') {
  process.env.DSH_HOME = dir
  delete process.env.ZONGMI_EVIDENCE_SECRET
  const h = makeHost(makeStorage(join(dir, 'store.json')))
  apply(h.ctx, {})
  return h
}
const onResultHandler = (h) => {
  const fn = (h.handlers.get('tools/result') || [])[0]
  assert.ok(fn, 'tools/result 未注册')
  return fn
}

test('验收无证据时提示可挂 evidenceId；挂上后任务完成、状态进度推进到 1/1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-progress-ev-'))
  const h = boot(dir)
  await h.callTool('zongmi_brief', { goal: '测试进度' }, 'main-e')
  onResultHandler(h)({ name: 'bash', arguments: { command: 'echo ok' }, agent: { session: { id: 'main-e' } } }, { content: [{ type: 'text', text: 'ok' }], isError: false })

  let err = ''
  try { await h.callTool('zongmi_task', { action: 'review', id: 'T1', verdict: 'accept' }, 'main-e') } catch (e) { err = String(e.message) }
  assert.match(err, /可挂证据/, '报错应列出可挂的 evidenceId，避免卡在未完成')
  const m = /可挂证据：([^（；]+)/.exec(err)
  assert.ok(m, '提示里应有 evidenceId 列表')
  const evId = m[1].split('、')[0].replace(/\(.*$/, '').trim()
  assert.match(evId, /^E\d+$/)

  const r = await h.callTool('zongmi_task', { action: 'review', id: 'T1', verdict: 'accept', evidenceId: evId }, 'main-e')
  assert.match(r, /验收通过/)
  const st = await h.callTool('zongmi_status', {}, 'main-e')
  assert.match(st, /做完 1\/1/, '状态进度应变为 1/1')
})

test('子代理采集的证据可在主会话验收（同会话族），不误报会话不匹配', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-progress-ev-'))
  const h = boot(dir)
  await h.callTool('zongmi_brief', { goal: '子代理证据' }, 'main-e')
  const subAgent = { session: { id: 'sub-e', header: { parentSession: 'main-e' } } }
  for (const fn of h.handlers.get('agent/pre-step') || []) {
    await fn({ agent: subAgent, step: 1, messages: [] }, async () => ({ kind: 'enter', messages: [] }))
  }
  onResultHandler(h)({ name: 'bash', arguments: { command: 'echo sub' }, agent: subAgent }, { content: [{ type: 'text', text: 'ok' }], isError: false })
  const file = join(dir, 'ciyuan-zongmi', 'evidence', 'evidence.jsonl')
  const rec = JSON.parse(readFileSync(file, 'utf8').trim().split('\n').pop())
  assert.equal(rec.sessionId, 'sub-e')
  const r = await h.callTool('zongmi_task', { action: 'review', id: 'T1', verdict: 'accept', evidenceId: rec.id }, 'main-e')
  assert.match(r, /验收通过/)
})

test('验收提示只列本会话族可挂的 evidenceId，不列别的会话', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-progress-ev-'))
  const h = boot(dir)
  await h.callTool('zongmi_brief', { goal: '提示过滤' }, 'main-e')
  const onResult = onResultHandler(h)
  onResult({ name: 'bash', arguments: { command: 'echo ok' }, agent: { session: { id: 'main-e' } } }, { content: [{ type: 'text', text: 'ok' }], isError: false })
  const evFile = join(dir, 'ciyuan-zongmi', 'evidence', 'evidence.jsonl')
  const mainRec = JSON.parse(readFileSync(evFile, 'utf8').trim().split('\n').pop())
  for (let i = 0; i < 3; i++) {
    onResult({ name: 'bash', arguments: { command: 'echo x' + i }, agent: { session: { id: 'other-e' } } }, { content: [{ type: 'text', text: 'x' + i }], isError: false })
  }
  let err = ''
  try { await h.callTool('zongmi_task', { action: 'review', id: 'T1', verdict: 'accept' }, 'main-e') } catch (e) { err = String(e.message) }
  assert.match(err, /可挂证据/, '报错应列出本会话族可挂的 evidenceId')
  const m = /可挂证据：([^（；]+)/.exec(err)
  assert.ok(m, '提示里应有 evidenceId 列表')
  const ids = m[1].split('、').map((x) => x.replace(/\(.*$/, '').trim())
  assert.deepEqual(ids, [mainRec.id], '只应列本会话的记录，不列别的会话')
})

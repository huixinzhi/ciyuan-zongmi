import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

function boot(sid, state = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-advisor-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, ...state }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { ...h, storage }
}

test('S5：顾问模式只给建议，不建任务、不改方案、不解除门禁', async () => {
  const h = boot('adv-1')
  const out = await h.callTool('zongmi_brief', { goal: '给这个方案提建议', mode: 'advisor' }, 'adv-1')
  assert.match(out, /顾问建议/)
  assert.match(out, /需要你拍板/)
  const st = h.storage.raw()['s_adv-1__state']
  assert.notEqual(st.bootstrapped, true)
  assert.ok(st.decision == null)
  assert.equal((st.tasks || []).length, 0)
})

test('S5：默认（executor）行为不变，仍会建任务并开工', async () => {
  const h = boot('adv-2')
  const out = await h.callTool('zongmi_brief', { goal: '修复登录报错的 bug' }, 'adv-2')
  assert.match(out, /开工单/)
  const st = h.storage.raw()['s_adv-2__state']
  assert.equal(st.bootstrapped, true)
  assert.ok((st.tasks || []).length >= 1)
  assert.ok(st.decision && st.decision.text)
})

const ex = (sid, name, args = {}) => ({ name, arguments: args, agent: { session: { id: sid } } })

test('S5：顾问模式不解除同进程开工门禁', async () => {
  const h = boot('adv-3')
  await h.callTool('zongmi_task', { action: 'list' }, 'adv-3')
  const before = h.guard(ex('adv-3', 'bash', { command: 'echo hi' }))
  assert.ok(before && before.reason, '开工前 bash 应被门禁拒绝')
  await h.callTool('zongmi_brief', { goal: '先给建议', mode: 'advisor' }, 'adv-3')
  const after = h.guard(ex('adv-3', 'bash', { command: 'echo hi' }))
  assert.ok(after && after.reason, '顾问模式后仍应被开工门禁拒绝')
})

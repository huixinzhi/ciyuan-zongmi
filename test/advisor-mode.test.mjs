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

test('S5：顾问模式不解除同进程开工门禁（入口不得提前 register）', async () => {
  const { readFileSync } = await import('node:fs')
  const src = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  const start = src.search(/name:\s*['"]zongmi_brief['"]/)
  assert.ok(start >= 0, '定位 brief 入口失败')
  const rel = src.slice(start)
  const adv = rel.search(/mode\s*===\s*['"]advisor['"]/)
  const firstWith = rel.indexOf('withSession(exec')
  assert.ok(adv > 0 && firstWith > 0, '定位 brief 入口/顾问分支失败')
  assert.ok(!/register\s*:\s*(?:true|!0)/.test(rel.slice(firstWith, firstWith + 80)), 'brief 入口不得提前 register（会解除开工门禁）')
  const after = rel.search(/!s\.bootstrapped\s*\)\s*s\.bootstrapped\s*=\s*(?:true|!0)/)
  assert.ok(after > adv, 'register 必须放在 advisor 分支之后')
})

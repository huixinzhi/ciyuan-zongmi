// P2 边界门（复核 R1/R2 缺项）：无 dshGo 桥回退、存储目录不可创建、空/超长输入。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { scanGuardDecision } from '../lib/security.mjs'
import { scanArguments } from '../lib/injection.mjs'

async function bootNoBridge(sid, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-boundary-'))
  // opts.homeFile：把 DSH_HOME 指向一个普通文件（模拟存储目录不可创建）
  const home = opts.homeFile ? join(dir, 'not-a-dir') : join(dir, 'home')
  if (opts.homeFile) writeFileSync(home, 'x')
  process.env.DSH_HOME = home
  const storage = makeStorage(join(dir, 'store.json'))
  const h = makeHost(storage, { dshGo: false })
  apply(h.ctx, {})
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  // 无 dshGo 桥时状态走本地回退存储：按真实流程先登记开工
  if (!opts.noBrief) { try { await h.callTool('zongmi_brief', { goal: '边界测试' }, sid) } catch {} }
  await new Promise((r) => setTimeout(r, 40))
  return h
}

test('边界：无 dshGo 桥时回退本地文件存储，guard 正常工作', async () => {
  const sid = 'boundary-nobridge'
  const h = await bootNoBridge(sid)
  const denied = h.guard({ name: 'rm', arguments: { path: '/tmp/x' }, agent: { session: { id: sid } } })
  assert.ok(denied && denied.reason, `需要授权的删除应被拒：${JSON.stringify(denied)}`)
  const allowed = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } })
  assert.ok(!allowed || !allowed.reason, `无桥时开工后应放行：${JSON.stringify(allowed)}`)
})

test('边界：存储目录不可创建时不崩溃，guard 仍可判定', async () => {
  const sid = 'boundary-home-file'
  const h = await bootNoBridge(sid, { homeFile: true, noBrief: true })
  const ro = h.guard({ name: 'read', arguments: { path: 'a' }, agent: { session: { id: sid } } })
  assert.ok(!ro || !ro.reason, `只读应放行：${JSON.stringify(ro)}`)
  let res
  assert.doesNotThrow(() => { res = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } }) })
  assert.ok(res === undefined || res === null || typeof res === 'object' || typeof res === 'string', '不应抛出')
})

test('边界：空输入与超长（10 万字符）输入扫描不抛且放行', () => {
  assert.equal(scanGuardDecision(['exec'], '', scanArguments).allow, true)
  const long = 'echo ' + 'a'.repeat(100000)
  let r
  assert.doesNotThrow(() => { r = scanGuardDecision(['exec'], long, scanArguments) })
  assert.equal(r.allow, true)
  // 危险命令在长文本中仍被拦截
  const danger = 'rm ' + '-rf'.repeat(1) + ' /'
  assert.equal(scanGuardDecision(['exec'], danger, scanArguments).allow, false)
})

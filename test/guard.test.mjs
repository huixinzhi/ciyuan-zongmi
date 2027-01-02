import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

async function boot(sid) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-guard-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  if (!h.guards.length) throw new Error('guard 未注册')
  // 模拟宿主组装系统提示词时把主会话登记进 mainSessions（真实宿主由 systemPrompt section 触发）
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  h.guard({ name: 'read', arguments: { path: 'README.md' }, agent: { session: { id: sid } } })
  await new Promise((r) => setTimeout(r, 40))
  return h
}
const exec = (sid, name, args = {}) => ({ name, arguments: args, agent: { session: { id: sid } } })

test('危险命令拦截：普通命令放行，破坏性命令被 guard 拒绝', async () => {
  const h = await boot('guard-1')
  const ok = h.guard(exec('guard-1', 'bash', { command: 'echo hello' }))
  assert.ok(!ok || !ok.reason, '正常命令应放行')
  const bad = h.guard(exec('guard-1', 'bash', { command: ['rm', '-rf', '/'].join(' ') }))
  assert.ok(bad && bad.reason, '破坏性命令应被拒')
  assert.match(bad.reason, /红线|内置|拒绝|不允许/)
})

test('执行权撤回：/zongmi revoke exec 后 guard 拒绝动手，grant 恢复', async () => {
  const h = await boot('guard-2')
  const rev = await h.callCommand('zongmi', 'revoke exec', 'guard-2')
  assert.match(rev.text, /收回.*执行权|执行权.*✗/)
  let r = h.guard(exec('guard-2', 'bash', { command: 'echo hi' }))
  assert.ok(r && r.reason, '撤回执行权后应拒绝')
  assert.match(r.reason, /执行权已收回|执行权/)
  const gr = await h.callCommand('zongmi', 'grant exec', 'guard-2')
  assert.match(gr.text, /授予.*执行权|执行权.*✓/)
  r = h.guard(exec('guard-2', 'bash', { command: 'echo hi' }))
  assert.ok(!r || !r.reason, '恢复后应放行')
})

test('操作权撤回：改文件/跑命令类工具被拒，grant 恢复', async () => {
  const h = await boot('guard-3')
  await h.callCommand('zongmi', 'revoke operate', 'guard-3')
  const w = h.guard(exec('guard-3', 'write', { path: '/tmp/x', content: 'x' }))
  assert.ok(w && w.reason, '撤回操作权后写文件应被拒')
  assert.match(w.reason, /操作权已收回|操作权/)
  await h.callCommand('zongmi', 'grant operate', 'guard-3')
  const w2 = h.guard(exec('guard-3', 'write', { path: '/tmp/x', content: 'x' }))
  assert.ok(!w2 || !w2.reason, '恢复后应放行')
})

test('用户硬否决：命中关键词的调用被拒，无关调用放行', async () => {
  const h = await boot('guard-4')
  const v = await h.callCommand('zongmi', 'veto danger|测试否决', 'guard-4')
  assert.match(v.text, /否决/)
  const hit = h.guard(exec('guard-4', 'bash', { command: 'echo danger' }))
  assert.ok(hit && hit.reason)
  assert.match(hit.reason, /一票否决|否决/)
  const safe = h.guard(exec('guard-4', 'bash', { command: 'echo hello' }))
  assert.ok(!safe || !safe.reason)
})

test('正常连续调用不误拦：同一 guard 多次放行', async () => {
  const h = await boot('guard-5')
  for (let i = 0; i < 3; i++) {
    const r = h.guard(exec('guard-5', 'bash', { command: 'echo ok' }))
    assert.ok(!r || !r.reason, `第 ${i + 1} 次应放行`)
  }
})

test('未登记主会话：找不到主会话时非只读调用失败关闭，只读放行', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-guard-orphan-'))
  process.env.DSH_HOME = dir
  const h = makeHost(makeStorage(join(dir, 'store.json')))
  apply(h.ctx, {})
  const denied = h.guard(exec('unknown-1', 'bash', { command: 'echo hi' }))
  assert.ok(denied && denied.reason, '未登记主会话的 bash 应被拒绝')
  assert.match(denied.reason, /孤儿|找不到主会话/)
  const readOnly = h.guard(exec('unknown-1', 'glob', { pattern: '*' }))
  assert.ok(!readOnly || !readOnly.reason, '只读工具应放行')
})

test('子会话经过 pre-step 与 systemPrompt 不会登记为主会话：非只读仍被拒，也不建会话状态', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-guard-sub-'))
  process.env.DSH_HOME = dir
  const storage = makeStorage(join(dir, 'store.json'))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const subSession = { id: 'sub-x', header: { parentSession: 'main-x' } }
  const subAgent = { session: subSession, id: 'sub-x' }
  for (const fn of h.handlers.get('agent/pre-step') || []) {
    await fn({ agent: subAgent, step: 1, messages: [] }, async () => ({ kind: 'enter', messages: [] }))
  }
  for (const sec of h.sections) { try { sec.text({ session: subSession, agent: subAgent }) } catch {} }
  assert.equal(storage.raw()['s_sub-x__state'], undefined, '子会话 pre-step 不应创建会话状态')
  const denied = h.guard({ name: 'bash', arguments: { command: 'echo hi' }, agent: subAgent })
  assert.ok(denied && denied.reason, '子会话非只读应走失败关闭')
  assert.match(denied.reason, /孤儿|找不到主会话/)
})

test('主会话已登记时子代理 guard 映射回主会话：撤权后同样被拒', async () => {
  const h = await boot('guard-sub-main')
  await h.callCommand('zongmi', 'revoke exec', 'guard-sub-main')
  await new Promise((r) => setTimeout(r, 30))
  const sub = { name: 'bash', arguments: { command: 'echo hi' }, agent: { session: { id: 'sub-guard', header: { parentSession: 'guard-sub-main' } } } }
  let r
  for (let i = 0; i < 20; i++) {
    r = h.guard(sub)
    if (r && r.reason) break
    await new Promise((res) => setTimeout(res, 10))
  }
  assert.ok(r && r.reason, '子代理的 exec 应被主会话撤权拦截')
  assert.match(r.reason, /执行权已收回|执行权/)
})

test('子代理 exec 即使带主会话 sessionId，也只归并 workSeq', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-guard-sub2-'))
  process.env.DSH_HOME = dir
  const storage = makeStorage(join(dir, 'store.json'))
  const h = makeHost(storage)
  apply(h.ctx, {})
  await h.callTool('zongmi_brief', { goal: '主会话' }, 'main-x')
  const onResult = (h.handlers.get('tools/result') || [])[0]
  assert.ok(onResult, 'tools/result 未注册')
  onResult({ name: 'bash', arguments: { command: 'echo sub' }, sessionId: 'main-x', agent: { session: { id: 'sub-y', header: { parentSession: 'main-x' } } } }, { content: [{ type: 'text', text: 'SUBAGENT-ONLY' }], isError: false })
  await h.callTool('zongmi_status', {}, 'main-x')
  const st = storage.raw()['s_main-x__state']
  assert.ok(st, '主会话状态应已落盘')
  assert.equal(st.workSeq, 1, '子代理的非只读结果应归并主会话 workSeq')
})

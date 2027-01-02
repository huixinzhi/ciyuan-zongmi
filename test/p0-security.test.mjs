// P0 安全整改回归测试：先写失败测试，再修实现。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { getPolicy, evaluateTool } from '../lib/tool-policy.mjs'
import { classifyExec } from '../lib/security.mjs'
import { scanArguments } from '../lib/injection.mjs'

test('P0 tool-policy：todo_write 不能是纯只读，需要授权', () => {
  const p = getPolicy('todo_write')
  assert.ok(p.categories.some((c) => c !== 'read'), 'todo_write 不能归类为纯 read')
  assert.ok(p.auth.length > 0, 'todo_write 应有授权要求')
  assert.equal(evaluateTool({ name: 'todo_write', auth: { exec: true, operate: false } }).allow, false)
})

test('P0 tool-policy：send_message / job_kill 有授权要求', () => {
  assert.ok(getPolicy('send_message').auth.length > 0, 'send_message 应有授权要求')
  assert.ok(getPolicy('job_kill').auth.length > 0, 'job_kill 应有授权要求')
  assert.equal(evaluateTool({ name: 'send_message', auth: { exec: false, operate: true } }).allow, false)
  assert.equal(evaluateTool({ name: 'job_kill', auth: { exec: true, operate: false } }).allow, false)
})

test('P0 tool-policy：手机只读与写入工具分开', () => {
  for (const name of ['mcp__phone__apps', 'mcp__phone__calendar_list', 'mcp__phone__screen', 'mcp__phone__diagnostics']) {
    const p = getPolicy(name)
    assert.ok(p.categories.includes('read') && p.categories.every((c) => c === 'read' || c === 'device'), `${name} 应只读`)
  }
  for (const name of ['mcp__phone__tap', 'mcp__phone__type', 'mcp__phone__android_shell', 'mcp__phone__clipboard']) {
    const p = getPolicy(name)
    assert.ok(p.categories.some((c) => c !== 'read'), `${name} 应非只读`)
    assert.ok(p.auth.length > 0, `${name} 应有授权要求`)
  }
})

test('P0 security：权限分类与 tool-policy 一致', () => {
  for (const name of ['bash', 'write', 'web_search', 'todo_write', 'send_message', 'job_kill', 'mcp__phone__tap']) {
    const risk = classifyExec({ name })
    const policy = getPolicy(name)
    const pureRead = policy.categories.every((c) => c === 'read')
    assert.equal(risk.high, !pureRead, `${name} high 应与 tool-policy 一致`)
  }
  assert.equal(classifyExec({ name: 'read' }).high, false)
  assert.equal(classifyExec({ name: 'zongmi_status' }).high, false)
})

test('P0 guard：扫描判定对异常/无效结果失败关闭，只读放行', async () => {
  const mod = await import('../lib/security.mjs')
  const decide = mod.scanGuardDecision
  assert.equal(typeof decide, 'function', 'security.mjs 应导出 scanGuardDecision')
  assert.equal(decide(['exec'], 'x', () => { throw new Error('boom') }).allow, false)
  for (const bad of [null, undefined, 'yes', 42, {}, { hit: 'yes' }, { hit: 1 }]) {
    assert.equal(decide(['exec'], 'x', () => bad).allow, false, `非只读无效结果应拒绝：${JSON.stringify(bad)}`)
    assert.equal(decide(['read'], 'x', () => bad).allow, true)
  }
  const dangerous = ['rm', '-rf', '/'].join(' ')
  assert.equal(decide(['exec'], dangerous, scanArguments).allow, false)
  assert.equal(decide(['exec'], 'echo hi', scanArguments).allow, true)
})

test('P0 guard：主会话状态未加载时非只读拒绝，加载完成后允许重试', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p0-state-'))
  process.env.DSH_HOME = dir
  const sid = 'p0-state'
  const storage = makeStorage(join(dir, 'store.json'))
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(join(dir, 'store.json'), JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  const exec = (name, args = {}) => ({ name, arguments: args, agent: { session: { id: sid } } })
  // 状态还没加载：非只读必须拒绝
  const denied = h.guard(exec('bash', { command: 'echo hi' }))
  assert.ok(denied && /状态|加载/.test(denied.reason || ''), `应拒绝：${JSON.stringify(denied)}`)
  // 只读仍放行
  const ro = h.guard(exec('read', { path: 'README.md' }))
  assert.ok(!ro || !ro.reason, '只读应放行')
  // 等 loadSession 完成
  await new Promise((r) => setTimeout(r, 80))
  const ok = h.guard(exec('bash', { command: 'echo hi' }))
  assert.ok(!ok || !ok.reason, `加载完成后应放行：${JSON.stringify(ok)}`)
})

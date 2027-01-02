import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyExec, evaluateScanResult, stateLoadFallback } from '../lib/security.mjs'
import { getPolicy, evaluateTool } from '../lib/tool-policy.mjs'

test('P0：工具策略分级（todo_write 非纯 read、send_message/job_kill 有授权、手机读写区分）', () => {
  const todo = getPolicy('todo_write')
  assert.ok(todo, 'todo_write 应已登记')
  assert.ok(!todo.categories.every((c) => c === 'read'), 'todo_write 不得是纯 read 类')
  assert.equal(evaluateTool({ name: 'todo_write', auth: { exec: true, operate: false } }).allow, false, 'todo_write 应受操作权约束')
  assert.equal(evaluateTool({ name: 'todo_write', mainKnown: false }).allow, false, 'todo_write 不得在孤儿会话放行')

  for (const name of ['send_message', 'job_kill']) {
    const p = getPolicy(name)
    assert.ok(p.auth.length > 0, `${name} 应有授权要求`)
    assert.equal(evaluateTool({ name, auth: { exec: false, operate: true } }).allow, false, `${name} 撤回执行权后应拒绝`)
  }

  for (const name of ['mcp__phone__apps', 'mcp__phone__calendar_list', 'mcp__phone__diagnostics', 'mcp__phone__screen']) {
    const p = getPolicy(name)
    assert.ok(p.categories.length > 0 && p.categories.every((c) => c === 'read'), `${name} 应为只读设备工具`)
  }
  for (const name of ['mcp__phone__tap', 'mcp__phone__type', 'mcp__phone__android_shell', 'mcp__phone__open', 'mcp__phone__clipboard']) {
    const p = getPolicy(name)
    assert.ok(p.categories.includes('device'), `${name} 应标 device`)
    assert.ok(!p.categories.every((c) => c === 'read'), `${name} 应为写入设备工具`)
  }
})

test('P0：security.mjs 与 tool-policy 分类一致', () => {
  assert.equal(classifyExec({ name: 'web_search' }).high, true)
  assert.equal(classifyExec({ name: 'todo_write' }).high, true)
  assert.equal(classifyExec({ name: 'zongmi_brief' }).high, true)
  assert.equal(classifyExec({ name: 'read' }).high, false)
  assert.equal(classifyExec({ name: 'zongmi_status' }).high, false)
  assert.equal(classifyExec({ name: 'never_seen_tool' }).high, true)
})

test('P0：扫描器异常或返回无效结果时非只读工具拒绝，只读放行', () => {
  const denyCases = [
    () => { throw new Error('scan boom') },
    () => null,
    () => undefined,
    () => ({}),
    () => ({ hit: 'yes' }),
  ]
  for (const scan of denyCases) {
    const r = evaluateScanResult({ name: 'bash' }, scan, '')
    assert.equal(r.allow, false, 'bash 扫描异常/无效结果必须拒绝')
  }
  assert.equal(evaluateScanResult({ name: 'bash' }, () => ({ hit: false }), '').allow, true)
  assert.equal(evaluateScanResult({ name: 'bash' }, () => ({ hit: true }), '').allow, false)
  assert.equal(evaluateScanResult({ name: 'read' }, () => { throw new Error('x') }, '').allow, true)
  assert.equal(evaluateScanResult({ name: 'zongmi_status' }, () => null, '').allow, true)
})

test('P0：状态未加载时非只读工具拒绝，只读放行', () => {
  const r = stateLoadFallback({ name: 'bash' })
  assert.equal(r.allow, false)
  assert.match(r.reason, /状态/)
  assert.equal(stateLoadFallback({ name: 'read' }).allow, true)
  assert.equal(stateLoadFallback({ name: 'zongmi_status' }).allow, true)
  assert.equal(stateLoadFallback({ name: 'web_search' }).allow, false)
})

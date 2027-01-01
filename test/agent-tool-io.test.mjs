import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

function boot(sid, state = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-agent-io-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true }, ...state }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage); apply(h.ctx, {})
  return h
}

test('S3 工具层：zongmi_agents plan 的描述带输入/输出/验收', async () => {
  const h = boot('s3-io', { tasks: [
    { id: 'T1', title: '设计路由架构', detail: '梳理边界', state: 'todo', input: '模块与调用关系', output: '边界文档', acceptance: '覆盖约束与数据流' },
    { id: 'T2', title: '实现路由', detail: '写代码', state: 'todo', input: '边界文档', output: '代码', acceptance: '测试通过' },
    { id: 'T3', title: '复核路由', detail: '检查', state: 'todo', acceptance: '无问题' },
  ] })
  const out = await h.callTool('zongmi_agents', { action: 'plan', goal: '实现技能路由系统', complex: true }, 's3-io')
  assert.match(out, /输入：/)
  assert.match(out, /输出：/)
  assert.match(out, /验收：/)
})

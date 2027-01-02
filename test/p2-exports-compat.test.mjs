import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as plugin from '../index.js'
import { makeHost, makeStorage } from '../scripts/mock-host.mjs'

// 8.2.0 基线快照：拆分 index.js 时这些宿主接口必须保持不变。
const TOOL_SNAPSHOT = [
  'zongmi_status', 'zongmi_brief', 'zongmi_decide', 'zongmi_veto', 'zongmi_task',
  'zongmi_review', 'zongmi_predict', 'zongmi_orchestrate', 'zongmi_skill', 'zongmi_memory',
  'zongmi_profile', 'zongmi_close', 'zongmi_premortem', 'zongmi_tradeoff', 'zongmi_reframe',
  'zongmi_understand', 'zongmi_clarify', 'zongmi_steps', 'zongmi_agents', 'zongmi_export',
  'zongmi_foresee', 'zongmi_context', 'zongmi',
]
const COMMAND_SNAPSHOT = ['总秘自检', 'zongmi']

test('导出兼容：name/inject/Config/apply/isReviewerExec 与 8.2.0 一致', () => {
  assert.equal(plugin.name, 'ciyuan-zongmi')
  assert.deepEqual(plugin.inject, ['tools', 'systemPrompt'])
  assert.equal(typeof plugin.apply, 'function')
  assert.equal(typeof plugin.isReviewerExec, 'function')
  const out = plugin.Config['~standard'].validate({})
  assert.equal(out.value.mode, 'standard')
  assert.equal(out.value.authority, 'tiered')
  assert.equal(out.value.reviewer, 'team-reviewer')
  assert.equal(out.value.reviewEverySteps, 4)
  assert.equal(out.value.autoExtend, true)
  assert.equal(out.value.redline, true)
})

test('工具与命令注册快照：apply 后 23 个工具、2 个命令、1 个 guard 不变', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-exports-'))
  process.env.DSH_HOME = dir
  const h = makeHost(makeStorage(join(dir, 'store.json')))
  plugin.apply(h.ctx, {})
  assert.deepEqual([...h.tools.keys()].sort(), [...TOOL_SNAPSHOT].sort())
  assert.deepEqual([...h.commands.keys()].sort(), [...COMMAND_SNAPSHOT].sort())
  assert.equal(h.guards.length, 1)
})

test('导出引用一致：isReviewerExec 复用 tool-policy 实现', async () => {
  const { isReviewerExecution } = await import('../lib/tool-policy.mjs')
  assert.equal(plugin.isReviewerExec, isReviewerExecution)
})

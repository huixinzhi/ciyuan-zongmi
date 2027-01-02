// P2 工作模式：light / standard / strict；不改变高风险操作的安全门槛。
import test from 'node:test'
import assert from 'node:assert/strict'
import { WORK_MODES, normalizeWorkMode, workModeProfile } from '../lib/work-mode.mjs'
import { evaluateTool } from '../lib/tool-policy.mjs'

test('P2 工作模式：三种模式，非法值回退 standard', () => {
  assert.deepEqual([...WORK_MODES], ['light', 'standard', 'strict'])
  assert.equal(normalizeWorkMode('light'), 'light')
  assert.equal(normalizeWorkMode('standard'), 'standard')
  assert.equal(normalizeWorkMode('strict'), 'strict')
  assert.equal(normalizeWorkMode('bogus'), 'standard')
  assert.equal(normalizeWorkMode(undefined), 'standard')
})

test('P2 工作模式：strict 复核更频繁，light 更稀疏，standard 居中', () => {
  const l = workModeProfile('light').reviewEverySteps
  const s = workModeProfile('standard').reviewEverySteps
  const t = workModeProfile('strict').reviewEverySteps
  assert.ok(t <= s && s <= l)
  assert.equal(workModeProfile('bogus').name, 'standard')
})

test('P2 工作模式：不改变高风险操作的安全门槛', () => {
  const auth = { exec: false, operate: false }
  const expected = {
    read: true,
    bash: false,
    write: false,
    remove_file: false,
    plugin_manager: false,
    unknown_tool: false,
  }
  for (const [name, allow] of Object.entries(expected)) {
    const r = evaluateTool({ name, auth, bootstrapped: false, mainKnown: false })
    assert.equal(r.allow, allow, `${name} 在撤权+未开工时判定应与模式无关`)
  }
  // 模式只是流程参数，不是权限开关：三个模式 profile 都不包含授权字段
  for (const m of WORK_MODES) {
    const p = workModeProfile(m)
    assert.equal(p.auth, undefined)
    assert.equal(p.allow, undefined)
  }
})

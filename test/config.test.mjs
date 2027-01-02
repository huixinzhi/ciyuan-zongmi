// M3 config：DEFAULTS/Config.validate/normCfg/clip 特征化（与 index.js 原实现等价的契约）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, CONFIG_KEYS, Config, normCfg, clip } from '../lib/config.mjs'
import { normalizeAuthority } from '../lib/authority.mjs'
import { normalizeWorkMode, workModeProfile } from '../lib/work-mode.mjs'

test('config：DEFAULTS 与 CONFIG_KEYS 冻结契约（键集合 + 默认值）', () => {
  assert.deepEqual(CONFIG_KEYS, ['reviewEverySteps', 'reviewer', 'instructions', 'autoExtend', 'redline', 'autonomy', 'authority', 'mode', 'warnTokens'])
  assert.deepEqual(DEFAULTS, { reviewEverySteps: 4, reviewer: 'team-reviewer', instructions: '', autoExtend: true, redline: true, autonomy: 'auto', authority: 'tiered', mode: 'standard', warnTokens: 650000 })
})

test('config：Config.validate 只保留 CONFIG_KEYS 并回退默认', () => {
  const v = Config['~standard'].validate({ mode: 'strict', nope: 1, authority: 'full' })
  assert.equal(v.value.mode, 'strict')
  assert.equal(v.value.authority, 'full')
  assert.equal(v.value.nope, undefined)
  const d = Config['~standard'].validate(null)
  assert.deepEqual(d.value, DEFAULTS)
})

test('config：normCfg 默认值/归一化/边界与 mode 联动', () => {
  const d = normCfg({})
  assert.equal(d.mode, normalizeWorkMode(undefined))
  assert.equal(d.authority, normalizeAuthority(undefined))
  assert.equal(d.reviewEverySteps, workModeProfile(d.mode).reviewEverySteps)
  assert.equal(d.reviewer, DEFAULTS.reviewer)
  assert.equal(d.instructions, '')
  assert.equal(d.autoExtend, true)
  assert.equal(d.redline, true)
  assert.equal(d.autonomy, 'auto')
  assert.equal(d.warnTokens, DEFAULTS.warnTokens)

  assert.equal(normCfg({ reviewEverySteps: 3 }).reviewEverySteps, 3)
  assert.equal(normCfg({ reviewEverySteps: 99 }).reviewEverySteps, workModeProfile('standard').reviewEverySteps)
  assert.equal(normCfg({ autonomy: 'nope' }).autonomy, 'auto')
  assert.equal(normCfg({ autoExtend: false }).autoExtend, false)
  assert.equal(normCfg({ redline: false }).redline, false)
  assert.equal(normCfg({ warnTokens: 999 }).warnTokens, DEFAULTS.warnTokens)
  assert.equal(normCfg({ warnTokens: 1000 }).warnTokens, 1000)
  assert.equal(normCfg({ warnTokens: 2000000 }).warnTokens, 2000000)
  const long = normCfg({ reviewer: 'x'.repeat(80), instructions: 'y'.repeat(5000) })
  assert.equal(long.reviewer.length, 40)
  assert.equal(long.instructions.length, 4000)
  assert.equal(long.reviewer.endsWith('…'), true)
})

test('config：clip 压缩空白并按长度截断（保持原实现）', () => {
  assert.equal(clip('  a   b  ', 10), 'a b')
  assert.equal(clip('', 5), '')
  assert.equal(clip(null, 5), '')
  assert.equal(clip('abcdef', 4), 'abc…')
  assert.equal(clip('abc', 3), 'abc')
})

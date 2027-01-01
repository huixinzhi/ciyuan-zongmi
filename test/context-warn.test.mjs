import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextContextWarn } from '../lib/context.mjs'

test('650k 提醒状态机：首次提醒、再次不提醒、回落重置、再越线提醒', () => {
  let r = nextContextWarn({ tokens: 649999, warnTokens: 650000, warned: false })
  assert.deepEqual(r, { warn: false, warned: false })
  r = nextContextWarn({ tokens: 650000, warnTokens: 650000, warned: r.warned })
  assert.deepEqual(r, { warn: true, warned: true })
  r = nextContextWarn({ tokens: 650000, warnTokens: 650000, warned: r.warned })
  assert.deepEqual(r, { warn: false, warned: true })
  r = nextContextWarn({ tokens: 649999, warnTokens: 650000, warned: r.warned })
  assert.deepEqual(r, { warn: false, warned: false })
  r = nextContextWarn({ tokens: 650001, warnTokens: 650000, warned: r.warned })
  assert.deepEqual(r, { warn: true, warned: true })
})

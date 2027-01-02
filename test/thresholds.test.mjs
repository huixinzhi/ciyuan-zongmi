import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('阈值与步数上限默认值：128k/650k/12 步/小步 5 个', () => {
  const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  const prompts = readFileSync(new URL('../lib/prompts.mjs', import.meta.url), 'utf8')
  const config = readFileSync(new URL('../lib/config.mjs', import.meta.url), 'utf8')
  const ctx = readFileSync(new URL('../lib/context.mjs', import.meta.url), 'utf8')
  assert.match(idx, /const TURN_STEP_CAP\s*=\s*12\b/)
  assert.match(idx, /const SUBSTEP_CAP\s*=\s*5\b/)
  assert.match(config, /warnTokens\s*:\s*(?:650000|65e4)/)
  assert.match(prompts, /步数上限 12 步/)
  assert.match(prompts, /小步上限 5 个/)
  assert.match(ctx, />=\s*128(?:000|e3)\b/)
})

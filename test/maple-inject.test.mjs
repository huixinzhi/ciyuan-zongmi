import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

test('Maple 宿主不 inject 缺失的 jobs / compaction / agents', () => {
  assert.ok(!/ctx\.inject\(\['jobs'/.test(src), '仍有 ctx.inject([jobs]) 直调')
  assert.ok(!/ctx\.inject\(\['compaction'\]/.test(src), '仍有 ctx.inject([compaction]) 直调')
  assert.ok(!/ctx\.inject\(\['agents'\]/.test(src), '仍有 ctx.inject([agents]) 直调')
  assert.ok(src.includes('injectIfSupported'))
  assert.ok(src.includes("MAPLE_ABSENT_SERVICES = new Set(['jobs', 'compaction', 'agents'])"))
})

test('Maple 宿主不直接探测 jobs（走 optional 保护）', () => {
  assert.ok(!src.includes("ctx.get('jobs')"), "仍有 ctx.get('jobs') 直调")
  assert.ok(src.includes("optional(ctx, 'jobs')"))
})

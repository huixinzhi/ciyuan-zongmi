import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')

test('Maple 宿主不 inject 缺失的 jobs / compaction / agents', () => {
  assert.ok(!/ctx\.inject\(\s*\[\s*['"]jobs['"]/.test(src), '仍有 ctx.inject([jobs]) 直调')
  assert.ok(!/ctx\.inject\(\s*\[\s*['"]compaction['"]/.test(src), '仍有 ctx.inject([compaction]) 直调')
  assert.ok(!/ctx\.inject\(\s*\[\s*['"]agents['"]/.test(src), '仍有 ctx.inject([agents]) 直调')
  assert.ok(src.includes('injectIfSupported'))
  assert.ok(/MAPLE_ABSENT_SERVICES\s*=\s*new Set\(\s*\[\s*['"]jobs['"]\s*,\s*['"]compaction['"]\s*,\s*['"]agents['"]\s*\]\s*\)/.test(src))
})

test('Maple 宿主不直接探测 jobs（走 optional 保护）', () => {
  assert.ok(!/ctx\.get\(\s*['"]jobs['"]\s*\)/.test(src), "仍有 ctx.get('jobs') 直调")
  assert.ok(/optional\(\s*ctx\s*,\s*['"]jobs['"]\s*\)/.test(src))
})

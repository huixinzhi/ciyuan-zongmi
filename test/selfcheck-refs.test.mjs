import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, existsSync } from 'node:fs'

test('自检静态脚本只引用 verify-static.mjs', () => {
  const s = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(!s.includes('scripts/test-static.mjs'))
  assert.ok(s.includes('scripts/verify-static.mjs'))
  for (const line of s.split('\n').filter((l) => /staticScript|scripts\/verify-static/.test(l))) assert.ok(!line.includes('test-static'), line)
  assert.ok(existsSync(new URL('../scripts/verify-static.mjs', import.meta.url)))
})

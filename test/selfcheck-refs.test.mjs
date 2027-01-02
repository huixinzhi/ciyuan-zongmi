import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, existsSync } from 'node:fs'

test('自检静态脚本只引用 verify-static.mjs', () => {
  // 自检逻辑在 M4-2 抽到 lib/selfcheck.mjs，文本断言同步检查该文件
  const s = readFileSync(new URL('../lib/selfcheck.mjs', import.meta.url), 'utf8')
  assert.ok(!s.includes('scripts/test-static.mjs'))
  assert.ok(s.includes('scripts/verify-static.mjs'))
  for (const line of s.split('\n').filter((l) => /staticScript|scripts\/verify-static/.test(l))) assert.ok(!line.includes('test-static'), line)
  assert.ok(existsSync(new URL('../scripts/verify-static.mjs', import.meta.url)))
})

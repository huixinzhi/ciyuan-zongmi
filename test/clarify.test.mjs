import assert from 'node:assert/strict'
import test from 'node:test'
import { buildClarify } from '../lib/clarify.mjs'

test('clarify 每题带默认答案与跳过后果', () => {
  const cl = buildClarify('弄一下')
  assert.ok(cl.questions.length >= 3)
  assert.ok(cl.questions.every((q) => q.default && q.skipEffect))
})

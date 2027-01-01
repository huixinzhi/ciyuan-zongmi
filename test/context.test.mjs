import assert from 'node:assert/strict'
import test from 'node:test'
import { needsCompaction } from '../lib/context.mjs'

test('自动压缩按 70k tokens 触发，不再按 60 条消息触发', () => {
  assert.equal(needsCompaction({ ctxStats: { tokens: 69999, msgs: 200, stale: false } }), false)
  assert.equal(needsCompaction({ ctxStats: { tokens: 70000, msgs: 3, stale: false } }), true)
  assert.equal(needsCompaction({ ctxStats: { tokens: 100000, msgs: 50, stale: true } }), false)
})

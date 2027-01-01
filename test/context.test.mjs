import assert from 'node:assert/strict'
import test from 'node:test'
import { needsCompaction } from '../lib/context.mjs'

test('自动压缩按 128k tokens 触发，不再按 60 条消息触发', () => {
  assert.equal(needsCompaction({ ctxStats: { tokens: 127999, msgs: 200, stale: false } }), false)
  assert.equal(needsCompaction({ ctxStats: { tokens: 128000, msgs: 3, stale: false } }), true)
  assert.equal(needsCompaction({ ctxStats: { tokens: 200000, msgs: 50, stale: true } }), false)
})

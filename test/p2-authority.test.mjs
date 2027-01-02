// P2 分级授权：authority 默认 tiered，类别分级 read / operate / exec / high。
import test from 'node:test'
import assert from 'node:assert/strict'
import { AUTHORITY_MODES, normalizeAuthority, authorityTier } from '../lib/authority.mjs'
import { getPolicy } from '../lib/tool-policy.mjs'

test('P2 分级授权：三种模式，非法值与未传回退 tiered', () => {
  assert.deepEqual([...AUTHORITY_MODES], ['tiered', 'full', 'ask'])
  assert.equal(normalizeAuthority(undefined), 'tiered')
  assert.equal(normalizeAuthority('full'), 'full')
  assert.equal(normalizeAuthority('ask'), 'ask')
  assert.equal(normalizeAuthority('bogus'), 'tiered')
})

test('P2 分级授权：按类别分 read / operate / exec / high', () => {
  assert.equal(authorityTier(getPolicy('read').categories), 'read')
  assert.equal(authorityTier(getPolicy('write').categories), 'operate')
  assert.equal(authorityTier(getPolicy('web_search').categories), 'operate')
  assert.equal(authorityTier(getPolicy('bash').categories), 'exec')
  assert.equal(authorityTier(getPolicy('mcp__phone__tap').categories), 'exec')
  assert.equal(authorityTier(getPolicy('remove_file').categories), 'high')
  assert.equal(authorityTier([]), 'operate')
})

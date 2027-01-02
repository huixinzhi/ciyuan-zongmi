// P2 分级授权：authority 默认 tiered，类别分级 read / operate / exec / high。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AUTHORITY_MODES, normalizeAuthority, authorityTier } from '../lib/authority.mjs'
import { getPolicy, evaluateTool, evaluateToolPolicy } from '../lib/tool-policy.mjs'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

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

test('P2 分级授权：tiered 按等级追加判权，full / 未传保持旧行为', () => {
  // web_search 策略 auth=['exec']（tier=operate）：full 只看 exec，tiered 另需 operate
  const authA = { exec: true, operate: false }
  assert.equal(evaluateTool({ name: 'web_search', auth: authA, authority: 'full' }).allow, true)
  assert.equal(evaluateTool({ name: 'web_search', auth: authA }).allow, true)
  assert.equal(evaluateTool({ name: 'web_search', auth: authA, authority: 'tiered' }).allow, false)
  // remove_file 策略 auth=['operate']（tier=high）：tiered 另需 exec
  const authB = { exec: false, operate: true }
  assert.equal(evaluateTool({ name: 'remove_file', auth: authB, authority: 'full' }).allow, true)
  assert.equal(evaluateTool({ name: 'remove_file', auth: authB, authority: 'tiered' }).allow, false)
  // 只读与全授不受影响
  assert.equal(evaluateTool({ name: 'read', auth: {}, authority: 'tiered' }).allow, true)
  assert.equal(evaluateTool({ name: 'bash', auth: { exec: true, operate: true }, authority: 'tiered' }).allow, true)
  // 带 code 的接线入口同样按 tier
  const p = evaluateToolPolicy({ name: 'web_search', auth: authA, authority: 'tiered' })
  assert.equal(p.allow, false)
  assert.equal(p.code, 'tier-denied')
  assert.equal(evaluateToolPolicy({ name: 'web_search', auth: authA, authority: 'full' }).allow, true)
})

async function bootAuthority(sid, authority, grant) {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-authority-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, { authority })
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  h.guard({ name: 'read', arguments: { path: 'README.md' }, agent: { session: { id: sid } } })
  await new Promise((r) => setTimeout(r, 40))
  return h
}

test('P2 分级授权端到端：tiered 撤操作权后 web_search 被拒，full 仍放行', async () => {
  const grant = { exec: true, operate: false }
  const t = await bootAuthority('auth-tiered', 'tiered', grant)
  const denied = t.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: 'auth-tiered' } } })
  assert.ok(denied && /分级授权/.test(denied.reason || ''), `tiered 应拒绝并说明分级授权：${JSON.stringify(denied)}`)
  const f = await bootAuthority('auth-full', 'full', grant)
  const allowed = f.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: 'auth-full' } } })
  assert.ok(!allowed || !allowed.reason, `full 旧行为应放行：${JSON.stringify(allowed)}`)
})

test('P2 分级授权：evaluateTool 拒绝时带稳定 code（供审计）', () => {
  assert.equal(evaluateTool({ name: 'never_seen_tool' }).code, 'unknown-tool')
  assert.equal(evaluateTool({ name: 'bash', auth: { exec: false, operate: true } }).code, 'exec-revoked')
  assert.equal(evaluateTool({ name: 'todo_write', auth: { exec: true, operate: false } }).code, 'operate-revoked')
  assert.equal(evaluateTool({ name: 'web_search', auth: { exec: true, operate: false }, authority: 'tiered' }).code, 'tier-denied')
  assert.equal(evaluateTool({ name: 'web_search', mainKnown: false }).code, 'orphan-session')
  assert.equal(evaluateTool({ name: 'bash', auth: { exec: true, operate: true }, bootstrapped: false }).code, 'not-bootstrapped')
})

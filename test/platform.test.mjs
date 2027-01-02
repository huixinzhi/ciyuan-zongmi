import test from 'node:test'
import assert from 'node:assert/strict'
import { detectPlatform, detectHost, adapterFor, hasDshGoService, formatPlatform } from '../lib/platform.mjs'

const ctxWithDshGo = { get: (k) => (k === 'dshGo' ? {} : null) }

test('DSH-Go：有 dshGo 服务 + dsh-go 插件目录', () => {
  const r = detectPlatform({ ctx: ctxWithDshGo, env: { DSH_HOME: '/h' }, exists: (p) => p === '/h/dsh-go' })
  assert.equal(r.platform, 'dsh-go')
  assert.equal(r.hasDshGo, true)
  assert.match(r.source, /dshGo \+ dsh-go dir/)
})

test('Maple Code：有 dshGo 服务 + Maple 目录（无 dsh-go 目录）', () => {
  const r = detectPlatform({ ctx: ctxWithDshGo, env: { DSH_HOME: '/h', MAPLE_PLUGINS_DIR: '/mp' }, exists: (p) => p === '/mp/packages' })
  assert.equal(r.platform, 'maple-code')
  assert.match(r.source, /dshGo \+ maple dir/)
})

test('Maple Code：无 dshGo 服务但有 Maple 目录', () => {
  const r = detectPlatform({ ctx: {}, env: { DSH_HOME: '/h', MAPLE_PLUGINS_DIR: '/mp' }, exists: (p) => p === '/mp/plugins.json' })
  assert.equal(r.platform, 'maple-code')
  assert.equal(r.hasDshGo, false)
})

test('DSH 桌面 / CLI：无 dshGo 服务也无 Maple 目录', () => {
  const r = detectPlatform({ ctx: {}, env: { DSH_HOME: '/h' }, exists: () => false })
  assert.equal(r.platform, 'dsh-desktop')
  assert.equal(r.source, 'default')
})

test('ZONGMI_PLATFORM 可显式覆盖', () => {
  const r = detectPlatform({ ctx: ctxWithDshGo, env: { ZONGMI_PLATFORM: 'dsh-desktop' }, exists: () => false })
  assert.equal(r.platform, 'dsh-desktop')
  assert.equal(r.source, 'env')
})

test('适配器契约：三平台各自的能力差异', () => {
  assert.equal(adapterFor('dsh-go').hasUi, true)
  assert.equal(adapterFor('maple-code').hasUi, true)
  assert.equal(adapterFor('dsh-desktop').hasUi, false)
  assert.equal(adapterFor('dsh-desktop').storage, 'file')
  assert.ok(adapterFor('maple-code').absentServices.includes('jobs'))
  assert.equal(adapterFor('maple-code').subagentHint, 'subagent_type')
  assert.equal(adapterFor('dsh-desktop').subagentHint, 'subagent')
  assert.equal(adapterFor('dsh-go').toolStyle, 'dsh')
  assert.equal(adapterFor('maple-code').toolStyle, 'maple')
})

test('detectHost 返回适配器；ctx.get 抛错不崩', () => {
  const host = detectHost({ ctx: { get: () => { throw new Error('boom') } }, env: {}, exists: () => false })
  assert.equal(host.platform, 'dsh-desktop')
  assert.equal(host.adapter.platform, 'dsh-desktop')
  assert.equal(hasDshGoService({ get: () => { throw new Error('x') } }), false)
  assert.equal(formatPlatform(host), 'DSH 桌面 / CLI（default）')
})

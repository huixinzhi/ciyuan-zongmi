// P2 目标绑定一次性授权。
import test from 'node:test'
import assert from 'node:assert/strict'
import { ONCE_AUTH_KINDS, onceAuthNeed, onceAuthTarget, grantOnceAuth, checkOnceAuth } from '../lib/once-auth.mjs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'

test('P2 一次性授权：识别删除 / 发布 / 生产操作', () => {
  assert.deepEqual([...ONCE_AUTH_KINDS], ['delete', 'publish', 'prod'])
  assert.equal(onceAuthNeed({ name: 'rm', categories: ['delete'] }), 'delete')
  assert.equal(onceAuthNeed({ name: 'bash', text: 'kubectl apply -f deploy.yaml' }), 'publish')
  assert.equal(onceAuthNeed({ name: 'bash', text: 'deploy to production' }), 'publish')
  assert.equal(onceAuthNeed({ name: 'bash', text: 'echo 生产环境' }), 'prod')
  assert.equal(onceAuthNeed({ name: 'read', categories: ['read'], text: 'hello' }), '')
})

test('P2 一次性授权：目标抽取优先级', () => {
  assert.equal(onceAuthTarget({ args: { path: '/tmp/a.txt', command: 'rm /tmp/a.txt' } }), '/tmp/a.txt')
  assert.equal(onceAuthTarget({ args: { branch: 'release/x' } }), 'release/x')
  assert.equal(onceAuthTarget({ args: {}, text: 'kubectl apply -f x' }), 'kubectl apply -f x')
})

test('P2 一次性授权：目标不匹配拒绝、匹配一次消耗、通配/空目标不再放行', () => {
  const list = grantOnceAuth([], { kind: 'delete', target: '/tmp/x' })
  assert.equal(checkOnceAuth(list, { kind: 'delete', target: '/tmp/y' }).ok, false)
  const hit = checkOnceAuth(list, { kind: 'delete', target: '/tmp/x' })
  assert.equal(hit.ok, true)
  assert.equal(hit.rest.length, 0)
  assert.equal(checkOnceAuth(hit.rest, { kind: 'delete', target: '/tmp/x' }).ok, false)
  const any = grantOnceAuth([], { kind: 'publish', target: 'prod-main' })
  assert.equal(checkOnceAuth(any, { kind: 'publish', target: 'prod-main' }).ok, true)
  // 复核 R1：'*' 与空目标不得匹配任意目标
  assert.equal(checkOnceAuth([{ id: 'A1', kind: 'delete', target: '*' }], { kind: 'delete', target: '/tmp/x' }).ok, false)
  assert.equal(checkOnceAuth([{ id: 'A2', kind: 'delete', target: '' }], { kind: 'delete', target: '/tmp/x' }).ok, false)
  assert.equal(checkOnceAuth([{ id: 'A3', kind: 'delete', target: '/tmp/x' }], { kind: 'delete', target: '' }).ok, false)
  assert.throws(() => grantOnceAuth([], { kind: 'bogus', target: 'x' }), /无效/)
  assert.throws(() => grantOnceAuth([], { kind: 'delete', target: '  ' }), /绑定目标/)
})

test('P2 一次性授权：bash 文本里的删除命令也识别为 delete（防绕过）', () => {
  for (const text of ['rm -rf /tmp/x', 'rm /tmp/x', 'rmdir /tmp/dir', 'git rm a.txt', 'sudo rm /tmp/x', 'ls && rm /tmp/x']) {
    assert.equal(onceAuthNeed({ name: 'bash', categories: ['exec'], text }), 'delete', text)
  }
  assert.equal(onceAuthNeed({ name: 'bash', categories: ['exec'], text: 'echo hi' }), '')
  assert.equal(onceAuthNeed({ name: 'bash', categories: ['exec'], text: 'grep rm file.txt' }), '')
  assert.equal(onceAuthNeed({ name: 'bash', categories: ['exec'], text: 'grep rmdir file.txt' }), '')
})

test('P2 端到端：bash {command:"rmdir /tmp/x"} 经 guard 触发一次性授权，授权后放行一次再消耗', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-once-e2e-'))
  process.env.DSH_HOME = dir
  const sid = 'once-e2e'
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  h.guard({ name: 'read', arguments: { path: 'README.md' }, agent: { session: { id: sid } } })
  await new Promise((r) => setTimeout(r, 40))
  const call = (command) => h.guard({ name: 'bash', arguments: { command }, agent: { session: { id: sid } } })
  const denied = call('rmdir /tmp/x')
  assert.ok(denied && /一次性授权/.test(denied.reason || ''), `应要求一次性授权：${JSON.stringify(denied)}`)
  const grant = await h.callCommand('zongmi', 'authorize delete rmdir /tmp/x', sid)
  assert.equal(grant.kind, 'success', JSON.stringify(grant))
  const ok = call('rmdir /tmp/x')
  assert.ok(!ok || !ok.reason, `授权后应放行一次：${JSON.stringify(ok)}`)
  const again = call('rmdir /tmp/x')
  assert.ok(again && /一次性授权/.test(again.reason || ''), `用后应再次被拒：${JSON.stringify(again)}`)
})

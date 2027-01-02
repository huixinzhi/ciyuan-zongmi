// P2 目标绑定一次性授权。
import test from 'node:test'
import assert from 'node:assert/strict'
import { ONCE_AUTH_KINDS, onceAuthNeed, onceAuthTarget, grantOnceAuth, checkOnceAuth } from '../lib/once-auth.mjs'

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

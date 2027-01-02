// M2 hash：sha256 与 Node crypto 参考实现一致（字符串 UTF-8 与 Buffer），并锁已知向量。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sha256 } from '../lib/hash.mjs'

const ref = (d) => createHash('sha256').update(d).digest('hex')

test('hash：sha256 与参考实现一致（已知向量 abc）', () => {
  assert.equal(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(sha256('abc'), ref('abc'))
})

test('hash：字符串默认 UTF-8 与 Buffer 输入一致', () => {
  const buf = Buffer.from('证据 sha 测试', 'utf8')
  assert.equal(sha256(buf), ref(buf))
  assert.equal(sha256('证据 sha 测试'), ref(Buffer.from('证据 sha 测试', 'utf8')))
  assert.equal(sha256(''), ref(''))
})

test('hash：Buffer 输入不经过 String 化，逐字节一致', () => {
  const buf = Buffer.from([1, 2, 3, 255])
  assert.equal(sha256(buf), ref(buf))
  assert.equal(sha256('123'), ref('123'))
})

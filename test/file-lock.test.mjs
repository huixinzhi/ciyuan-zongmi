// M1 file-lock：锁互斥、释放、陈旧锁清理、超时文案前缀、sleepSync 可调用。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, utimesSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireFileLock, sleepSync } from '../lib/file-lock.mjs'

test('file-lock：acquire/release 互斥（同进程二次获取超时、释放后可再取）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-lock-'))
  const lock = join(dir, 'x.lock')
  const release = acquireFileLock(lock, { timeoutMs: 200 })
  assert.ok(existsSync(lock), '锁文件应存在')
  assert.throws(() => acquireFileLock(lock, { timeoutMs: 60, timeoutPrefix: '证据存储锁等待超时：' }), /证据存储锁等待超时：/)
  release()
  assert.ok(!existsSync(lock), '释放后锁文件应删除')
  const r2 = acquireFileLock(lock, { timeoutMs: 200 })
  r2()
})

test('file-lock：陈旧锁按 mtime 清理后可以获取', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-lock-'))
  const lock = join(dir, 'stale.lock')
  writeFileSync(lock, '999 0')
  const old = new Date(Date.now() - 60000)
  utimesSync(lock, old, old)
  const release = acquireFileLock(lock, { timeoutMs: 500, staleMs: 1000 })
  assert.ok(existsSync(lock))
  release()
})

test('file-lock：默认超时文案与 sleepSync 安全', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-lock-'))
  const lock = join(dir, 'default.lock')
  const release = acquireFileLock(lock, { timeoutMs: 100000 })
  assert.throws(() => acquireFileLock(lock, { timeoutMs: 60 }), /文件锁等待超时：/)
  release()
  assert.doesNotThrow(() => sleepSync(1))
})

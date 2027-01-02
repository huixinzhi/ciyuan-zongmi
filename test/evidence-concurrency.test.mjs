import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEvidenceStore } from '../lib/evidence.mjs'

const EV = fileURLToPath(new URL('../lib/evidence.mjs', import.meta.url))

function writer(dir, secret, count) {
  return new Promise((resolve, reject) => {
    const code = [
      `import { createEvidenceStore } from ${JSON.stringify(EV)}`,
      `const store = createEvidenceStore({ dir: ${JSON.stringify(dir)}, secret: ${JSON.stringify(secret)} })`,
      `for (let i = 0; i < ${count}; i++) store.record({ kind: 'tool-result', tool: 'bash', cmd: 'echo ' + i, sessionId: 's' })`,
    ].join('\n')
    const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'ignore', 'pipe'] })
    let err = ''
    child.stderr.on('data', (d) => { err += d })
    child.on('error', reject)
    child.on('exit', (code) => { if (code === 0) resolve(); else reject(new Error('writer exit ' + code + ': ' + err)) })
  })
}

test('P1 evidence：多进程并发写，id 不重复、链完整、条数正确', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-ev-conc-'))
  const secret = 'conc-secret'
  const store = createEvidenceStore({ dir, secret })
  const N = 6
  const M = 20
  await Promise.all(Array.from({ length: N }, () => writer(dir, secret, M)))
  const records = store.list()
  assert.equal(records.length, N * M, '并发写入的条数应为 ' + (N * M))
  assert.equal(new Set(records.map((r) => r.id)).size, N * M, '证据 id 不得重复')
  const chain = store.verifyChain()
  assert.equal(chain.ok, true, '并发写入后哈希链应完整：' + JSON.stringify(chain))
})

test('P1 evidence：写入失败必须抛错，不能返回成功证据', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-ev-fail-'))
  mkdirSync(join(dir, 'evidence.jsonl'))
  const store = createEvidenceStore({ dir, secret: 'fail-secret' })
  assert.throws(() => store.record({ kind: 'tool-result', tool: 'bash', cmd: 'echo fail' }))
  assert.equal(store.list().length, 0)
})

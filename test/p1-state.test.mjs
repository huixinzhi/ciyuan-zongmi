// P1 文件存储：并发 writeCheckpoint 不丢更新。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createStateStore } from '../lib/state-store.mjs'

const MOD = new URL('../lib/state-store.mjs', import.meta.url).href

function worker(dir, id) {
  const code = `
import { createStateStore } from ${JSON.stringify(MOD)};
const store = createStateStore({ dir: process.env.ST_DIR });
for (let i = 0; i < 40; i++) store.writeCheckpoint('sess', { worker: Number(process.env.ST_WORKER), n: i });
`
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], {
      env: { ...process.env, ST_DIR: dir, ST_WORKER: String(id) },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('error', reject)
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error('worker ' + id + ' exit ' + c + ': ' + err))))
  })
}

test('P1 state：多进程并发 writeCheckpoint 不丢更新（rev 应到 20）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-state-'))
  await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((i) => worker(dir, i)))
  const store = createStateStore({ dir })
  const cp = store.readCheckpoint('sess')
  assert.ok(cp)
  assert.equal(cp.rev, 320, 'rev 应等于并发写入总次数（无锁时会丢更新）')
})

test('P1 state：expectedRev 冲突时返回冲突且不覆盖', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-state-c-'))
  const store = createStateStore({ dir })
  const a = store.writeCheckpoint('s2', { v: 1 }, { expectedRev: 0 })
  assert.equal(a.ok, true)
  assert.equal(a.rev, 1)
  const stale = store.writeCheckpoint('s2', { v: 2 }, { expectedRev: 0 })
  assert.equal(stale.ok, false)
  assert.equal(stale.conflict, true)
  const cp = store.readCheckpoint('s2')
  assert.equal(cp.rev, 1)
  assert.deepEqual(cp.state, { v: 1 })
})

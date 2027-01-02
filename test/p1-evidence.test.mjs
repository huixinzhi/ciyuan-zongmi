// P1 证据：跨进程互斥、写入失败不返回成功、三级证据 tier。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createEvidenceStore } from '../lib/evidence.mjs'

const SECRET = 'p1-test-secret'
const MOD = new URL('../lib/evidence.mjs', import.meta.url).href

function worker(dir, id) {
  const code = `
import { createEvidenceStore } from ${JSON.stringify(MOD)};
const store = createEvidenceStore({ dir: process.env.EV_DIR, secret: process.env.EV_SECRET });
for (let i = 0; i < 5; i++) store.record({ kind: 'execution', worker: Number(process.env.EV_WORKER), n: i });
`
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], {
      env: { ...process.env, EV_DIR: dir, EV_SECRET: SECRET, EV_WORKER: String(id) },
      stdio: ['ignore', 'ignore', 'pipe'],
    })
    let err = ''
    p.stderr.on('data', (d) => { err += d })
    p.on('error', reject)
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('worker ' + id + ' exit ' + code + ': ' + err))))
  })
}

test('P1 evidence：多进程并发 record 后 id 唯一、哈希链完整', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-ev-'))
  await Promise.all([0, 1, 2, 3].map((i) => worker(dir, i)))
  const store = createEvidenceStore({ dir, secret: SECRET })
  const list = store.list()
  assert.equal(list.length, 20)
  assert.equal(new Set(list.map((r) => r.id)).size, 20, '证据 id 必须唯一')
  const chain = store.verifyChain()
  assert.equal(chain.ok, true, JSON.stringify(chain))
  for (let i = 1; i < list.length; i++) assert.equal(list[i].prevHash, list[i - 1].hash, 'prevHash 必须等于上一条 hash')
})

test('P1 evidence：写入失败不能返回成功证据', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-ev-fail-'))
  const store = createEvidenceStore({ dir, secret: SECRET })
  mkdirSync(join(dir, 'evidence.jsonl'))
  assert.throws(() => store.record({ kind: 'execution', n: 1 }))
})

test('P1 evidence：三级证据 tier（execution / artifact / acceptance）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-p1-tier-'))
  const store = createEvidenceStore({ dir, secret: SECRET })
  const a = store.record({ kind: 'execution', tier: 'execution' })
  const b = store.record({ kind: 'artifact', tier: 'artifact', artifact: 'out.txt' })
  const c = store.record({ kind: 'acceptance', tier: 'acceptance', goal: 'g1' })
  assert.equal(a.tier, 'execution')
  assert.equal(b.tier, 'artifact')
  assert.equal(c.tier, 'acceptance')
  assert.equal(store.verifyChain().ok, true)
  // 不传 tier 时按 kind 推断，不破坏旧调用
  const d = store.record({ kind: 'tool-result', tool: 'bash' })
  assert.equal(d.tier, 'execution')
})

// 统一事件存储：append-only JSONL + 文件锁（并发写保护）+ 哈希链（防篡改）+ 序号连续校验。
import { createHash } from 'node:crypto'
import { readFileSync, appendFileSync, existsSync, mkdirSync, openSync, closeSync, unlinkSync, statSync, writeFileSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'

const sha = (s) => createHash('sha256').update(String(s)).digest('hex')
const GENESIS = '0'.repeat(64)

function sleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch {}
}

export function createEventLog({ dir = '', file = '', lockStaleMs = 8000 } = {}) {
  const path = file || join(dir, 'events.jsonl')
  const lock = path + '.lock'
  let cache = null

  function readLines() {
    try { return readFileSync(path, 'utf8').split('\n').filter(Boolean) } catch { return [] }
  }
  function load() {
    if (cache) return cache
    const lines = readLines()
    let seq = 0
    let lastHash = GENESIS
    for (const l of lines) {
      try { const e = JSON.parse(l); if (Number.isInteger(e.seq)) { seq = e.seq; lastHash = e.hash || lastHash } } catch {}
    }
    cache = { seq, lastHash }
    return cache
  }
  function withLock(fn) {
    try { mkdirSync(dirname(path), { recursive: true }) } catch {}
    let fd = null
    for (let attempt = 0; attempt < 5; attempt++) {
      try { fd = openSync(lock, 'wx'); break } catch (e) {
        if (e.code !== 'EEXIST') break
        try {
          const st = statSync(lock)
          if (Date.now() - st.mtimeMs > lockStaleMs) { unlinkSync(lock); continue }
        } catch {}
        sleepSync(15)
      }
    }
    try { return fn() } finally {
      if (fd !== null) { try { closeSync(fd) } catch {}; try { unlinkSync(lock) } catch {} }
    }
  }
  function append(event = {}) {
    return withLock(() => {
      const c = load()
      const seq = c.seq + 1
      const base = { seq, prev: c.lastHash, at: new Date().toISOString(), ...event }
      const hash = sha(c.lastHash + '|' + JSON.stringify(base))
      const line = JSON.stringify({ ...base, hash })
      appendFileSync(path, line + '\n')
      c.seq = seq
      c.lastHash = hash
      return { ...base, hash }
    })
  }
  function read({ limit = 1000 } = {}) {
    return readLines().slice(-limit).map((l) => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
  }
  function verify() {
    const lines = readLines()
    let prev = GENESIS
    let seq = 0
    for (let i = 0; i < lines.length; i++) {
      let e
      try { e = JSON.parse(lines[i]) } catch { return { ok: false, brokenAt: i + 1, reason: `第 ${i + 1} 行不是合法 JSON` } }
      if (e.seq !== seq + 1) return { ok: false, brokenAt: i + 1, reason: `序号断裂（期望 ${seq + 1}，实际 ${e.seq}）` }
      if (e.prev !== prev) return { ok: false, brokenAt: i + 1, reason: '前序哈希断裂' }
      const { hash, ...rest } = e
      if (sha(prev + '|' + JSON.stringify(rest)) !== hash) return { ok: false, brokenAt: i + 1, reason: '内容哈希不匹配（疑被篡改）' }
      prev = hash
      seq = e.seq
    }
    return { ok: true, count: seq, lastHash: prev }
  }
  function stats() {
    const v = verify()
    return { path, count: v.count || 0, chainOk: v.ok === true, lastHash: v.lastHash || GENESIS }
  }
  return { path, append, read, verify, stats, load }
}

// 原子写 JSON 文件：同目录临时文件 + rename（读方要么看到旧文件，要么看到新文件）。
export function writeJsonAtomic(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, JSON.stringify(data, null, 2))
  renameSync(tmp, file)
}

export { GENESIS }

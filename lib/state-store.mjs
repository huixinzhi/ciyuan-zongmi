// 原子状态检查点：每个 sid 一个 JSON 文件，先写 .tmp 再 renameSync 落盘；
// rev 单调递增，expectedRev 不一致时返回冲突，不覆盖已有状态。
import fs from 'node:fs'
import path from 'node:path'

function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch {} }
function acquireFileLock(lockFile, { timeoutMs = 8000, staleMs = 15000 } = {}) {
  const start = Date.now()
  for (;;) {
    try {
      const fd = fs.openSync(lockFile, 'wx')
      try { fs.writeFileSync(fd, String(process.pid) + ' ' + Date.now(), 'utf8') } catch {}
      fs.closeSync(fd)
      return () => { try { fs.unlinkSync(lockFile) } catch {} }
    } catch (e) {
      if (e && e.code !== 'EEXIST') throw e
      try {
        const st = fs.statSync(lockFile)
        if (Date.now() - st.mtimeMs > staleMs) { try { fs.unlinkSync(lockFile) } catch {}; continue }
      } catch {}
      if (Date.now() - start > timeoutMs) throw new Error('状态存储锁等待超时：' + lockFile)
      sleepSync(2 + Math.floor(Math.random() * 8))
    }
  }
}

// 只保留 [A-Za-z0-9._-]，其余字符换成下划线，防止路径穿越与非法文件名。
export function safeSid(sid) {
  return String(sid ?? '').replace(/[^A-Za-z0-9._-]/g, '_')
}

export function createStateStore({ dir } = {}) {
  if (!dir) throw new Error('createStateStore 需要 dir 参数')
  const fileOf = (sid) => path.join(dir, `state-${safeSid(sid)}.json`)

  // 读取并校验落盘结构；文件不存在、JSON 损坏或结构不对一律返回 null（不抛）。
  function readParsed(file) {
    try {
      if (!fs.existsSync(file)) return null
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
      if (!Number.isFinite(parsed.rev)) return null
      return parsed
    } catch {
      return null
    }
  }

  // 返回 { rev, sid, at, state } 或 null。
  function readCheckpoint(sid) {
    const parsed = readParsed(fileOf(sid))
    if (!parsed) return null
    return { rev: parsed.rev, sid: parsed.sid ?? String(sid ?? ''), at: parsed.at, state: parsed.state }
  }

  // 原子写入检查点：{ rev, sid, at, state }；成功返回 { ok:true, rev }。
  // 已有文件 rev 与传入 expectedRev 都存在且不等时返回 { ok:false, conflict:true, rev: existingRev }。
  function writeCheckpoint(sid, state, options = {}) {
    const expectedRev = options?.expectedRev
    const file = fileOf(sid)
    fs.mkdirSync(dir, { recursive: true })
    const release = acquireFileLock(file + '.lock')
    try {
      const existing = readParsed(file)
      const existingRev = existing ? existing.rev : 0
      const hasExpected = expectedRev !== undefined && expectedRev !== null
      if (existing && hasExpected && Number(expectedRev) !== existingRev) {
        return { ok: false, conflict: true, rev: existingRev }
      }
      const rev = existingRev + 1
      const record = { rev, sid: String(sid ?? ''), at: new Date().toISOString(), state }
      const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`
      try {
        fs.writeFileSync(tmp, JSON.stringify(record), 'utf8')
        fs.renameSync(tmp, file)
      } catch (err) {
        try { fs.unlinkSync(tmp) } catch { /* 临时文件清理失败不掩盖原错误 */ }
        throw err
      }
      return { ok: true, rev }
    } finally {
      release()
    }
  }

  // 列出目录下所有有效检查点（损坏文件跳过），按文件名稳定排序。
  function listCheckpoints() {
    if (!fs.existsSync(dir)) return []
    let names = []
    try {
      names = fs.readdirSync(dir)
    } catch {
      return []
    }
    const out = []
    for (const name of names.filter((n) => /^state-.*\.json$/.test(n)).sort()) {
      const parsed = readParsed(path.join(dir, name))
      if (!parsed) continue
      out.push({
        rev: parsed.rev,
        sid: parsed.sid ?? name.slice('state-'.length, -'.json'.length),
        at: parsed.at,
        state: parsed.state,
      })
    }
    return out
  }

  // 删除检查点：删掉了返回 true，本来就不存在返回 false。
  function removeCheckpoint(sid) {
    try {
      fs.unlinkSync(fileOf(sid))
      return true
    } catch (err) {
      if (err && err.code === 'ENOENT') return false
      throw err
    }
  }

  return { writeCheckpoint, readCheckpoint, listCheckpoints, removeCheckpoint }
}

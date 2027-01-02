// 跨进程文件锁（P1 证据/状态存储共用）：openSync(lock,'wx') 互斥，陈旧锁按 mtime 清理，超时抛错。
// 从 lib/evidence.mjs 与 lib/state-store.mjs 抽出同一实现；timeoutPrefix 保留各自原超时文案，行为不变。
import { openSync, writeFileSync, closeSync, unlinkSync, statSync } from 'node:fs'

export function sleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } catch {}
}

export function acquireFileLock(lockFile, { timeoutMs = 8000, staleMs = 15000, timeoutPrefix = '文件锁等待超时：' } = {}) {
  const start = Date.now()
  for (;;) {
    try {
      const fd = openSync(lockFile, 'wx')
      try { writeFileSync(fd, String(process.pid) + ' ' + Date.now(), 'utf8') } catch {}
      closeSync(fd)
      return () => { try { unlinkSync(lockFile) } catch {} }
    } catch (e) {
      if (e && e.code !== 'EEXIST') throw e
      try {
        const st = statSync(lockFile)
        if (Date.now() - st.mtimeMs > staleMs) { try { unlinkSync(lockFile) } catch {}; continue }
      } catch {}
      if (Date.now() - start > timeoutMs) throw new Error(timeoutPrefix + lockFile)
      sleepSync(2 + Math.floor(Math.random() * 8))
    }
  }
}

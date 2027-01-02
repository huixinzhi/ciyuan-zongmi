// 子进程：循环 writeCheckpoint，供边界测试在写入中途 SIGKILL 后验证状态文件仍完整（tmp+rename 原子写）。
import { createStateStore } from '../lib/state-store.mjs'

const [dir, sid] = process.argv.slice(2)
if (!dir || !sid) { console.error('usage: node scripts/kill-mid-write.mjs <dir> <sid>'); process.exit(2) }
const store = createStateStore({ dir })
let n = 0
for (;;) {
  store.writeCheckpoint(sid, { n, pad: 'x'.repeat(4096) })
  n++
}

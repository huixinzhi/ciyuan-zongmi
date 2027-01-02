// 只读存储目录探针：在 Node 权限模型下运行（--permission，DSH_HOME 不在 allow-fs-write），
// 验证 guard 在无法写状态目录时不崩溃、只读放行、非只读被拒（fail-closed）。
// 用法：node --permission --allow-fs-read=* --allow-fs-write=<storeDir> scripts/ro-home-probe.mjs <home> <storeDir>
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from './mock-host.mjs'

const [home, storeDirArg] = process.argv.slice(2)
const storeDir = storeDirArg || mkdtempSync(join(tmpdir(), 'zmi-ro-store-'))
if (!home) { console.error('usage: node scripts/ro-home-probe.mjs <home> <storeDir>'); process.exit(2) }
process.env.DSH_HOME = home
const sid = 'ro-probe'
const h = makeHost(makeStorage(join(storeDir, 'store.json')), { dshGo: false })
apply(h.ctx, {})
for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
await new Promise((r) => setTimeout(r, 40))
let roReason = ''
try {
  const ro = h.guard({ name: 'read', arguments: { path: 'a' }, agent: { session: { id: sid } } })
  roReason = ro && ro.reason ? ro.reason : ''
} catch (e) { roReason = 'THREW:' + String(e && e.message ? e.message : e) }
let nonReadReason = ''
let threw = ''
try {
  const res = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } })
  nonReadReason = res && res.reason ? res.reason : ''
} catch (e) { threw = String(e && e.message ? e.message : e) }
console.log('RO_PROBE=' + JSON.stringify({ roAllow: !roReason, roReason, nonReadReason, threw }))

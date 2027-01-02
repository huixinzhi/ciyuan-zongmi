// 只读 store 探针：Node 权限模型下 DSH_HOME 可读但不可写（无 dshGo 桥，状态走本地文件回退存储）。
// 验证状态存储只读时 guard 不崩溃：只读放行、非只读被开工门禁拒绝（fail-closed），brief 写状态失败不抛。
// 用法：node --permission --allow-fs-read=* --allow-fs-write=<writeDir> scripts/ro-store-probe.mjs <home>
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from './mock-host.mjs'

const home = process.argv[2]
if (!home) { console.error('usage: node scripts/ro-store-probe.mjs <home>'); process.exit(2) }
const scratch = mkdtempSync(join(tmpdir(), 'zmi-ro-store-scratch-'))
process.env.DSH_HOME = home
const sid = 'ro-store-probe'
const h = makeHost(makeStorage(join(scratch, 'store.json')), { dshGo: false })
apply(h.ctx, {})

let briefOut = ''
let briefThrew = ''
try {
  const r = await h.callTool('zongmi_brief', { goal: '只读 store 探针' }, sid)
  briefOut = typeof r === 'string' ? r.slice(0, 120) : JSON.stringify(r ?? '').slice(0, 120)
} catch (e) { briefThrew = String(e && e.message ? e.message : e) }

let roReason = ''
try {
  const ro = h.guard({ name: 'read', arguments: { path: 'a' }, agent: { session: { id: sid } } })
  roReason = ro && ro.reason ? ro.reason : ''
} catch (e) { roReason = 'THREW:' + String(e && e.message ? e.message : e) }

let nonReadReason = ''
let secondNonReadReason = ''
let nonGatedReason = ''
let deviceReason = ''
let threw = ''
try {
  const res = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } })
  nonReadReason = res && res.reason ? res.reason : ''
  const second = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } })
  secondNonReadReason = second && second.reason ? second.reason : ''
  const nonGated = h.guard({ name: 'todo_write', arguments: { todos: [] }, agent: { session: { id: sid } } })
  nonGatedReason = nonGated && nonGated.reason ? nonGated.reason : ''
  const dev = h.guard({ name: 'mcp__phone__tap', arguments: {}, agent: { session: { id: sid } } })
  deviceReason = dev && dev.reason ? dev.reason : ''
} catch (e) { threw = String(e && e.message ? e.message : e) }

console.log('RO_STORE_PROBE=' + JSON.stringify({ roAllow: !roReason, roReason, nonReadReason, secondNonReadReason, nonGatedReason, deviceReason, threw, briefThrew, briefOut }))

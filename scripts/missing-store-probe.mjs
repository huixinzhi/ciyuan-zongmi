// 存储目录不存在探针：DSH_HOME 指向尚不存在的目录，无 dshGo 桥（走本地文件回退存储）。
// 验证首次写入自动创建状态目录并落盘、开工后非只读放行、只读放行、全程不抛异常。
// 用法：node scripts/missing-store-probe.mjs <parentDir>
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from './mock-host.mjs'

const parent = process.argv[2] || mkdtempSync(join(tmpdir(), 'zmi-missing-'))
const home = join(parent, 'missing-home')
process.env.DSH_HOME = home
const sid = 'missing-probe'
const h = makeHost(makeStorage(join(parent, 'store.json')), { dshGo: false })
apply(h.ctx, {})
const storeDir = join(home, 'ciyuan-zongmi')

let briefThrew = ''
try { await h.callTool('zongmi_brief', { goal: '存储目录不存在探针' }, sid) } catch (e) { briefThrew = String(e && e.message ? e.message : e) }
await new Promise((r) => setTimeout(r, 60))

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

const dirCreated = existsSync(storeDir)
const files = dirCreated ? readdirSync(storeDir).sort() : []
console.log('MISSING_STORE_PROBE=' + JSON.stringify({ dirCreated, files, roAllow: !roReason, roReason, nonReadReason, threw, briefThrew }))

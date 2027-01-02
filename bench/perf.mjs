// 总秘性能基线：冷启动加载、三平台检测、调度评估、树形步骤、每轮 pre-step 注入长度。
// 运行：node bench/perf.mjs（只测量，不改状态）。
import { performance } from 'node:perf_hooks'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { detectPlatform } from '../lib/platform.mjs'
import { assessTask } from '../lib/dispatch.mjs'
import { addStep, renderSteps } from '../lib/steps.mjs'

function bench(name, fn, n = 2000) {
  for (let i = 0; i < 50; i++) fn(i) // 预热
  const t0 = performance.now()
  for (let i = 0; i < n; i++) fn(i)
  const ms = performance.now() - t0
  console.log(`${name}: ${n} 次 / ${ms.toFixed(1)} ms / 每次 ${((ms / n) * 1000).toFixed(1)} µs`)
}

const href = new URL('../index.js', import.meta.url).href
const cold = execFileSync(process.execPath, ['-e', `const t=performance.now();import(${JSON.stringify(href)}).then(()=>console.log((performance.now()-t).toFixed(1)))`], { encoding: 'utf8' }).trim()
console.log(`冷启动加载 index.js：${cold} ms`)
bench('detectPlatform（强制 maple-code）', () => detectPlatform({ ctx: {}, env: { ZONGMI_PLATFORM: 'maple-code' }, exists: () => false }), 5000)
bench('assessTask（3 件混合任务）', () => assessTask({ goal: '测试', tasks: [{ title: '写代码实现' }, { title: '写文档说明' }, { title: '测试验收' }] }), 2000)
bench('树形步骤（建 10 步 + 渲染）', () => {
  let s = []
  for (let i = 0; i < 10; i++) s = addStep(s, { title: '步骤 ' + i }).steps
  renderSteps(s)
}, 1000)

const dir = mkdtempSync(join(tmpdir(), 'zongmi-perf-'))
process.env.DSH_HOME = dir
process.env.ZONGMI_PLATFORM = 'dsh-go'
const sid = 'perf'
const storage = makeStorage(join(dir, 'store.json'))
storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], steps: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
const h = makeHost(storage)
apply(h.ctx, {})
const res = await h.preStep({ agent: { session: { id: sid } }, step: 1 }, { kind: 'enter', messages: [] })
const text = (res.messages || []).map((m) => m.content?.[0]?.text || '').join('\n')
console.log(`pre-step 每轮固定注入（空会话）：${text.length} 字符`)

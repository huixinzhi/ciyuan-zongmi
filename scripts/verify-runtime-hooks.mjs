// 用最小假宿主 ctx 实跑 index.js apply() 注册的真实 pre-step / guard 钩子。
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { apply } from '../index.js'

const SELF = fileURLToPath(import.meta.url)
const IS_CHILD = process.argv.includes('--child')
const SID = 'runtime-hook-session'
const agent = { session: { id: SID, header: {} } }

function makeStorage(file) {
  let data = {}
  try { data = JSON.parse(readFileSync(file, 'utf8')) || {} } catch {}
  const flush = () => writeFileSync(file, JSON.stringify(data))
  return {
    kind: 'file', dir: dirname(file),
    get: async (k) => data[k],
    set: async (k, v) => { data[k] = v; flush() },
    session: (sid) => ({
      get: async (k) => data[`s_${sid}__${k}`],
      set: async (k, v) => { data[`s_${sid}__${k}`] = v; flush() },
    }),
    raw: () => data,
  }
}

function makeHost(storage, extra = {}) {
  const handlers = new Map()
  const guards = []
  const warns = []
  const base = {
    get: (k) => (k === 'dshGo' ? { storage } : extra[k]),
    on: (ev, fn) => { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {} },
    inject: () => {},
    effect: (fn) => { try { return fn() } catch {} },
    tools: new Proxy({}, { get: (_t, k) => (k === 'guard' ? (fn) => { guards.push(fn) } : () => ({})) }),
    systemPrompt: { section: () => () => {} },
    commands: new Proxy({}, { get: () => () => ({}) }),
    logger: { warn: (msg) => { warns.push(String(msg)) } },
  }
  const ctx = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) })
  return {
    ctx, handlers, guards, warns,
    preStep: (payload, decision = { kind: 'enter', messages: [] }) => {
      const fn = handlers.get('agent/pre-step')?.[0]
      if (!fn) throw new Error('agent/pre-step 未注册')
      return fn(payload, async () => decision)
    },
  }
}

const textsOf = (decision) => (decision?.messages || [])
  .map((m) => (m?.content || []).map((c) => c?.text || '').join('')).join('\n')

const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`) }

async function childRun() {
  const i = process.argv.indexOf('--child')
  const file = process.argv[i + 1]
  const sid = process.argv[i + 2]
  const host = makeHost(makeStorage(file))
  apply(host.ctx, {})
  const d = await host.preStep({ step: 1, agent: { session: { id: sid, header: {} } } })
  console.log(textsOf(d).replace(/\n/g, ' ').slice(0, 500))
  process.exit(0)
}

async function main() {
  // 场景 1：12 步上限 + 5 小步 guard 门禁（真实 pre-step / guard）
  const dir1 = mkdtempSync(join(tmpdir(), 'zh-runtime-'))
  const file1 = join(dir1, 'store.json')
  const st1 = makeStorage(file1)
  st1.raw()[`s_${SID}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [] }
  writeFileSync(file1, JSON.stringify(st1.raw()))
  const h1 = makeHost(st1)
  apply(h1.ctx, {})
  const d1 = await h1.preStep({ step: 1, agent })
  const t1 = textsOf(d1)
  check('真实 pre-step 触发并注入回合提醒', t1.includes('回合提醒'), t1.slice(0, 50))
  check('假宿主已注册 guard', h1.guards.length === 1, `guards=${h1.guards.length} (${h1.warns.slice(0, 2).join(' | ')})`)
  const d12 = await h1.preStep({ step: 12, agent })
  const t12 = textsOf(d12)
  check('真实 pre-step 第 12 步注入步数上限提示', t12.includes('步数上限') && t12.includes('12/12'), t12.slice(0, 60))
  let allowed = 0, denied = ''
  for (let i = 0; i < 6; i++) {
    const r = h1.guards[0]({ name: 'bash', arguments: { command: 'echo hi' }, agent: { session: { id: SID } } })
    if (r && r.reason) { denied = r.reason; break }
    allowed++
  }
  check('真实 guard 到上限后放行 5 个小步再拒绝', allowed === 5 && denied.includes('步数上限'), `allow=${allowed} denied=${denied.slice(0, 40)}`)

  // 场景 2：650k 上下文提醒（真实 pre-step）
  const dir2 = mkdtempSync(join(tmpdir(), 'zh-runtime-'))
  const file2 = join(dir2, 'store.json')
  const st2 = makeStorage(file2)
  st2.raw()[`s_${SID}__state`] = {
    bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [],
    ctxStats: { tokens: 650000, msgs: 12, chars: 100, stale: false, window: 0, toolMsgs: 0, at: '' },
  }
  writeFileSync(file2, JSON.stringify(st2.raw()))
  const h2 = makeHost(st2, { tokenMeter: { measure: () => ({ totalTokens: 650000 }) } })
  apply(h2.ctx, {})
  const agent650 = { session: { id: SID, header: {}, deriveMessages: () => [{ role: 'user', content: 'hi' }] } }
  const d2 = await h2.preStep({ step: 1, agent: agent650 })
  const t2 = textsOf(d2)
  check('真实 pre-step 注入 650k 上下文提醒', t2.includes('650.0k') && t2.includes('/compact'), t2.slice(0, 80))

  // 场景 3：换实例读回同一份持久化存储（新 apply + 新 storage 实例）
  const dir3 = mkdtempSync(join(tmpdir(), 'zh-runtime-'))
  const file3 = join(dir3, 'store.json')
  const st3 = makeStorage(file3)
  st3.raw()[`s_${SID}__state`] = { bootstrapped: true, tasks: [{ id: 'T1', title: '读回测试', state: 'todo' }], vetoes: [], predictions: [], reviews: [], memory: [] }
  writeFileSync(file3, JSON.stringify(st3.raw()))
  const hA = makeHost(st3)
  apply(hA.ctx, {})
  await hA.preStep({ step: 1, agent })
  const disk = JSON.parse(readFileSync(file3, 'utf8'))[`s_${SID}__state`] || {}
  check('saveState 快照排除 liveTurn', disk.liveTurn === undefined && !('_loaded' in disk), `keys=${Object.keys(disk).slice(0, 8).join(',')}`)
  const hB = makeHost(makeStorage(file3))
  apply(hB.ctx, {})
  const dB = await hB.preStep({ step: 1, agent })
  check('新实例经真实 pre-step 读回磁盘状态', textsOf(dB).includes('未做完 1 件'), textsOf(dB).slice(0, 60))

  // 场景 4：杀进程后子进程经真实 pre-step 读回
  const out = execFileSync(process.execPath, [SELF, '--child', file3, SID], { encoding: 'utf8' })
  const childText = out.trim().split('\n').pop()
  check('杀进程后子进程经真实 pre-step 读回状态', childText.includes('未做完 1 件'), childText.slice(0, 60))

  const bad = results.filter((r) => !r.ok).length
  console.log(bad ? `FAILED ${bad}/${results.length}` : `ALL PASS (${results.length})`)
  process.exit(bad ? 1 : 0)
}

if (IS_CHILD) await childRun()
else await main()

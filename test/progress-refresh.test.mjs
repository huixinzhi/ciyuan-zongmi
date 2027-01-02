import assert from 'node:assert/strict'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as tick } from 'node:timers/promises'

const home = mkdtempSync(join(tmpdir(), 'ciyuan-progress-refresh-'))
process.env.DSH_HOME = home
process.on('exit', () => { try { rmSync(home, { recursive: true, force: true }) } catch {} })

const root = process.env.CIYUAN_ROOT || '/root/workspace/ciyuan-main-770.5ZZFmI'
const { apply } = await import(pathToFileURL(resolve(root, 'index.js')).href)

function boot() {
  const session = { id: 'progress-refresh-test' }
  const agent = { session, id: session.id }
  const scope = { sessionId: session.id }
  const storage = new Map()
  const refreshes = []
  let panelFeed = null
  const events = new Map()
  const tools = new Map()
  const store = {
    storage: {
      get: async () => undefined,
      session: sid => ({
        get: async k => structuredClone(storage.get(sid + k)),
        set: async (k, v) => storage.set(sid + k, structuredClone(v)),
      }),
    },
    panel: (_, d) => { panelFeed = d.data },
    strip: () => {},
    onBeforeSend: () => {},
    refresh: (feed, s) => { refreshes.push({ feed, s }) },
  }
  // 模拟 Maple Code：ctx.get('dshGo') 拿到的服务调 refresh 会抛错；inject 拿到的 dshCtx 才是对的对象
  const wrong = { storage: store.storage, refresh: () => { throw new Error('ctx.get 服务调 refresh 抛错') } }
  const ctx = {
    dshGo: wrong,
    get: k => (k === 'dshGo' ? wrong : ctx[k]),
    on: (k, f) => events.set(k, f),
    tools: { register: d => tools.set(d.name, d), guard() {} },
    systemPrompt: { section() {} },
    commands: { register() {} },
    inject: (deps, f) => { if (deps.includes('dshGo')) f({ dshGo: store }) },
    effect: f => f(),
  }
  apply(ctx, {})
  const view = () => {
    let blocks = []
    let release
    try { release = panelFeed(scope, x => { blocks = x.blocks }) } catch {}
    try { release?.() } catch {}
    return JSON.stringify(blocks || [])
  }
  return {
    session, agent,
    refreshes,
    call: (name, args = {}) => tools.get(name).execute(args, { agent }),
    view,
    preStep: () => events.get('agent/pre-step')({ agent, step: 1, messages: [] }, async () => ({ kind: 'enter', messages: [] })),
  }
}

test('brief 后第一件任务自动置 doing，面板显示当前行，pokeFeeds 走 inject 的 dshGoCtx', async () => {
  const h = boot()
  await tick(20)
  await h.call('zongmi_brief', { goal: '修一下任务进度不刷新', tasks: ['定位问题', '修改代码'] })
  await tick(20)
  const tasks = await h.call('zongmi_task', { action: 'list' })
  assert.match(tasks, /T1[\s\S]*?进行中|进行中[\s\S]*?T1/, 'brief 后第一件未完成任务应自动置为 doing')
  const panel = h.view()
  assert.match(panel, /当前：T1 · 进行中/, '面板进度段应显示当前任务行')
  assert.ok(h.refreshes.some(r => r.feed === 'strip'), 'pokeFeeds 应通过 inject 的 dshGoCtx 调 strip refresh')
  assert.ok(h.refreshes.some(r => r.feed === 'ciyuan-zongmi'), 'pokeFeeds 应通过 inject 的 dshGoCtx 调面板 refresh')
})

test('pre-step 第 1 步使 turns 自增', async () => {
  const h = boot()
  await tick(20)
  await h.call('zongmi_brief', { goal: '测试轮次自增', tasks: ['任务甲'] })
  await h.preStep()
  await tick(20)
  const st = await h.call('zongmi_status')
  assert.match(String(st), /第 1 轮/, 'pre-step 后 turns 应自增为第 1 轮')
})

test('pre-step 时无 doing 则把第一件 todo 任务置为 doing', async () => {
  const h = boot()
  await tick(20)
  await h.call('zongmi_brief', { goal: '测试任务自动开始', tasks: ['任务甲', '任务乙'] })
  await h.call('zongmi_task', { action: 'update', id: 'T1', state: 'todo', note: '先搁置' })
  await tick(20)
  await h.preStep()
  await tick(20)
  const list = await h.call('zongmi_task', { action: 'list' })
  assert.match(list, /T1[\s\S]*?进行中|进行中[\s\S]*?T1/, 'pre-step 应把第一件 todo 自动置为 doing')
})

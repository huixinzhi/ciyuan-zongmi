import assert from 'node:assert/strict'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as tick } from 'node:timers/promises'
import { makeEvidence } from './evidence-helper.mjs'

// 独立文件（独立进程）跑批次相关用例：避免与同文件其它用例共享模块级配置造成的面板时序干扰。
const fakeDshHome = mkdtempSync(join(tmpdir(), 'ciyuan-dsh-home-batch-'))
mkdirSync(join(fakeDshHome, 'profiles', 'web'), { recursive: true })
writeFileSync(join(fakeDshHome, 'profiles', 'web', 'package.json'), JSON.stringify({
  dependencies: { '@nanmicoder/dsh-agent-teams': '*', 'dsh-help-me-to-ask': '*' },
}))
process.env.DSH_HOME = fakeDshHome
process.on('exit', () => { try { rmSync(fakeDshHome, { recursive: true, force: true }) } catch {} })

const entry = process.env.CIYUAN_ROOT
  ? pathToFileURL(resolve(process.env.CIYUAN_ROOT, 'index.js'))
  : new URL('../lib/apply.mjs', import.meta.url)
const { apply } = await import(entry.href)

const BASELINE_DSH_HOME = process.env.DSH_HOME

function host(t, storage = new Map(), services = {}) {
  // 每个 host 实例独立 DSH_HOME：同进程多个用例共用 sid 'isolated-test'，检查点/事件落盘会相互污染
  const hostHome = mkdtempSync(join(tmpdir(), 'ciyuan-batch-host-'))
  process.env.DSH_HOME = hostHome
  t.after(() => {
    try { process.env.DSH_HOME = BASELINE_DSH_HOME } catch {}
    try { rmSync(hostHome, { recursive: true, force: true }) } catch {}
  })
  // 共存期也隔离：每个 host 的方法调用前先切回自己的 DSH_HOME
  const bindHome = (fn) => (...args) => { process.env.DSH_HOME = hostHome; return fn(...args) }
  const session = { id: 'isolated-test' }, agent = { session, id: session.id }
  const scope = { sessionId: session.id }, tools = new Map(), events = new Map()
  const go = {
    storage: {
      get: async () => undefined,
      session: sid => ({
        get: async k => structuredClone(storage.get(sid + k)),
        set: async (k, v) => storage.set(sid + k, structuredClone(v)),
      }),
    },
    panel: (_, d) => { go.panelFeed = d.data; go.actions = d.actions },
    strip: (_, f) => { go.stripFeed = f },
    onBeforeSend: f => { go.send = f },
  }
  const commands = new Map()
  const ctx = {
    dshGo: go, get: k => ctx[k], on: (k, f) => events.set(k, f),
    tools: { register: d => tools.set(d.name, d), guard() {} },
    systemPrompt: { section() {} }, commands: { register(d) { commands.set(d.name, d) } },
    ...services,
    inject: (deps, f) => { if (deps.every(k => ctx[k])) f(ctx) }, effect: f => f(),
  }
  apply(ctx, {})
  let panel, strip, seq = 0
  t.after(go.panelFeed(scope, x => { panel = x.blocks }))
  t.after(go.stripFeed(scope, x => { strip = x.text }))
  const event = (type, data) => events.get('session/event')(session, { type, seq: ++seq, data })
  return {
    call: bindHome((name, args = {}) => tools.get(name).execute(args, { agent })),
    button: bindHome(() => go.actions.compactContext(scope)),
    session, event: bindHome(event), agent,
    command: bindHome(rawInput => commands.get('zongmi').handler({ agent, rawInput })),
    async card() {
      await tick(300)
      return JSON.stringify(panel.find(b => b.children?.some(c => c.text === '上下文管理')))
    },
    before: bindHome(text => go.send({ scope, text })),
    end: bindHome(turn => event('turn/end', { turn, reason: 'completed' })),
    step: bindHome(async (step, text, id, source = 'user') => {
      const messages = text ? [{ id, role: 'user', source: { kind: source }, content: [{ type: 'text', text }] }] : []
      const decision = await events.get('agent/pre-step')({ agent, step, messages }, async () => ({ kind: 'enter', messages }))
      for (const msg of decision.messages) await event('user/message', msg)
      return decision
    }),
    result: bindHome((name, isError) => events.get('tools/result')({ agent, name }, { isError, content: [] })),
    async check(done, total, step, titles) {
      await this.call('zongmi_status') // 先落盘并触发面板刷新，避免 200ms 合并窗口的时序抖动
      await tick(300) // 宿主的 200ms 合并推送窗口；始终复用原订阅。
      const bar = panel.find(b => b.type === 'progress')
      assert.deepEqual([bar?.value, bar?.max], [done, total])
      const rows = panel.find(b => b.type === 'table')?.rows || []
      assert.deepEqual(rows.map(row => row[2]), titles)
      const live = panel.find(b => b.children?.some(c => c.text?.startsWith('正在执行')))
      if (step) {
        const progress = live?.children.find(b => b.type === 'progress')
        assert.deepEqual([progress?.value, progress?.max], [step, 12])
        assert.equal(strip, `执行中 · 第 ${step}/12 步`)
      } else {
        assert.equal(live, undefined)
        assert.doesNotMatch(strip, /执行中/)
      }
      assert.match(await this.call('zongmi_status'), new RegExp(`做完 ${done}/${total}`))
      return panel
    },
  }
}

test('发送前草稿、系统提醒不建任务；存储重载保留批次', async t => {
  const storage = new Map(), h = host(t, storage)
  await h.call('zongmi_brief', { goal: '旧任务' })
  await h.call('zongmi_task', { action: 'update', id: 'T1', state: 'done', evidence: makeEvidence() })
  await h.before('取消发送的任务')
  await h.step(1, '运行时信息不是需求', 'runtime', 'runtime-context')
  await h.check(1, 1, 1, [])
  await h.end(1)
  await h.before('请完成新的测试')
  await h.step(1, '请完成新的测试', 'second')
  await h.check(0, 1, 1, ['执行：请完成新的测试'])
  await h.end(2)
  const resumed = host(t, storage)
  await resumed.check(0, 1, null, ['执行：请完成新的测试'])
})

test('三字指令、跨轮追加、重载后倒序拆分、显式建单都正确分批', async t => {
  const storage = new Map(), h = host(t, storage)
  await h.call('zongmi_brief', { goal: '校对第一篇稿件' })
  await h.call('zongmi_task', { action: 'review', id: 'T1', verdict: 'accept', evidence: makeEvidence() })
  await h.call('zongmi_review', { action: 'record', verdict: 'pass', summary: '旧结果', reviewer: 'team-reviewer', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' })
  await h.end(1)
  await h.check(1, 1, null, [])
  await h.step(1, '做目录', 'short')
  await h.check(0, 1, 1, ['执行：做目录'])
  assert.doesNotMatch((await h.command('review')).text, /旧结果/)
  await h.step(1, '追加索引', 'addon')
  await h.check(0, 2, 1, ['执行：做目录', '执行：追加索引'])
  await h.end(2)
  await h.check(0, 2, null, ['执行：做目录', '执行：追加索引'])
  const other = host(t, storage)
  for (let i = 0; i < 2; i++) {
    await other.call('zongmi_brief', { goal: '整理文档', tasks: ['追加索引', '做目录'] })
    await other.check(0, 2, null, ['做目录', '追加索引'])
  }
  for (const id of ['T2', 'T3']) await other.call('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() })
  await other.call('zongmi_review', { action: 'record', verdict: 'pass', summary: '仅第二批', reviewer: 'team-reviewer', executor: 'lead', model: 'reviewer-model', executorModel: 'executor-model' })
  await other.call('zongmi_brief', { goal: '再处理一份', tasks: ['导出新文件'] })
  await other.check(0, 1, null, ['导出新文件'])
  assert.match((await other.command('close')).text, /还没复核/)
})

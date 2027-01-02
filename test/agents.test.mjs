import assert from 'node:assert/strict'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

// 不碰真实 ~/.dsh：给一个空的临时 DSH_HOME（AgentTeams 视为未装，路径会走「只出计划」分支）。
const fakeDshHome = mkdtempSync(resolve(tmpdir(), 'ciyuan-agents-home-'))
mkdirSync(join(fakeDshHome, 'profiles', 'web'), { recursive: true })
writeFileSync(join(fakeDshHome, 'profiles', 'web', 'package.json'), JSON.stringify({
  dependencies: { '@nanmicoder/dsh-agent-teams': '*' },
}))
process.env.DSH_HOME = fakeDshHome
process.on('exit', () => { try { rmSync(fakeDshHome, { recursive: true, force: true }) } catch {} })

import {
  AGENT_TOOLS, decideAgentCount, shouldDispatch, buildAgentPlan, formatAgentPlan, formatAgentList, formatCapability, CAPABILITY_TAG,
} from '../lib/agents.mjs'

test('工具清单与角色表齐全', () => {
  assert.ok(AGENT_TOOLS.includes('agent_teams_create'))
  assert.ok(AGENT_TOOLS.includes('agent_teams_approve'))
  assert.equal(AGENT_TOOLS.length, 14)
})

test('派遣纪律：小任务不派，复杂/并行/明确要求才派', () => {
  assert.equal(shouldDispatch({ goal: '改个错别字', taskCount: 1 }).use, false)
  assert.equal(shouldDispatch({ goal: '整理文档', taskCount: 2 }).use, false)
  assert.equal(shouldDispatch({ goal: '整理三份文档', taskCount: 3 }).use, true)
  assert.equal(shouldDispatch({ goal: '整理文档', taskCount: 1, complex: true }).use, true)
  assert.equal(shouldDispatch({ goal: '整理文档', taskCount: 1, userAsked: true }).use, true)
  assert.equal(shouldDispatch({ goal: '用团队并行整理三份文档', taskCount: 1 }).use, true)
  assert.equal(shouldDispatch({ goal: '并行改两个文件', taskCount: 2 }).use, false)
  assert.match(shouldDispatch({ goal: '改个错别字', taskCount: 1 }).reason, /tokens|更快/)
})

test('decideAgentCount：按任务量定人数，含 lead 封顶 7', () => {
  assert.equal(decideAgentCount({ taskCount: 0 }), 0)
  assert.equal(decideAgentCount({ taskCount: 2 }), 0)
  assert.equal(decideAgentCount({ taskCount: 3 }), 2)
  assert.equal(decideAgentCount({ taskCount: 4 }), 2)
  assert.equal(decideAgentCount({ taskCount: 5 }), 3)
  assert.equal(decideAgentCount({ taskCount: 8 }), 3)
  assert.equal(decideAgentCount({ taskCount: 9 }), 4)
  assert.equal(decideAgentCount({ taskCount: 12 }), 4)
  assert.equal(decideAgentCount({ taskCount: 13 }), 5)
  assert.equal(decideAgentCount({ taskCount: 20 }), 6)
  assert.equal(decideAgentCount({ taskCount: 24 }), 7)
  assert.equal(decideAgentCount({ taskCount: 50 }), 7)
  assert.equal(decideAgentCount({ taskCount: 1, complex: true }), 3)
  assert.equal(decideAgentCount({ taskCount: 1, userAsked: true }), 2)
  assert.equal(shouldDispatch({ goal: '整理三份文档', taskCount: 3 }).count, 2)
  assert.equal(shouldDispatch({ goal: '整理文档', taskCount: 1, complex: true }).count, 3)
  assert.equal(shouldDispatch({ goal: '整理三份文档', taskCount: 1, userAsked: true }).count, 2)
  assert.equal(shouldDispatch({ goal: '改错别字', taskCount: 1 }).count, 0)
})

test('buildAgentPlan 产出符合 agent_teams_create 的派遣参数', () => {
  const plan = buildAgentPlan({
    goal: '整理三篇文档',
    name: 'docs-team',
    tasks: [
      { title: '调研竞品写法' },
      { title: '写索引文件', detail: '按日期排' },
      { title: '复核验收稿件' },
    ],
  })
  assert.equal(plan.name, 'docs-team')
  assert.equal(plan.approval, 'required')
  assert.equal(plan.plan.members.length, 4) // lead + researcher + executor + reviewer
  assert.deepEqual(plan.plan.members.map((m) => m.name), ['lead', 'researcher', 'executor', 'reviewer'])
  assert.deepEqual(plan.plan.tasks.map((t) => t.assignee), ['researcher', 'executor', 'reviewer'])
  assert.equal(plan.plan.tasks[0].id, 't1')
  assert.equal(plan.plan.tasks[1].description, '按日期排')
  assert.ok(plan.plan.members.every((m) => m.role && m.executionPrompt))
})

test('任务依赖按 dependsOn 映射', () => {
  const plan = buildAgentPlan({
    goal: '并行整理',
    tasks: [{ title: '调研' }, { title: '写索引', dependsOn: ['调研'] }],
  })
  assert.deepEqual(plan.plan.tasks[1].dependencies, ['t1'])
})

test('dependsOn 按标题/编号匹配，不按下标对齐，且不依赖自己', () => {
  const plan = buildAgentPlan({
    goal: '并行整理',
    tasks: [
      { title: '写索引', dependsOn: ['调研', 't1'] },
      { title: '调研' },
    ],
  })
  assert.deepEqual(plan.plan.tasks[0].dependencies, ['t2'])
  const numbered = buildAgentPlan({ goal: '并行整理', tasks: ['调研', { title: '复核', dependsOn: [1] }, '写索引'] })
  assert.deepEqual(numbered.plan.tasks[1].dependencies, ['t1'])
})

test('dependsOn 支持自动编号字符串（t1/t2）', () => {
  const plan = buildAgentPlan({ goal: '并行整理', tasks: ['调研', { title: '复核', dependsOn: ['t1'] }] })
  assert.deepEqual(plan.plan.tasks[1].dependencies, ['t1'])
})

test('人数判定真正裁剪成员，assignee 都在保留成员里', () => {
  const five = buildAgentPlan({ goal: '五件执行类任务', tasks: ['写一', '写二', '写三', '写四', '写五'], count: 3 })
  assert.equal(five.plan.members.length, 3)
  assert.ok(five.plan.members.some((m) => m.name === 'lead'))
  const two = buildAgentPlan({ goal: '三角色任务', tasks: ['调研', '写索引', '复核'], count: 2 })
  assert.equal(two.plan.members.length, 2)
  const names = new Set(two.plan.members.map((m) => m.name))
  assert.ok(two.plan.tasks.every((t) => names.has(t.assignee)))
  const seven = buildAgentPlan({ goal: '二十件任务', tasks: Array.from({ length: 20 }, (_, i) => `任务 ${i + 1}`), count: 7 })
  assert.equal(seven.plan.members.length, 7)
})

test('formatAgentPlan：不建议派时不给调用单；建议派时给可执行 JSON 和先审后跑提醒', () => {
  const no = formatAgentPlan({ goal: '改错别字', tasks: ['改错别字'], decision: shouldDispatch({ goal: '改错别字', taskCount: 1 }), plan: buildAgentPlan({ goal: '改错别字', tasks: ['改错别字'] }) })
  assert.match(no, /不建议派/)
  assert.doesNotMatch(no, /```json/)
  const plan = buildAgentPlan({ goal: '并行整理', tasks: ['调研', '写索引', '复核'] })
  const yes = formatAgentPlan({ goal: '并行整理', tasks: ['调研', '写索引', '复核'], decision: { use: true, reason: '任务 3 件' }, plan })
  assert.match(yes, /建议派/)
  assert.match(yes, /```json/)
  assert.match(yes, /"approval": "required"/)
  assert.match(yes, /下一轮批准/)
  assert.match(yes, /zongmi_agents\(action="learn"/)
  assert.match(yes, /建议派 \d+ 个（含 lead/)
})

test('formatCapability / formatAgentList：能力沉淀与已学列表', () => {
  assert.equal(formatCapability('调研用子代理'), 'AgentTeams 能力：调研用子代理')
  const text = formatAgentList({ installed: true, version: '0.1.34', caps: [{ id: 'M1', text: 'AgentTeams 能力：调研用子代理', tags: [CAPABILITY_TAG] }] })
  assert.match(text, /已装（0\.1\.34）/)
  assert.match(text, /M1 AgentTeams 能力：调研用子代理/)
  assert.match(text, /派遣纪律/)
})

test('总秘集成：zongmi_agents 的 list / plan / learn 与 brief 联动', async () => {
  const { apply } = await import(pathToFileURL(resolve(new URL('../lib/apply.mjs', import.meta.url).pathname)).href)
  const session = { id: 'agents-isolated' }
  const agent = { session, id: session.id }
  const storage = new Map()
  const tools = new Map()
  const go = {
    storage: {
      get: async () => undefined,
      session: (sid) => ({
        get: async (k) => structuredClone(storage.get(sid + k)),
        set: async (k, v) => storage.set(sid + k, structuredClone(v)),
      }),
    },
    panel: () => {}, strip: () => {}, onBeforeSend: () => {},
  }
  const ctx = {
    dshGo: go, get: (k) => ctx[k], on: () => {},
    tools: { register: (d) => tools.set(d.name, d), guard() {} },
    systemPrompt: { section() {} }, commands: { register() {} },
    inject: (deps, f) => { if (deps.every((k) => ctx[k])) f(ctx) },
    effect: (f) => f(),
  }
  apply(ctx, {})
  const call = (name, args = {}) => tools.get(name).execute(args, { agent })
  assert.ok(tools.has('zongmi_agents'))

  const learned = await call('zongmi_agents', { action: 'learn', text: '把调研拆给成员并行，产出写清来源' })
  assert.match(learned, /已学|记下/)
  const list = await call('zongmi_agents', { action: 'list' })
  assert.match(list, /已学到的能力/)
  assert.match(list, /调研拆给成员并行/)
  assert.match(list, /未装|已装/)

  const simple = await call('zongmi_agents', { action: 'plan', goal: '改个错别字', tasks: ['改错别字'] })
  assert.match(simple, /不建议派/)

  const complex = await call('zongmi_agents', { action: 'plan', goal: '并行整理三篇文档', tasks: ['调研', '写索引', '复核'] })
  assert.match(complex, /建议派/)
  assert.match(complex, /"approval": "required"/)

  const brief = await call('zongmi_brief', { goal: '整理三篇文档', tasks: ['调研', '写索引', '复核'] })
  assert.match(brief, /已学能力/)
  assert.match(brief, /zongmi_agents\(action="plan"\)/)
})

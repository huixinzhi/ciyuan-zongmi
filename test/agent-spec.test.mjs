import test from 'node:test'
import assert from 'node:assert/strict'
import { AGENT_ROLES, buildAgentPlan, findDependencyCycles, formatAgentPlan } from '../lib/agents.mjs'

const ROLE_KEYS = Object.keys(AGENT_ROLES)

test('S3：8 个角色齐全且每个角色都有输入/输出/范围/验收', () => {
  for (const k of ['lead', 'researcher', 'architect', 'executor', 'reviewer', 'coder', 'writer', 'helper']) {
    assert.ok(ROLE_KEYS.includes(k), `missing role ${k}`)
    const r = AGENT_ROLES[k]
    for (const f of ['role', 'input', 'output', 'scope', 'acceptance', 'executionPrompt']) {
      assert.ok(r[f] && String(r[f]).length > 0, `${k}.${f}`)
    }
  }
})

test('S3：架构任务分给 architect，任务描述带输入/输出/验收', () => {
  const plan = buildAgentPlan({
    goal: '设计总秘技能路由架构',
    count: 3,
    tasks: [{ title: '设计架构边界', detail: '梳理模块', input: '现有模块与调用关系', output: '边界与数据结构', acceptance: '覆盖约束与数据流' }],
  })
  assert.ok(plan.plan.members.some((m) => m.name === 'architect'))
  const desc = plan.plan.tasks[0].description
  assert.match(desc, /输入：/)
  assert.match(desc, /输出：/)
  assert.match(desc, /验收：/)
})

test('S3：依赖环被检测并在派遣单里标出', () => {
  const cyclic = [{ id: 't1', dependencies: ['t2'] }, { id: 't2', dependencies: ['t1'] }]
  assert.equal(findDependencyCycles(cyclic).length, 1)
  const plan = buildAgentPlan({ goal: 'x', tasks: [{ title: 'A', dependsOn: ['B'] }, { title: 'B', dependsOn: ['A'] }] })
  assert.ok(plan.invalid && plan.invalid.includes('循环'))
  const text = formatAgentPlan({ plan, decision: { use: true, count: 2, reason: '测试' }, goal: 'x', tasks: [] })
  assert.match(text, /依赖存在循环/)
})

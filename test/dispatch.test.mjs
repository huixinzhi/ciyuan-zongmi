import test from 'node:test'
import assert from 'node:assert/strict'
import { assessTask, classifyTask, roleForTask, assignRoles, formatAssessment } from '../lib/dispatch.mjs'

test('简单单任务直接执行，不派团队', () => {
  const a = assessTask({ goal: '改一下这个文案', tasks: [{ title: '改文案', detail: '把标题换个说法' }] })
  assert.equal(a.mode, 'direct')
  assert.equal(a.use, false)
  assert.equal(a.count, 0)
  assert.equal(a.score >= 0, true)
})

test('3 件任务派团队，人数与旧规则一致', () => {
  const a = assessTask({ goal: '做三件事', tasks: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] })
  assert.equal(a.mode, 'agent-team')
  assert.equal(a.use, true)
  assert.equal(a.count, 2)
  assert.match(a.reason, /任务 3 件/)
})

test('用户点名要团队或 complex=true 强制派', () => {
  const a = assessTask({ goal: '用 AgentTeams 并行做这个', tasks: [{ title: 'A' }] })
  assert.equal(a.mode, 'agent-team')
  assert.equal(a.use, true)
  const b = assessTask({ goal: '复杂活', tasks: [{ title: 'A' }], complex: true })
  assert.equal(b.mode, 'agent-team')
  assert.equal(b.use, true)
})

test('2 件任务不派团队；内容够复杂时走 skill（总秘+技能）', () => {
  const simple = assessTask({ goal: '小活', tasks: [{ title: 'A' }, { title: 'B' }] })
  assert.notEqual(simple.mode, 'agent-team')
  assert.equal(simple.use, false)
  const rich = assessTask({
    goal: '补齐两个模块',
    tasks: [
      { title: '实现步骤模块', detail: '编写 lib/steps.mjs 并补单元测试', files: ['lib/steps.mjs', 'test/steps.test.mjs'] },
      { title: '写使用文档', detail: '写 README 说明并检查接口', files: ['README.md'] },
    ],
  })
  assert.equal(rich.mode, 'skill')
  assert.ok(rich.score >= 3)
})

test('角色按内容与文件评估，不只是关键词', () => {
  assert.equal(roleForTask({ title: '写一个模块实现', detail: '改 lib/x.mjs 并修复 bug', files: ['lib/x.mjs'] }), 'coder')
  assert.equal(roleForTask({ title: '写文档说明', detail: 'README 指南与翻译' }), 'writer')
  assert.equal(roleForTask({ title: '验收复核', detail: '检查测试结果，给出审查结论' }), 'reviewer')
  assert.equal(roleForTask({ title: '调研对比', detail: '查证资料并分析方案对比' }), 'researcher')
  assert.equal(roleForTask({ title: '接口设计', detail: '定义模块边界与数据结构' }), 'architect')
  assert.equal(roleForTask({ title: '杂事' }), 'executor')
})

test('assignRoles 尊重可用角色列表并给出回退', () => {
  const tasks = [{ title: '写代码实现并修 bug' }, { title: '写文档说明' }]
  const full = assignRoles(tasks)
  assert.deepEqual(full.map((x) => x.role), ['coder', 'writer'])
  const limited = assignRoles(tasks, { availableRoles: ['executor'] })
  assert.deepEqual(limited.map((x) => x.role), ['executor', 'executor'])
})

test('风险与评估报告格式', () => {
  const a = assessTask({ goal: '发布新版本到生产环境', tasks: [{ title: '上线发布', detail: '对外公开' }] })
  assert.equal(a.risk, true)
  const text = formatAssessment(a)
  assert.match(text, /调度评估/)
  assert.match(text, /风险提示/)
  const b = assessTask({ goal: '查资料', tasks: [{ title: '查资料' }] })
  assert.equal(formatAssessment(b).includes('风险提示'), false)
})

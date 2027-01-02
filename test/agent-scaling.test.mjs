// Agent 语义化动态扩缩容：契约测试（先红后实现）。对应 docs/agent-scaling/01-DESIGN.md。
import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAgentScaling, parseUserScalingPreference } from '../lib/scaling.mjs'
import { decideAgentCount, shouldDispatch, buildAgentPlan, formatAgentPlan, MAX_AGENTS } from '../lib/agents.mjs'
import { assessTask } from '../lib/dispatch.mjs'

const fourSimple = [{ title: '写一' }, { title: '写二' }, { title: '写三' }, { title: '写四' }]
const fourCoder = [
  { title: '实现模块 A', detail: '写代码实现 lib/a.mjs' },
  { title: '实现模块 B', detail: '写代码实现 lib/b.mjs' },
  { title: '修复 bug C', detail: '修复 lib/c.mjs 的 bug' },
  { title: '重构脚本 D', detail: '重构 scripts/d.mjs' },
]
const fourDomains = [
  { title: '架构设计评审', detail: '梳理模块边界与接口设计' },
  { title: '调研现状', detail: '查证资料、对比分析并写调研结论' },
  { title: '实现代码', detail: '按方案实现并补测试' },
  { title: '复核验收', detail: '审查测试结果与验收证据' },
]
const fiveChain = [
  { title: '步骤一', detail: '实现' },
  { title: '步骤二', detail: '实现', dependsOn: ['步骤一'] },
  { title: '步骤三', detail: '实现', dependsOn: ['步骤二'] },
  { title: '步骤四', detail: '实现', dependsOn: ['步骤三'] },
  { title: '步骤五', detail: '实现', dependsOn: ['步骤四'] },
]
const fiveFree = fiveChain.map((t) => ({ title: t.title, detail: t.detail }))

test('扩缩容：同样 4 个任务，简单 vs 复杂语义得到不同人数', () => {
  const simple = evaluateAgentScaling({ goal: '写四份文档', tasks: fourSimple })
  const complex = evaluateAgentScaling({
    goal: '复杂系统全面审计：多模块架构设计、深度分析与端到端系统重构',
    tasks: [
      { title: '系统架构重构设计', detail: '复杂系统多模块深度分析，梳理调用关系、边界、数据流与风险，输出端到端重构方案', input: '全部模块与调用关系', output: '边界与接口', acceptance: '覆盖全部约束与数据流' },
      { title: '全面安全审计', detail: '全面审计注入检测、权限策略、证据链与审计日志，跨领域综合研究风险并给出验证命令', input: '安全模块', output: '风险清单与验证', acceptance: '每条风险附复现' },
      { title: '分模块实施重构', detail: '按方案分模块实施重构并补充回归测试，确保行为保持与兼容', input: '重构方案', output: '代码与测试', acceptance: '全量测试通过' },
      { title: '全面评审与文档', detail: '跨领域综合评审交付物并编写完整迁移文档与评审报告', input: '全部交付物', output: '文档', acceptance: '文档齐全准确' },
    ],
  })
  assert.equal(simple.use, true)
  assert.equal(simple.recommendedCount, 2)
  assert.ok(complex.recommendedCount >= 4, JSON.stringify({ simple: simple.recommendedCount, complex: complex.recommendedCount }))
  assert.ok(complex.recommendedCount > simple.recommendedCount)
})

test('扩缩容：同样 4 个任务，同领域 vs 多领域得到不同人数', () => {
  const same = evaluateAgentScaling({ goal: '实现四个模块', tasks: fourCoder })
  const multi = evaluateAgentScaling({ goal: '完成一个项目', tasks: fourDomains })
  assert.ok(multi.recommendedCount > same.recommendedCount, JSON.stringify({ same: same.recommendedCount, multi: multi.recommendedCount }))
})

test('扩缩容：高并行收益时增加人数', () => {
  const plain = evaluateAgentScaling({ goal: '做三件事', tasks: [{ title: '写一' }, { title: '写二' }, { title: '写三' }] })
  const parallel = evaluateAgentScaling({
    goal: '独立分析、分头研究、并行调查三条路线，交叉验证后汇总',
    tasks: [{ title: '路线 A 独立分析' }, { title: '路线 B 独立分析' }, { title: '路线 C 独立分析' }],
  })
  assert.equal(plain.recommendedCount, 2)
  assert.ok(parallel.recommendedCount > plain.recommendedCount, JSON.stringify({ plain: plain.recommendedCount, parallel: parallel.recommendedCount }))
})

test('扩缩容：强依赖任务减少人数', () => {
  const free = evaluateAgentScaling({ goal: '五件独立工作', tasks: fiveFree })
  const chain = evaluateAgentScaling({ goal: '五件串行工作', tasks: fiveChain })
  assert.ok(free.recommendedCount > chain.recommendedCount, JSON.stringify({ free: free.recommendedCount, chain: chain.recommendedCount }))
})

test('扩缩容：共享文件冲突不增加并行写入，计划里串行化', () => {
  const tasks = [
    { title: '改共享模块 A', detail: '修改 lib/shared.mjs', files: ['lib/shared.mjs'] },
    { title: '改共享模块 B', detail: '修改 lib/shared.mjs', files: ['lib/shared.mjs'] },
    { title: '写文档', detail: '更新 README', files: ['README.md'] },
  ]
  const e = evaluateAgentScaling({ goal: '并行改共享文件', tasks })
  assert.ok(e.dimensions.fileConflicts.count >= 1)
  const plan = buildAgentPlan({ goal: '并行改共享文件', tasks, count: e.recommendedCount })
  assert.ok(plan.conflicts && plan.conflicts.length >= 1)
  const byTitle = (needle) => plan.plan.tasks.find((t) => t.subject.includes(needle))
  const a = byTitle('改共享模块 A')
  const b = byTitle('改共享模块 B')
  assert.ok(Array.isArray(b.dependencies) && b.dependencies.includes(a.id), '同文件任务应串行（后一个依赖前一个）')
})

test('扩缩容：简单任务不滥用 Agent', () => {
  const e = evaluateAgentScaling({ goal: '改个错别字', tasks: [{ title: '改错别字', detail: '标题换个说法' }] })
  assert.equal(e.use, false)
  assert.equal(e.recommendedCount, 0)
  assert.equal(shouldDispatch({ goal: '改个错别字', taskCount: 1 }).use, false)
})

test('扩缩容：用户人数上限优先，禁止用 Agent / 禁止并行不派', () => {
  const tasks = Array.from({ length: 10 }, (_, i) => ({ title: `实现模块 ${i + 1}`, detail: '复杂系统多模块实现与全面审计' }))
  const capped = evaluateAgentScaling({ goal: '复杂系统全面审计 最多 3 人', tasks })
  assert.ok(capped.recommendedCount <= 3 && capped.recommendedCount >= 2)
  const noAgent = evaluateAgentScaling({ goal: '不要用 Agent，自己来做这些事', tasks })
  assert.equal(noAgent.use, false)
  assert.equal(noAgent.recommendedCount, 0)
  const noParallel = evaluateAgentScaling({ goal: '全部串行执行，不要并行', tasks })
  assert.equal(noParallel.use, false)
  const p = parseUserScalingPreference('最多 2 人，独立分析即可')
  assert.equal(p.maxCount, 2)
})

test('扩缩容：最大人数始终生效（上限 7）', () => {
  const tasks = Array.from({ length: 30 }, (_, i) => ({ title: `任务 ${i + 1}`, detail: '复杂系统多模块架构设计全面审计端到端重构' }))
  const e = evaluateAgentScaling({ goal: '大型复杂项目，最多 9 人也可以', tasks })
  assert.ok(e.recommendedCount <= MAX_AGENTS)
  assert.equal(MAX_AGENTS, 7)
  assert.ok(decideAgentCount({ taskCount: 50 }) <= 7)
})

test('扩缩容：推荐人数 = 实际成员数，且没有空成员（非 lead 成员有任务）', () => {
  const tasks = [
    '架构设计评审',
    '调研对比分析',
    '实现代码功能',
    '测试验收复核',
    '写使用文档',
    '性能优化重构',
  ].map((title) => ({ title }))
  const e = evaluateAgentScaling({ goal: '复杂系统多模块端到端重构与审计', tasks })
  assert.ok(e.recommendedCount >= 2 && e.recommendedCount <= 7)
  const plan = buildAgentPlan({ goal: '复杂系统多模块端到端重构与审计', tasks, count: e.recommendedCount })
  assert.equal(plan.plan.members.length, e.recommendedCount)
  const nonLead = plan.plan.members.filter((m) => m.name !== 'lead')
  for (const m of nonLead) {
    assert.ok(plan.plan.tasks.some((t) => t.assignee === m.name), `${m.name} 没有实际任务（空成员）`)
  }
  const names = new Set(plan.plan.members.map((m) => m.name))
  assert.ok(plan.plan.tasks.every((t) => names.has(t.assignee)))
})

test('扩缩容：角色识别与计划一致（统一 classifier）', () => {
  const tasks = [
    { title: '接口设计', detail: '定义模块边界与数据结构' },
    { title: '调研对比', detail: '查证资料并分析方案对比' },
    { title: '验收复核', detail: '检查测试结果，给出审查结论' },
  ]
  const a = assessTask({ goal: '完成设计调研与验收', tasks })
  assert.equal(a.use, true)
  const plan = buildAgentPlan({ goal: '完成设计调研与验收', tasks, count: a.count })
  const pairs = tasks.map((t, i) => ({ role: a.rolePlan[i].role, assignee: plan.plan.tasks[i].assignee }))
  const memberNames = new Set(plan.plan.members.map((m) => m.name))
  assert.ok(pairs.some((p) => memberNames.has(p.role)), '至少一个评估角色应保留在成员里')
  for (const p of pairs) {
    // 统一 classifier：角色保留在成员里时必须一致；被人数截断的角色落到保留成员（assignee 必在成员内）
    assert.ok(memberNames.has(p.assignee), JSON.stringify(p))
    if (memberNames.has(p.role)) assert.equal(p.assignee, p.role, JSON.stringify(p))
  }
})

test('扩缩容：透明化字段与旧输出兼容', () => {
  const tasks = fourDomains
  const e = evaluateAgentScaling({ goal: '完成一个项目', tasks })
  const plan = buildAgentPlan({ goal: '完成一个项目', tasks, count: e.recommendedCount })
  const text = formatAgentPlan({ plan, decision: { use: true, count: e.recommendedCount, reason: e.reasons[0] || 'ok' }, goal: '完成一个项目', tasks })
  assert.match(text, /推荐人数/)
  assert.match(text, /实际人数/)
  assert.match(text, /含 lead/)
  assert.match(text, /复杂度/)
  assert.match(text, /可并行/)
  assert.match(text, /领域/)
  assert.match(text, /理由/)
  assert.match(text, /未增加/)
  assert.match(text, /成本/)
  assert.match(text, /收益/)
  // 旧格式保留
  assert.match(text, /建议派 \d+ 个（含 lead/)
  assert.match(text, /"approval": "required"/)
  assert.match(text, /下一轮批准/)
})

test('扩缩容：任务数不足以支撑成员时不超编（推荐人数 ≤ 任务数+1，无空成员）', () => {
  const tasks = [
    { title: '架构设计评审', detail: '复杂系统多模块端到端重构设计' },
    { title: '全面安全审计', detail: '复杂系统深度分析审计与复核' },
    { title: '综合研究文档', detail: '跨领域综合研究与报告撰写' },
  ]
  const e = evaluateAgentScaling({ goal: '复杂系统全面审计 独立分析 并行', tasks, complex: true })
  assert.ok(e.use)
  assert.ok(e.recommendedCount <= tasks.length + 1, JSON.stringify({ count: e.recommendedCount }))
  const plan = buildAgentPlan({ goal: '复杂系统全面审计', tasks, count: e.recommendedCount })
  assert.equal(plan.plan.members.length, e.recommendedCount)
  const nonLead = plan.plan.members.filter((m) => m.name !== 'lead')
  for (const m of nonLead) {
    assert.ok(plan.plan.tasks.some((t) => t.assignee === m.name), `${m.name} 没有实际任务（空成员）`)
  }
})

test('扩缩容：旧默认行为兼容（decideAgentCount / assessTask）', () => {
  assert.equal(decideAgentCount({ taskCount: 3 }), 2)
  assert.equal(decideAgentCount({ taskCount: 4 }), 2)
  assert.equal(decideAgentCount({ taskCount: 5 }), 3)
  assert.equal(decideAgentCount({ taskCount: 9 }), 4)
  assert.equal(decideAgentCount({ taskCount: 24 }), 7)
  assert.equal(decideAgentCount({ taskCount: 1, complex: true }), 3)
  const a = assessTask({ goal: '做三件事', tasks: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] })
  assert.equal(a.use, true)
  assert.equal(a.count, 2)
})

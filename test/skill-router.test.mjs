import assert from 'node:assert/strict'
import test from 'node:test'
import { TASK_TYPES, routeTask, formatRoute, skillMeta } from '../lib/skill-router.mjs'
import { pstackIndex, pstackHint } from '../lib/pstack.mjs'

const CASES = [
  ['调查一下这个模块怎么工作', 'investigation'],
  ['修复这个 bug，先复现再改', 'bug-fix'],
  ['实现一个新功能', 'feature'],
  ['重构这段代码，保持行为不变', 'refactoring'],
  ['设计一个模块架构并比较方案', 'architecture'],
  ['这个接口太慢，优化性能', 'performance'],
  ['帮我审查这个 PR 的代码', 'review'],
  ['先做两个原型对比一下', 'prototype'],
  ['分阶段迁移这个系统', 'multi-phase'],
  ['通宵持续跑这个长任务', 'autonomous-run'],
  ['中断了，从上次继续', 'recovery'],
  ['整理 README 文档，删掉废话', 'documentation'],
]

test('12 类任务路由都能命中', () => {
  assert.equal(TASK_TYPES.length, 12)
  for (const [text, type] of CASES) assert.equal(routeTask(text).type, type, text)
})

test('无关寒暄不强行分类', () => {
  assert.equal(routeTask('你好').type, 'general')
})

test('路由推荐的名字都真实存在', () => {
  const names = new Set(pstackIndex().map((s) => s.name))
  for (const def of TASK_TYPES) {
    for (const sk of def.skills) assert.ok(names.has(sk.split('/')[0]), sk)
  }
})

test('路由输出只有名字与提示，不含技能正文', () => {
  const out = formatRoute(routeTask('修复这个 bug'))
  assert.match(out, /bug-fix/)
  assert.ok(out.includes('principle-fix-root-causes'))
  assert.match(out, /zongmi_skill/)
  assert.ok(out.length < 600, `route output too long: ${out.length}`)
})

test('skillMeta 是统一元数据形状', () => {
  const m = skillMeta('principle-laziness-protocol')
  for (const k of ['name', 'purpose', 'when', 'notWhen', 'inputs', 'outputs', 'deps', 'needsAgent', 'needsApproval', 'needsReview']) {
    assert.ok(k in m, k)
  }
  assert.equal(skillMeta('tdd').name, 'tdd')
  assert.ok(skillMeta('不存在的技能').inputs.length > 0)
})

test('pstackHint 走路由且保留旧断言', () => {
  const h = pstackHint('修复一个 bug 并加测试')
  assert.match(h, /principle-laziness-protocol/)
  assert.match(h, /fix-root-causes/)
  assert.match(h, /tdd/)
  assert.match(h, /zongmi_skill/)
})

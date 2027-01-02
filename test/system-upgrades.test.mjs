import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { reviewIndependence, INTERROGATE_CHECKS } from '../lib/review-gates.mjs'
import { decisionRecord, reflectReport } from '../lib/reflect.mjs'
import { findDuplicateSkills } from '../lib/skill-router.mjs'

test('复核独立性：同名/同模型阻断，未声明只提示', () => {
  assert.equal(reviewIndependence({ executor: 'lead', reviewer: 'lead' }).block, true)
  assert.equal(reviewIndependence({ executor: 'lead', reviewer: 'team-reviewer', model: 'X', executorModel: 'X' }).block, true)
  assert.equal(reviewIndependence({ executor: 'lead', reviewer: 'team-reviewer', model: 'X', executorModel: 'Y' }).level, 'independent')
  assert.equal(reviewIndependence({}).level, 'model-undeclared')
})

test('Interrogate 反向审查清单已内置', () => {
  assert.ok(INTERROGATE_CHECKS.length >= 5)
  assert.ok(INTERROGATE_CHECKS.some((x) => /假设/.test(x)))
})

test('决策记录含事实/推断/未解决', () => {
  const r = decisionRecord({ decision: { goal: 'g', text: 't' }, tasks: [{ state: 'done', evidence: 'x' }, { state: 'doing' }], predictions: [{ status: 'open' }], vetoes: [{ status: 'active' }], decisions: [] })
  assert.match(r, /事实/); assert.match(r, /推断/); assert.match(r, /未解决/); assert.match(r, /已处理/)
})

test('复盘给出具体改进候选', () => {
  const r = reflectReport({ tasks: [{ state: 'blocked' }], reviews: [{ verdict: 'reject' }], stats: {}, amends: 0 })
  assert.match(r, /复核被打回/); assert.match(r, /阻塞/)
})

test('当前技能无重复，重复检测能发现', () => {
  assert.deepEqual(findDuplicateSkills(), [])
  const fake = { a: { purpose: '同', triggers: ['x'] }, b: { purpose: '同', triggers: ['x'] } }
  assert.ok(findDuplicateSkills(fake).length >= 2)
})

test('index.js 已接入独立性判定与反向审查清单', () => {
  const s = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  assert.match(s, /reviewIndependence\(/)
  assert.match(s, /INTERROGATE_CHECKS/)
})

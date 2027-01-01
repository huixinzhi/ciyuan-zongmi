import test from 'node:test'
import assert from 'node:assert/strict'
import { reviewConvergence, reviewLine } from '../lib/shu.mjs'
import { evidenceWeak, gateAcceptEvidence, REVIEW_GATES } from '../lib/review-gates.mjs'

const STRONG = '证据：/root/workspace/evidence.txt；命令输出 57 pass / 0 fail'

test('验收证据：空证/只写结论被拒，带路径与原始输出通过', () => {
  assert.equal(evidenceWeak(''), true)
  assert.equal(evidenceWeak('已修复并通过'), true)
  assert.equal(evidenceWeak(STRONG), false)
  assert.equal(gateAcceptEvidence('').ok, false)
  assert.equal(gateAcceptEvidence('已修复并通过').ok, false)
  assert.equal(gateAcceptEvidence(STRONG).ok, true)
})

test('复核通过：已完成任务带强证据时收敛复核通过', () => {
  const r = reviewConvergence({ tasks: [{ id: 'T1', title: '任务一', state: 'done', evidence: STRONG }] })
  assert.equal(r.verdict, 'pass')
  assert.deepEqual(r.items, [])
})

test('复核拒绝：已完成任务缺挂证时收敛复核不通过', () => {
  const r = reviewConvergence({ tasks: [{ id: 'T1', title: '任务一', state: 'done' }] })
  assert.equal(r.verdict, 'fail')
  assert.ok(r.items.some((x) => x.includes('缺挂证')))
  const r2 = reviewConvergence({ tasks: [{ id: 'T2', title: '任务二', state: 'done', evidence: '' }] })
  assert.equal(r2.verdict, 'fail')
})

test('复核材料缺失：未完成/待办任务不算缺挂证', () => {
  const r = reviewConvergence({ tasks: [{ id: 'T1', title: '待办任务', state: 'todo' }] })
  assert.equal(r.verdict, 'pass')
})

test('复核记录行：结论、条目与模型可读', () => {
  const line = reviewLine({ model: 'test-model', verdict: 'reject', items: ['A', 'B'] })
  assert.match(line, /结论=fail/)
  assert.match(line, /A；B/)
  assert.match(line, /test-model/)
  assert.ok(REVIEW_GATES.length >= 4)
})

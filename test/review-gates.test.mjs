import { test } from 'node:test'
import assert from 'node:assert/strict'
import { REVIEW_GATES, evidenceWeak } from '../lib/review-gates.mjs'

test('四道门与三手法齐全', () => {
  for (const k of ['门 1 机器门', '门 2 断言门', '门 3 边界门', '门 4 反向门', '手法 1 先报盲区', '手法 2 交失败证据', '手法 3 双链隔离', '禁止推理补全', '证实 / 未证实 / 存疑']) {
    assert.ok(REVIEW_GATES.includes(k), '缺少：' + k)
  }
})

test('反例：证据只写结论词判弱', () => {
  assert.equal(evidenceWeak(''), true)
  assert.equal(evidenceWeak('已修'), true)
  assert.equal(evidenceWeak('已通过'), true)
  assert.equal(evidenceWeak('README 已修'), true)
})

test('正例：含路径/命令/数字的证据不判弱', () => {
  assert.equal(evidenceWeak('test/shu.test.mjs 39/39 通过，exit=0'), false)
  assert.equal(evidenceWeak('diff：lib/shu-io.mjs:118 新增 createShuAccess'), false)
})

test('工具层验收门槛：无证据/弱证据拒绝，带路径命令数字通过', async () => {
  const { gateAcceptEvidence } = await import('../lib/review-gates.mjs')
  assert.equal(gateAcceptEvidence(undefined).ok, false)
  assert.equal(gateAcceptEvidence('').ok, false)
  assert.equal(gateAcceptEvidence('已修').ok, false)
  assert.equal(gateAcceptEvidence('已通过').ok, false)
  assert.equal(gateAcceptEvidence('test/shu.test.mjs 39/39 通过，exit=0').ok, true)
})

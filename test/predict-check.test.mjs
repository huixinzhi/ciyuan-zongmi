import assert from 'node:assert/strict'
import test from 'node:test'
import { predictStats, preStepPredictHints, closePredictGaps, closePredictLine, canJudge } from '../lib/predict.mjs'

test('预测统计：命中率与待验证计数', () => {
  const s = predictStats([{ status: 'hit' }, { status: 'hit' }, { status: 'miss' }, { status: 'open' }])
  assert.equal(s.hit, 2); assert.equal(s.miss, 1); assert.equal(s.open, 1); assert.equal(s.rate, 67)
  assert.match(s.text, /命中 2 \/ 证伪 1 \/ 待验证 1，命中率 67%/)
  assert.equal(predictStats([]).text, '命中 0 / 证伪 0 / 待验证 0，命中率 —')
})

test('premortem 检查点：pre-step 提醒与 close 缺口', () => {
  const preds = [
    { id: 'P1', status: 'open', from: 'premortem' },
    { id: 'P2', status: 'open', from: 'user' },
    { id: 'P3', status: 'hit', from: 'premortem' },
  ]
  const hints = preStepPredictHints(preds)
  assert.equal(hints.length, 1)
  assert.match(hints[0], /premortem 检查点：1 条事后验尸预测还没验证|premortem 检查点：1 条.+还没验证/)
  const gaps = closePredictGaps(preds)
  assert.equal(gaps.length, 1); assert.match(gaps[0], /还有 1 条预测没验证/)
  assert.match(closePredictLine(preds), /已判定 1 条，命中率 100%/)
  assert.match(closePredictLine(preds), /premortem 未验证 P1/)
  assert.match(preStepPredictHints([{ id: 'P2', status: 'open', from: 'user' }])[0], /还有 1 条预测待验证/)
  assert.equal(closePredictGaps([{ id: 'P3', status: 'hit', from: 'premortem' }]).length, 0)
  assert.equal(preStepPredictHints([]).length, 0)
})

test('终态预测不可重复判定（防重复累加 predictCalib）', () => {
  assert.equal(canJudge({ status: 'open' }), true)
  assert.equal(canJudge({ status: 'hit' }), false)
  assert.equal(canJudge({ status: 'miss' }), false)
  assert.equal(canJudge(null), false)
})

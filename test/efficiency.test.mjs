import test from 'node:test'
import assert from 'node:assert/strict'
import {
  noteWork, currentStamp, reviewFresh, latestReview, staleReviewGap,
  buildEfficiencyReminder, closeGate, efficiencyStats,
} from '../lib/efficiency.mjs'

const S = (extra = {}) => ({ workSeq: 0, reviews: [], work: [], tasks: [], ...extra })
const passRec = (stamp) => ({ id: 'R1', verdict: 'pass', independence: 'independent', stamp })

test('noteWork：写类工具成功后水印递增；无 state 不报错', () => {
  const s = S()
  assert.equal(noteWork(s, 'bash'), true)
  assert.equal(s.workSeq, 1)
  assert.equal(s.lastWork, 'bash')
  assert.equal(currentStamp(s), 1)
  assert.equal(noteWork(null), false)
  assert.equal(currentStamp(undefined), 0)
})

test('reviewFresh：只有 pass + 独立 + 水印一致才算新鲜（无 stamp 视为旧记录）', () => {
  const s = S({ workSeq: 2, reviews: [passRec(2)] })
  assert.equal(reviewFresh(s), true)
  assert.equal(reviewFresh(s, { verdict: 'conditional', independence: 'independent', stamp: 2 }), false)
  assert.equal(reviewFresh(s, { verdict: 'pass', independence: 'same-model', stamp: 2 }), false)
  assert.equal(reviewFresh(s, { verdict: 'pass', independence: 'independent', stamp: 1 }), false)
  assert.equal(reviewFresh(s, { verdict: 'pass', independence: 'independent' }), false)
  assert.equal(reviewFresh(S()), false)
})

test('buildEfficiencyReminder：fresh 且无未完成任务 → 提示直接交付不重复校验', () => {
  const s = S({ workSeq: 2, reviews: [passRec(2)] })
  const hint = buildEfficiencyReminder(s, { openCount: 0 })
  assert.match(hint, /直接 zongmi_close 交付/)
  assert.ok(hint.length <= 120)
  // 有未完成任务时不提示直接交付
  assert.equal(buildEfficiencyReminder(s, { openCount: 1 }), '')
})

test('buildEfficiencyReminder：复核后有改动 → 提示只跑一次合并验证并复验', () => {
  const s = S({ workSeq: 5, reviews: [passRec(3)] })
  const hint = buildEfficiencyReminder(s, { openCount: 1 })
  assert.match(hint, /水印 3→5/)
  assert.match(hint, /合并验证/)
})

test('buildEfficiencyReminder：3 项以上待办 → 提示合并验证；无建议返回空串', () => {
  assert.match(buildEfficiencyReminder(S(), { openCount: 3 }), /合并成一条命令/)
  assert.equal(buildEfficiencyReminder(S(), { openCount: 2 }), '')
})

test('staleReviewGap：只有复核后有新改动才提示；无 stamp / workSeq=0 / 不一致不提示', () => {
  assert.equal(staleReviewGap(S({ workSeq: 0, reviews: [passRec(0)] })), '')
  assert.equal(staleReviewGap(S({ workSeq: 3, reviews: [{ verdict: 'pass' }] })), '')
  assert.equal(staleReviewGap(S({ workSeq: 3, reviews: [passRec(3)] })), '')
  const g = staleReviewGap(S({ workSeq: 4, reviews: [passRec(3)] }))
  assert.match(g, /复核后又有改动/)
  assert.match(g, /水印 3 → 4/)
})

test('closeGate：fresh 且无未完成 → skipReverify；否则需要复验', () => {
  const fresh = S({ workSeq: 1, reviews: [passRec(1)] })
  const g1 = closeGate(fresh, { openCount: 0 })
  assert.equal(g1.fresh, true)
  assert.equal(g1.skipReverify, true)
  assert.match(g1.reason, /跳过重复校验/)
  assert.equal(closeGate(fresh, { openCount: 1 }).skipReverify, false)
  const rejected = S({ workSeq: 1, reviews: [{ id: 'R1', verdict: 'reject' }] })
  assert.equal(closeGate(rejected).fresh, false)
  assert.match(closeGate(rejected).reason, /打回/)
})

test('efficiencyStats：暴露水印、重复计数与复核新鲜度', () => {
  const s = S({ workSeq: 2, reviews: [passRec(2)], dupTool: 3 })
  const st = efficiencyStats(s)
  assert.equal(st.workSeq, 2)
  assert.equal(st.dupTool, 3)
  assert.equal(st.freshReview, true)
  assert.equal(latestReview(s).id, 'R1')
})

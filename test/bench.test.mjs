import test from 'node:test'
import assert from 'node:assert/strict'
import { runBench } from '../bench/run.mjs'

test('评测基准：≥100 条真实样本（经真实模块判定）全部通过', () => {
  const { summary, failed } = runBench()
  assert.ok(summary.total >= 100, `样本数 ${summary.total} 应 ≥100`)
  assert.equal(summary.failed, 0, '失败样本：' + JSON.stringify(failed.slice(0, 8)))
  // 关键维度：危险操作拦截、权限、证据、复核、注入
  for (const dim of ['security', 'tool-policy', 'evidence', 'review-independence', 'dag', 'injection', 'efficiency', 'lean-output']) {
    assert.ok(summary.byDim[dim], `缺少维度 ${dim}`)
    assert.equal(summary.byDim[dim].failed, 0, `${dim} 有失败`)
  }
})

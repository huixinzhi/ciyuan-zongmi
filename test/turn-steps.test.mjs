import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gateTurnStep, stepCapNotice } from '../lib/turn-steps.mjs'

test('步数未到上限：放行且不计小步', () => {
  const r = gateTurnStep({ step: 11, substeps: 99, gated: true, cap: 12, substepCap: 5 })
  assert.equal(r.allow, true)
  assert.equal(r.substep, 0)
})

test('到 12 步且累计小步未满：放行并计数', () => {
  const r = gateTurnStep({ step: 12, substeps: 2, gated: true, cap: 12, substepCap: 5 })
  assert.equal(r.allow, true)
  assert.equal(r.substep, 3)
})

test('12 步后小步跨步累计：用满 5 个后第 13 步不放行', () => {
  let substeps = 0
  for (let i = 0; i < 5; i++) {
    const r = gateTurnStep({ step: 12, substeps, gated: true, cap: 12, substepCap: 5 })
    assert.equal(r.allow, true)
    substeps = r.substep
  }
  assert.equal(substeps, 5)
  const r13 = gateTurnStep({ step: 13, substeps, gated: true, cap: 12, substepCap: 5 })
  assert.equal(r13.allow, false)
  assert.match(r13.reason, /步数上限/)
  assert.match(r13.reason, /累计小步已用 5\/5/)
})

test('非动手类调用不受小步门禁限制', () => {
  const r = gateTurnStep({ step: 20, substeps: 9, gated: false, cap: 12, substepCap: 5 })
  assert.equal(r.allow, true)
})

test('到上限提示不再说「这是最后一步停止调用工具」，改为说明可加小步数', () => {
  const t12 = stepCapNotice({ step: 12, substeps: 0, cap: 12, substepCap: 5 })
  assert.match(t12, /共可加 5 个小步/)
  assert.match(t12, /还可加最多 5 个/)
  assert.doesNotMatch(t12, /这是最后一步/)
  const t13 = stepCapNotice({ step: 13, substeps: 5, cap: 12, substepCap: 5 })
  assert.match(t13, /小步已用尽/)
  assert.match(t13, /停止调用工具/)
})

test('index.js 真实接线：跨步不重置小步、调用 stepCapNotice 与 nextContextWarn', () => {
  const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(idx, /st0\.liveTurn\.substeps\s*=\s*0/)
  assert.match(idx, /stepCapNotice\(/)
  assert.match(idx, /nextContextWarn\(/)
})

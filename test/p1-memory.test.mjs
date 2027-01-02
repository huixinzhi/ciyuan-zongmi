// P1 记忆：provenance / confidence / status + 全局记忆写入来源限制。
import test from 'node:test'
import assert from 'node:assert/strict'
import { addMemory, normalizeMemories, correctMemory } from '../lib/memory-store.mjs'

test('P1 memory：provenance / confidence / status 字段', () => {
  const r = addMemory([], { text: '来自用户确认', source: 'user', provenance: 'user-confirmed:chat#1', confidence: 0.9, projectId: 'p1' })
  const m = r.item
  assert.equal(m.provenance, 'user-confirmed:chat#1')
  assert.equal(m.confidence, 0.9)
  assert.equal(m.status, 'active')
  const norm = normalizeMemories(r.list)
  assert.equal(norm[0].provenance, 'user-confirmed:chat#1')
  assert.equal(norm[0].confidence, 0.9)
  assert.equal(norm[0].status, 'active')
})

test('P1 memory：confidence 归一化到 0..1，默认有值', () => {
  const a = normalizeMemories([{ text: 'a', confidence: 5 }])
  assert.equal(a[0].confidence, 1)
  const b = normalizeMemories([{ text: 'b', confidence: -3 }])
  assert.equal(b[0].confidence, 0)
  const c = normalizeMemories([{ text: 'c' }])
  assert.equal(typeof c[0].confidence, 'number')
  assert.ok(c[0].confidence >= 0 && c[0].confidence <= 1)
})

test('P1 memory：全局记忆写入来源限制（agent 不可写全局）', () => {
  assert.throws(() => addMemory([], { text: '全局规则', source: 'agent', projectId: null }), /全局|来源/)
  const ok = addMemory([], { text: '全局规则', source: 'user' })
  assert.equal(ok.item.projectId, null)
  const p = addMemory([], { text: '项目内', source: 'agent', projectId: 'proj-1' })
  assert.ok(p.item.id)
})

test('P1 memory：correctMemory 继承 provenance/confidence，旧条 superseded、新条 active', () => {
  const r1 = addMemory([], { text: '旧', source: 'user', provenance: 'chat#1', confidence: 0.8, projectId: 'p1' })
  const r2 = correctMemory(r1.list, { id: 'M1', text: '新' })
  assert.equal(r2.item.status, 'active')
  assert.equal(r2.item.provenance, 'chat#1')
  assert.equal(r2.item.confidence, 0.8)
  assert.equal(r2.list.find((m) => m.id === 'M1').status, 'superseded')
})

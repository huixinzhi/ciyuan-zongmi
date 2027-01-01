import assert from 'node:assert/strict'
import test from 'node:test'
import { pstackIndex, pstackSearch, pstackRead, pstackHint } from '../lib/pstack.mjs'

test('pstack 索引含核心技能与原则', () => {
  const idx = pstackIndex()
  assert.ok(idx.length >= 60, `index size ${idx.length}`)
  for (const n of ['poteto-mode', 'principle-laziness-protocol', 'principle-prove-it-works', 'no-prose', 'tdd', 'unslop', 'technical-writing']) {
    assert.ok(idx.some((s) => s.name === n), n)
  }
})

test('pstackRead 读取 SKILL.md 与 playbook 子文件', () => {
  const r = pstackRead('principle-laziness-protocol')
  assert.ok(r && /laziness|deletion/i.test(r.text))
  const p = pstackRead('poteto-mode/playbooks/bug-fix')
  assert.ok(p && p.lines > 5 && /bug/i.test(p.text))
})

test('pstackRead 拒绝目录穿越与未知名称', () => {
  assert.equal(pstackRead('../../etc/passwd'), null)
  assert.equal(pstackRead('../package.json'), null)
  assert.equal(pstackRead('不存在的技能'), null)
  assert.equal(pstackRead(''), null)
})

test('pstackSearch 按关键词匹配并排序', () => {
  const hits = pstackSearch('deletion refactoring')
  assert.ok(hits.length > 0)
  assert.ok(hits.some((s) => s.name.includes('laziness')))
})

test('pstackHint 返回常驻原则并按任务补充相关技能', () => {
  const h = pstackHint('修复一个 bug 并加测试')
  assert.match(h, /principle-laziness-protocol/)
  assert.match(h, /fix-root-causes/)
  assert.match(h, /tdd/)
  assert.match(h, /zongmi_skill/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { pstackIndex, pstackSearch, pstackRead, pstackHint } from '../lib/pstack.mjs'

test('pstack 索引：60 个技能、24 条原则、核心技能齐全', () => {
  const idx = pstackIndex()
  assert.equal(idx.length, 60)
  assert.equal(idx.filter((s) => s.name.startsWith('principle-')).length, 24)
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
  assert.equal(pstackRead('poteto-mode/../../etc/passwd'), null)
  assert.equal(pstackRead('poteto-mode/../../../package.json'), null)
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
  assert.ok(!h.includes('…）'))
})

test('接线：index.js 注册 zongmi_skill（M4-3 抽到 lib/tools/skill.mjs）、pre-step 注入、package files 含 pstack', () => {
  const s = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  const skillSrc = readFileSync(new URL('../lib/tools/skill.mjs', import.meta.url), 'utf8')
  assert.match(s, /registerTool\(makeSkillTool\(/)
  assert.match(skillSrc, /name:\s*['"]zongmi_skill['"]/)
  assert.match(s, /parts\.push\(\s*pstackHint\(/)
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.ok(pkg.files.includes('pstack'))
})

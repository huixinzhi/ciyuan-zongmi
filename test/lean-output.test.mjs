import test from 'node:test'
import assert from 'node:assert/strict'
import {
  compactToolOutput, digestToolOutput, formatDigest, argsFingerprint, outputKey,
  isRedundantOutput, summarizeToolResult,
} from '../lib/lean-output.mjs'

test('compactToolOutput：短文本原样；超长文本首尾保留 + 省略标记且不超上限', () => {
  assert.equal(compactToolOutput('hi'), 'hi')
  const long = 'a'.repeat(600) + 'b'.repeat(5000) + 'c'.repeat(300)
  const out = compactToolOutput(long, { maxChars: 1200, head: 600, tail: 300 })
  assert.ok(out.length < long.length)
  assert.match(out, /省略 5000 字符 \/ 共 5900 字符/)
  assert.ok(out.startsWith('a'.repeat(600)))
  assert.ok(out.endsWith('c'.repeat(300)))
  assert.ok(out.length <= 1200 + 40)
  assert.equal(compactToolOutput('', { maxChars: 10 }), '')
})

test('digestToolOutput：统计行数/字符，抽取错误行（最多 5 条），不误取正常行', () => {
  const text = ['ok line 1', 'ERROR something broke', 'info', '[exit code: 1]', 'EACCES denied', 'fatal: x', 'a', 'b', 'c', 'd', 'last line'].join('\n')
  const d = digestToolOutput(text)
  assert.equal(d.lines, 11)
  assert.equal(d.chars, text.length)
  assert.ok(d.errorLines.length <= 5)
  assert.ok(d.errorLines.some((x) => /ERROR something broke/.test(x)))
  assert.ok(d.errorLines.some((x) => /exit code: 1/.test(x)))
  assert.equal(d.firstLine, 'ok line 1')
  assert.equal(d.lastLine, 'last line')
})

test('formatDigest：汇总摘要，长度受限', () => {
  const d = digestToolOutput('ok\nERROR boom\nbye')
  const line = formatDigest(d)
  assert.match(line, /输出 3 行 \/ \d+ 字符/)
  assert.match(line, /错误：ERROR boom/)
  assert.match(line, /首行：ok/)
  assert.match(line, /尾行：bye/)
  assert.ok(formatDigest(d, { maxLen: 20 }).length <= 20)
  assert.equal(formatDigest(null), '')
})

test('argsFingerprint / outputKey：稳定、对键顺序不敏感、参数不同键不同', () => {
  assert.equal(argsFingerprint({ a: 1, b: 'x' }), argsFingerprint({ b: 'x', a: 1 }))
  assert.notEqual(argsFingerprint({ a: 1 }), argsFingerprint({ a: 2 }))
  const k1 = outputKey({ tool: 'bash', args: { command: 'echo hi' }, text: 'hi\n[exit code: 0]' })
  const k2 = outputKey({ tool: 'bash', args: { command: 'echo hi' }, text: 'hi\n[exit code: 0]' })
  const k3 = outputKey({ tool: 'bash', args: { command: 'echo ho' }, text: 'ho\n[exit code: 0]' })
  assert.equal(k1, k2)
  assert.notEqual(k1, k3)
  assert.equal(outputKey({ tool: '', args: undefined, text: '' }).length, 16)
})

test('isRedundantOutput：相同键才算重复', () => {
  assert.equal(isRedundantOutput('abc', 'abc'), true)
  assert.equal(isRedundantOutput('abc', 'abd'), false)
  assert.equal(isRedundantOutput('', ''), false)
  assert.equal(isRedundantOutput(undefined, 'abc'), false)
})

test('summarizeToolResult：一次调用给出 key/dup/digest/单行摘要', () => {
  const a = summarizeToolResult({ tool: 'bash', args: { command: 'echo hi' }, text: 'hi\n[exit code: 0]' })
  assert.equal(a.dup, false)
  assert.match(a.line, /输出 2 行/)
  const b = summarizeToolResult({ tool: 'bash', args: { command: 'echo hi' }, text: 'hi\n[exit code: 0]', prevKey: a.key })
  assert.equal(b.dup, true)
  const c = summarizeToolResult({ tool: 'bash', args: { command: 'echo bye' }, text: 'bye\nERROR x' })
  assert.equal(c.dup, false)
  assert.match(formatDigest(c.digest), /错误：ERROR x/)
})

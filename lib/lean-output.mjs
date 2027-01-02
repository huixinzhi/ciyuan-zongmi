// 工具输出有界化与重复检测（学习自 dsh-ops）：超长输出首尾截断、错误行摘要、同参同结果重复识别。
// 零依赖，纯函数；只读观测，不改写工具结果本身（tools/result 事件里结果已冻结）。
import { createHash } from 'node:crypto'

function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']'
  const keys = Object.keys(v).sort()
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}'
}

// 超长文本压缩为「头 + 省略标记 + 尾」，不超过 maxChars（短文本原样返回）。
export function compactToolOutput(text, { maxChars = 1200, head = 500, tail = 300 } = {}) {
  const s = String(text ?? '')
  if (s.length <= maxChars) return s
  const h = Math.max(0, Math.min(head, maxChars))
  const t = Math.max(0, Math.min(tail, maxChars - h))
  const omitted = s.length - h - t
  return `${s.slice(0, h)}\n…（省略 ${omitted} 字符 / 共 ${s.length} 字符）…\n${s.slice(-t)}`
}

const ERROR_RE = /error|错误|失败|exception|traceback|exit code:\s*[1-9]|fatal|EACCES|ENOENT|ETIMEDOUT|assertion/i

// 有界摘要：行数/字符数 + 最多 maxErrors 条错误行 + 首行/尾行（各自截断）。
export function digestToolOutput(text, { maxErrors = 5 } = {}) {
  const s = String(text ?? '')
  const lines = s.split(/\r?\n/)
  const errorLines = []
  for (const l of lines) {
    const t = l.trim()
    if (!t) continue
    if (ERROR_RE.test(t)) {
      errorLines.push(t.slice(0, 160))
      if (errorLines.length >= maxErrors) break
    }
  }
  return {
    lines: lines.length,
    chars: s.length,
    errorLines,
    firstLine: (lines[0] || '').trim().slice(0, 120),
    lastLine: (lines[lines.length - 1] || '').trim().slice(0, 120),
  }
}

export function formatDigest(d, { maxLen = 300 } = {}) {
  if (!d || typeof d !== 'object') return ''
  const parts = [`输出 ${Number(d.lines) || 0} 行 / ${Number(d.chars) || 0} 字符`]
  if (Array.isArray(d.errorLines) && d.errorLines.length) parts.push('错误：' + d.errorLines.slice(0, 3).join('；'))
  if (d.firstLine) parts.push('首行：' + d.firstLine)
  if (d.lastLine && d.lastLine !== d.firstLine) parts.push('尾行：' + d.lastLine)
  const out = parts.join('；')
  return out.length > maxLen ? out.slice(0, maxLen - 1) + '…' : out
}

// 参数指纹（稳定键序）与输出键：同工具 + 同参数 + 同结果 = 重复调用。
export function argsFingerprint(args) {
  try { return createHash('sha256').update(stableStringify(args ?? {})).digest('hex').slice(0, 16) } catch { return '?' }
}
export function outputKey({ tool = '', args, text = '' } = {}) {
  return createHash('sha256').update(`${tool}|${argsFingerprint(args)}|${String(text)}`).digest('hex').slice(0, 16)
}
export function isRedundantOutput(prevKey, key) {
  return typeof prevKey === 'string' && prevKey.length > 0 && prevKey === key
}

// 一次工具结果 → 摘要与重复判定；供 index.js 的 tools/result 调用后存入 state.lastDigest。
export function summarizeToolResult({ tool = '', args, text = '', prevKey = '', maxErrors = 5 } = {}) {
  const key = outputKey({ tool, args, text })
  const d = digestToolOutput(text, { maxErrors })
  const dup = isRedundantOutput(prevKey, key)
  return { key, dup, digest: d, line: formatDigest(d) }
}

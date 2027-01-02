// 格式化纯函数（M4 从 index.js 抽出；依赖 lib/config.mjs 的 clip）。
import { clip } from './config.mjs'

export const nowIso = () => new Date().toISOString()
export const fmtTime = (iso) => {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const p = (n) => String(n).padStart(2, '0')
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  } catch { return '' }
}
export const toList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v])
export const clipList = (v, maxItems, maxLen) => toList(v).map((x) => clip(x, maxLen)).filter(Boolean).slice(0, maxItems)
export const fmtTokens = (n) => {
  const v = Number(n) || 0
  if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M'
  if (v >= 1000) return (v / 1000).toFixed(1) + 'k'
  return String(Math.round(v))
}

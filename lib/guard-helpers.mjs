// 从 index.js 抽出的纯函数：内容文本化、veto 匹配、守枢方案意图否决检查。
// 行为与原实现一致；index.js 通过 import 复用，模块导出面不变。
import { intentVetoHit, shouShuBlockLine } from './shu.mjs'

export function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const c of content) {
    if (typeof c === 'string') parts.push(c)
    else if (c && typeof c === 'object' && typeof c.text === 'string') parts.push(c.text)
  }
  return parts.join('\n')
}

export function matchAny(list, hay) {
  if (!Array.isArray(list) || !list.length) return ''
  const h = String(hay || '')
  for (const raw of list) {
    const pat = String(raw || '').trim()
    if (!pat) continue
    try {
      if (pat.length > 2 && pat.startsWith('/') && pat.lastIndexOf('/') > 0) {
        const last = pat.lastIndexOf('/')
        const re = new RegExp(pat.slice(1, last), pat.slice(last + 1))
        if (re.test(h)) return pat
      }
    } catch {}
    if (h.toLowerCase().includes(pat.toLowerCase())) return pat
  }
  return ''
}

export function vetoToolMatch(v, toolName) {
  const tools = Array.isArray(v.tool) ? v.tool : []
  if (!tools.length) return true
  return tools.some((t) => t === '*' || t === toolName || (t.endsWith('*') && toolName.startsWith(t.slice(0, -1))) || toolName.includes(t))
}

// 守枢：方案类调用前的意图否决检查；命中时拦截并引用敛枢条目（单次令牌放行）。
export function shouShuPlanCheck(s, text, vetoes = []) {
  try {
    for (const v of vetoes) {
      if (!intentVetoHit(v, { object: '方案', text })) continue
      if (Array.isArray(s?.releasedIntent) && s.releasedIntent.includes(v.id)) {
        s.releasedIntent = s.releasedIntent.filter((x) => x !== v.id)
        return { passed: true, used: v.id }
      }
      return { passed: false, text: shouShuBlockLine({ object: v.object, constraint: v.constraint, alternative: v.alternative, entryIds: '#' + v.id }) }
    }
  } catch {}
  return { passed: true }
}

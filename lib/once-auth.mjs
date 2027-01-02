// 目标绑定一次性授权（P2）：删除 / 发布 / 生产环境操作必须持有匹配目标的一次性授权，用一次即消耗。
export const ONCE_AUTH_KINDS = Object.freeze(['delete', 'publish', 'prod'])

const PUBLISH_RE = /\b(deploy|kubectl\s+apply|helm\s+(?:upgrade|install)|terraform\s+apply|docker\s+push|npm\s+publish|pnpm\s+publish)\b/i
const PROD_RE = /\b(prod|production)\b|生产环境/i

// bash 等 exec 工具里的删除命令：只在命令位置识别，避免把 grep rm 等误判为删除
const DELETE_RE = /(?:^|[;&|]\s*|\$\(\s*)(?:sudo\s+)?(?:git\s+rm|remove-item|(?:rm|rmdir|unlink|del)(?=\s|$|[;&|)]))/i

export function onceAuthNeed({ name = '', categories = [], text = '' } = {}) {
  const cats = Array.isArray(categories) ? categories : []
  if (cats.includes('delete')) return 'delete'
  if (cats.includes('prod')) return 'prod'
  const t = String(text || '')
  if (DELETE_RE.test(t)) return 'delete'
  if (PUBLISH_RE.test(t)) return 'publish'
  if (PROD_RE.test(t)) return 'prod'
  return ''
}

const pick = (...xs) => xs.find((x) => typeof x === 'string' && x.trim())

export function onceAuthTarget({ name = '', args = null, text = '' } = {}) {
  const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {}
  const target = pick(a.target, a.path, a.file_path, a.filePath, a.branch, a.ref, a.tag, a.command, a.cmd)
  return String(target || text || name || '').trim()
}

export function grantOnceAuth(list, { kind, target, at = Date.now() } = {}) {
  const arr = Array.isArray(list) ? list : []
  if (!ONCE_AUTH_KINDS.includes(kind)) throw new Error('一次性授权类型无效：' + kind + '（可选：' + ONCE_AUTH_KINDS.join(' / ') + '）')
  const t = String(target ?? '').trim()
  if (!t) throw new Error('一次性授权必须绑定目标（kind=' + kind + '）')
  const id = 'A' + (arr.reduce((n, g) => Math.max(n, Number(String(g?.id || '').replace(/^\D+/, '')) || 0), 0) + 1)
  return [...arr, { id, kind, target: t, at }]
}

export function checkOnceAuth(list, { kind, target } = {}) {
  const arr = Array.isArray(list) ? list : []
  const t = String(target ?? '').trim()
  // 严格绑定目标：空目标与 '*' 不再匹配任何目标（授权必须带具体目标）
  const idx = arr.findIndex((g) => g && g.kind === kind && t !== '' && g.target === t)
  if (idx < 0) {
    return { ok: false, rest: arr, item: null, reason: `【总秘·一次性授权】这次 ${kind} 操作需要用户绑定目标的一次性授权（目标：${t}）。请用户执行 /zongmi authorize ${kind} <目标> 后再试。` }
  }
  const item = arr[idx]
  return { ok: true, rest: arr.filter((_, i) => i !== idx), item, reason: '' }
}

// 分级授权（P2）：authority 三档 tiered / full / ask；按工具类别分级：read 自动，operate/exec 按权，delete/prod 走一次性授权。
export const AUTHORITY_MODES = Object.freeze(['tiered', 'full', 'ask'])

export function normalizeAuthority(v) {
  const s = String(v ?? '').trim().toLowerCase()
  return AUTHORITY_MODES.includes(s) ? s : 'tiered'
}

export function authorityTier(categories) {
  const cats = Array.isArray(categories) ? categories : []
  if (cats.includes('delete') || cats.includes('prod')) return 'high'
  if (cats.includes('exec') || cats.includes('device')) return 'exec'
  if (cats.length > 0 && cats.includes('read') && cats.every((c) => c === 'read' || c === 'device')) return 'read'
  return 'operate'
}

// 工具风险分类与 guard 异常兜底：与 lib/tool-policy.mjs 共用同一份分类，避免两套权限规则打架。
import { getPolicy } from './tool-policy.mjs'

export function classifyExec(exec) {
  const name = String(exec?.name || '')
  const policy = name ? getPolicy(name) : null
  if (!policy) return { name, level: 'unknown', high: true, categories: ['unknown'], known: false }
  const categories = [...policy.categories]
  const pureRead = categories.length > 0 && categories.includes('read') && categories.every((c) => c === 'read' || c === 'device')
  return { name, level: pureRead ? 'low' : 'high', high: !pureRead, categories, known: true }
}

export function guardErrorFallback(exec) {
  const risk = classifyExec(exec)
  if (!risk.high) return { allow: true }
  return {
    allow: false,
    reason: `【总秘·安全检查异常】guard 检查出错，已按失败关闭拒绝这次${risk.categories.join('/')}操作（工具 ${risk.name || '?'}）。请稍后重试；若持续失败请联系用户。`,
  }
}

// 参数扫描判定（index.js guard 调用）：按类别判断是否只读；扫描抛错、返回空/非对象/非布尔 hit → 非只读拒绝。
export function scanGuardDecision(categories, text, scanFn) {
  const cats = Array.isArray(categories) ? categories : []
  const pureRead = cats.length > 0 && cats.includes('read') && cats.every((c) => c === 'read' || c === 'device')
  if (pureRead) return { allow: true, invalid: false, hit: false, reason: '' }
  let result
  try {
    result = typeof scanFn === 'function' ? scanFn(text) : null
  } catch {
    result = null
  }
  if (!result || typeof result !== 'object' || typeof result.hit !== 'boolean') {
    return {
      allow: false,
      invalid: true,
      hit: false,
      reason: `【总秘·安全检查异常】参数扫描器异常或返回无效结果，已按失败关闭拒绝这次${cats.join('/') || '未知'}类操作。请稍后重试；若持续失败请联系用户。`,
    }
  }
  if (result.hit) {
    return { allow: false, invalid: false, hit: true, reason: '【总秘·注入防御】参数命中危险内容，已拒绝。请换成合规参数或请用户确认。' }
  }
  return { allow: true, invalid: false, hit: false, reason: '' }
}

// 参数扫描器的失败关闭（按工具名判定）：扫描抛错、返回空/非对象、hit 不是布尔值 → 非只读工具拒绝；纯只读放行。
export function evaluateScanResult(exec, scanFn, text = '') {
  const risk = classifyExec(exec)
  if (!risk.high) return { allow: true, hit: false, invalid: false, result: null, reason: '' }
  let result
  try {
    result = typeof scanFn === 'function' ? scanFn(text) : null
  } catch {
    result = null
  }
  if (!result || typeof result !== 'object' || typeof result.hit !== 'boolean') {
    return {
      allow: false,
      hit: false,
      invalid: true,
      result: null,
      reason: `【总秘·安全检查异常】参数扫描器异常或返回无效结果，已按失败关闭拒绝这次${risk.categories.join('/')}操作（工具 ${risk.name}）。请稍后重试；若持续失败请联系用户。`,
    }
  }
  return { allow: !result.hit, hit: result.hit, invalid: false, result, reason: '' }
}

// 会话状态尚未加载时的失败关闭：非只读工具拒绝并提示稍后重试；只读放行。
export function stateLoadFallback(exec) {
  const risk = classifyExec(exec)
  if (!risk.high) return { allow: true, reason: '' }
  return {
    allow: false,
    reason: `【总秘·状态加载中】会话状态尚未加载完成，不能使用 ${risk.categories.join('/')} 类工具「${risk.name}」；请稍后重试（加载完成后会自动放行）。`,
  }
}

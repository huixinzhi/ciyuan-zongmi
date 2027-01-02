// 效率机制（学习自 dsh-flash-presets）：复核水印防重复校验、合并验证提醒、交付门前置判断。
// 纯函数 + 对传入 state 的最小写入（workSeq 由 index.js 在写类工具成功后递增）。
export const WORK_CATEGORIES = Object.freeze(['file-write', 'exec', 'delete', 'prod'])

// 写/执行类工具成功后调用：工作水印 +1（旧复核因此失效，需要复验）。
export function noteWork(state, name = '') {
  if (!state || typeof state !== 'object') return false
  state.workSeq = (Number(state.workSeq) || 0) + 1
  state.lastWork = String(name || '').slice(0, 40)
  state.lastWorkAt = new Date().toISOString()
  return true
}

export function currentStamp(state) {
  const n = Number(state?.workSeq)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
}

export function latestReview(state) {
  const rs = Array.isArray(state?.reviews) ? state.reviews : []
  return rs.length ? rs[rs.length - 1] : null
}

// 复核是否「新鲜」：pass + 独立复核 + 水印与当前一致（之后没有改动过文件/跑过命令）。
export function reviewFresh(state, review = latestReview(state)) {
  if (!review || review.verdict !== 'pass') return false
  if (review.independence !== 'independent') return false
  if (review.stamp === undefined || review.stamp === null) return false
  return Number(review.stamp) === currentStamp(state)
}

// 复核后是否有新改动（旧记录无 stamp 时视为未知，不提示）。
export function staleReviewGap(state) {
  const lr = latestReview(state)
  if (!lr || lr.verdict !== 'pass') return ''
  if (lr.stamp === undefined || lr.stamp === null) return ''
  const cur = currentStamp(state)
  if (cur === 0 || Number(lr.stamp) === cur) return ''
  return `复核后又有改动（水印 ${Number(lr.stamp) || 0} → ${cur}）：交付前请复验一次，不要重复全量校验`
}

// 每轮轻量效率提醒（≤120 字；无建议时返回空串，不膨胀提示词）。
export function buildEfficiencyReminder(state, { openCount = 0 } = {}) {
  const lr = latestReview(state)
  const fresh = reviewFresh(state, lr)
  if (fresh && openCount === 0) {
    return '效率：上次独立复核通过且之后无文件/命令改动——直接 zongmi_close 交付，不要重复校验或重复复核'
  }
  if (lr && lr.verdict === 'pass' && lr.stamp !== undefined && lr.stamp !== null && Number(lr.stamp) !== currentStamp(state)) {
    return `效率：复核后有新改动（水印 ${Number(lr.stamp) || 0}→${currentStamp(state)}）——交付前只跑一次合并验证并复验，不重跑已验证项`
  }
  if (openCount >= 3) {
    return '效率：多项独立验证合并成一条命令一次跑完（&& 连接），只回传失败项；通过即停，不重复跑'
  }
  return ''
}

// 交付门前置判断：fresh 为真说明「已复核且之后无改动」。
export function closeGate(state, { openCount = 0 } = {}) {
  const fresh = reviewFresh(state)
  const skipReverify = fresh && openCount === 0
  return {
    fresh,
    skipReverify,
    reason: skipReverify
      ? '上次独立复核通过且无新改动：跳过重复校验，直接结项交付'
      : (latestReview(state)?.verdict === 'reject' ? '上次复核被打回：先整改复验' : '仍需复核或复验'),
  }
}

export function efficiencyStats(state) {
  return {
    workSeq: currentStamp(state),
    lastWork: state?.lastWork || '',
    dupTool: Number(state?.dupTool) || 0,
    freshReview: reviewFresh(state),
  }
}

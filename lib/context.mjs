// 只测量当前可见的消息，不把已经被检查点替换的旧事件重新计入。
export function measureContext(session, meter) {
  try {
    const nodes = session?.surface?.nodes
    const canRead = Array.isArray(nodes) && typeof session.eventAt === 'function'
    if (!canRead && typeof session?.deriveMessages !== 'function') return null
    let msgs = 0, chars = 0, toolMsgs = 0
    const count = msg => {
      if (!msg) return
      msgs++
      if (msg.role === 'tool') toolMsgs++
      chars += JSON.stringify(msg.content ?? '').length + 24
    }
    if (canRead) {
      for (const seq of nodes) {
        const event = session.eventAt(seq)
        if (!event) return null
        count(event.data?.message ?? event.data)
      }
    } else {
      for (const msg of session.deriveMessages()) count(msg)
    }
    let tokens, window
    try { tokens = meter?.measure(session)?.totalTokens } catch {}
    try { window = session.requestContext?.()?.contextWindow } catch {}
    if (!Number.isFinite(tokens) || tokens < 0 || (!tokens && chars)) tokens = Math.round(chars / 2.5)
    return { msgs, chars, toolMsgs, tokens: Math.round(tokens), window: Number.isSafeInteger(window) && window > 0 ? window : 0, at: new Date().toISOString() }
  } catch { return null }
}

export function needsCompaction(s) {
  const cs = s?.ctxStats
  if (!cs || cs.stale) return false
  // 压缩后仍然超过阈值时，以本次实际保留量为基准，避免每轮重复调用。
  // 自动压缩按 128k tokens 触发（不再按 60 条消息触发）。
  const base = s.compactResult?.kind === 'success' ? s.compactResult : null
  return cs.tokens - (base?.tokens || 0) >= 128000
}

export function compactFeedback(s) {
  if (s.compactBusy) return '正在压缩历史，请稍候…'
  const last = s.compactResult
  if (last) return `最近操作 ${last.at.slice(11, 19)} UTC${last.count > 1 ? ` · 第 ${last.count} 次` : ''} · ${last.text}${s.ctxStats?.stale ? '，占用待重测' : ''}`
  if (s.contextBrief?.brief) return '已生成本地摘要，未确认压缩历史'
  if (s.ctxStats?.stale) return '占用待重测'
  return '空闲时可手动压缩历史'
}

export function compactFault(error) {
  if (error?.name === 'TimeoutError') return '压缩超时，结果未确认，请核对会话'
  if (error?.name === 'AbortError' || error?.code === 'cancelled') return '压缩已取消'
  switch (error?.code) {
    case 'busy': return '会话忙，未压缩；请等回复结束再点'
    case 'changed': return '历史已变动，本次未压缩，请稍后重试'
    case 'summary': return '未生成有效摘要，历史未压缩'
    case 'commit': return '压缩提交异常，请先核对会话状态'
    case 'persistence': return '历史已更新但保存失败，请检查存储'
    default: return '压缩失败，结果未确认；请尝试 /compact'
  }
}


// 上下文提醒：达到提醒阈值时只提示一次；回落低于阈值后重置，再达到会再次提示。
export function shouldWarnContext({ tokens, warnTokens, warned }) {
  const t = Number(tokens) || 0
  const w = Number(warnTokens) || 0
  return w > 0 && t >= w && !warned
}

// 上下文提醒状态机：达到阈值且未提醒 → 提醒一次；回落到阈值以下 → 重置，再达到会再次提醒。
export function nextContextWarn({ tokens, warnTokens, warned }) {
  const t = Number(tokens) || 0
  const w = Number(warnTokens) || 0
  if (!(w > 0) || t < w) return { warn: false, warned: false }
  if (shouldWarnContext({ tokens: t, warnTokens: w, warned })) return { warn: true, warned: true }
  return { warn: false, warned: true }
}

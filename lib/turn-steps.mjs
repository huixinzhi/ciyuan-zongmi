// 步数与小步门禁：步数上限前全部放行；到上限后本回合共可加 substepCap 个小步收尾（跨步累计、不重置）。
export function gateTurnStep({ step, substeps, gated, cap, substepCap }) {
  if (!gated) return { allow: true, reason: '', substep: 0 }
  const s = Number(step) || 0
  const sub = Math.max(0, Number(substeps) || 0)
  const max = Number(cap) || 0
  const maxSub = Number(substepCap) || 0
  if (s < max) return { allow: true, reason: '', substep: 0 }
  if (sub < maxSub) return { allow: true, reason: '', substep: sub + 1 }
  return {
    allow: false,
    reason: `【总秘·步数上限】本轮已到第 ${s} 步（上限 ${max} 步），上限后累计小步已用 ${sub}/${maxSub} 个：停止调用工具，直接用简体中文总结本轮结果与下一步建议。`,
    substep: sub,
  }
}

// 到上限时 pre-step 注入的提示（与门禁同源）：说明还能加几个小步，用尽后停止调用工具。
export function stepCapNotice({ step, substeps, cap, substepCap }) {
  const max = Number(cap) || 0
  const s = Math.min(Number(step) || 0, max)
  const sub = Math.max(0, Number(substeps) || 0)
  const maxSub = Number(substepCap) || 0
  const left = Math.max(0, maxSub - sub)
  return left > 0
    ? `【总秘·步数上限】本轮已到第 ${s}/${max} 步（上限）：上限后共可加 ${maxSub} 个小步收尾，本步起还可加最多 ${left} 个（跨步累计）；小步用尽后停止调用工具，直接用简体中文总结结果并收尾。`
    : `【总秘·步数上限】本轮已到第 ${s}/${max} 步（上限）：上限后 ${maxSub} 个小步已用尽，停止调用工具，直接用简体中文总结结果并收尾。`
}

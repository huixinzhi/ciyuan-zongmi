// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·调度评估：统一走 evaluateAgentScaling（语义化）；角色分类统一来自 lib/roles.mjs。
// assessTask 保持旧 shouldDispatch 的派单门槛（≥3 件或复杂/点名）兼容，并附带 scaling 明细。

import { evaluateAgentScaling, TEAM_ASK_RE } from './scaling.mjs'
import { assignRoles, RISK_RE, str, textOfTask } from './roles.mjs'
export { classifyTask, roleForTask, assignRoles, RISK_RE, ROLE_PATTERNS, EXT_ROLE, FALLBACK_ORDER, textOfTask } from './roles.mjs'
export { TEAM_ASK_RE }

export function assessTask({ goal = '', tasks = [], complex = false, userAsked = false, availableRoles = null } = {}) {
  const list = (Array.isArray(tasks) ? tasks : []).map((t) => (typeof t === 'string' ? { title: t } : (t && typeof t === 'object' ? t : {})))
  const taskCount = list.length
  const asked = userAsked === true || TEAM_ASK_RE.test(str(goal))
  const rolePlan = assignRoles(list, { availableRoles })
  const domains = [...new Set(rolePlan.map((x) => x.role).filter((r) => r !== 'executor'))]
  const allText = [str(goal), ...list.map(textOfTask)].join(' ')
  const fileCount = list.reduce((n, t) => n + (Array.isArray(t.files) ? t.files.length : 0), 0)
  const freeTasks = list.filter((t) => !(Array.isArray(t.dependsOn) && t.dependsOn.length)).length
  const hasDeps = list.some((t) => Array.isArray(t.dependsOn) && t.dependsOn.length)
  const detailChars = list.reduce((n, t) => n + str(t.detail).length, 0)
  const risk = RISK_RE.test(allText)

  const factors = []
  const add = (name, score, note) => { if (score > 0) factors.push({ name, score, note }) }
  add('任务数', taskCount >= 6 ? 3 : taskCount >= 3 ? 2 : taskCount === 2 ? 1 : 0, `${taskCount} 件`)
  add('专业领域', domains.length >= 3 ? 2 : domains.length === 2 ? 1 : 0, domains.length ? domains.join('、') : '未识别')
  add('文件范围', fileCount >= 5 ? 2 : fileCount >= 2 ? 1 : 0, `${fileCount} 个文件`)
  if (hasDeps && freeTasks >= 2) add('并行与依赖', 1, `${freeTasks} 件可先并行，存在依赖`)
  if (detailChars >= 200) add('详细程度', 1, `${detailChars} 字描述`)
  const score = factors.reduce((n, f) => n + f.score, 0)

  let mode
  if (asked || complex === true) mode = 'agent-team'
  else if (taskCount >= 3) mode = 'agent-team'
  else if (taskCount <= 1) mode = 'direct'
  else mode = score >= 3 ? 'skill' : 'direct'

  const use = mode === 'agent-team'
  const scaling = evaluateAgentScaling({ goal, tasks: list, complex: complex === true, userAsked: asked })
  const count = use ? scaling.recommendedCount : 0
  let reason
  if (asked) reason = '用户明确要求派团队/并行分工'
  else if (complex === true) reason = '任务复杂，并行收益明显'
  else if (taskCount >= 3) reason = scaling.reason || `任务 ${taskCount} 件，可并行分工`
  else if (taskCount <= 1) reason = '任务不超过 1 件：总秘直接做完更快，派团队每个成员都要额外吃一遍上下文，白耗 tokens'
  else reason = `任务只有 ${taskCount} 件：总秘自己做完更快；先用技能或工具，要派请明确说或传 complex:true`

  return { mode, use, count, reason, score, factors, rolePlan, domains, fileCount, detailChars, risk, asked, taskCount, scaling }
}

export function formatAssessment(result = {}) {
  const modeLabel = result.mode === 'agent-team' ? '派团队' : result.mode === 'skill' ? '总秘+技能/工具' : '直接执行'
  const lines = [`【总秘·调度评估】方式：${result.mode}（${modeLabel}）· 得分 ${result.score ?? 0}`]
  lines.push('依据：' + ((result.factors || []).map((f) => `${f.name}+${f.score}（${f.note}）`).join('；') || '任务简单'))
  if (result.rolePlan?.length) lines.push('角色建议：' + result.rolePlan.map((r) => `${r.title}→${r.role}`).join('；'))
  if (result.scaling?.dimensions) {
    const d = result.scaling.dimensions
    lines.push(`语义化：推荐 ${result.scaling.recommendedCount} 人（含 lead）· 复杂度 ${d.complexity.level} · 领域 ${d.domains.count} 个 · 可并行 ${d.parallelism.independent}/${d.taskCount} 件 · 依赖 ${d.dependencies.count} 件${d.dependencies.strong ? '（强）' : ''} · 文件冲突 ${d.fileConflicts.count} 处`)
  }
  if (result.risk) lines.push('风险提示：任务涉及不可逆/对外动作，执行前先按权限规则确认。')
  return lines.join('\n')
}

// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·调度评估：按任务内容、领域、文件范围、依赖、详细程度综合判断 direct / skill / agent-team，
// 不再只按任务标题关键词。与 agents.mjs 的角色表配套；assessTask 保持旧 shouldDispatch 的派单门槛（≥3 件或复杂/点名）兼容。

import { decideAgentCount } from './agents.mjs'

export const TEAM_ASK_RE = /agent.?teams?|多代理|多智能体|分队|分工|团队|派遣|外派|子代理|subagent/i

const ROLE_PATTERNS = {
  architect: [/架构/, /设计/, /边界/, /接口设计/, /技术方案/, /architect/i, /design/i],
  reviewer: [/测试/, /验收/, /复核/, /审查/, /评审/, /检查/, /验证/, /review/i, /test/i],
  researcher: [/调研/, /研究/, /分析/, /对比/, /查证/, /收集/, /搜索/, /资料/, /research/i],
  writer: [/文档/, /说明/, /报告/, /文案/, /撰写/, /改写/, /readme/i, /指南/, /翻译/, /写作/],
  coder: [/代码/, /实现/, /开发/, /修复/, /重构/, /函数/, /模块/, /脚本/, /接口/, /bug/i, /fix/i, /程序/],
}
const EXT_ROLE = {
  '.js': 'coder', '.mjs': 'coder', '.cjs': 'coder', '.ts': 'coder', '.tsx': 'coder', '.jsx': 'coder',
  '.py': 'coder', '.go': 'coder', '.rs': 'coder', '.java': 'coder', '.c': 'coder', '.cpp': 'coder', '.sh': 'coder',
  '.html': 'coder', '.css': 'coder', '.json': 'coder', '.yml': 'coder', '.yaml': 'coder', '.md': 'writer', '.txt': 'writer',
}
const FALLBACK_ORDER = ['executor', 'coder', 'researcher', 'writer', 'architect', 'reviewer']
const RISK_RE = /发布|上线|生产|支付|付款|删除|迁移|退款|对外|公开|不可逆/

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const clip = (v, max) => {
  const t = str(v).replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, Math.max(0, max - 1)) + '…' : t
}
const textOfTask = (t) => [t?.title, t?.detail, t?.acceptance, t?.input, t?.output].map(str).join(' ')

// 按任务内容（标题/详情/验收/输入输出/文件扩展名）给角色打分，取最高分。
export function classifyTask(task = {}) {
  const fields = [[str(task.title), 3], [str(task.detail), 2], [str(task.acceptance), 1], [str(task.input), 1], [str(task.output), 1]]
  const scores = {}
  for (const [role, patterns] of Object.entries(ROLE_PATTERNS)) {
    let n = 0
    for (const [text, weight] of fields) {
      if (!text) continue
      for (const re of patterns) if (re.test(text)) n += weight
    }
    scores[role] = n
  }
  for (const f of Array.isArray(task.files) ? task.files : []) {
    const ext = (String(f).toLowerCase().match(/\.[a-z0-9]+$/) || [''])[0]
    const role = EXT_ROLE[ext]
    if (role) scores[role] = (scores[role] || 0) + 1
  }
  let role = 'executor', best = 0
  for (const key of Object.keys(scores)) {
    if (scores[key] > best) { best = scores[key]; role = key }
  }
  return { role, scores, confidence: best }
}

export function roleForTask(task = {}) { return classifyTask(task).role }

export function assignRoles(tasks = [], { availableRoles = null } = {}) {
  const list = Array.isArray(tasks) ? tasks : []
  const available = Array.isArray(availableRoles) && availableRoles.length ? availableRoles : null
  const pick = (role) => {
    if (!available || available.includes(role)) return role
    for (const alt of FALLBACK_ORDER) if (available.includes(alt)) return alt
    return available[0]
  }
  return list.map((t, i) => ({
    index: i + 1,
    title: clip(t?.title || `任务 ${i + 1}`, 60),
    role: pick(roleForTask(t)),
  }))
}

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
  const count = use ? decideAgentCount({ taskCount, complex: complex === true, userAsked: asked }) : 0
  let reason
  if (asked) reason = '用户明确要求派团队/并行分工'
  else if (complex === true) reason = '任务复杂，并行收益明显'
  else if (taskCount >= 3) reason = `任务 ${taskCount} 件，可并行分工`
  else if (taskCount <= 1) reason = '任务不超过 1 件：总秘直接做完更快，派团队每个成员都要额外吃一遍上下文，白耗 tokens'
  else reason = `任务只有 ${taskCount} 件：总秘自己做完更快；先用技能或工具，要派请明确说或传 complex:true`

  return { mode, use, count, reason, score, factors, rolePlan, domains, fileCount, detailChars, risk, asked, taskCount }
}

export function formatAssessment(result = {}) {
  const modeLabel = result.mode === 'agent-team' ? '派团队' : result.mode === 'skill' ? '总秘+技能/工具' : '直接执行'
  const lines = [`【总秘·调度评估】方式：${result.mode}（${modeLabel}）· 得分 ${result.score ?? 0}`]
  lines.push('依据：' + ((result.factors || []).map((f) => `${f.name}+${f.score}（${f.note}）`).join('；') || '任务简单'))
  if (result.rolePlan?.length) lines.push('角色建议：' + result.rolePlan.map((r) => `${r.title}→${r.role}`).join('；'))
  if (result.risk) lines.push('风险提示：任务涉及不可逆/对外动作，执行前先按权限规则确认。')
  return lines.join('\n')
}

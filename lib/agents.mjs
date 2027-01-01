// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·AgentTeams 派遣单：把总秘任务映射成 agent_teams_create(approval="required") 可执行参数；
// 自带派遣纪律：小任务总秘直接做，只有并行收益明显或用户明确要求时才派，避免白耗 tokens。

// AgentTeams 插件提供的工具名（与 @nanmicoder/dsh-agent-teams 0.1.x 一致）。
export const AGENT_TOOLS = [
  'agent_teams_create',
  'agent_teams_status',
  'agent_teams_add_member',
  'agent_teams_create_task',
  'agent_teams_approve',
  'agent_teams_send_message',
  'agent_teams_claim_task',
  'agent_teams_update_task',
  'agent_teams_amend_task',
  'agent_teams_reassign_task',
  'agent_teams_edit_plan',
  'agent_teams_remove_member',
  'agent_teams_resume',
  'agent_teams_delete',
]

// 成员角色：固定 4 个，按任务标题关键词分配，避免为每件小事造一个新角色。
export const AGENT_ROLES = {
  lead: {
    role: '队长',
    executionPrompt: '负责统筹与最终交付：对照总秘验收标准合并成员产出，回报进度，有问题及时在团队内沟通。',
  },
  researcher: {
    role: '调研分析',
    executionPrompt: '只做信息收集与分析，给出可核对的来源与结论，不擅自修改交付物。',
  },
  executor: {
    role: '执行',
    executionPrompt: '按任务描述直接产出可用结果，做完在任务里写清产出物与验证方式。',
  },
  reviewer: {
    role: '复核验收',
    executionPrompt: '独立核对产出是否满足验收标准，列出问题与必须修改项，不走过场。',
  },
  writer: {
    role: '写作',
    executionPrompt: '负责文案、文档与内容撰写，交付前自查格式与事实。',
  },
  coder: {
    role: '编码',
    executionPrompt: '负责代码实现与修改，写清改动文件与验证方式。',
  },
  helper: {
    role: '辅助',
    executionPrompt: '协助其他成员收尾与杂项工作，产出记在任务里。',
  },
}

const TEAM_ASK_RE = /agent.?teams?|多代理|多智能体|分队|分工|团队|派遣|外派|子代理|subagent/i

// 建议派遣人数（含 lead，封顶 7）：不派=0；3-4 件 2 人，之后每 4 件加 1 人，≥21 件 7 人；复杂至少 3 人；用户明确要团队也按任务量派。
export const MAX_AGENTS = 7
export function decideAgentCount({ taskCount = 0, complex = false, userAsked = false } = {}) {
  const n = Number.isFinite(Number(taskCount)) ? Math.max(0, Math.floor(Number(taskCount))) : 0
  if (n < 3 && !complex && !userAsked) return 0
  let count = n >= 3 ? 1 + Math.ceil(n / 4) : 2
  if (complex) count = Math.max(count, 3)
  return Math.min(MAX_AGENTS, Math.max(2, count))
}

// 派遣纪律：值不值得派。简单/少量任务总秘直接做，省下成员每人一份的 token。
export function shouldDispatch({ goal = '', taskCount = 0, userAsked = false, complex = false } = {}) {
  const n = Number.isFinite(Number(taskCount)) ? Math.max(0, Math.floor(Number(taskCount))) : 0
  const asked = userAsked === true || TEAM_ASK_RE.test(String(goal || ''))
  const count = decideAgentCount({ taskCount: n, complex, userAsked: asked })
  if (asked) return { use: true, count, reason: '用户明确要求派团队/并行分工' }
  if (complex === true) return { use: true, count, reason: '任务复杂，并行收益明显' }
  if (n >= 3) return { use: true, count, reason: `任务 ${n} 件，可并行分工` }
  return {
    use: false,
    count: 0,
    reason: n <= 1
      ? '任务不超过 1 件：总秘直接做完更快，派团队每个成员都要额外吃一遍上下文，白耗 tokens'
      : `任务只有 ${n} 件：总秘自己做完更快；要派请明确说或传 complex:true`,
  }
}

function roleKeyOf(task = {}) {
  const hay = `${task?.title || ''} ${task?.detail || ''}`
  if (/测试|复核|验收|审查|审阅|检查|review/i.test(hay)) return 'reviewer'
  if (/调研|搜索|研究|分析|收集|资料|对比|查证/i.test(hay)) return 'researcher'
  if (/文案|撰写|写作|文档|编辑|翻译/i.test(hay)) return 'writer'
  if (/代码|实现|开发|修复|重构|编码|程序/i.test(hay)) return 'coder'
  return 'executor'
}

const clipText = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text
}

// 生成可直接传给 agent_teams_create 的参数（approval=required：先审后跑）。
export function buildAgentPlan({ goal = '', tasks = [], name = '', description = '', count = 0 } = {}) {
  const list = (Array.isArray(tasks) ? tasks : [])
    .map((t, i) => (typeof t === 'string' ? { title: t } : (t && typeof t === 'object' ? t : null)))
    .map((t, i) => ({ ...t, title: clipText(t?.title || t?.id || '', 80) || `任务 ${i + 1}` }))
    .filter((t) => t)
    .slice(0, 12)
  if (!list.length && goal) list.push({ title: clipText(goal, 80) })

  const idOfRef = new Map()
  list.forEach((t, i) => {
    idOfRef.set(`t${i + 1}`, `t${i + 1}`)
    idOfRef.set(t.title, `t${i + 1}`)
    if (t.id) idOfRef.set(String(t.id), `t${i + 1}`)
  })
  const used = new Set(['lead'])
  const roleKeys = list.map((t) => {
    const key = roleKeyOf(t)
    used.add(key)
    return key
  })
  const countNum = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0
  let memberKeys = [...used]
  if (countNum > 0) {
    // 人数判定决定成员：lead 必留，其余按任务里出现顺序取，不够时按角色表补齐，封顶 7。
    memberKeys = memberKeys.slice(0, countNum)
    for (const key of Object.keys(AGENT_ROLES)) {
      if (memberKeys.length >= countNum) break
      if (!memberKeys.includes(key)) memberKeys.push(key)
    }
  }
  const keep = new Set(memberKeys)
  const fallbackRole = keep.has('executor') ? 'executor' : (keep.has('reviewer') ? 'reviewer' : 'lead')
  const planTasks = list.map((t, i) => {
    const rawKey = roleKeys[i]
    const key = keep.has(rawKey) ? rawKey : fallbackRole
    const selfId = `t${i + 1}`
    const dependsOn = Array.isArray(t.dependsOn)
      ? [...new Set(t.dependsOn.map((d) => {
        if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= list.length) return `t${d}`
        return idOfRef.get(String(d)) || ''
      }).filter((id) => id && id !== selfId))]
      : []
    return {
      id: selfId,
      subject: t.title,
      description: clipText(t.detail, 300) || t.title,
      assignee: key,
      ...(dependsOn.length ? { dependencies: dependsOn } : {}),
    }
  })

  const members = memberKeys.map((key) => {
    const role = AGENT_ROLES[key]
    return { name: key, role: role.role, executionPrompt: role.executionPrompt }
  })

  const teamName = clipText(name, 40) || `zongmi-${Date.now().toString(36)}`
  return {
    name: teamName,
    description: clipText(description || goal, 200) || '总秘派遣的团队任务',
    approval: 'required',
    plan: { members, tasks: planTasks },
  }
}

export function formatAgentPlan({ plan, decision, goal = '', tasks = [] } = {}) {
  const d = decision || { use: false, reason: '未给出判定' }
  const lines = ['【总秘·agents 派遣单】']
  lines.push(`任务：${clipText(goal, 120) || '（未提供）'}`)
  lines.push(`派不派：${d.use ? '建议派' : '不建议派'} —— ${d.reason}`)
  if (!d.use) {
    lines.push('做法：总秘自己做更快；用户明确要求派团队时再调 zongmi_agents(action="plan", complex=true) 出单。')
    return lines.join('\n')
  }
  const members = plan?.plan?.members || []
  const planTasks = plan?.plan?.tasks || []
  const countNum = Number.isFinite(Number(d.count))
    ? Math.max(0, Math.floor(Number(d.count)))
    : decideAgentCount({ taskCount: Array.isArray(tasks) ? tasks.length : planTasks.length, complex: false })
  lines.push(`本次建议派 ${countNum} 个（含 lead，封顶 ${MAX_AGENTS}）`)
  lines.push('成员阵容：' + members.map((m) => `${m.name}（${m.role}）`).join('、'))
  lines.push('任务：')
  for (const t of planTasks) lines.push(`- ${t.id} ${t.subject} → ${t.assignee}`)
  lines.push('调用（照抄下面的参数调用 agent_teams_create；approval=required 只出计划不执行）：')
  lines.push('```json')
  lines.push(JSON.stringify(plan, null, 2))
  lines.push('```')
  lines.push('纪律：先给用户看这份计划并等下一轮批准，不能同轮 approve；批准后成员执行；产出用完 zongmi_task/zongmi_review 验收，值得复用的做法用 zongmi_agents(action="learn", text="…") 记进总秘记忆。人数按任务量判定：3-4 件 2 人、5-12 件 3-4 人、≥13 件 5-7 人（含 lead，封顶 7），复杂任务至少 3 人，一般按需调用不硬凑。')
  return lines.join('\n')
}

export function formatAgentList({ installed = false, version = '', caps = [], toolNames = AGENT_TOOLS } = {}) {
  const lines = ['【总秘·agents 可用情况】']
  lines.push(`AgentTeams 插件：${installed ? `已装${version ? '（' + version + '）' : ''}` : '未装（只能先出计划，执行需要装 @nanmicoder/dsh-agent-teams）'}`)
  lines.push('工具：' + toolNames.join(' · '))
  lines.push('候选角色：' + Object.entries(AGENT_ROLES).map(([k, v]) => `${k}（${v.role}）`).join('、'))
  if (caps.length) {
    lines.push('已学到的能力：')
    for (const m of caps.slice(-5)) lines.push(`- ${m.id} ${m.text}`)
  } else {
    lines.push('已学到的能力：暂无（agent 产出后调 zongmi_agents(action="learn", text="…") 沉淀）')
  }
  lines.push('派遣纪律：简单/少量任务总秘直接做；任务≥3件、复杂任务或用户明确要求并行分工时才派，避免白耗 tokens。')
  return lines.join('\n')
}

// 能力沉淀：写入总秘记忆的固定前缀（zongmi_brief 会按「能力」标签挑出来展示）。
export function formatCapability(text) {
  return 'AgentTeams 能力：' + clipText(text, 500)
}

export const CAPABILITY_TAG = '能力'

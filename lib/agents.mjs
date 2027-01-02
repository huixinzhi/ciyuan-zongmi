// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·AgentTeams 派遣单：把总秘任务映射成 agent_teams_create(approval="required") 可执行参数；
// 自带派遣纪律：小任务总秘直接做，只有并行收益明显或用户明确要求时才派，避免白耗 tokens。

import { evaluateAgentScaling, MAX_AGENT_SCALE } from './scaling.mjs'
import { roleForTask } from './roles.mjs'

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
    input: '用户目标、验收标准、总秘任务清单',
    output: '合并后的最终交付物与验收摘要',
    scope: '统筹与最终交付；不替成员重做产出',
    acceptance: '对照验收标准逐项核对，产出可核对',
    executionPrompt: '负责统筹与最终交付：对照总秘验收标准合并成员产出，重复内容去重、冲突逐条裁决，不简单拼接；回报进度，有问题及时在团队内沟通。',
  },
  researcher: {
    role: '调研分析',
    input: '调研问题、相关文件/来源线索',
    output: '带来源与结论的调研报告',
    scope: '只查证与分析，不修改交付物',
    acceptance: '结论有可核对来源，区分事实与推断',
    executionPrompt: '只做信息收集与分析，给出可核对的来源与结论，区分事实与推断，不擅自修改交付物。',
  },
  architect: {
    role: '架构设计',
    input: '需求、现有模块与调用关系',
    output: '模块边界、数据结构、接口与风险清单',
    scope: '设计与方案，不改实现',
    acceptance: '覆盖约束与数据流，给出备选与取舍',
    executionPrompt: '先查现有模块与调用关系，再定边界、数据结构与接口；给 2-3 个可行方案与取舍，明确风险与前置条件，不直接改代码。',
  },
  executor: {
    role: '执行',
    input: '任务描述、依赖任务产物、验收标准',
    output: '可核对的产物与验证方式',
    scope: '按任务完成工作，不越权改他人文件',
    acceptance: '按验收标准逐条核对并通过',
    executionPrompt: '按任务描述直接产出可用结果，写清改动文件与验证方式；只改自己负责的范围。',
  },
  reviewer: {
    role: '复核验收',
    input: '被复核产物、任务单、验收标准',
    output: '问题清单（含证据）与结论',
    scope: '只读复核，不改交付物',
    acceptance: '每条问题有证据与复现方式；通过须给出依据',
    executionPrompt: '独立核对产出是否满足验收标准，列出问题与必须修改项，每条附证据；不走过场、不改文件。',
  },
  writer: {
    role: '写作',
    input: '要说明的内容与读者',
    output: '文档/文案',
    scope: '写作与编辑',
    acceptance: '事实准确、格式一致',
    executionPrompt: '负责文案、文档与内容撰写，交付前自查格式与事实。',
  },
  coder: {
    role: '编码',
    input: '实现任务、可改文件范围、验收标准',
    output: '代码改动与验证结果',
    scope: '只改分配的文件范围',
    acceptance: '测试通过、diff 可核对',
    executionPrompt: '负责代码实现与修改，写清改动文件与验证方式；只改分配范围，不动共享文件。',
  },
  helper: {
    role: '辅助',
    input: '待办杂项',
    output: '完成的杂项与记录',
    scope: '辅助收尾与杂项',
    acceptance: '产出记在任务里',
    executionPrompt: '协助其他成员收尾与杂项工作，产出记在任务里。',
  },
}

export const MAX_AGENTS = MAX_AGENT_SCALE

// 语义化人数（含 lead）：综合复杂度/专业领域/并行收益/依赖/文件冲突/风险/用户偏好；旧默认值保持兼容。
export function decideAgentCount({ taskCount = 0, complex = false, userAsked = false } = {}) {
  return evaluateAgentScaling({ taskCount, complex: complex === true, userAsked: userAsked === true }).recommendedCount
}

// 派遣纪律：值不值得派（语义化评估）。简单/少量任务总秘直接做，省下成员每人一份的 token。
export function shouldDispatch({ goal = '', taskCount = 0, userAsked = false, complex = false } = {}) {
  const e = evaluateAgentScaling({ goal, taskCount, complex: complex === true, userAsked: userAsked === true })
  return { use: e.use, count: e.recommendedCount, reason: e.reason }
}

// 角色识别统一走 lib/roles.mjs 的 classifyTask（与 dispatch/assessTask 同一 classifier）。
function roleKeyOf(task = {}) { return roleForTask(task) }

const clipText = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text
}

// 找出任务依赖环：返回 ["t1→t2→t1", ...]
export function findDependencyCycles(planTasks = []) {
  const map = new Map((planTasks || []).map((t) => [t.id, Array.isArray(t.dependencies) ? t.dependencies : []]))
  const state = new Map(); const stack = []; const cycles = new Set()
  const dfs = (id) => {
    const st = state.get(id) || 0
    if (st === 1) { const i = stack.indexOf(id); cycles.add([...stack.slice(i), id].join('→')); return }
    if (st === 2) return
    state.set(id, 1); stack.push(id)
    for (const d of map.get(id) || []) if (map.has(d)) dfs(d)
    stack.pop(); state.set(id, 2)
  }
  for (const id of map.keys()) dfs(id)
  return [...cycles]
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
  const roleKeys = list.map((t) => roleKeyOf(t))
  const usedKeys = [...new Set(['lead', ...roleKeys])]
  const countNum = Number.isFinite(Number(count)) ? Math.max(0, Math.floor(Number(count))) : 0
  const assignees = [...roleKeys]
  let memberKeys = [...usedKeys]
  if (countNum > 0) {
    // 成员恰好 countNum（含 lead）：优先保留有任务的角色；不足时从 AGENT_ROLES 补角色并把部分任务改派给它
    // （每个非 lead 成员必须有实际任务，不造空成员）；任务数不足以支撑时缩小成员数。
    const maxMembers = Math.min(countNum, MAX_AGENTS, Math.max(1, list.length + 1))
    memberKeys = usedKeys.slice(0, maxMembers)
    if (memberKeys.length < maxMembers) {
      const candidates = Object.keys(AGENT_ROLES).filter((k) => !memberKeys.includes(k) && k !== 'lead')
      while (memberKeys.length < maxMembers && candidates.length) {
        const load = new Map()
        assignees.forEach((a, i) => { if (!load.has(a)) load.set(a, []); load.get(a).push(i) })
        const heavy = [...load.entries()].filter(([, idxs]) => idxs.length > 1).sort((a, b) => b[1].length - a[1].length)[0]
        if (!heavy) break
        const nk = candidates.shift()
        memberKeys.push(nk)
        assignees[heavy[1].pop()] = nk
      }
    }
  }
  const keep = new Set(memberKeys)
  const fallbackRole = memberKeys.find((k) => k !== 'lead') || 'lead'
  const planTasks = list.map((t, i) => {
    const rawKey = roleKeys[i]
    // 补位改派优先：assignees[i] 是补位后最终归属（在成员内时采用）；否则原角色在成员内用原角色，否则兜底
    const key = keep.has(assignees[i]) ? assignees[i] : (keep.has(rawKey) ? rawKey : fallbackRole)
    const selfId = `t${i + 1}`
    const dependsOn = Array.isArray(t.dependsOn)
      ? [...new Set(t.dependsOn.map((d) => {
        if (typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= list.length) return `t${d}`
        return idOfRef.get(String(d)) || ''
      }).filter((id) => id && id !== selfId))]
      : []
    const io = [
      clipText(t.input, 120) ? `输入：${clipText(t.input, 120)}` : '',
      clipText(t.output, 120) ? `输出：${clipText(t.output, 120)}` : '',
      clipText(t.acceptance, 120) ? `验收：${clipText(t.acceptance, 120)}` : '',
    ].filter(Boolean).join('；')
    const body = [clipText(t.detail, 160), io].filter(Boolean).join('；') || t.title
    return {
      id: selfId,
      subject: t.title,
      description: clipText(body, 300),
      assignee: key,
      ...(dependsOn.length ? { dependencies: dependsOn } : {}),
    }
  })

  const filesByTask = new Map(list.map((t, i) => [`t${i + 1}`, Array.isArray(t.files) ? t.files.map((f) => String(f)) : []]).filter(([, fs]) => fs.length))
  const fileOwners = new Map()
  for (const [tid, fs] of filesByTask) for (const f of fs) { if (!fileOwners.has(f)) fileOwners.set(f, []); fileOwners.get(f).push(tid) }
  const conflicts = [...fileOwners].filter(([, tids]) => tids.length > 1).map(([f, tids]) => `${f}（${tids.join('、')}）`)
  if (conflicts.length) {
    // 共享文件冲突不得并行写入：同文件任务按出现顺序串行（后一个依赖前一个）。
    for (const [, tids] of [...fileOwners].filter(([, t]) => t.length > 1)) {
      for (let i = 1; i < tids.length; i++) {
        const cur = planTasks.find((t) => t.id === tids[i])
        if (!cur) continue
        const deps = new Set(Array.isArray(cur.dependencies) ? cur.dependencies : [])
        deps.add(tids[i - 1])
        cur.dependencies = [...deps]
      }
    }
  }

  const members = memberKeys.map((key) => {
    const role = AGENT_ROLES[key]
    return { name: key, role: role.role, executionPrompt: role.executionPrompt }
  })

  const teamName = clipText(name, 40) || `zongmi-${Date.now().toString(36)}`
  const cycles = findDependencyCycles(planTasks)
  const plan = {
    name: teamName,
    description: clipText(description || goal, 200) || '总秘派遣的团队任务',
    approval: 'required',
    plan: { members, tasks: planTasks },
  }
  if (cycles.length) plan.invalid = '依赖存在循环：' + cycles.join('；')
  if (conflicts.length) plan.conflicts = conflicts
  return plan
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
  const sc = d.scaling || null
  const dims = sc?.dimensions || null
  lines.push(`推荐人数：${countNum} 个（含 lead）；实际人数：${members.length} 个（含 lead）`)
  lines.push(`复杂度：${dims ? `${dims.complexity.level}（${dims.complexity.score} 分 / 信号 ${dims.complexity.signals.length} 个）` : '按任务数（未评估）'}`)
  lines.push(`可并行任务：${dims ? `${dims.parallelism.independent}/${dims.taskCount} 件` : '未评估'}`)
  lines.push(`专业领域：${dims ? `${dims.domains.count} 个${dims.domains.list && dims.domains.list.length ? '（' + dims.domains.list.join('、') + '）' : ''}` : '未评估'}`)
  lines.push(`选择当前人数的理由：${d.reason || '语义化评估'}`)
  lines.push(`未增加更多成员的理由：${sc?.whyNotMore || '按任务量基础规则（旧口径）'}`)
  lines.push(`预计并行收益：${sc?.costBenefit?.benefit || '中'}；预计成本：${sc?.costBenefit?.cost || `${countNum} 人（含 lead）`}`)
  lines.push('成员阵容：' + members.map((m) => `${m.name}（${m.role}）`).join('、'))
  lines.push('任务：')
  for (const t of planTasks) lines.push(`- ${t.id} ${t.subject} → ${t.assignee}`)
  if (plan?.invalid) {
    lines.push('⚠ ' + plan.invalid + ' —— 修正依赖后再派遣')
    return lines.join('\n')
  }
  if (plan?.conflicts?.length) lines.push('⚠ 共享文件冲突：' + plan.conflicts.join('；') + ' —— 请串行或拆分，避免多个 Agent 同时改同一文件')
  lines.push('调用（照抄下面的参数调用 agent_teams_create；approval=required 只出计划不执行）：')
  lines.push('```json')
  lines.push(JSON.stringify(plan, null, 2))
  lines.push('```')
  lines.push('纪律：先给用户看这份计划并等下一轮批准，不能同轮 approve；批准后成员执行；产出用完 zongmi_task/zongmi_review 验收，值得复用的做法用 zongmi_agents(action="learn", text="…") 记进总秘记忆。人数按语义化评估（复杂度、领域差异、并行收益、依赖、文件冲突、风险与用户偏好；口径含 lead，封顶 7），简单任务不派、不为凑人数造空成员。')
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

// 统一工具权限引擎：工具注册表 + 风险分类 + 执行权/操作权/开工门禁/孤儿会话判定。
// 供 index.js 的 guard 接线，替代 GATED / OPERATE_TOOLS 两处硬编码集合。
// 零依赖、纯函数；默认表只读，registerPolicies 只合并到内部注册表，不修改默认表。
import { authorityTier } from './authority.mjs'

// 工具风险类别（覆盖 read / file-write / exec / network / db / delete / prod / control / device）
export const TOOL_CATEGORIES = Object.freeze([
  'read',
  'file-write',
  'exec',
  'network',
  'db',
  'delete',
  'prod',
  'control',
  'device',
])

const AUTH_KEYS = new Set(['exec', 'operate'])
const POLICY_FIELDS = new Set(['name', 'categories', 'auth', 'gated', 'note'])

function makePolicy(name, categories, auth, gated, note) {
  return Object.freeze({
    name,
    categories: Object.freeze([...categories]),
    auth: Object.freeze([...auth]),
    gated: gated === true,
    note: String(note || ''),
  })
}

// ------------------------------------------------------------------ 默认工具表
const table = {}

function addPolicy(name, categories, auth, gated, note) {
  if (Object.prototype.hasOwnProperty.call(table, name)) {
    throw new Error(`默认工具表重复登记：${name}`)
  }
  table[name] = makePolicy(name, categories, auth, gated, note)
}

// 只读查询类：auth 为空，始终放行（不做 auth 校验、不拦孤儿会话、不看开工门禁）
addPolicy('read', ['read'], [], false, '读取文件内容')
addPolicy('glob', ['read'], [], false, '按路径模式查找文件')
addPolicy('grep', ['read'], [], false, '按正则搜索文件内容')
addPolicy('read_image', ['read'], [], false, '读取图片')
addPolicy('read_mcp_resource', ['read'], [], false, '读取 MCP 资源')
addPolicy('list_mcp_resources', ['read'], [], false, '列出 MCP 资源')
addPolicy('list_mcp_resource_templates', ['read'], [], false, '列出 MCP 资源模板')
addPolicy('x_search', ['read'], [], false, 'X（Twitter）搜索，只读查询')
addPolicy('ask_user_question', ['read'], [], false, '向用户提问')
addPolicy('todo_write', ['control'], ['operate'], false, '更新待办清单（会话状态写入，需要操作权）')
addPolicy('get_goal', ['read'], [], false, '读取当前会话目标')
addPolicy('list_agents', ['read'], [], false, '列出子代理')
addPolicy('list_subagent_models', ['read'], [], false, '列出可用子代理模型')
addPolicy('wait_agent', ['read'], [], false, '等待子代理消息')
addPolicy('present', ['read'], [], false, '声明交付文件供用户查看')
addPolicy('job_list', ['read'], [], false, '列出后台任务')
addPolicy('job_output', ['read'], [], false, '读取后台任务输出')
addPolicy('schedule_list', ['read'], [], false, '列出定时任务')
addPolicy('schedule_view', ['read'], [], false, '查看定时任务详情')
addPolicy('cordis_inspect', ['read'], [], false, '只读检查运行时 API')

// 文件写入类：原 GATED + OPERATE_TOOLS 内的给 ['exec','operate']；其余写类只给 ['operate']
addPolicy('write', ['file-write'], ['exec', 'operate'], true, '写文件（原 GATED + OPERATE_TOOLS）')
addPolicy('edit', ['file-write'], ['exec', 'operate'], true, '编辑文件（原 GATED + OPERATE_TOOLS）')
addPolicy('apply_patch', ['file-write'], ['exec', 'operate'], true, '应用补丁（原 GATED + OPERATE_TOOLS）')
addPolicy('write_file', ['file-write'], ['exec', 'operate'], true, '写文件（Maple Code 工具名，原 GATED + OPERATE_TOOLS）')
addPolicy('edit_file', ['file-write'], ['exec', 'operate'], true, '编辑文件（Maple Code 工具名，原 GATED + OPERATE_TOOLS）')
addPolicy('copy_file', ['file-write'], ['operate'], false, '复制文件（需要操作权）')
addPolicy('move_file', ['file-write'], ['operate'], false, '移动文件（需要操作权）')
addPolicy('rename_file', ['file-write'], ['operate'], false, '重命名文件（需要操作权）')

// 删除类：需要操作权
addPolicy('remove_file', ['delete'], ['operate'], false, '删除文件（需要操作权）')
addPolicy('delete_file', ['delete'], ['operate'], false, '删除文件（需要操作权）')
addPolicy('rm', ['delete'], ['operate'], false, '删除文件/目录（需要操作权）')
addPolicy('rmdir', ['delete'], ['operate'], false, '删除目录（需要操作权）')

// 执行类：原 GATED + OPERATE_TOOLS 内的给 ['exec','operate']；只在 GATED 的给 ['exec']
addPolicy('bash', ['exec'], ['exec', 'operate'], true, '执行 shell 命令（原 GATED + OPERATE_TOOLS）')
addPolicy('pwsh', ['exec'], ['exec', 'operate'], true, '执行 PowerShell 命令（原 GATED + OPERATE_TOOLS）')
addPolicy('terminal', ['exec'], ['exec', 'operate'], true, '终端会话（Maple Code 工具名，原 GATED + OPERATE_TOOLS）')
addPolicy('terminal_job', ['exec'], ['exec', 'operate'], true, '终端后台任务（原 GATED + OPERATE_TOOLS）')
addPolicy('terminal_send', ['exec'], ['exec', 'operate'], true, '向终端发送输入（原 GATED + OPERATE_TOOLS）')
addPolicy('terminal_read', ['exec'], ['exec'], true, '读取终端输出（原 GATED）')
addPolicy('terminal_signal', ['exec'], ['exec'], true, '向终端发信号（原 GATED）')
addPolicy('run_code', ['exec'], ['exec'], true, '运行代码（原 GATED）')

// 网络类：需要执行权；download_file 原在 OPERATE_TOOLS，额外需要操作权
addPolicy('web_search', ['network'], ['exec'], true, '网页搜索（原 GATED；搜索类沿用原门禁需执行权）')
addPolicy('web_fetch', ['network'], ['exec'], true, '抓取网页（原 GATED）')
addPolicy('fetch_url', ['network'], ['exec'], true, '抓取 URL（Maple Code 工具名，原 GATED）')
addPolicy('download_file', ['network'], ['exec', 'operate'], true, '后台下载文件（原 GATED + OPERATE_TOOLS）')
addPolicy('browser_use', ['network'], ['exec'], true, '浏览器操作（Maple Code 工具名，原 GATED）')
addPolicy('generate_image', ['network'], ['exec'], true, '生成图片（Maple Code 工具名，原 GATED）')
addPolicy('read_page', ['network'], ['exec'], false, '读取网页内容（网络类，需要执行权）')
addPolicy('anysearch_search', ['network'], ['exec'], false, 'AnySearch 搜索（网络类，需要执行权）')
addPolicy('anysearch_batch_search', ['network'], ['exec'], false, 'AnySearch 批量搜索（网络类，需要执行权）')
addPolicy('anysearch_capabilities', ['read'], [], false, 'AnySearch 能力目录（只读查询）')

// 控制类：按原 GATED 行为（原 GATED 内的给 ['exec']）；schedule_create/edit、plugin_manager 额外需要操作权
addPolicy('subagent', ['control'], ['exec'], true, '派生子代理（原 GATED）')
addPolicy('subagent_fork', ['control'], ['exec'], true, '派生继承上下文的子代理（原 GATED）')
addPolicy('workflow', ['control'], ['exec'], true, '多代理编排工作流（原 GATED）')
addPolicy('ralph', ['control'], ['exec'], true, '循环执行代理（原 GATED）')
addPolicy('send_message', ['control'], ['exec'], false, '向其他代理发送消息（需要执行权）')
addPolicy('create_goal', ['control'], [], false, '创建会话目标')
addPolicy('update_goal', ['control'], [], false, '更新会话目标状态')
addPolicy('job_kill', ['control'], ['exec', 'operate'], false, '终止后台任务（需要执行权与操作权）')
addPolicy('schedule_create', ['control'], ['exec', 'operate'], false, '创建定时任务')
addPolicy('schedule_edit', ['control'], ['exec', 'operate'], false, '编辑定时任务')
addPolicy('plugin_manager', ['control'], ['exec', 'operate'], false, '管理插件（安装/启用/禁用/卸载）')

// 设备类：手机操控工具（全部需要执行权）
addPolicy('mcp__phone__android_shell', ['device'], ['exec'], false, 'Android sh 命令（设备类，需要执行权）')
addPolicy('mcp__phone__apps', ['read'], [], false, '列出手机应用（只读）')
addPolicy('mcp__phone__calendar_list', ['read'], [], false, '读取手机日历（只读）')
addPolicy('mcp__phone__clipboard', ['device'], ['exec'], false, '读写手机剪贴板')
addPolicy('mcp__phone__collect', ['device'], ['exec'], false, '自动滚动收集列表条目')
addPolicy('mcp__phone__diagnostics', ['read'], [], false, '读取本机诊断（只读）')
addPolicy('mcp__phone__handoff', ['device'], ['exec'], false, '把手机交给用户处理敏感步骤')
addPolicy('mcp__phone__intent', ['device'], ['exec'], false, '用系统意图处理事务')
addPolicy('mcp__phone__key', ['device'], ['exec'], false, '按系统键')
addPolicy('mcp__phone__notify', ['device'], ['exec'], false, '发送手机通知')
addPolicy('mcp__phone__open', ['device'], ['exec'], false, '打开应用或链接')
addPolicy('mcp__phone__run', ['device'], ['exec'], false, '执行本机计划')
addPolicy('mcp__phone__screen', ['read'], [], false, '读取当前屏幕（只读）')
addPolicy('mcp__phone__scroll', ['device'], ['exec'], false, '滚动屏幕')
addPolicy('mcp__phone__tap', ['device'], ['exec'], false, '点击屏幕元素')
addPolicy('mcp__phone__tap_xy', ['device'], ['exec'], false, '按坐标点击/长按/滑动')
addPolicy('mcp__phone__type', ['device'], ['exec'], false, '向输入框输入文字')

// AgentTeams 团队协作工具（14 个，control 类，需要执行权）
addPolicy('agent_teams_add_member', ['control'], ['exec'], false, 'AgentTeams 添加成员')
addPolicy('agent_teams_amend_task', ['control'], ['exec'], false, 'AgentTeams 修订任务契约')
addPolicy('agent_teams_approve', ['control'], ['exec'], false, 'AgentTeams 批准计划')
addPolicy('agent_teams_claim_task', ['control'], ['exec'], false, 'AgentTeams 认领任务')
addPolicy('agent_teams_create', ['control'], ['exec'], false, 'AgentTeams 创建团队')
addPolicy('agent_teams_create_task', ['control'], ['exec'], false, 'AgentTeams 创建任务')
addPolicy('agent_teams_delete', ['control'], ['exec'], false, 'AgentTeams 结束并归档团队')
addPolicy('agent_teams_edit_plan', ['control'], ['exec'], false, 'AgentTeams 修改计划')
addPolicy('agent_teams_remove_member', ['control'], ['exec'], false, 'AgentTeams 移除成员')
addPolicy('agent_teams_reassign_task', ['control'], ['exec'], false, 'AgentTeams 重派或接管任务')
addPolicy('agent_teams_resume', ['control'], ['exec'], false, 'AgentTeams 恢复团队')
addPolicy('agent_teams_send_message', ['control'], ['exec'], false, 'AgentTeams 发送消息')
addPolicy('agent_teams_status', ['control'], ['exec'], false, 'AgentTeams 状态快照')
addPolicy('agent_teams_update_task', ['control'], ['exec'], false, 'AgentTeams 更新任务')

// 总秘工具：只读查询类归 read，控制类归 control；都不需要 exec/operate（与原 GATED 一致）
addPolicy('zongmi', ['read'], [], false, '总秘自检（只读）')
addPolicy('zongmi_status', ['read'], [], false, '总秘状态（只读）')
addPolicy('zongmi_skill', ['read'], [], false, 'pstack 技能库查询（只读）')
addPolicy('zongmi_export', ['read'], [], false, '导出跨软件提示词（只读）')
addPolicy('zongmi_understand', ['read'], [], false, '读懂用户（只读分析）')
addPolicy('zongmi_reframe', ['read'], [], false, '升维（只读分析）')
addPolicy('zongmi_tradeoff', ['read'], [], false, '权衡台打分（只读分析）')
addPolicy('zongmi_brief', ['control'], [], false, '总秘开工单（登记开工）')
addPolicy('zongmi_decide', ['control'], [], false, '总秘改判留痕')
addPolicy('zongmi_veto', ['control'], [], false, '总秘一票否决')
addPolicy('zongmi_task', ['control'], [], false, '总秘任务与验收')
addPolicy('zongmi_review', ['control'], [], false, '总秘独立复核')
addPolicy('zongmi_predict', ['control'], [], false, '总秘预测')
addPolicy('zongmi_orchestrate', ['control'], [], false, '总秘插件调度单')
addPolicy('zongmi_memory', ['control'], [], false, '总秘会话记忆')
addPolicy('zongmi_profile', ['control'], [], false, '总秘用户偏好档案')
addPolicy('zongmi_close', ['control'], [], false, '总秘结项')
addPolicy('zongmi_premortem', ['control'], [], false, '总秘事前验尸')
addPolicy('zongmi_clarify', ['control'], [], false, '总秘需求确认')
addPolicy('zongmi_agents', ['control'], [], false, '总秘 AgentTeams 派遣')
addPolicy('zongmi_foresee', ['control'], [], false, '总秘用户下一步推演')
addPolicy('zongmi_context', ['control'], [], false, '总秘上下文管理')

export const DEFAULT_TOOL_POLICIES = Object.freeze(table)

// ------------------------------------------------------------------ 前缀规则（未逐一列出的工具兜底）
// 顺序即匹配优先级；note 标明由前缀规则登记，便于后续补充显式条目。
const PREFIX_RULES = [
  ['agent_teams_', ['control'], ['exec'], false, 'AgentTeams 团队协作工具（按 agent_teams_* 前缀登记）'],
  ['mcp__phone__', ['device'], ['exec'], false, '手机操控工具（按 mcp__phone__* 前缀登记）'],
  ['anysearch_', ['network'], ['exec'], false, 'AnySearch 搜索工具（按 anysearch_* 前缀登记）'],
  ['zongmi_', ['control'], [], false, '总秘工具（按 zongmi_* 前缀登记）'],
]

function isPureReadCategories(cats) {
  return Array.isArray(cats) && cats.length > 0 && cats.includes('read') && cats.every((c) => c === 'read' || c === 'device')
}

// 内部注册表（可被 registerPolicies 合并扩展）；默认表本身不参与变更
const registry = new Map(Object.entries(DEFAULT_TOOL_POLICIES))

// 查工具策略；未登记返回 null；命中前缀规则返回合成策略（known=true）
export function getPolicy(name) {
  const key = String(name ?? '')
  if (!key) return null
  if (registry.has(key)) return registry.get(key)
  for (const [prefix, categories, auth, gated, note] of PREFIX_RULES) {
    if (key.startsWith(prefix)) return makePolicy(key, categories, auth, gated, note)
  }
  return null
}

// 校验并规范化一条外部注册的策略；任何未知字段 / 非法值直接抛错（全部通过才写入）
function normalizePolicy(raw, fallbackName) {
  const where = fallbackName != null ? `（${fallbackName}）` : ''
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`registerPolicies: 工具策略必须为对象${where}`)
  }
  for (const key of Object.keys(raw)) {
    if (!POLICY_FIELDS.has(key)) {
      throw new Error(`registerPolicies: 未知字段「${key}」${where}；允许字段：name / categories / auth / gated / note`)
    }
  }
  const rawName = raw.name !== undefined ? raw.name : fallbackName
  const name = String(rawName ?? '').trim()
  if (!name) throw new Error(`registerPolicies: 工具策略缺少 name${where}`)
  if (raw.name !== undefined && fallbackName != null && String(raw.name) !== String(fallbackName)) {
    throw new Error(`registerPolicies: 工具名不一致（键 ${fallbackName} / name ${raw.name}）`)
  }
  if (!Array.isArray(raw.categories) || raw.categories.length === 0) {
    throw new Error(`registerPolicies: 工具 ${name} 的 categories 必须是非空数组`)
  }
  const categories = []
  for (const c of raw.categories) {
    if (typeof c !== 'string' || !TOOL_CATEGORIES.includes(c)) {
      throw new Error(`registerPolicies: 工具 ${name} 含未知类别「${String(c)}」（允许：${TOOL_CATEGORIES.join(' / ')}）`)
    }
    if (!categories.includes(c)) categories.push(c)
  }
  const rawAuth = raw.auth === undefined ? [] : raw.auth
  if (!Array.isArray(rawAuth)) throw new Error(`registerPolicies: 工具 ${name} 的 auth 必须为数组`)
  const auth = []
  for (const a of rawAuth) {
    if (!AUTH_KEYS.has(a)) {
      throw new Error(`registerPolicies: 工具 ${name} 含未知权限「${String(a)}」（允许：exec / operate）`)
    }
    if (!auth.includes(a)) auth.push(a)
  }
  const gated = raw.gated === undefined ? false : raw.gated
  if (typeof gated !== 'boolean') throw new Error(`registerPolicies: 工具 ${name} 的 gated 必须为布尔值`)
  const note = raw.note === undefined ? '' : raw.note
  if (typeof note !== 'string') throw new Error(`registerPolicies: 工具 ${name} 的 note 必须为字符串`)
  return makePolicy(name, categories, auth, gated, note)
}

// 合并注册自定义工具策略：extra 可为数组（[{name,...}]）或对象映射（{name:{...}}）。
// 返回本次合并的条目数量；先全部校验，任一失败则整批不写入。
export function registerPolicies(extra) {
  if (extra == null) return 0
  if (!Array.isArray(extra) && (typeof extra !== 'object' || extra === null)) {
    throw new Error('registerPolicies: 传入必须为数组或对象映射')
  }
  const entries = Array.isArray(extra)
    ? extra.map((raw) => normalizePolicy(raw, null))
    : Object.entries(extra).map(([key, raw]) => normalizePolicy(raw, key))
  for (const p of entries) registry.set(p.name, p)
  return entries.length
}

// 统一权限判定：未登记 → 孤儿会话 → 执行权 → 操作权 → 开工门禁；纯 read 类始终放行。
export function evaluateTool({
  name = '',
  auth = { exec: true, operate: true },
  authority = 'full',
  bootstrapped = true,
  mainKnown = true,
} = {}) {
  const policy = getPolicy(name)
  if (!policy) {
    const label = String(name ?? '') || '(空)'
    return {
      allow: false,
      code: 'unknown-tool',
      reason: `【总秘·工具权限】未登记工具「${label}」不在授权清单中，已拒绝（未知或换名工具一律不放行）。`,
      categories: [],
      known: false,
      policy: null,
    }
  }
  const categories = [...policy.categories]
  const pureRead = isPureReadCategories(categories)
  if (pureRead) {
    // 纯只读始终放行：不做 auth 校验、不拦孤儿会话、不看开工门禁
    return { allow: true, reason: '', categories, known: true, policy }
  }
  if (mainKnown === false) {
    return {
      allow: false,
      code: 'orphan-session',
      reason: `【总秘·工具权限】当前是孤儿会话（找不到主会话状态），不能使用 ${categories.join('/')} 类工具「${policy.name}」；只读工具仍可用。`,
      categories,
      known: true,
      policy,
    }
  }
  const a = auth && typeof auth === 'object' ? auth : {}
  const canExec = a.exec !== false
  const canOperate = a.operate !== false
  if (policy.auth.includes('exec') && !canExec) {
    return {
      allow: false,
      code: 'exec-revoked',
      reason: `【总秘·执行权已收回】用户已收回执行权，工具「${policy.name}」需要执行权（${categories.join('/')}）。请把要做的事说清楚给用户，等 /zongmi grant 恢复后再动手。`,
      categories,
      known: true,
      policy,
    }
  }
  if (policy.auth.includes('operate') && !canOperate) {
    return {
      allow: false,
      code: 'operate-revoked',
      reason: `【总秘·操作权已收回】用户已收回操作权，工具「${policy.name}」需要操作权（${categories.join('/')}）。先把方案和命令写出来给用户确认，等 /zongmi grant operate 恢复后再动手。`,
      categories,
      known: true,
      policy,
    }
  }
  if (String(authority) === 'tiered') {
    const tier = authorityTier(categories)
    const needExec = tier === 'exec' || tier === 'high'
    const needOperate = tier === 'operate' || tier === 'high'
    if ((needExec && !canExec) || (needOperate && !canOperate)) {
      return {
        allow: false,
        code: 'tier-denied',
        reason: `【总秘·分级授权】工具「${policy.name}」属 ${tier} 级（${categories.join('/')}），当前授权不足；请用户执行 /zongmi grant 后重试，或改用更低级别的工具。`,
        categories,
        known: true,
        policy,
      }
    }
  }
  if (bootstrapped === false && policy.gated) {
    return {
      allow: false,
      code: 'not-bootstrapped',
      reason: `【总秘开工门禁】本会话还没登记开工，工具「${policy.name}」受门禁约束。先调用 zongmi_brief（goal 必填）再重试本工具。`,
      categories,
      known: true,
      policy,
    }
  }
  return { allow: true, reason: '', categories, known: true, policy }
}

// ------------------------------------------------------------------ index.js 接线接口
// 判断当前执行是否来自独立复核者（复核 subagent，如 team-reviewer）；只用于审计记录，
// 不给予任何权限特权（撤权仍覆盖所有登记工具，只读类本就放行）。
export function isReviewerExecution(exec) {
  if (!exec || typeof exec !== 'object') return false
  const a = exec.agent && typeof exec.agent === 'object' ? exec.agent : {}
  const s = a.session && typeof a.session === 'object' ? a.session : {}
  const h = s.header && typeof s.header === 'object' ? s.header : {}
  const presets = [a.preset, a.agentPreset, h.preset, h.agentPreset]
    .filter((x) => typeof x === 'string')
    .map((x) => x.trim().toLowerCase())
  if (!presets.length) return false
  return presets.some((p) => p === 'reviewer' || /(^|[-_])reviewer($|[-_])|^review[-_]|[-_]reviewer[-_]/.test(p))
}

// index.js guard 接线入口：返回带 code 的判定结果。
// auth 传 null 表示无法确认权限（孤儿会话/无主会话状态）→ 非只读工具一律拒绝。
export function evaluateToolPolicy({ name = '', auth = { exec: true, operate: true }, reviewer = false, authority = 'full', bootstrapped = true, mainKnown = true } = {}) {
  const policy = getPolicy(name)
  if (!policy) {
    const label = String(name ?? '') || '(空)'
    return { allow: false, code: 'unknown-tool', reason: `【总秘·工具权限】未登记工具「${label}」不在授权清单中，已拒绝（未知或换名工具一律不放行）。`, categories: [], known: false, policy: null }
  }
  const categories = [...policy.categories]
  const pureRead = isPureReadCategories(categories)
  if (pureRead) {
    return { allow: true, code: 'read-only', reason: '', categories, known: true, policy }
  }
  // 孤儿会话（mainKnown=false 或 auth=null：无法确认主会话权限）：非只读一律拒绝
  if (auth === null || mainKnown === false) {
    return { allow: false, code: 'orphan-session', reason: `【总秘·工具权限】当前是孤儿会话（无法确认主会话权限），不能使用 ${categories.join('/')} 类工具「${policy.name}」；只读工具仍可用。`, categories, known: true, policy }
  }
  const a = auth && typeof auth === 'object' ? auth : {}
  if (policy.auth.includes('exec') && a.exec === false) {
    return { allow: false, code: 'exec-revoked', reason: `【总秘·执行权已收回】用户已收回执行权，工具「${policy.name}」需要执行权（${categories.join('/')}）。请把要做的事说清楚给用户，等 /zongmi grant 恢复后再动手。`, categories, known: true, policy }
  }
  if (policy.auth.includes('operate') && a.operate === false) {
    return { allow: false, code: 'operate-revoked', reason: `【总秘·操作权已收回】用户已收回操作权，工具「${policy.name}」需要操作权（${categories.join('/')}）。先把方案和命令写出来给用户确认，等 /zongmi grant operate 恢复后再动手。`, categories, known: true, policy }
  }
  if (String(authority) === 'tiered') {
    const tier = authorityTier(categories)
    const needExec = tier === 'exec' || tier === 'high'
    const needOperate = tier === 'operate' || tier === 'high'
    if ((needExec && a.exec === false) || (needOperate && a.operate === false)) {
      return { allow: false, code: 'tier-denied', reason: `【总秘·分级授权】工具「${policy.name}」属 ${tier} 级（${categories.join('/')}），当前授权不足；请用户执行 /zongmi grant 后重试，或改用更低级别的工具。`, categories, known: true, policy }
    }
  }
  if (bootstrapped === false && policy.gated) {
    return { allow: false, code: 'not-bootstrapped', reason: `【总秘开工门禁】本会话还没登记开工，工具「${policy.name}」受门禁约束。先调用 zongmi_brief（goal 必填）再重试本工具。`, categories, known: true, policy }
  }
  return { allow: true, code: reviewer ? 'allowed-reviewer' : 'allowed', reason: '', categories, known: true, policy }
}

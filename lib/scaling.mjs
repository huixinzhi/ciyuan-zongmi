// 语义化 Agent 动态扩缩容决策器（evaluateAgentScaling / parseUserScalingPreference）。
// 综合任务复杂度、专业领域、并行收益、依赖、文件冲突、风险与用户偏好；人数口径统一为「含 lead」，上限 7。
import { roleForTask } from './roles.mjs'

export const MAX_AGENT_SCALE = 7
const COMPLEX_RE = /复杂系统|复杂|多模块|深度分析|全面审计|架构设计|系统重构|大规模|跨领域|综合研究|端到端|全链路|系统性|重构|审计/g
const PARALLEL_RE = /独立分析|分头研究|并行调查|交叉验证|多路线探索|多路线|分别检查|同时处理|分模块实施|独立复核|并行/g
const RISK_RE = /发布|上线|生产|支付|付款|删除|迁移|退款|对外|公开|不可逆/
export const TEAM_ASK_RE = /agent.?teams?|多代理|多智能体|分队|分工|团队|派遣|外派|子代理|subagent/i
const ROLE_WORDS = [
  [/架构师|架构设计|架构/, 'architect'],
  [/研究员|调研|研究/, 'researcher'],
  [/开发者|开发/, 'coder'],
  [/测试员|测试/, 'reviewer'],
  [/安全审计员|安全审计|审计/, 'reviewer'],
  [/代码审查员|代码审查|审查/, 'reviewer'],
  [/文档工程师|文档/, 'writer'],
  [/数据分析师|数据分析|分析/, 'researcher'],
  [/集成负责人|集成/, 'lead'],
]
const NO_AGENT_RE = /(?:不要|不用|别派|不需要|无需|不必)\s*(?:用|派|开)?\s*(?:agent|子代理|多代理|团队|智能体)|自己(?:来|做|完成)|单人(?:做|完成)/i
const NO_PARALLEL_RE = /(?:不要|禁止|不|别)\s*并行|串行(?:执行|做)?|顺序执行|一个一个(?:来|做)?|逐个(?:做|执行)/i
const REDUCE_RE = /少派|减少(?:成员|人数|agent)|精简(?:团队|成员)|(?:两个人|2\s*人|一个人|1\s*人)就够/i
const CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const numOf = (s) => {
  const t = str(s).trim()
  if (/^\d+$/.test(t)) return parseInt(t, 10)
  if (CN_NUM[t] !== undefined) return CN_NUM[t]
  return Number.NaN
}
const uniq = (arr) => [...new Set(arr)]

export function parseUserScalingPreference(input) {
  const obj = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const text = typeof input === 'string' ? input : str(obj.text)
  const scan = (re) => (text.match(re) || [])
  let maxCount = Number.isFinite(Number(obj.maxCount)) ? Math.floor(Number(obj.maxCount)) : undefined
  if (maxCount === undefined) {
    const m = text.match(/(?:最多|至多|不超过|上限|限|只派|只用|只要)\s*([0-9一二两三四五六七八九十]+)\s*(?:个|人|名|位)?/)
      || text.match(/([0-9一二两三四五六七八九十]+)\s*(?:个|人|名|位)\s*以内/)
    if (m) { const n = numOf(m[1]); if (Number.isFinite(n)) maxCount = n }
  }
  let minCount = Number.isFinite(Number(obj.minCount)) ? Math.floor(Number(obj.minCount)) : undefined
  if (minCount === undefined) {
    const m = text.match(/(?:最少|至少|不小于)\s*([0-9一二两三四五六七八九十]+)\s*(?:个|人|名|位)?/)
    if (m) { const n = numOf(m[1]); if (Number.isFinite(n)) minCount = n }
  }
  return {
    text,
    noAgents: obj.noAgents === true || NO_AGENT_RE.test(text),
    noParallel: obj.noParallel === true || NO_PARALLEL_RE.test(text),
    reduce: obj.reduce === true || REDUCE_RE.test(text),
    asked: obj.asked === true || TEAM_ASK_RE.test(text),
    maxCount, minCount,
  }
}

const BASE_USE_REASON = (n) => (n <= 1
  ? '任务不超过 1 件：总秘直接做完更快，派团队每个成员都要额外吃一遍上下文，白耗 tokens'
  : `任务只有 ${n} 件：总秘自己做完更快；要派请明确说或传 complex:true`)

export function evaluateAgentScaling(input = {}) {
  const { goal = '', tasks = [], complexity = null, domains = null, parallelism = null, dependencies = null, fileConflicts = null, risk = null, userPreference = null, complex = false, userAsked = false, maxAgents = MAX_AGENT_SCALE } = input
  const list = (Array.isArray(tasks) ? tasks : []).map((t) => (typeof t === 'string' ? { title: t } : (t && typeof t === 'object' ? t : {})))
  const explicitCount = Number.isFinite(Number(input.taskCount)) ? Math.max(0, Math.floor(Number(input.taskCount))) : 0
  const taskCount = list.length || explicitCount
  const allText = [str(goal), ...list.map((t) => [t.title, t.detail, t.acceptance, t.input, t.output].map(str).join(' '))].join(' ')
  const pref = parseUserScalingPreference(userPreference != null ? userPreference : str(goal))
  const asked = userAsked === true || pref.asked || TEAM_ASK_RE.test(str(goal))
  const limit = Math.min(MAX_AGENT_SCALE, Math.max(1, Math.floor(Number(maxAgents) || MAX_AGENT_SCALE)))

  // 1) 复杂度（语义辅助 + 结构）
  const compSignals = uniq([...allText.matchAll(COMPLEX_RE)].map((m) => m[0]))
  const detailChars = list.reduce((n, t) => n + str(t.detail).length, 0)
  let compScore = compSignals.length
  if (detailChars >= 300) compScore += 1
  if (detailChars >= 800) compScore += 2
  if (typeof complexity === 'number') compScore = Math.max(compScore, complexity)
  else if (complexity === 'low' || complexity === 'medium' || complexity === 'high') {
    compScore = Math.max(compScore, complexity === 'high' ? 4 : complexity === 'medium' ? 2 : 0)
  }
  const compLevel = compScore >= 4 ? 'high' : compScore >= 2 ? 'medium' : 'low'
  const compBonus = compLevel === 'high' ? 2 : compLevel === 'medium' ? 1 : 0

  // 2) 专业领域
  let domainList
  if (Array.isArray(domains)) domainList = uniq(domains.map(str).filter(Boolean))
  else if (domains != null && Number.isFinite(Number(domains))) domainList = Array.from({ length: Math.max(0, Math.floor(Number(domains))) }, (_, i) => `domain-${i + 1}`)
  else {
    const set = new Set()
    for (const t of list) { const r = roleForTask(t); if (r !== 'executor' && r !== 'lead') set.add(r) }
    for (const [re, role] of ROLE_WORDS) if (re.test(allText)) set.add(role)
    set.delete('lead')
    domainList = [...set]
  }
  const domainCount = domainList.length
  const domainBonus = domainCount >= 5 ? 2 : domainCount >= 3 ? 1 : 0

  // 3) 并行收益 + 文件冲突
  const filesByTask = list.map((t) => (Array.isArray(t.files) ? t.files.map(String) : []))
  const fileOwner = new Map()
  filesByTask.forEach((fs, i) => { for (const f of fs) { if (!fileOwner.has(f)) fileOwner.set(f, []); fileOwner.get(f).push(`t${i + 1}`) } })
  const conflictList = Array.isArray(fileConflicts) ? fileConflicts.map(String)
    : [...fileOwner].filter(([, tids]) => tids.length > 1).map(([f, tids]) => `${f}（${tids.join('、')}）`)
  const conflictFiles = new Set(conflictList.map((c) => c.split('（')[0]))
  const independent = list.length
    ? list.filter((t, i) => (!(Array.isArray(t.dependsOn) && t.dependsOn.length)) && !filesByTask[i].some((f) => conflictFiles.has(f))).length
    : (explicitCount ? explicitCount : 0)
  const parSignals = uniq([...allText.matchAll(PARALLEL_RE)].map((m) => m[0]))
  const parHit = parallelism === true || (parallelism && typeof parallelism === 'object' && (parallelism.hit === true || Number(parallelism.independent) >= 3)) || parSignals.length > 0
  const parBonus = parHit && independent >= 3 ? 1 : 0

  // 4) 依赖
  let depsCount = 0
  let strongDeps = false
  if (dependencies && typeof dependencies === 'object' && !Array.isArray(dependencies)) {
    depsCount = Math.max(0, Math.floor(Number(dependencies.count) || 0))
    strongDeps = dependencies.strong === true
  } else if (dependencies === true) {
    depsCount = 1
  } else {
    depsCount = list.filter((t) => Array.isArray(t.dependsOn) && t.dependsOn.length).length
    strongDeps = depsCount > 0 && (taskCount - depsCount) * 2 < taskCount
  }
  const free = Math.max(0, taskCount - depsCount)

  // 5) 风险
  const riskFlag = risk === true || (risk === null && RISK_RE.test(allText))

  // 6) 门槛 + 人数
  let use = taskCount >= 3 || complex === true || asked
  if (pref.noAgents || pref.noParallel || pref.maxCount === 1) use = false
  let count = 0
  if (use) {
    count = taskCount >= 3 ? Math.min(limit, 1 + Math.ceil(taskCount / 4)) : 2
    if (complex === true && count < 3) count = 3
    count += compBonus
    count += domainBonus
    count += parBonus
    if (strongDeps) count = Math.max(2, count - 1)
    if (pref.reduce) count = Math.max(2, count - 1)
    if (pref.minCount !== undefined) count = Math.max(count, pref.minCount)
    if (pref.maxCount !== undefined) count = Math.min(count, pref.maxCount)
    count = Math.min(limit, MAX_AGENT_SCALE, Math.max(2, count))
    // 不造空成员：显式任务列表下，非 lead 每个成员都要有任务，人数不超过 任务数 + 1（lead）；
    // 仅传 taskCount 的旧接口（decideAgentCount）不受此限，保持旧兼容值。
    if (list.length) count = Math.min(count, list.length + 1)
    if (count < 2 || limit < 2) use = false
  }
  const recommendedCount = use ? count : 0

  const reasons = []
  if (!use) {
    if (pref.noAgents) reasons.push('用户明确不要 Agent：不派遣')
    else if (pref.noParallel) reasons.push('用户禁止并行：并行收益为 0，不派遣')
    else if (pref.maxCount === 1) reasons.push('用户把人数限制为 1（含 lead）：单人即不派遣')
    else if (taskCount >= 3 && pref.reduce === false) reasons.push(BASE_USE_REASON(taskCount))
    else reasons.push(BASE_USE_REASON(taskCount))
  } else {
    if (asked) reasons.push('用户明确要求派团队/并行分工')
    else if (complex === true) reasons.push('任务复杂，并行收益明显')
    else reasons.push(`任务 ${taskCount} 件，可并行分工`)
    reasons.push(`复杂度 ${compLevel}（信号 ${compSignals.length} 个，描述 ${detailChars} 字）`)
    reasons.push(`专业领域 ${domainCount} 个${domainList.length ? '（' + domainList.join('、') + '）' : ''}`)
    reasons.push(`可并行任务 ${independent}/${taskCount} 件`)
    if (strongDeps) reasons.push('存在强依赖：减少并行成员')
    if (conflictList.length) reasons.push(`共享文件冲突 ${conflictList.length} 处：不增加并行写入，计划内串行`)
    if (pref.maxCount !== undefined) reasons.push(`用户上限 ${pref.maxCount} 人：人数不超过 ${pref.maxCount}`)
    if (pref.minCount !== undefined) reasons.push(`用户下限 ${pref.minCount} 人`)
    if (pref.reduce) reasons.push('用户要求减少成员：偏小')
  }
  const reason = reasons[0] || BASE_USE_REASON(taskCount)
  const whyNotMore = recommendedCount >= limit
    ? `已达人数上限 ${limit}（${MAX_AGENT_SCALE} 封顶）`
    : (pref.maxCount !== undefined
      ? `用户上限限制为 ${pref.maxCount} 人（实际 ${recommendedCount}）`
      : strongDeps
        ? '存在强依赖/串行约束，增加成员不会增加并行度'
        : '复杂度与并行收益有限，当前人数已覆盖可并行任务；再增成员只会增加上下文成本')
  const tier = recommendedCount === 0 ? 'direct' : recommendedCount <= 2 ? 'light' : recommendedCount === 3 ? 'medium' : recommendedCount <= 5 ? 'multi-domain' : 'large'
  const costBenefit = {
    benefit: recommendedCount === 0 ? '低（不派更省）' : (parBonus || compLevel === 'high') ? '中高（可并行/需交叉验证）' : '中（按任务独立开展）',
    cost: recommendedCount === 0 ? '0 额外成员' : `${recommendedCount} 人（含 lead）：每人额外吃一份上下文与沟通成本`,
  }

  return {
    use, mode: use ? 'agent-team' : 'direct', recommendedCount, includesLead: true, maxAgents: limit, tier, reason, reasons, whyNotMore, costBenefit,
    dimensions: {
      taskCount,
      complexity: { score: compScore, level: compLevel, signals: compSignals },
      domains: { count: domainCount, list: domainList },
      parallelism: { independent, ratio: taskCount ? independent / taskCount : 0, signals: parSignals },
      dependencies: { count: depsCount, free, strong: strongDeps },
      fileConflicts: { count: conflictList.length, list: conflictList },
      risk: riskFlag,
      userPreference: { noAgents: pref.noAgents, noParallel: pref.noParallel, maxCount: pref.maxCount, minCount: pref.minCount, reduce: pref.reduce, asked: pref.asked, text: pref.text },
    },
  }
}

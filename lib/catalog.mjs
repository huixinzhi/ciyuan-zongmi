// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘内置插件目录：已知已装插件的用途、触发词、入口、冲突与衔接提示。
// 运行时还会尝试扫描 /root/.maple-plugins/packages 动态补全（node --permission 可能拒绝，try/catch）。

export const PLUGIN_CATALOG = [
  {
    name: 'ciyuan-zongmi',
    title: '总秘（本插件）',
    summary: '总秘：总管+顾问+一票否决+拍板决定+预测延伸+插件总调度；默认强制开启不可关。',
    triggers: ['总秘', '总管', '顾问', '决策', '任务', '验收'],
    entry: ['zongmi_brief', 'zongmi_decide', 'zongmi_veto', 'zongmi_task', 'zongmi_review', 'zongmi_predict', 'zongmi_orchestrate', 'zongmi_skill', 'zongmi_close', 'zongmi_foresee', 'zongmi_context', 'zongmi', '/zongmi'],
    always: true,
  },
  {
    name: 'dsh-pentester',
    title: '渗透测试蜂群',
    summary: '预设人设提示 + 黑板/资产/发现/凭据/攻击图/报告工具 + 调用前拦截网关 + 面板/胶囊 + /pentest。',
    triggers: ['渗透', '漏洞', '注入', '提权', '红队', 'cve', '利用', 'exploit', '安全测试', '代码审计', '审计', '扫描', 'xss', 'ssrf', 'rce', 'sql'],
    entry: ['task_goal_write', 'task_asset_write', 'task_fact_write', 'task_intent_mutate', 'task_finding_write', 'task_endpoint_classify', 'task_report_write', 'pentester_status', '/pentest'],
    notes: ['拦截网关会拦高危终端/网络调用：按其提示在面板或 /pentest allow <规则id> 放行，或换合规做法', '发现需 task_finding_review + 人工面板确认，Agent 不能写 confirmed'],
  },
  {
    name: 'dsh-reverse-suite',
    title: '零界逆向套件',
    summary: '140 个技能（通用/红队/分片）+ 本地只读服务 127.0.0.1:18766 + 4 模式（标准/高效/红队/直执）+ 方法论知识库 + 专家编队。',
    triggers: ['逆向', 'apk', 'frida', 'ida', '脱壳', '反编译', 'hook', 'so', 'dll', '游戏', '外挂', 'xposed', 'magisk', 'root', '逆向工程', '二进制', 'ctf'],
    entry: ['reverse_suite_skills', 'reverse_suite_skill_read', 'reverse_suite_resource', 'reverse_suite_knowledge', 'reverse_suite_specialists', 'reverse_suite_preheat', 'reverse_suite_mode', 'reverse_suite_doctor', '/lingjie', 'skills_list', 'skills_read'],
    notes: ['核心技能入口：reverse-engineer-anything / reverse-skill-router / apk-reverse-lingjie / ida-reverse / pwn-chain / code-audit / attack-chain / pentest-tools', '模式自动判定：渗透→红队；直接干→直执；简洁→高效；其余→标准'],
  },
  {
    name: 'ocr-tools',
    title: 'OCR 识图（PP-OCRv4 + OCR.space）',
    summary: '识别图片文字；本地服务 127.0.0.1:18765 + 联网 OCR.space。',
    triggers: ['图片', '识图', 'ocr', '截图', '图片文字', '识别文字', '看图'],
    entry: ['ocr_image'],
    notes: ['图片附件若不在当前工作区，先复制到工作区再传路径', '本地 OCR 服务需在运行'],
  },
  {
    name: '@liustack/modsearch',
    title: '联网搜索',
    summary: '免费的联网搜索（web_search 工具）。',
    triggers: ['搜索', '查询', '联网', '最新', '资讯', '网页搜索', '资料'],
    entry: ['web_search'],
    notes: ['静态正文用 fetch_url，交互/渲染页面用 browser_use'],
  },
  {
    name: '@liustack/modlens',
    title: 'ModLens 图像理解',
    summary: '为纯文本模型提供图像理解能力。',
    triggers: ['图像理解', '看图', '图片内容', '截图分析', '视觉'],
    entry: ['（图像理解工具，按插件面板或工具列表调用）'],
    notes: ['图片附件同样需先从 Android 路径复制到工作区'],
  },
  {
    name: 'dsh-master',
    title: '旧项目总管（与总秘重叠）',
    summary: '原总管：任务清单、devlog、看板、门禁（master_* 工具）。总秘已内置同类能力并更强。',
    triggers: ['总管', '任务', 'devlog'],
    entry: ['（不调用：总秘自身已具备总管全部权限，不再走 master_* 工具）'],
    notes: ['旧总管保留为备用即可，不调用 master_status 等任何旧总管工具；任务/门禁/记忆统一走 zongmi_*'],
  },
  {
    name: 'dsh-advisor',
    title: '旧顾问（与总秘审阅重叠）',
    summary: '原顾问：advisor 工具返回审阅任务单交 subagent 独立审阅。总秘已内置审阅流程。',
    triggers: ['顾问', '审阅', '复核'],
    entry: ['（可选）advisor', '（可选）/advisor'],
    notes: ['旧顾问可保留作第二模型参考：重大交付或对结论有疑问时，可把审阅任务单交 subagent 或参考旧顾问意见；主流程仍走 zongmi_review'],
  },
  {
    name: 'dsh-context',
    title: '上下文/记忆增强',
    summary: '上下文压缩与管理相关（dsh-context）。',
    triggers: ['上下文', '压缩', 'token', '记忆', '长会话'],
    entry: ['（按插件面板/设置；压缩后关键约束靠总秘决定单与 profile 保留）'],
    notes: ['压缩后总秘系统提示与决定摘要仍会重新注入'],
  },
  {
    name: 'dsh-output-styles',
    title: '输出风格',
    summary: '输出风格库（dsh-output-styles）。',
    triggers: ['风格', '语气', '输出格式'],
    entry: ['（按插件输出风格设置）'],
    notes: ['总秘输出默认：结论先行、简短直给；用户风格偏好可记入 zongmi_profile'],
  },
  {
    name: 'dsh-purge-community',
    title: 'dsh-purge（提示词与规则管理）',
    summary: '状态自检、提示词与规则管理、本机备份与回滚。',
    triggers: ['提示词', '规则', '备份', '回滚', 'restore', 'purge'],
    entry: ['（按插件工具/面板）'],
    notes: ['全局提示词改动后需重启 Maple Code'],
  },
  {
    name: 'dsh-permission-rules',
    title: '权限规则/网络策略',
    summary: '权限与网络策略（dsh-permission-rules），网络请求经本地策略代理。',
    triggers: ['权限', '网络策略', '代理', '被拦', 'network'],
    entry: ['（设置→插件→权限规则/网络策略）'],
    notes: ['shell 与 web 工具受网络策略限制：被拦时看 [network: …] 提示，换合规做法或请用户调整规则'],
  },
  {
    name: 'ai-fiction-writer',
    title: '小说写作工作流',
    summary: '拆书/大纲/角色/世界/逻辑/质检/审稿等小说写作技能。',
    triggers: ['小说', '剧情', '章节', '写作', '故事'],
    entry: ['skills_list（ai-fiction-writer 系列技能）'],
    notes: ['写小说/创意写作时优先加载其技能'],
  },
  {
    name: 'dsh-help-me-to-ask',
    title: '提问引导（已内嵌到总秘）',
    summary: '首条模糊需求时弹选择题卡片，问清目标/交付物/验收标准并生成任务说明。总秘已内嵌 zongmi_clarify，可直接生成问题与任务说明。',
    triggers: ['提问', '需求确认', '任务说明', '需求模糊', '问清楚', '澄清', '引导'],
    entry: ['zongmi_clarify', '输入框左侧「提问引导」开关', '设置 → 提问引导'],
    notes: ['总秘已内嵌 zongmi_clarify 优先使用；外部插件若已弹卡并确认任务说明，直接把任务说明写进 zongmi_brief，二选一避免重复提问'],
  },
  {
    name: '@nanmicoder/dsh-agent-teams',
    title: 'AgentTeams 多智能体团队',
    summary: '把当前会话变成队长：先出成员阵容与任务依赖图，用户确认后并行调度成员，支持强弱模型分工与实时面板。',
    triggers: ['多代理', '多智能体', '团队', '并行', '分工', 'agent teams', 'agent_teams', '组队', '队长', '并行执行', '子代理'],
    entry: ['agent_teams_create', 'agent_teams_status', 'agent_teams_add_member', 'agent_teams_create_task', '/agent-teams'],
    notes: ['先审后跑：agent_teams_create(approval="required") 生成 staged 计划，给用户看后必须等下一轮用户批准再 approve，不能同轮 approve', 'zongmi 的任务清单作为验收主线：team task 对应 zongmi T 任务，结束后 zongmi_task/zongmi_review 验收', '轻量/单步任务不用开团队，直接自己做或普通子代理', '总秘派遣 agent：用 zongmi_agents(action="plan") 生成可执行派遣单（内置「简单任务别派」纪律，避免白耗 tokens）；agent 产出/诀窍用 zongmi_agents(action="learn") 写进总秘记忆'],
  },
]

export function matchCatalog(text) {
  const hay = String(text || '').toLowerCase()
  const hits = []
  for (const item of PLUGIN_CATALOG) {
    const score = (item.triggers || []).reduce((n, t) => (hay.includes(String(t).toLowerCase()) ? n + 1 : n), 0)
    if (item.always || score > 0) hits.push({ item, score: score + (item.always ? 100 : 0) })
  }
  hits.sort((a, b) => b.score - a.score)
  return hits.map((h) => h.item)
}

export function formatOrchestration(taskText, hits, extras = []) {
  const lines = []
  lines.push('【总秘·插件协同调度单】')
  lines.push(`任务：${String(taskText || '（未提供关键词，按通用流程）').slice(0, 120)}`)
  const extraNames = (Array.isArray(extras) ? extras : [])
    .map((x) => (x && typeof x.name === 'string' ? x.name : ''))
    .filter((nm) => nm && nm !== 'ciyuan-zongmi' && !hits.some((x) => x.name === nm))
  const ordered = ['ciyuan-zongmi', ...hits.filter((x) => x.name !== 'ciyuan-zongmi').map((x) => x.name), ...extraNames]
  const seen = new Set()
  let idx = 0
  lines.push('')
  lines.push('建议顺序与入口：')
  for (const nm of ordered) {
    if (seen.has(nm)) continue
    seen.add(nm)
    const item = PLUGIN_CATALOG.find((x) => x.name === nm) || extras.find((x) => x.name === nm)
    if (!item) continue
    idx++
    lines.push(`${idx}. ${item.name} — ${item.title}`)
    lines.push(`   用途：${String(item.summary || '').slice(0, 100)}`)
    if (item.entry?.length) lines.push(`   入口：${item.entry.join(' · ')}`)
    for (const n of item.notes || []) lines.push(`   注意：${n}`)
  }
  const conflicts = []
  if (seen.has('dsh-master')) conflicts.push('dsh-master 不调用：总秘自身具备总管全部权限，不再走 master_status 等旧总管工具；旧总管保留作备用即可')
  if (seen.has('dsh-advisor')) conflicts.push('dsh-advisor 可选作第二模型参考：主审阅仍走 zongmi_review；有疑问时可借旧顾问独立意见')
  if (seen.has('dsh-pentester')) conflicts.push('dsh-pentester 拦截网关优先于普通流程：命中按提示放行，不绕过')
  if (seen.has('dsh-help-me-to-ask')) conflicts.push('提问引导已内嵌 zongmi_clarify：优先用总秘需求确认；外部插件卡片二选一，避免重复询问')
  if (seen.has('@nanmicoder/dsh-agent-teams')) conflicts.push('AgentTeams 先审后跑：agent_teams_create(approval="required") 后必须等用户下一轮批准再 approve，不能同轮批准；不要读改 .agent-teams 状态文件')
  if (conflicts.length) {
    lines.push('')
    lines.push('冲突/兼容提醒：')
    for (const c of conflicts) lines.push(`- ${c}`)
  }
  lines.push('')
  lines.push('未列出的任务用技能库补齐：skills_list 按关键词搜、skills_read 读正文；仍缺能力再自己写。')
  return lines.join('\n')
}

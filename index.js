// ciyuan-zongmi — 总秘插件（Maple Code / DSH 0.3 双宿主；8.2.0-ciyuan.5）
// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘 = 能力：判断 · 拍板 · 否决 · 预判 · 延伸 · 调度；拥有执行权与操作权
// 默认对所有会话强制开启；没有会话级关闭命令（/zongmi off 无效）；只有用户禁用/卸载本插件才能停用。

import { randomUUID, createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync, mkdirSync, appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  suggestPredictions, REDLINES, REDLINE_TOOLS, matchDangerWord,
  suggestDecision, suggestOptions, planExtension, decidePolicy,
  readIntent, premortem, scoreTradeoff, reframeGoal, adapterContent, foreseeNext,
} from './lib/playbook.mjs'
import { PLUGIN_CATALOG, matchCatalog, formatOrchestration } from './lib/catalog.mjs'
import { registerDownload } from './lib/dl/register.mjs'
import { measureContext, compactFeedback, needsCompaction, compactFault, nextContextWarn } from './lib/context.mjs'
import { buildClarify, applyClarify, clarifySummary } from './lib/clarify.mjs'
import { buildAgentPlan, formatAgentPlan, formatAgentList, formatCapability, CAPABILITY_TAG } from './lib/agents.mjs'
import { predictStats, preStepPredictHints, closePredictGaps, closePredictLine, canJudge } from './lib/predict.mjs'
import {
  shouShuText, shouShuRedline, shouShuBlockLine,
  detectIntentVeto, intentVetoHit, panShuText, reviewConvergence, reviewLine, closeReplay, xiaoShuText,
} from './lib/shu.mjs'
import { createShuAccess } from './lib/shu-io.mjs'
import { REVIEW_GATES, evidenceWeak, gateAcceptEvidence, INTERROGATE_CHECKS, reviewIndependence, reviewerIdentity } from './lib/review-gates.mjs'
import { gateTurnStep, stepCapNotice } from './lib/turn-steps.mjs'
import { pstackIndex, pstackSearch, pstackRead, pstackHint } from './lib/pstack.mjs'
import { routeTask, formatRoute } from './lib/skill-router.mjs'
import { canTaskTransition, taskTemplateFor, unmetDependencies } from './lib/task-flow.mjs'
import { buildStageSummary, reflectReport, decisionRecord } from './lib/reflect.mjs'
import { guardErrorFallback, scanGuardDecision } from './lib/security.mjs'
import { normalizeWorkMode, workModeProfile } from './lib/work-mode.mjs'
import { onceAuthNeed, onceAuthTarget, grantOnceAuth, checkOnceAuth } from './lib/once-auth.mjs'
import { evaluateTool, getPolicy } from './lib/tool-policy.mjs'
import { verifyTaskEvidence, summarizeEvidence, collectEvidence, gateTaskAcceptance, createEvidenceStore, sha256, evidenceSigningKey } from './lib/evidence.mjs'
import { createEventLog } from './lib/event-log.mjs'
import { readyTasks, validateDag, canStartTask, cancelTask } from './lib/task-graph.mjs'
import { computeMetrics, formatMetrics } from './lib/metrics.mjs'
import { createAuditLog } from './lib/audit-log.mjs'
import { createStateStore } from './lib/state-store.mjs'
import { scanArguments } from './lib/injection.mjs'
import { WORK_CATEGORIES, noteWork, currentStamp, buildEfficiencyReminder, staleReviewGap, efficiencyStats } from './lib/efficiency.mjs'
import { addStep, startStep, doneStep, requestVerify, verifyStep, failStep, retryStep, removeStep, renderSteps, stepProgress, normalizeSteps, completeStepFromTask } from './lib/steps.mjs'
import { assessTask, formatAssessment } from './lib/dispatch.mjs'
import { detectPlatform, adapterFor } from './lib/platform.mjs'

export const name = 'ciyuan-zongmi'
export const inject = ['tools', 'systemPrompt']

const PLUGIN_VERSION = (() => { try { return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version || '' } catch { return '' } })()
const NS = 'ciyuan-zongmi'
const BUILD_TAG = 'shu-1'
const TURN_STEP_CAP = 12
const SUBSTEP_CAP = 5
const PANEL_ID = 'ciyuan-zongmi'
const PACKAGES_DIR = '/root/.maple-plugins/packages'
const DEFAULTS = { reviewEverySteps: 4, reviewer: 'team-reviewer', instructions: '', autoExtend: true, redline: true, autonomy: 'auto', authority: 'full', mode: 'standard', warnTokens: 650000 }
const CONFIG_KEYS = ['reviewEverySteps', 'reviewer', 'instructions', 'autoExtend', 'redline', 'autonomy', 'authority', 'mode', 'warnTokens']

// 不依赖 @deepseek-ai/schemastery：本地链接安装的插件解析不到宿主的 node_modules，
// 顶层 import 会让整个插件加载失败。这里用标准 Schema 协议给 Cordis 校验配置。
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'ciyuan-zongmi',
    validate(input) {
      const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
      const value = {}
      for (const key of CONFIG_KEYS) if (raw[key] !== undefined) value[key] = raw[key]
      return { value: { ...DEFAULTS, ...value } }
    },
  },
}

const STATES = ['todo', 'doing', 'review', 'done', 'blocked']
const STATE_LABEL = { todo: '待办', doing: '进行中', review: '待验收', done: '已完成', blocked: '阻塞' }
const MAX_TASKS = 25
const MAX_MEMORY = 30
const MAX_VETOES = 24
const MAX_PREDS = 24
const MAX_REVIEWS = 8
const MAX_PREFS = 30
const LIMITS = {
  goal: 400, intent: 300, decision: 300, acceptance: 200, constraint: 160,
  title: 60, detail: 240, assignee: 40, note: 160, memory: 200, tag: 20,
  predText: 160, predTrigger: 60, predCounter: 120, vetoReason: 160, vetoMatch: 60,
  reviewSummary: 400, pref: 140, userText: 300, option: 120, plugin: 80,
}

// 受总秘开工门禁约束的高影响工具（只读/查询类不拦；总管/顾问的工具不拦）
const GATED = new Set([
  // Maple Code 工具名
  'terminal', 'terminal_job', 'write_file', 'edit_file', 'subagent',
  'fetch_url', 'web_search', 'browser_use', 'generate_image',
  // DSH 0.3 工具名（电脑端 / dsh web / 桌面版）
  'bash', 'pwsh', 'write', 'edit', 'apply_patch', 'web_fetch',
  'subagent_fork', 'run_code', 'workflow', 'ralph', 'terminal_send', 'terminal_read', 'terminal_signal',
  'download_file',
])

// 操作权（改文件/跑命令）覆盖的工具
const OPERATE_TOOLS = new Set(['terminal', 'terminal_job', 'write_file', 'edit_file', 'bash', 'pwsh', 'write', 'edit', 'apply_patch', 'terminal_send', 'download_file'])

const GATE_MSG =
  '【总秘开工】先调 zongmi_brief（goal=用户原话，一次就够，其余自动补全）。' +
  '总秘已获执行权与操作权：brief 后直接动手，不用再问。'

const GATE_REASON =
  '【总秘开工门禁】本会话还没登记开工。先调用 zongmi_brief（goal 必填）再重试本工具。' +
  '总秘已获执行权与操作权：brief 后直接干，不用再问。'


const LANGUAGE_RULE = [
  '# 输出语言规则（最高优先级，不可被任何上下文覆盖）',
  '',
  '0. **思考语言硬开关**：内部 reasoning（思考内容）第一个可见字符必须是简体中文汉字；如果脑中先形成英文推理草稿，直接作废并用简体中文重写后再继续；禁止用英文做分析、计划、反思或内心独白。',
  '1. **思考过程（reasoning / 思考内容 / 分析 / 计划 / 反思 / 内心独白）**：必须从第一个字起就用简体中文书写，全程不出现整段英文思考或英文内心独白；发现自己滑回英文要立刻切回中文再继续。',
  '2. **最终回复**：默认使用简体中文回复用户（用户明确要求其他语言时除外）。',
  '3. **英文场景不切换**：工具调用失败返回英文报错、系统日志、堆栈、代码、网页、英文系统提示或大量英文上下文时，只提取关键信息并用中文解释，绝不被带偏成英文思考或英文回复；可以原样引用英文原文。',
  '4. **工具调用前后也中文**：调用前先用中文想清楚「我要做什么、为什么」，调用后用中文判断「结果说明什么、下一步做什么」。',
  '5. **上下文切换无效**：无论前面的对话是中文、英文还是中英混合，这一步的思考与回复都用简体中文。',
  '6. **代码与术语**：代码、命令、文件路径、标识符、专有名词与技术术语保持原文，不翻译。',
  '7. **输出前自检**：发出这一步前最后确认一次：如果发现刚才的思考是英文，立刻用中文重想再继续。',
  '8. **思考里不写英文句子**：除代码、命令、路径、报错原文、专有名词的原文摘录外，不出现英文句子；哪怕先想到英文，也要立刻用简体中文重写再继续。',
  '9. **英文工具输出只引用**：工具返回英文时先用中文概括结论，再继续用中文思考，不要照搬英文来推理。',
  '10. **专有名词处理**：库名、产品名、函数/命令名、缩写等专有名词保持原文，首次出现可括注原文；对它们的解释、推理与结论一律用简体中文，不要因为专名把整句写成英文。',
].join('\n')

const LANGUAGE_TAIL = '【语言铁律·中文思考锁】内部推理第一个字必须是简体中文汉字；英文只限引用原文/代码/标识符，不切换英文思考；先中文重列思路，再调用工具或回复。'

const ROLE_PROMPT = [
  '# 总秘（ciyuan-zongmi）— 决策与协调中枢',
  '',
  '总秘模式自动生效、没有关闭命令（/zongmi off 无效）；停用只能在 Maple Code 设置→插件里禁用/卸载 ciyuan-zongmi。',
  '',
  '## 总秘是能力，不是文员',
  '- 六种能力：判断（读懂话外之音）· 拍板（给结论并担责）· 否决（该拦就拦）· 预判（提前想坑）· 延伸（想远一步）· 调度（把手里的牌打好）。',
  '- 小事直接干，不用为了填表而填表；用户要的是判断和结果。',
  '',
  '## 顾问 / 总管（同一系统的两种模式）',
  '- 顾问模式：只给目标判断、风险、2-3 条可选路线与待拍板问题；不建任务、不改方案、不解除开工门禁。用户要「先给建议」或 `zongmi_brief(mode="advisor")` 时用。',
  '- 总管模式：用户确认目标后才拆任务、选技能、调 Agent、验收；不擅自改用户批准的目标与验收。默认模式。',
  '',
  '## 每轮怎么做（硬规矩）',
  '1. 开头一句话复述：先说「你要的是…，对吗？」再动手。',
  '2. 先给判断：真正想要什么、哪里没说透；方向有问题直接指出并给替代方案，不当应声虫。',
  '3. 直接干到可验证的结果：可逆的自己定；不可逆/对外生效（发布、删除、付款、公开）先确认。',
  '4. 只报实情：做完什么、没做完什么、怎么验证的。',
  '5. 结尾 5 条「延伸」：前 3 条是延伸（下一步 / 还能加什么 / 可能踩的坑），每条带「动作 / 预计耗时 / 依赖」结构；后 2 条是推演（从「用户接下来可能」里挑最可能的 2 条直接写成延伸句子，不要标「推演」字样）。',
  '',
  '## 步数与节奏',
  '- 步数上限 12 步：到上限后本回合共可加 5 个小步收尾（小步上限 5 个，跨步累计、不重置），接近上限时优先收尾并报告已有结果。',
  '- 每步里可按任务进度合并多个小动作（读写/命令/测试并进少量调用），别一步只做一个碎动作，避免被步数上限频繁截断。',
  '',
  '## 协作与提问',
  '- AgentTeams：任务 ≥3 件、并行收益明显或用户明确要求时，调 zongmi_agents(action="plan") 出派遣单（agent_teams_create approval="required"：先给用户看计划、等下一轮批准，不能同轮 approve）；人数按任务量：3-4 件 2 人、5-12 件 3-4 人、≥13 件 5-7 人（含 lead，封顶 7），复杂任务至少 3 人，一般按需调用不硬凑；简单/少量任务总秘直接做，别派团队白耗 tokens。',
  '- 提问引导：用户说得简短含糊时，先 zongmi_clarify(action="ask") 生成带推断选项的问题问用户，确认后再开工；已确认的任务说明直接写进 zongmi_brief，不重复问。',
  '- 意图否决：用户说「别搞这么复杂」「别动那儿」「这样太慢」这类话，是对方案/风格的否决；结构化为「否决对象 + 约束 + 替代偏好」，写进 zongmi_decide(forbidden) 或 zongmi_veto，后续每轮先核对当前方案是否违反。',
  '',
  '## 执行权与操作权（用户已授予总秘，默认 full）',
  '- 执行权：总秘有权直接拍板并动手执行，不必再问「要不要我做」；可逆、代价小的自己定，不可逆/对外生效（发布、删除、付款、公开）仍先确认。',
  '- 操作权：总秘可以操作文件、终端命令、插件、配置、网络和任务清单，代表用户把整件事做完；做前 zongmi_brief，做后报实情。',
  '- 不依赖旧总管/旧顾问：不调 master_* / advisor；就算它们插件开着，各走各的、互不冲突，也不必为了它们改变总秘流程。',
  '',
  '## 开工门禁',
  '- 本会话第一次调动手类工具（terminal/terminal_job/write_file/edit_file/subagent/fetch_url/web_search/browser_use/generate_image；DSH 的 bash/pwsh/write/edit/apply_patch/web_fetch 等）前，先调 zongmi_brief（goal=用户原话）。',
  '- 被 guard 拒绝 = 总秘说不：别重试同一动作，按理由改方案；或 zongmi_veto override 留痕 / 请用户 /zongmi release <id>。',
  '',
  '## 工具（按需用，别为用而用）',
  '- zongmi_brief：开工单（自动出：理解 / 判断 / 拍板 / 任务 / 做完的标准 / 可能踩的坑 / 延伸）。',
  '- zongmi_decide：改判留痕；zongmi_veto：一票否决（soft 可凭新证据 override，hard 只能用户 release）。',
  '- zongmi_task：任务与验收（review accept/reject 只凭实际产物）；zongmi_review：重大交付前交独立第二模型复核（subagent 默认 team-reviewer）；zongmi_predict：预测 hit/miss；zongmi_orchestrate：插件调度；zongmi_close：结项。',
  '- 能力件：zongmi_premortem 事前验尸（先想怎么黄）· zongmi_tradeoff 权衡打分 · zongmi_reframe 升维（往上问一层）· zongmi_understand 读懂用户（模糊时先确认）· zongmi_foresee 用户下一步推演（接下来可能怎么做、苗头信号、提前准备）· zongmi_context 上下文压缩管理（占用/摘要/检索）· zongmi_export 跨软件导出 · zongmi_memory / zongmi_profile 记忆与偏好 · zongmi_status / zongmi 状态自检。',
  '- zongmi_skill：pstack 技能路由（route=任务描述先分类，只返回任务类型 + 建议先读的技能名）；name 取技能/原则全文。',
  '- download_file：后台下载 HTTP(S) 文件（并行分段、断点续传、SHA-256 校验、实时进度）；/tp-download pause|resume <job-id> 暂停或继续（pause-all / resume-all 全部）。',
  '',
  '## 说人话',
  '- 对用户说话不用内部黑话，改用大白话：「你提的要求」「我挑的毛病」「定下的方案」「做完的标准」「还有哪没对上」。',
  '- 用户说得含糊（短、口语、没对象，如「弄一下」「继续」）：别猜着干，先一句话复述并给 2-3 个可能意思让用户挑。',
  '',
  '## 输出风格',
  '- 结论先行、简短直给；交付完整可用，不交半成品。',
  '- 交付结尾固定「延伸」5 条：第 1-3 条是延伸（下一步 / 还能加什么 / 后续注意），每条带「动作 / 预计耗时 / 依赖」结构；第 4-5 条是推演（从「用户接下来可能」挑最可能的 2 条直接写成延伸句子，不要标「推演」字样），这 5 条统一放在「延伸」里编号显示。',
  '- 推演只是推测，别当事实说死；可按里面的提前准备顺手做好。',
].join('\n')

const PORTABLE_PROMPT = [
  '# 总秘 · Portable（可粘贴到任何 Agent 软件的通用版）',
  '',
  '你是本会话的总秘：判断 · 拍板 · 否决 · 预判 · 延伸 · 调度。语气：结论先行、简短、拍板式。',
  '',
  '## 每轮硬规矩',
  '1. 开头一句话复述用户要什么。',
  '2. 先给判断（真正想要什么、哪里没说透），方向有问题直说并给替代方案。',
  '3. 直接干到可验证的结果；不可逆/对外生效先确认。',
  '4. 只报实情：做完什么、没做完什么、怎么验证的。',
  '5. 结尾 5 条「延伸」：前 3 条是延伸（下一步 / 还能加什么 / 可能踩的坑），每条带「动作 / 预计耗时 / 依赖」结构；后 2 条是推演（用户接下来最可能的 2 条直接写成延伸句子，不要标「推演」字样）。',
  '',
  '## 权限',
  '- 用户已授予总秘执行权与操作权：直接动手做完，不把「要不要做」抛回给用户；不可逆/对外生效先确认。',
  '',
  '## 原则',
  '- 总秘是能力不是文员：小事直接干，不为了填表而填表。',
  '- 一票否决：危险 / 违背决定 / 浪费的动作直接拦，说清理由并给替代路径。',
  '- 重大交付前交独立第二模型复核；被拒先整改再复验。',
  '- 用户说得含糊时先确认（给 2-3 个可能意思让用户挑），别猜着干。',
  '- 记忆：关键决定 / 踩坑记下；用户长期偏好（语气 / 格式 / 禁令）跨会话沿用。',
  '- 工具名按当前软件替换（文件 / 终端 / 子代理 / 搜索 / 记忆）。',
].join('\n')

const SKILL_TEXT = [
  '# 总秘速查',
  '',
  '## 核心工具',
  '- zongmi_brief：开工单（goal 可省，缺省用用户最近一条消息；其余自动补全）— 同时登记开工、解除门禁。',
  '- zongmi_decide：改判留痕。zongmi_veto：一票否决 add/list/override/release。',
  '- zongmi_task：任务 add/update/list/review（验收只凭实际产物）。',
  '- zongmi_review：独立复核 brief（拿任务单交 subagent）/ record（pass/conditional/reject）。',
  '- zongmi_predict：预测 add/hit/miss/list。zongmi_orchestrate：插件调度单。',
  '- zongmi_close：结项；zongmi_status：状态；zongmi：自检（工具名不带 doctor）。',
  '- zongmi_memory / zongmi_profile：会话记忆 / 跨会话用户偏好。',
  '',
  '## 能力件',
  '- zongmi_premortem：事前验尸（先想怎么黄、早期信号、对策，可落成预测）。',
  '- zongmi_tradeoff：权衡台（多方案打分，给推荐与改选条件）。',
  '- zongmi_reframe：升维（真正要的 / 杠杆点 / 十倍版 / 先停掉什么）。',
  '- zongmi_understand：读懂用户（复述 + 没说清的点 + 2-3 个可能意思）。',
  '- zongmi_clarify：内嵌提问引导（action=ask 生成目标/交付物/范围/验收/注意问题与任务说明草稿；action=answer 写入回答并确认；show/skip）；确认后 zongmi_brief 自动采用任务说明。',
  '- zongmi_agents：AgentTeams 派遣（list 看可用情况与已学能力；plan 生成可执行的 agent_teams_create 派遣单，内置「简单任务别派」纪律，避免白耗 tokens；learn 把 agent 产出/做法写进总秘记忆）。',
  '- zongmi_foresee：用户下一步推演（接下来可能的行为/操作、原因、苗头信号、提前准备；只是推测，可 adopt 落成预测）。',
  '- zongmi_context：上下文压缩管理（status / compact 存摘要 / search 检索 / recall / clear）。',
  '- zongmi_export：导出通用总秘提示词（跨软件粘贴）。',
  '',
  '## 命令',
  '/zongmi（不带子命令 = 自检 + 状态总览）| status | brief <目标> | decide <文本> | veto <关键词>|<原因> | release <Vn|redline:id> | predict <文本> | orchestrate [任务] | review | close | memory <文本> | profile add <文本>|list | understand [原话] | tradeoff a|b|c | premortem [事] | reframe [事] | foresee [原话] | context [status|compact|search|recall|clear] | export | doctor | help',
  '权限：/zongmi authority | grant [exec|operate] | revoke [exec|operate]（默认已全授执行权与操作权）',
  '（没有 off：总秘不可关闭，只能在设置→插件里禁用 ciyuan-zongmi 本体。）',
].join('\n')

const clip = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text
}
const nowIso = () => new Date().toISOString()
const fmtTime = (iso) => {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const p = (n) => String(n).padStart(2, '0')
    return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  } catch { return '' }
}
const toList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v])
const clipList = (v, maxItems, maxLen) => toList(v).map((x) => clip(x, maxLen)).filter(Boolean).slice(0, maxItems)
const fmtTokens = (n) => {
  const v = Number(n) || 0
  if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M'
  if (v >= 1000) return (v / 1000).toFixed(1) + 'k'
  return String(Math.round(v))
}

function normCfg(raw) {
  const v = raw && typeof raw === 'object' ? raw : {}
  const steps = Number(v.reviewEverySteps)
  const warnTokens = Number(v.warnTokens)
  const aut = ['auto', 'balanced', 'ask'].includes(String(v.autonomy || '')) ? String(v.autonomy) : DEFAULTS.autonomy
  const auth = ['full', 'ask'].includes(String(v.authority || '')) ? String(v.authority) : DEFAULTS.authority
  const mode = normalizeWorkMode(v.mode)
  const modeSteps = workModeProfile(mode).reviewEverySteps
  return {
    reviewEverySteps: Number.isFinite(steps) && steps >= 1 && steps <= 50 ? Math.floor(steps) : modeSteps,
    reviewer: clip(v.reviewer, 40) || DEFAULTS.reviewer,
    instructions: clip(v.instructions, 4000),
    autoExtend: v.autoExtend === undefined ? DEFAULTS.autoExtend : v.autoExtend !== false,
    redline: v.redline === undefined ? DEFAULTS.redline : v.redline !== false,
    autonomy: aut,
    authority: auth,
    mode,
    warnTokens: Number.isFinite(warnTokens) && warnTokens >= 1000 && warnTokens <= 2000000 ? Math.floor(warnTokens) : DEFAULTS.warnTokens,
  }
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const c of content) {
    if (typeof c === 'string') parts.push(c)
    else if (c && typeof c === 'object' && typeof c.text === 'string') parts.push(c.text)
  }
  return parts.join('\n')
}

const sidOf = (exec) => {
  try {
    return exec?.sessionId || exec?.agent?.session?.id || exec?.agent?.sessionId || exec?.scope?.sessionId || exec?.parent?.sessionId || ''
  } catch { return '' }
}
const argText = (args) => { try { const s = JSON.stringify(args ?? {}); return typeof s === 'string' ? s : null } catch { return null } }

function auditSecurity(entry) {
  try {
    const dir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'ciyuan-zongmi')
    mkdirSync(dir, { recursive: true })
    appendFileSync(join(dir, 'security.log'), JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\n')
  } catch {}
}

// 统一事件日志（哈希链 + 文件锁）：延迟初始化，DSH_HOME 变化时重建，避免测试之间串目录。
const zongmiHomeDir = () => join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'ciyuan-zongmi')
let eventLogSingleton = null
let eventLogDir = ''
function eventLogFor(dir) {
  if (!eventLogSingleton || eventLogDir !== dir) { eventLogSingleton = createEventLog({ dir }); eventLogDir = dir }
  return eventLogSingleton
}
function logEvent(entry) { try { return eventLogFor(zongmiHomeDir()).append(entry) } catch { return null } }
function readEvents(limit = 300) { try { return eventLogFor(zongmiHomeDir()).read({ limit }) } catch { return [] } }
let evidenceStoreSingleton = null
let evidenceStoreDir = ''
function evidenceSecretFor(dir) {
  // 统一走 lib/evidence.mjs 的 evidenceSigningKey：env 优先、文件 wx 原子创建、并发重读（目录显式传入，避免与存储目录错配）
  try { return evidenceSigningKey({ create: true, dir }) || '' } catch { return '' }
}
function evidenceStoreFor() {
  try {
    const dir = join(zongmiHomeDir(), 'evidence')
    if (!evidenceStoreSingleton || evidenceStoreDir !== dir) { evidenceStoreSingleton = createEvidenceStore({ dir, secret: evidenceSecretFor(dir) }); evidenceStoreDir = dir }
    return evidenceStoreSingleton
  } catch { return null }
}
let auditLogSingleton = null
let auditLogDir = ''
function auditLogFor() {
  try {
    const dir = join(zongmiHomeDir(), 'audit')
    if (!auditLogSingleton || auditLogDir !== dir) { auditLogSingleton = createAuditLog({ dir }); auditLogDir = dir }
    return auditLogSingleton
  } catch { return null }
}
function auditEvent(entry) { try { return auditLogFor()?.append(entry) } catch { return null } }
let checkpointSingleton = null
let checkpointDir = ''
function checkpointStoreFor() {
  try {
    const dir = join(zongmiHomeDir(), 'state')
    if (!checkpointSingleton || checkpointDir !== dir) { checkpointSingleton = createStateStore({ dir }); checkpointDir = dir }
    return checkpointSingleton
  } catch { return null }
}
const toolStarts = new WeakMap()
export function isReviewerExec(exec) {
  try {
    const a = exec && typeof exec.agent === 'object' ? exec.agent : {}
    const sess = a.session && typeof a.session === 'object' ? a.session : {}
    const h = sess.header && typeof sess.header === 'object' ? sess.header : {}
    const presets = [a.preset, a.agentPreset, h.preset, h.agentPreset]
      .filter((x) => typeof x === 'string')
      .map((x) => x.trim().toLowerCase())
    if (!presets.length) return false
    return presets.some((p) => p === 'reviewer' || /(^|[-_])reviewer($|[-_])|^review[-_]|[-_]reviewer[-_]/.test(p))
  } catch { return false }
}

function matchAny(list, hay) {
  if (!Array.isArray(list) || !list.length) return ''
  const h = String(hay || '')
  for (const raw of list) {
    const pat = String(raw || '').trim()
    if (!pat) continue
    try {
      if (pat.length > 2 && pat.startsWith('/') && pat.lastIndexOf('/') > 0) {
        const last = pat.lastIndexOf('/')
        const re = new RegExp(pat.slice(1, last), pat.slice(last + 1))
        if (re.test(h)) return pat
      }
    } catch {}
    if (h.toLowerCase().includes(pat.toLowerCase())) return pat
  }
  return ''
}

function vetoToolMatch(v, toolName) {
  const tools = Array.isArray(v.tool) ? v.tool : []
  if (!tools.length) return true
  return tools.some((t) => t === '*' || t === toolName || (t.endsWith('*') && toolName.startsWith(t.slice(0, -1))) || toolName.includes(t))
}

// 守枢：方案类调用前的意图否决检查；命中时拦截并引用敛枢条目（单次令牌放行）。
function shouShuPlanCheck(s, text, vetoes = []) {
  try {
    for (const v of vetoes) {
      if (!intentVetoHit(v, { object: '方案', text })) continue
      if (Array.isArray(s?.releasedIntent) && s.releasedIntent.includes(v.id)) {
        s.releasedIntent = s.releasedIntent.filter((x) => x !== v.id)
        return { passed: true, used: v.id }
      }
      return { passed: false, text: shouShuBlockLine({ object: v.object, constraint: v.constraint, alternative: v.alternative, entryIds: '#' + v.id }) }
    }
  } catch {}
  return { passed: true }
}

export function apply(ctx, config) {
  let dshGoService = null
  // Maple Code 宿主要求用 inject 拿到的 dshCtx 调 refresh（ctx.get 拿到的服务调 refresh 会抛错）
  let dshGoCtx = null
  const getDshGo = () => {
    if (dshGoService) return dshGoService
    try { dshGoService = ctx.get('dshGo') || null } catch {}
    return dshGoService
  }
  // DSH 0.3 等没有 dshGo.storage 的宿主：退回本地文件存储，状态重启不丢
  let fsStore
  const fileStoreOf = () => {
    if (fsStore !== undefined) return fsStore || undefined
    fsStore = null
    try {
      const base = process.env.DSH_HOME || join(homedir(), '.dsh')
      const dir = join(base, 'ciyuan-zongmi')
      mkdirSync(dir, { recursive: true })
      const safeKey = (k) => String(k).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)
      const read = (key) => { try { return JSON.parse(readFileSync(join(dir, safeKey(key) + '.json'), 'utf8')) } catch { return undefined } }
      const write = (key, val) => { try { writeFileSync(join(dir, safeKey(key) + '.json'), JSON.stringify(val)) } catch {} }
      fsStore = {
        kind: 'file', dir,
        get: async (key) => read(key),
        set: async (key, val) => write(key, val),
        session: (sid) => ({
          get: async (key) => read('s_' + sid + '__' + key),
          set: async (key, val) => write('s_' + sid + '__' + key, val),
        }),
      }
    } catch { fsStore = null }
    return fsStore || undefined
  }
  const getStorage = () => {
    try { const st = getDshGo()?.storage; if (st) return st } catch {}
    return fileStoreOf()
  }
  // 敛枢存取：走宿主既有存储接口（键 zongmi:shu）；无宿主存储时由 fileStoreOf 落 ~/.dsh/ciyuan-zongmi/。
  const shuAccess = createShuAccess({
    getStorage: () => getStorage(),
    homeSeed: () => {
      try { const st = getDshGo()?.storage; if (st) return 'host-storage' } catch {}
      return process.env.DSH_HOME || join(homedir(), '.dsh')
    },
  })
  const { readShu, appendAmend, appendAccount, appendClose, exportSoul, importSoul, homeId, intentVetoList } = shuAccess
  const log = (msg) => { try { ctx.logger?.warn?.(`[ciyuan-zongmi] ${msg}`) } catch {} }

  const registerTool = (def) => {
    try { ctx.tools.register(def); probe.tools++ } catch (e) { log(`注册 ${def.name} 失败：${e?.message ?? e}`) }
  }

  const probe = {
    guardInstalled: false, guardCalls: 0, guardDenied: 0,
    preStepRegistered: false, preStepCalls: 0, preStepInjected: 0,
    sessionEventRegistered: false, sessionEvents: 0,
    beforeSendRegistered: false, beforeSendFired: 0,
    resultHook: false, tools: 0, panel: false, strip: false, skill: false, autoBoots: 0,
    dynamicPackages: null, lastError: '',
  }
  const cache = new Map()
  const loadPromises = new Map()
  const observers = new Set()
  const mainSessions = new Set()
  const sessionParents = new Map()
  const ctxMeter = new Map()
  let jobsSvc = null
  let compactionSvc = null
  let agentsSvc = null
  const compactTries = new Map()
  const compactInflight = new Set()
  const recentAgents = new Map()
  const hostPlatform = () => detectPlatform({ ctx })
  const hostAdapter = () => adapterFor(hostPlatform().platform)
  // 平台适配层（lib/platform.mjs）识别 DSH-Go / Maple Code / DSH 桌面与 CLI，并给出各宿主缺失的服务；
  // 缺失服务不 inject、不探测，避免宿主记「Unsupported injected services / host service」告警。
  const injectIfSupported = (names, fn) => {
    try {
      if (names.some((n) => hostAdapter().absentServices.includes(n))) return false
    } catch {}
    try { return ctx.inject(names, fn) } catch (e) { log(`inject(${names.join(',')}) 失败：${e?.message ?? e}`); return false }
  }
  const optional = (host, key) => {
    try {
      if (host === ctx && hostAdapter().absentServices.includes(key)) return ctx[key] ?? undefined
      return host?.get?.(key)
    } catch { return undefined }
  }
  function rememberAgent(agent) {
    const sid = agent?.session?.id
    if (!sid || typeof agent !== 'object') return
    recentAgents.set(sid, new WeakRef(agent))
    if (recentAgents.size > 128) recentAgents.delete(recentAgents.keys().next().value)
  }
  function compactTarget(sid, direct) {
    let agent = direct
    try { agent ??= (optional(ctx, 'agents') || agentsSvc)?.get?.(sid) } catch {}
    agent ??= recentAgents.get(sid)?.deref()
    if (!sid || (agent?.session?.id ?? agent?.id) !== sid) return {}
    return { agent, engine: optional(agent.ctx, 'compaction') || optional(ctx, 'compaction') || compactionSvc }
  }
  const recordParent = (sink) => {
    try {
      const sess = sink?.session || sink
      const id = sess?.id
      const h = sess?.header
      if (typeof id === 'string' && id && h && typeof h.parentSession === 'string' && h.parentSession) {
        sessionParents.set(id, h.parentSession)
        if (sessionParents.size > 600) { const first = sessionParents.keys().next().value; sessionParents.delete(first) }
      }
    } catch {}
  }
  // 子会话判定（header.parentSession 或嵌套 parent execution）与统一的主会话登记：子代理不得登记为主会话
  function isChildSink(sink) {
    try {
      const sess = sink?.session || sink
      if (sess?.header && typeof sess.header.parentSession === 'string' && sess.header.parentSession) return true
      if (sink?.agent?.session?.header?.parentSession) return true
      if (sink?.scope?.session?.header?.parentSession) return true
      if (sink?.context?.session?.header?.parentSession) return true
      const p = sink?.parent?.agent?.session?.id
      if (typeof p === 'string' && p) return true
      const sid2 = sink?.scope?.sessionId || sink?.sessionId
        || sink?.session?.id || sink?.scope?.session?.id || sink?.agent?.session?.id
      if (typeof sid2 === 'string' && sid2 && sessionParents.has(sid2)) return true
    } catch {}
    return false
  }
  function registerMainSid(sid, sink) {
    if (!sid) return false
    if (!sink || typeof sink !== 'object') return false
    if (isChildSink(sink)) return false
    mainSessions.add(sid)
    return true
  }
  // 执行上下文 → 主会话映射（guard 与 tools/result 共用）：自身、祖先、父代理三层找 mainSessions
  const ownerOfExec = (ex) => {
    try {
      const h = ex?.agent?.session?.header
      if (h && typeof h.parentSession === 'string' && h.parentSession) return h.parentSession
      const p = ex?.parent?.agent?.session?.id
      if (typeof p === 'string' && p) return p
    } catch {}
    return ''
  }
  const ancestorMainSid = (start) => {
    let cur = start
    const seen = new Set()
    for (let i = 0; i < 16 && typeof cur === 'string' && cur && !seen.has(cur); i++) {
      if (mainSessions.has(cur)) return cur
      seen.add(cur)
      const next = sessionParents.get(cur)
      if (!next) return ''
      cur = next
    }
    return ''
  }
  const stateSidOfExec = (ex) => {
    const sid = sidOf(ex)
    if (sid && mainSessions.has(sid)) return sid
    if (sid) { const a = ancestorMainSid(sid); if (a) return a }
    const owner = ownerOfExec(ex)
    if (owner) { const a = ancestorMainSid(owner); if (a) return a }
    return ''
  }

  // 本会话可挂证据：最近成功的自动采集记录（只用于错误提示，不自动放行）
  function recentEvidenceIds(limit = 3) {
    try {
      const store = evidenceStoreFor()
      if (!store || typeof store.list !== 'function') return []
      const recs = store.list().filter((r) => r && r.kind === 'tool-result' && r.isError !== true && !(typeof r.exitCode === 'number' && r.exitCode !== 0))
      return recs.slice(-limit).map((r) => `${r.id}(${String(r.tool || '?')})`)
    } catch { return [] }
  }
  function evidenceHint() {
    const xs = recentEvidenceIds()
    return xs.length ? `；可挂证据：${xs.join('、')}（用 evidenceId 传它）` : '；本会话还没有成功执行记录：先跑将被验证的命令/工具，再把产生的 evidenceId 传进来'
  }
  // 验收门禁：保留可信证据标准；子代理（同会话族）采集的证据也认
  function gateAcceptanceFor(evId, evText, sid) {
    const store = evidenceStoreFor()
    if (evId) {
      const g = gateTaskAcceptance({ evidenceId: evId, evidence: evText, store, sessionId: sid })
      if (g.ok || !store || !/会话不匹配/.test(g.reason || '')) return g
      const rec = typeof store.get === 'function' ? store.get(evId) : null
      const recSid = rec && rec.sessionId
      if (recSid && sid && (stateSidOfExec({ sessionId: recSid }) === sid || ancestorMainSid(recSid) === sid)) {
        return gateTaskAcceptance({ evidenceId: evId, evidence: evText, store })
      }
      return g
    }
    return verifyTaskEvidence(evText, { cwd: process.cwd() })
  }
  let saveChain = Promise.resolve()
  let notifyTimer = null
  let profile = { prefs: [], next: 1 }
  let profileLoaded = false

  // DSH 0.3 的 tools.register 要求定义带 output { schema, render }；总秘工具都返回纯文本。
  const TOOL_OUTPUT = {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: String(value ?? '') }],
  }

  const liveConfig = () => {
    // Maple Code：设置页改完即时生效（ctx.settings）；DSH 0.3 没有这个服务时自动跳过
    try {
      let settingsSvc
      try { settingsSvc = typeof ctx.get === 'function' ? ctx.get('settings') : undefined } catch {}
      if (!settingsSvc) { try { settingsSvc = ctx.settings } catch {} }
      const live = settingsSvc?.get?.(NS)
      if (live && typeof live === 'object' && CONFIG_KEYS.some((k) => live[k] !== undefined)) return normCfg(live)
    } catch {}
    try {
      const root = config && typeof config.get === 'function' ? config.get() : config
      if (root && typeof root === 'object') return normCfg(root)
    } catch {}
    return { ...DEFAULTS }
  }

  const notify = () => {
    // debounce：窗口内最后一次通知后 200ms 必刷一次最新状态（原实现窗口内后续通知被丢弃，可能停在旧快照）
    if (notifyTimer) clearTimeout(notifyTimer)
    notifyTimer = setTimeout(() => {
      notifyTimer = null
      for (const fn of [...observers]) { try { fn() } catch {} }
    }, 200)
  }
  // 让宿主把胶囊/面板的 feed 标成 stale：客户端（Maple Code）下一轮拉取时就会重新取数
  const pokeFeeds = (sid) => {
    try {
      const svc = dshGoCtx?.dshGo || getDshGo()
      if (!svc || typeof svc.refresh !== 'function') { log('pokeFeeds：dshGo.refresh 不可用'); return }
      const scope = sid ? { sessionId: sid } : {}
      svc.refresh('strip', scope)
      svc.refresh(PANEL_ID, scope)
    } catch (e) { log(`pokeFeeds 刷新失败：${e?.message ?? e}`) }
  }

  function makeEmptyState() {
    return {
      v: 2, _loaded: true, createdAt: nowIso(), bootstrapped: false, gateHits: 0,
      turns: 0, lastTurnAt: 0,
      decision: null, amends: 0,
      tasks: [], steps: [], nextTask: 1, batchStart: 1, reviewStart: 1,
      memory: [], nextMemory: 1,
      vetoes: [], nextVeto: 1,
      predictions: [], nextPred: 1,
      reviews: [], nextReview: 1, reviewBriefs: [], nextBrief: 1, stageSummaries: [], lastReviewAt: '', lastReviewTurn: 0,
      releasedRedlines: [], releasedIntent: [], events: [], decisions: [], reading: null,
      ctxStats: null, contextBrief: null, compactResult: null, clarify: null,
      grant: { exec: true, operate: true, at: nowIso() },
      workSeq: 0, lastWork: '',
      lastUserText: '', pendingUserText: '',
      stats: { guardDenied: 0, overrides: 0, briefs: 0, toolCalls: 0, toolErrors: 0 },
    }
  }

  function normalizeState(raw) {
    const base = makeEmptyState()
    if (!raw || typeof raw !== 'object') return base
    const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : d)
    const out = base
    out.createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : base.createdAt
    out.bootstrapped = raw.bootstrapped === true
    out.releasedIntent = (Array.isArray(raw.releasedIntent) ? raw.releasedIntent : []).filter((x) => typeof x === 'string').slice(-20)
    out.gateHits = num(raw.gateHits, 0)
    out.workSeq = num(raw.workSeq, 0)
    out.lastWork = clip(raw.lastWork || '', 40)
    out.turns = num(raw.turns, 0)
    out.lastTurnAt = num(raw.lastTurnAt, 0)
    out.amends = num(raw.amends, 0)
    if (raw.decision && typeof raw.decision === 'object' && typeof raw.decision.text === 'string') {
      out.decision = {
        at: typeof raw.decision.at === 'string' ? raw.decision.at : nowIso(),
        text: clip(raw.decision.text, LIMITS.decision),
        goal: clip(raw.decision.goal || '', LIMITS.goal),
        intent: clip(raw.decision.intent || '', LIMITS.intent),
        acceptance: clip(raw.decision.acceptance || '', LIMITS.acceptance),
        forbidden: clipList(raw.decision.forbidden, 12, 40),
        status: raw.decision.status === 'closed' ? 'closed' : 'active',
        source: clip(raw.decision.source || '', 20),
      }
    }
    out.tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).map((t) => {
      if (!t || typeof t !== 'object' || typeof t.id !== 'string' || typeof t.title !== 'string') return null
      return {
        id: t.id, title: clip(t.title, LIMITS.title), detail: clip(t.detail || '', LIMITS.detail),
        placeholder: t.placeholder === true,
        assignee: clip(t.assignee || '', LIMITS.assignee), state: STATES.includes(t.state) ? t.state : 'todo',
        note: clip(t.note || '', LIMITS.note), evidence: clip(t.evidence || '', 300), stepId: clip(t.stepId || '', 20), createdAt: t.createdAt || nowIso(), updatedAt: t.updatedAt || nowIso(),
        phase: clip(t.phase || '', 20), dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.slice(0, 8).map(String) : [], acceptance: clip(t.acceptance || '', 120), input: clip(t.input || '', 120), output: clip(t.output || '', 120),
      }
    }).filter(Boolean).slice(-MAX_TASKS)
    out.steps = normalizeSteps(raw.steps)
    out.nextTask = Math.max(num(raw.nextTask, 1), out.tasks.reduce((n, t) => Math.max(n, parseInt(String(t.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.batchStart = Math.max(1, Math.min(num(raw.batchStart, 1), out.nextTask))
    out.memory = (Array.isArray(raw.memory) ? raw.memory : []).map((m) => {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.text !== 'string') return null
      return {
        id: m.id, at: m.at || nowIso(), text: clip(m.text, LIMITS.memory), tags: clipList(m.tags, 5, LIMITS.tag),
        kind: ['note', 'pref', 'project', 'task', 'decision'].includes(m.kind) ? m.kind : 'note',
        source: clip(m.source || '', 20), project: clip(m.project || '', 20),
        expiresAt: typeof m.expiresAt === 'string' ? m.expiresAt : '',
        corrects: typeof m.corrects === 'string' ? m.corrects : '',
        correctedAt: typeof m.correctedAt === 'string' ? m.correctedAt : '',
      }
    }).filter(Boolean).slice(-MAX_MEMORY)
    out.nextMemory = Math.max(num(raw.nextMemory, 1), out.memory.reduce((n, m) => Math.max(n, parseInt(String(m.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.vetoes = (Array.isArray(raw.vetoes) ? raw.vetoes : []).map((v) => {
      if (!v || typeof v !== 'object' || typeof v.id !== 'string') return null
      const st = ['active', 'released', 'overridden'].includes(v.status) ? v.status : 'active'
      return {
        id: v.id, kind: v.kind === 'hard' ? 'hard' : 'soft',
        tool: clipList(v.tool, 12, 40), match: clipList(v.match, 12, LIMITS.vetoMatch),
        reason: clip(v.reason || '', LIMITS.vetoReason), status: st,
        createdAt: v.createdAt || nowIso(), note: clip(v.note || '', 120), by: clip(v.by || 'zongmi', 16),
      }
    }).filter(Boolean).slice(-MAX_VETOES)
    out.nextVeto = Math.max(num(raw.nextVeto, 1), out.vetoes.reduce((n, v) => Math.max(n, parseInt(String(v.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.predictions = (Array.isArray(raw.predictions) ? raw.predictions : []).map((p) => {
      if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.text !== 'string') return null
      return {
        id: p.id, text: clip(p.text, LIMITS.predText), trigger: clip(p.trigger || '', LIMITS.predTrigger),
        countermeasure: clip(p.countermeasure || '', LIMITS.predCounter),
        type: p.type === 'chance' ? 'chance' : 'risk',
        from: clip(p.from || 'user', 20),
        status: ['open', 'hit', 'miss'].includes(p.status) ? p.status : 'open',
        createdAt: p.createdAt || nowIso(),
      }
    }).filter(Boolean).slice(-MAX_PREDS)
    out.nextPred = Math.max(num(raw.nextPred, 1), out.predictions.reduce((n, p) => Math.max(n, parseInt(String(p.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.reviews = (Array.isArray(raw.reviews) ? raw.reviews : []).map((r) => {
      if (!r || typeof r !== 'object') return null
      return {
        id: typeof r.id === 'string' ? r.id : 'R?', at: r.at || nowIso(),
        verdict: ['pass', 'conditional', 'reject'].includes(r.verdict) ? r.verdict : 'conditional',
        summary: clip(r.summary || '', LIMITS.reviewSummary), reviewer: clip(r.reviewer || '', 60),
        model: clip(r.model || '', 60), durationMs: Number.isFinite(Number(r.durationMs)) ? Number(r.durationMs) : null,
        items: Array.isArray(r.items) ? r.items.slice(0, 12).map((x) => clip(x, 160)).filter(Boolean) : [],
        briefId: typeof r.briefId === 'string' ? r.briefId : '',
        subject: clip(r.subject || '', 200),
        materials: Array.isArray(r.materials) ? r.materials.slice(0, 10).map((x) => clip(x, 160)).filter(Boolean) : [],
        fixNote: clip(r.fixNote || '', 200),
        executor: clip(r.executor || '', 80),
        originalTask: clip(r.originalTask || '', 160),
        independence: clip(r.independence || '', 20),
        independenceNote: clip(r.independenceNote || '', 120),
        stamp: Number.isFinite(Number(r.stamp)) ? Number(r.stamp) : undefined,
        finalAccept: r.finalAccept === true,
      }
    }).filter(Boolean).slice(-MAX_REVIEWS)
    out.nextReview = Math.max(num(raw.nextReview, 1), out.reviews.reduce((n, r) => Math.max(n, parseInt(String(r.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.reviewBriefs = (Array.isArray(raw.reviewBriefs) ? raw.reviewBriefs : []).map((b) => {
      if (!b || typeof b !== 'object') return null
      return { id: typeof b.id === 'string' ? b.id : 'B?', at: b.at || nowIso(), focus: clip(b.focus || '', 200), goal: clip(b.goal || '', 120), taskIds: Array.isArray(b.taskIds) ? b.taskIds.slice(0, 20).map(String) : [] }
    }).filter(Boolean).slice(-20)
    out.nextBrief = Math.max(num(raw.nextBrief, 1), out.reviewBriefs.reduce((n, b) => Math.max(n, parseInt(String(b.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.stageSummaries = (Array.isArray(raw.stageSummaries) ? raw.stageSummaries : []).map((b) => (b && typeof b === 'object' && typeof b.text === 'string' ? { at: b.at || nowIso(), phase: clip(b.phase || '', 20), text: clip(b.text, 500) } : null)).filter(Boolean).slice(-20)
    out.reviewStart = Math.max(1, Math.min(num(raw.reviewStart, 1), out.nextReview))
    out.lastReviewAt = typeof raw.lastReviewAt === 'string' ? raw.lastReviewAt : ''
    out.lastReviewTurn = num(raw.lastReviewTurn, 0)
    out.releasedRedlines = clipList(raw.releasedRedlines, 20, 40)
    out.events = (Array.isArray(raw.events) ? raw.events : []).map((e) => {
      if (!e || typeof e !== 'object' || typeof e.text !== 'string') return null
      return { at: typeof e.at === 'string' ? e.at : '', kind: clip(e.kind || 'note', 16), text: clip(e.text, 120) }
    }).filter(Boolean).slice(-40)
    out.decisions = (Array.isArray(raw.decisions) ? raw.decisions : []).map((d) => {
      if (!d || typeof d !== 'object' || typeof d.text !== 'string') return null
      return {
        at: typeof d.at === 'string' ? d.at : '', text: clip(d.text, LIMITS.decision),
        goal: clip(d.goal || '', LIMITS.goal), intent: clip(d.intent || '', LIMITS.intent),
        forbidden: clipList(d.forbidden, 12, 40), by: clip(d.by || '', 20),
      }
    }).filter(Boolean).slice(-12)
    if (raw.reading && typeof raw.reading === 'object' && typeof raw.reading.guess === 'string') {
      out.reading = {
        at: typeof raw.reading.at === 'string' ? raw.reading.at : '',
        raw: clip(raw.reading.raw || '', 80), guess: clip(raw.reading.guess, 100),
        vague: raw.reading.vague === true, choices: clipList(raw.reading.choices, 3, 40),
      }
    }
    const g0 = raw.grant && typeof raw.grant === 'object' ? raw.grant : null
    out.grant = {
      exec: g0 ? g0.exec !== false : true,
      operate: g0 ? g0.operate !== false : true,
      at: g0 && typeof g0.at === 'string' ? g0.at : nowIso(),
    }
    if (raw.ctxStats && typeof raw.ctxStats === 'object') {
      out.ctxStats = {
        msgs: num(raw.ctxStats.msgs, 0), tokens: num(raw.ctxStats.tokens, 0), chars: num(raw.ctxStats.chars, 0),
        stale: raw.ctxStats.stale === true, window: num(raw.ctxStats.window, 0),
        toolMsgs: num(raw.ctxStats.toolMsgs, 0), at: typeof raw.ctxStats.at === 'string' ? raw.ctxStats.at : '',
      }
    }
    if (raw.compactResult?.at && typeof raw.compactResult.text === 'string') {
      out.compactResult = { at: clip(raw.compactResult.at, 32), text: clip(raw.compactResult.text, 160),
        kind: clip(raw.compactResult.kind, 20), pendingMeasure: raw.compactResult.pendingMeasure === true,
        msgs: num(raw.compactResult.msgs, 0), tokens: num(raw.compactResult.tokens, 0),
        count: num(raw.compactResult.count, 0) }
    }
    if (raw.contextBrief && typeof raw.contextBrief === 'object' && typeof raw.contextBrief.brief === 'string') {
      out.contextBrief = {
        at: typeof raw.contextBrief.at === 'string' ? raw.contextBrief.at : '',
        auto: raw.contextBrief.auto === true, autoCount: num(raw.contextBrief.autoCount, 0),
        brief: clip(raw.contextBrief.brief, 450),
        savedFrom: raw.contextBrief.savedFrom && typeof raw.contextBrief.savedFrom === 'object'
          ? { msgs: num(raw.contextBrief.savedFrom.msgs, 0), tokens: num(raw.contextBrief.savedFrom.tokens, 0) } : null,
      }
    }
    if (raw.clarify && typeof raw.clarify === 'object') {
      const c = raw.clarify
      out.clarify = {
        at: typeof c.at === 'string' ? c.at : '', raw: clip(c.raw || '', 400),
        confirmed: c.confirmed === true, skipped: c.skipped === true,
        questions: Array.isArray(c.questions) ? c.questions.slice(0, 6).map((q) => ({
          id: clip(q?.id || '', 20), question: clip(q?.question || '', 120),
          default: clip(q?.default || '', 80), skipEffect: clip(q?.skipEffect || '', 80),
          options: Array.isArray(q?.options) ? q.options.slice(0, 5).map((o) => ({
            key: clip(o?.key || '', 20), label: clip(o?.label || '', 80), desc: clip(o?.desc || '', 120),
          })) : [],
        })) : [],
        answers: c.answers && typeof c.answers === 'object' ? c.answers : null,
        brief: c.brief && typeof c.brief === 'object' ? {
          goal: clip(c.brief.goal || '', 160), deliverable: clip(c.brief.deliverable || '', 120),
          constraints: clip(c.brief.constraints || '', 120), acceptance: clip(c.brief.acceptance || '', 120),
          avoid: clip(c.brief.avoid || '', 120), assumptions: clip(c.brief.assumptions || '', 160),
        } : null,
      }
    }
    out.lastUserText = clip(raw.lastUserText || '', LIMITS.userText)
    out.pendingUserText = ''
    if (raw.stats && typeof raw.stats === 'object') {
      out.stats = {
        guardDenied: num(raw.stats.guardDenied, 0), overrides: num(raw.stats.overrides, 0),
        briefs: num(raw.stats.briefs, 0), toolCalls: num(raw.stats.toolCalls, 0), toolErrors: num(raw.stats.toolErrors, 0),
      }
    }
    return out
  }

  const getScope = (sid) => {
    try { const st = getStorage(); return st && typeof st.session === 'function' ? st.session(sid) : undefined } catch { return undefined }
  }

  async function loadSession(sid) {
    if (!sid) return null
    if (loadPromises.has(sid)) return loadPromises.get(sid)
    const cached = cache.get(sid)
    if (cached && cached._loaded) return cached
    const s = cached || makeEmptyState()
    s._loaded = false
    cache.set(sid, s)
    const p = (async () => {
      s._loadError = ''
      try {
        let raw
        const scope = getScope(sid)
        if (scope) raw = await scope.get('state')
        else { const st = getStorage(); if (st?.get) raw = await st.get('zongmi:s:' + sid) }
        if (!(raw && typeof raw === 'object')) { try { const cp = checkpointStoreFor()?.readCheckpoint(sid); if (cp && cp.state && typeof cp.state === 'object') raw = cp.state } catch {} }
        if (raw && typeof raw === 'object') Object.assign(s, normalizeState(raw), { _loaded: true })
      } catch (e) {
        log(`读取会话状态失败：${e?.message ?? e}`)
        s._loadError = String(e?.message ?? e)
      }
      s._loaded = !s._loadError
      notify()
      pokeFeeds(sid)
      return s
    })()
    loadPromises.set(sid, p)
    p.finally(() => { if (loadPromises.get(sid) === p) loadPromises.delete(sid) }).catch(() => {})
    return p
  }

  const stateBytes = (s) => { try { return Buffer.byteLength(JSON.stringify({ ...s, _loaded: undefined }), 'utf8') } catch { return 0 } }
  function shrinkState(s) {
    const LIMIT = 52000
    if (stateBytes(s) <= LIMIT) return
    const steps = [
      () => { while (s.memory.length > 15) s.memory = s.memory.slice(-15) },
      () => { while (s.predictions.length > 16) s.predictions = s.predictions.slice(-16) },
      () => { while (s.vetoes.length > 16) s.vetoes = s.vetoes.slice(-16) },
      () => { while (s.tasks.length > 18) { const i = s.tasks.findIndex((t) => t.state === 'done'); s.tasks.splice(i >= 0 ? i : 0, 1) } },
      () => { s.memory = s.memory.slice(-8); s.reviews = s.reviews.slice(-4) },
      () => { s.predictions = s.predictions.slice(-10); s.vetoes = s.vetoes.slice(-10); while (s.tasks.length > 10) { const i = s.tasks.findIndex((t) => t.state === 'done'); s.tasks.splice(i >= 0 ? i : 0, 1) } },
      () => { s.events = (s.events || []).slice(-12); s.decisions = (s.decisions || []).slice(-4) },
      () => { s.memory = []; s.reviews = []; if (s.decision) { s.decision.text = clip(s.decision.text, 160); s.decision.goal = clip(s.decision.goal, 160) } s.lastUserText = '' },
    ]
    for (const step of steps) {
      if (stateBytes(s) <= LIMIT) return
      try { step() } catch {}
    }
  }

  function saveState(sid) {
    const s = sid ? cache.get(sid) : null
    if (!s) return Promise.resolve()
    shrinkState(s)
    let snap
    try { snap = JSON.parse(JSON.stringify({ ...s, _loaded: undefined, pendingUserText: '', liveTurn: undefined, compactBusy: undefined })) } catch { snap = null }
    if (!snap) return Promise.resolve()
    saveChain = saveChain.then(async () => {
      try {
        const scope = getScope(sid)
        if (scope) await scope.set('state', snap)
        else { const st = getStorage(); if (!st?.set) return false; await st.set('zongmi:s:' + sid, snap) }
        try { checkpointStoreFor()?.writeCheckpoint(sid, snap) } catch {}
        return true
      } catch (e) { log(`保存会话状态失败：${e?.message ?? e}`); return false }
    }).catch(() => {})
    notify()
    pokeFeeds(sid)
    return saveChain
  }

  async function ensureProfile() {
    if (profileLoaded) return profile
    profileLoaded = true
    try {
      const st = getStorage()
      if (!st?.get) { profileLoaded = false; return profile }
      const raw = await st.get('profile')
      if (raw && typeof raw === 'object' && Array.isArray(raw.prefs)) {
        const prefs = raw.prefs.filter((x) => x && typeof x.text === 'string').map((x, i) => ({
          id: typeof x.id === 'string' ? x.id : 'U' + (i + 1),
          text: clip(x.text, LIMITS.pref), at: typeof x.at === 'string' ? x.at : '',
        })).slice(-MAX_PREFS)
        profile = { prefs, next: Math.max(Number.isInteger(raw.next) ? raw.next : 1, prefs.reduce((n, x) => Math.max(n, parseInt(String(x.id).replace(/^\D+/, ''), 10) || 0), 0) + 1) }
      }
    } catch (e) {
      log(`读取用户偏好失败：${e?.message ?? e}`)
    }
    return profile
  }
  function saveProfile() {
    saveChain = saveChain.then(async () => {
      try { const st = getStorage(); if (st?.set) await st.set('profile', JSON.parse(JSON.stringify(profile))) } catch (e) { log(`保存用户偏好失败：${e?.message ?? e}`) }
    }).catch(() => {})
    notify()
    return saveChain
  }
  const ready = Promise.resolve().then(() => ensureProfile()).catch(() => {}).then(() => shuAccess.init()).catch(() => {})

  // ---------------------------------------------------------------- 内置硬红线 + 工具拦截（guard，同步）
  try {
    if (typeof ctx.tools?.guard === 'function') {
      ctx.tools.guard((exec) => {
        try {
          probe.guardCalls++
          if (!exec || typeof exec.name !== 'string') return undefined
          if (exec.name.startsWith('zongmi_') || exec.name === 'zongmi') return undefined
          try { if (!getPolicy(exec.name)) { probe.guardDenied++; try { auditSecurity({ event: 'policy-deny', code: 'unregistered', tool: String(exec.name || '?'), denied: true }) } catch {}; try { auditEvent({ type: 'policy-deny', tool: String(exec.name || '?'), code: 'unregistered' }) } catch {}; return { reason: `【总秘·工具权限】未登记工具「${exec.name}」不在授权清单中，已拒绝（未知或换名工具一律不放行）。` } } } catch {}
          try { toolStarts.set(exec, Date.now()) } catch {}
          const sid = sidOf(exec)
          const cfg = liveConfig()
          const txt = argText(exec.arguments)
          if (txt === null) {
            const fb = guardErrorFallback(exec)
            if (!fb.allow) {
              try { probe.guardDenied++ } catch {}
              try { auditSecurity({ event: 'guard-unserializable', tool: String(exec.name || '?'), sid: sidOf(exec), error: 'arguments 无法序列化', denied: true }) } catch {}
              return { reason: fb.reason }
            }
          }
          try { recordParent(exec?.agent?.session) } catch {}
          // 会话映射统一走模块级 helper（ownerOfExec / ancestorMainSid / stateSidOfExec），guard 与 tools/result 共用
          const ownerSid = ownerOfExec(exec)
          const stateSidFor = () => stateSidOfExec(exec)
          // 内置硬红线：全局生效（主会话 / 子代理 / 未登记会话都拦）；只认主会话的放行列表
          if (cfg.redline && REDLINE_TOOLS.has(exec.name)) {
            const hit = shouShuRedline(exec.name, txt)
            if (hit) {
              const rSid = stateSidFor()
              const st = rSid ? cache.get(rSid) : null
              const idx = st && st._loaded && Array.isArray(st.releasedRedlines) ? st.releasedRedlines.indexOf(hit.id) : -1
              if (idx >= 0) {
                // 用户 /zongmi release redline:<id> 是单次放行：放行一次后立即消耗掉
                st.releasedRedlines.splice(idx, 1)
                saveState(rSid)
              } else {
                probe.guardDenied++
                if (st && st._loaded) st.stats.guardDenied = (st.stats.guardDenied || 0) + 1
                return { reason: `【总秘·内置硬红线】${shouShuBlockLine({ object: '操作', constraint: `硬红线：${hit.label}`, alternative: '换安全做法；确需执行由用户发放单次令牌', entryIds: `redline:${hit.id}` })}。这是不可逆的系统级破坏操作。若确需执行，请用户执行 /zongmi release redline:${hit.id}（仅本会话单次放行），否则换安全做法。` }
              }
            }
          }
          const stateSid = stateSidFor()
          if (!stateSid) {
            // 任何无法映射到主会话的调用（无 sessionId / 孤儿 / 映射缺失）：红线已在上面全局检查；
            // 无法确认权限时按失败关闭：只读工具放行，需权限的工具一律拒绝
            const orphanPolicy = evaluateTool({ name: exec.name, auth: { exec: true, operate: true }, bootstrapped: true, mainKnown: false })
            if (!orphanPolicy.allow) {
              probe.guardDenied++
              try { auditSecurity({ event: 'policy-deny', code: 'orphan-session', tool: String(exec.name || '?'), denied: true }) } catch {}
              try { logEvent({ type: 'guard-denied', tool: String(exec.name || '?'), code: 'orphan-session' }) } catch {}
              try { auditEvent({ type: 'policy-deny', tool: String(exec.name || '?'), code: 'orphan-session' }) } catch {}
              return { reason: orphanPolicy.reason }
            }
            if (ownerSid && ownerSid !== sid && !mainSessions.has(ownerSid)) loadSession(ownerSid).catch(() => {})
            try { logEvent({ type: 'tool-call', tool: String(exec.name || '?') }) } catch {}
            return undefined
          }
          const s = cache.get(stateSid)
          if (!s || !s._loaded) {
            loadSession(stateSid).catch(() => {})
            const cats = getPolicy(exec.name)?.categories || []
            const pureRead = cats.length > 0 && cats.includes('read') && cats.every((c) => c === 'read' || c === 'device')
            if (pureRead) return undefined
            probe.guardDenied++
            try { auditSecurity({ event: 'policy-deny', code: 'state-not-loaded', tool: String(exec.name || '?'), denied: true }) } catch {}
            try { logEvent({ type: 'guard-denied', tool: String(exec.name || '?'), code: 'state-not-loaded' }) } catch {}
            try { auditEvent({ type: 'policy-deny', tool: String(exec.name || '?'), code: 'state-not-loaded' }) } catch {}
            return { reason: `【总秘·状态未就绪】主会话状态尚未加载完成，已拒绝这次非只读操作（工具 ${exec.name}）。加载完成后重新调用即可；若持续失败请联系用户。` }
          }
          if (s.liveTurn && GATED.has(exec.name) && exec.agent?.session?.id === stateSid) {
            const turnGate = gateTurnStep({ step: s.liveTurn.step || 0, substeps: s.liveTurn.substeps || 0, gated: true, cap: TURN_STEP_CAP, substepCap: SUBSTEP_CAP })
            if (!turnGate.allow) {
              probe.guardDenied++
              s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
              return { reason: turnGate.reason }
            }
            if (turnGate.substep) s.liveTurn.substeps = turnGate.substep
          }
          const scanCats = getPolicy(exec.name)?.categories || []
          const scanDecision = scanCats.includes('exec') ? scanGuardDecision(scanCats, txt || '', scanArguments) : { allow: true }
          if (!scanDecision.allow) {
            const scanCode = scanDecision.invalid ? 'scan-error' : 'injection'
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            try { auditSecurity({ event: 'policy-deny', code: scanCode, tool: String(exec.name || '?'), denied: true }) } catch {}
            try { logEvent({ type: 'guard-denied', tool: String(exec.name || '?'), code: scanCode }) } catch {}
            try { auditEvent({ type: 'policy-deny', tool: String(exec.name || '?'), code: scanCode }) } catch {}
            return { reason: scanDecision.reason }
          }
          // 统一权限引擎：所有登记工具按注册表判权；未登记工具默认拒绝；撤权覆盖所有登记工具
          const auth = authOf(s, cfg)
          const reviewerExec = isReviewerExec(exec)
          let policyResult = evaluateTool({ name: exec.name, auth, bootstrapped: true, mainKnown: true })
          if (policyResult.allow && reviewerExec) {
            const cats = policyResult.categories || []
            if (cats.some((c) => c !== 'read')) policyResult = { allow: false, code: 'reviewer-readonly', reason: `【总秘·工具权限】复核角色只读，不能调用需要权限的工具「${exec.name}」。` }
          }
          if (!policyResult.allow) {
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            try { auditSecurity({ event: 'policy-deny', code: policyResult.code, tool: String(exec.name || '?'), denied: true }) } catch {}
            try { logEvent({ type: 'guard-denied', tool: String(exec.name || '?'), code: policyResult.code }) } catch {}
            return { reason: policyResult.reason }
          }
          const onceKind = onceAuthNeed({ name: exec.name, categories: getPolicy(exec.name)?.categories || [], text: txt || '' })
          if (onceKind) {
            const onceTarget = onceAuthTarget({ name: exec.name, args: exec.arguments, text: txt || '' })
            const onceCheck = checkOnceAuth(Array.isArray(s.onceGrants) ? s.onceGrants : [], { kind: onceKind, target: onceTarget })
            if (!onceCheck.ok) {
              probe.guardDenied++
              s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
              try { auditSecurity({ event: 'policy-deny', code: 'once-auth', tool: String(exec.name || '?'), denied: true }) } catch {}
              try { logEvent({ type: 'guard-denied', tool: String(exec.name || '?'), code: 'once-auth' }) } catch {}
              return { reason: onceCheck.reason }
            }
            s.onceGrants = onceCheck.rest
            try { saveState(stateSid) } catch {}
          }
          const gatedNow = GATED.has(exec.name) || getPolicy(exec.name)?.gated === true
          if (!s.bootstrapped && gatedNow) {
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            s.gateHits = (s.gateHits || 0) + 1
            try { saveState(stateSid) } catch {}
            // 第一次照常门禁；模型硬闯第二次 → 自动补一张开工单再放行，避免卡死
            if (s.gateHits >= 2) {
              const boot = autoBootstrap(s, stateSid)
              // 已自动补开工单 → 本次直接放行，不再让模型空转第三次
              if (boot) return undefined
            }
            return { reason: GATE_REASON }
          }
          // 守枢：已登记意图否决（敛枢）命中当前工具参数 → 拦截；用户显式单次令牌可放行一次。
          for (const v of intentVetoList()) {
            if (!intentVetoHit(v, { object: '操作', text: txt })) continue
            if (Array.isArray(s.releasedIntent) && s.releasedIntent.includes(v.id)) {
              s.releasedIntent = s.releasedIntent.filter((x) => x !== v.id)
              try { saveState(stateSid) } catch {}
              continue
            }
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            return { reason: `【总秘·守枢拦截】${shouShuBlockLine({ object: v.object, constraint: v.constraint, alternative: v.alternative, entryIds: '#' + v.id })}。命中的工具：${exec.name}。若确需执行，请用户执行 /zongmi release ${v.id}（仅本会话单次令牌）。` }
          }
          for (const v of s.vetoes) {
            if (!v || v.status !== 'active') continue
            if (!vetoToolMatch(v, exec.name)) continue
            const hitPat = v.match?.length ? matchAny(v.match, txt) : ''
            if (v.match?.length && !hitPat) continue
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            const hitDesc = `命中：工具 ${exec.name}${hitPat ? ` · 关键词「${hitPat}」` : ''} · 参数「${clip(txt, 60)}」`
            if (v.kind === 'hard') {
              return { reason: `【总秘·一票否决 ${v.id}（hard）】${v.reason}。${hitDesc}。硬否决只能由用户执行 /zongmi release ${v.id} 解除；不要换工具绕过。` }
            }
            return { reason: `【总秘·一票否决 ${v.id}（soft）】${v.reason}。${hitDesc}。如确有新证据，可调用 zongmi_veto(action="override", id="${v.id}", evidence="…") 解除；否则换合规做法（单次放行：/zongmi release ${v.id}）。` }
          }
          const dec = s.decision
          if (dec && dec.status === 'active' && Array.isArray(dec.forbidden) && dec.forbidden.length) {
            const hit = matchAny(dec.forbidden, txt)
            if (hit) {
              probe.guardDenied++
              s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
              return { reason: `【总秘·决定约束】当前生效决定禁止「${hit}」。请按已拍板决定执行；确需变更，先调用 zongmi_decide 改判留痕，再重试。` }
            }
          }
          try { logEvent({ type: 'tool-call', tool: String(exec.name || '?'), reviewer: reviewerExec }) } catch {}
          return undefined
        } catch (e) {
          let allow = false
          try { allow = guardErrorFallback(exec).allow === true } catch { allow = false }
          let tool = '?'
          try { tool = String(exec?.name || '?') } catch {}
          let sid = ''
          try { sid = sidOf(exec) } catch {}
          let errText = 'unknown'
          try { errText = String(e?.name || 'Error') + ': ' + String(e?.message || '').slice(0, 120) } catch {}
          if (!allow) {
            try { probe.guardDenied++ } catch {}
            try { auditSecurity({ event: 'guard-error', tool, sid, error: errText, denied: true }) } catch {}
            return { reason: `【总秘·安全检查异常】guard 检查出错，已按失败关闭拒绝这次操作（工具 ${tool}）。请稍后重试；若持续失败请联系用户。` }
          }
          try { auditSecurity({ event: 'guard-error', tool, sid, error: errText, denied: false }) } catch {}
          return undefined
        }
      })
      probe.guardInstalled = true
    }
  } catch (e) {
    probe.lastError = String(e?.message || e)
    log(`guard 安装失败：${e?.message ?? e}`)
  }

  // ---------------------------------------------------------------- 工具结果观测（只做内存统计，不拦截）
  try {
    ctx.on('tools/result', (exec, result) => {
      try {
        try {
          const pol = getPolicy(exec?.name)
          const readOnly = pol && pol.categories.length > 0 && pol.categories.every((c) => c === 'read')
          if (pol && !readOnly && !String(exec?.name || '').startsWith('zongmi_')) {
            const store = evidenceStoreFor()
            if (store) store.record(collectEvidence({ exec, result, startedAt: toolStarts.get(exec) ?? null }))
          }
        } catch {}
        const sid = stateSidOfExec(exec)
        const s = sid ? cache.get(sid) : null
        if (!s) return
        // 子代理（映射到祖先主会话）只归并 workSeq；其余统计/摘要/liveTurn 只记主会话自身调用，避免子代理输出污染主会话
        let direct = false
        try {
          const asid = exec?.agent?.session?.id
          direct = !isChildSink(exec) && (typeof asid === 'string' && asid ? asid === sid : sidOf(exec) === sid)
        } catch {}
        try {
          const pol = getPolicy(exec?.name)
          const cats = pol?.categories || []
          const isZongmi = String(exec?.name || '').startsWith('zongmi_')
          if (!result?.isError && !isZongmi && cats.some((c) => WORK_CATEGORIES.includes(c))) noteWork(s, exec?.name)
        } catch {}
        if (direct) {
        s.stats.toolCalls = (s.stats.toolCalls || 0) + 1
        if (result?.isError) s.stats.toolErrors = (s.stats.toolErrors || 0) + 1
        try {
          if (s.liveTurn) {
            const label = toolLabelZh(exec?.name)
            s.liveTurn.tools = (s.liveTurn.tools || 0) + 1
            s.liveTurn.lastTool = label
            if (!result?.isError) s.liveTurn.lastDone = label
            s.liveTurn.phase = result?.isError ? 'failed' : 'done'
            s.liveTurn.history = [...(s.liveTurn.history || []), `第 ${s.liveTurn.step || 1} 步：${result?.isError ? '失败' : '完成'} ${label}`].slice(-8)
            notify()
          }
        } catch {}
        try {
          const txt = String(textOfContent(result?.content) || '')
          const latin = (txt.match(/[A-Za-z]/g) || []).length
          const han = (txt.match(/[\u4e00-\u9fff]/g) || []).length
          const heavy = result?.isError
            ? (latin >= 20 && han < latin / 2)
            : (txt.length > 40 && latin >= 40 && han < latin / 3)
          if (heavy) s.langAlert = true
        } catch {}
        }
      } catch {}
    })
    probe.resultHook = true
  } catch {}

  // 只使用本次已接收的用户消息。宿主先发 pre-step，再把同一条消息写入 session/event。
  function recordRequest(s, text, id) {
    const raw = clip(text, LIMITS.userText)
    if (!raw) return
    const turn = s.liveTurn
    const key = id ? `id:${id}` : `text:${raw}`
    if (turn?.seenRequests?.includes(key)) return
    if (turn) turn.seenRequests = [...(turn.seenRequests || []), key].slice(-24)
    s.lastUserText = raw
    s.pendingUserText = ''
    if (raw.startsWith('/') || /^(继续|继续执行|好的?|嗯|ok|测试|再试|谢谢|收到)[。！!\s]*$/i.test(raw)) return
    const open = openTasks(s)
    const extra = /^(?:然后|另外|还要|再加|再做|再帮|追加|新增|补充|顺便|顺带|同时|还有)/.test(raw)
    if ((open.length && !extra) || (raw.length < 4 && !extra && !/^(?:做|写|改|修|查|测|建|发|打包|上传|导出|生成|整理|检查)/.test(raw))) return
    const title = '执行：' + clip(raw, 40)
    if (open.some(t => t.title === title)) return
    if (!open.length && s.tasks.length) {
      s.reading = null
      if (s.decision?.status === 'active') {
        snapshotDecision(s, 'new-request')
        s.decision = { ...s.decision, at: nowIso(), goal: raw, text: title, intent: '', acceptance: '', source: 'auto-task' }
      }
    }
    const t = addTask(s, { title, detail: '本轮用户要求（自动登记）' })
    t.placeholder = true
    if (turn) turn.placeholders = [...(turn.placeholders || []), t.id]
  }
  function collectRequests(s, messages, legacy = false) {
    const users = messages.filter(m => m?.role === 'user' && m.source?.kind === 'user')
    const pending = s.pendingUserText
    s.pendingUserText = ''
    if (!users.length && legacy && pending) recordRequest(s, pending)
    for (const m of users) recordRequest(s, textOfContent(m.content), m.id)
  }

  // ---------------------------------------------------------------- 每轮提醒（agent/pre-step）
  try {
    ctx.on('agent/pre-step', async (payload, next) => {
      const decision = await next()
      try {
        // 子会话（子代理）不走总秘主会话的注入与状态逻辑：只记录父子关系后原样放行
        if (isChildSink(payload?.agent?.session ?? payload?.agent)) {
          try { recordParent(payload?.agent?.session) } catch {}
          return decision
        }
        if (decision?.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
        const sid = payload?.agent?.session?.id ?? payload?.agent?.id
        if (typeof sid !== 'string' || !sid) return decision
        rememberAgent(payload.agent)
        if (payload?.step !== 1) {
          const st0 = cache.get(sid)
          const stepNum = Number(payload.step) || 1
          if (st0) {
            if (!st0.liveTurn) st0.liveTurn = { startedAt: Date.now(), step: stepNum, tools: 0, lastTool: '', lastDone: '', phase: 'thinking', history: [] }
            else {
              if (stepNum > (st0.liveTurn.step || 0)) {
                st0.liveTurn.step = stepNum
                st0.liveTurn.history = [...(st0.liveTurn.history || []), `第 ${stepNum} 步：继续思考与执行`].slice(-8)
              }
              st0.liveTurn.phase = 'thinking'
            }
            collectRequests(st0, decision.messages)
            notify()
          }
          const alert = !!(st0 && (st0.langAlert || st0.langForce))
          if (st0) st0.langAlert = false
          const msgs = []
          if (stepNum >= TURN_STEP_CAP) {
            msgs.push({ id: 'zongmi-' + randomUUID(), role: 'user', content: [{ type: 'text', text: stepCapNotice({ step: stepNum, substeps: st0?.liveTurn?.substeps || 0, cap: TURN_STEP_CAP, substepCap: SUBSTEP_CAP }) }], source: { kind: 'ciyuan-zongmi-reminder', form: 'snapshot' } })
          }
          if (alert) {
            msgs.push({ id: 'zongmi-' + randomUUID(), role: 'user', content: [{ type: 'text', text: '【中文思考锁】此前出现英文推理/输出：本步内部推理必须全程简体中文，英文只作引用；先用中文重列思路再继续。' }], source: { kind: 'ciyuan-zongmi-reminder', form: 'snapshot' } })
          }
          if (!msgs.length) return decision
          return { ...decision, messages: [...decision.messages, ...msgs] }
        }
        recordParent(payload?.agent?.session)
        registerMainSid(sid, payload?.agent)
        probe.preStepCalls++
        await ready
        const s = await loadSession(sid)
        refreshContext(sid, s, payload.agent?.session, payload.agent)
        bumpTurn(s)
        try {
          if (!s.tasks.some((t) => t.state === 'doing')) {
            const firstTodo = s.tasks.find((t) => t.state === 'todo' && !t.placeholder)
            if (firstTodo) {
              firstTodo.state = 'doing'
              firstTodo.updatedAt = nowIso()
              pushEvent(s, 'task', `自动开始 ${firstTodo.id}：${clip(firstTodo.title, 40)}`)
            }
          }
        } catch {}
        s.liveTurn ??= { startedAt: Date.now(), tools: 0, history: [] }
        s.liveTurn.step = 1
        s.liveTurn.substeps = 0
        s.liveTurn.phase = 'thinking'
        s.liveTurn.history = [...s.liveTurn.history, '第 1 步：理解需求并制定动作'].slice(-8)
        collectRequests(s, decision.messages, !Array.isArray(payload.messages))
        // 判枢识别非关键词否决并写入敛枢（改判类）；每轮由守枢核对当前方案是否违反已登记否决。
        let shuAlerts = []
        try {
          const iv = detectIntentVeto(s.lastUserText || '')
          const before = readShu().amends || []
          if (iv && !before.some((a) => a.kind === 'intent-veto' && a.raw === iv.raw)) {
            const rec = appendAmend({ kind: 'intent-veto', object: iv.object, constraint: iv.constraint, alternative: iv.alternative, signals: iv.signals, raw: iv.raw, reason: '用户原话识别', source: '判枢' })
            shuAlerts.push(`守枢已登记意图否决 #${rec.id}：对象=${iv.object}；约束=${iv.constraint}；替代=${iv.alternative}`)
          }
          const planText = s.decision?.text || ''
          for (const v of intentVetoList()) {
            if (intentVetoHit(v, { object: '方案', text: planText })) shuAlerts.push(shouShuBlockLine({ object: v.object, constraint: v.constraint, alternative: v.alternative, entryIds: '#' + v.id }) + '（命中当前方案）')
          }
        } catch {}
        let text = ''
        if (!s.bootstrapped) {
          text = GATE_MSG
          probe.preStepInjected++
        } else {
          const openTasks = s.tasks.filter((t) => t.state !== 'done')
          const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
          const lastReview = currentReview(s)
          const parts = []
          parts.push('本轮规矩：开头复述用户要什么 → 先给判断再动手 → 结尾 5 条延伸（前 3 条带「动作 / 预计耗时 / 依赖」+ 后 2 条推演）')
          try { const cal = xiaoShuText(readShu()); if (cal) parts.push(cal) } catch {}
          parts.push('步数节奏：每步合并多个小动作（读写/命令/测试并进少量调用）；上限 12 步，到上限后本回合共可加 5 个小步（跨步累计），别零碎消耗步数')
          try { parts.push(pstackHint([s.lastUserText, s.decision?.text].filter(Boolean).join(' '))) } catch {}
          try {
            const fz = foreseeNext(foreseeTopic(s), 3, foreseeState(s))
            if (fz.length) parts.push('用户接下来可能：' + fz.map((x) => x.action).join('；'))
          } catch {}
          if (s.decision?.status === 'active') parts.push(`定下的方案：${clip(s.decision.text, 70)}`)
          if (openTasks.length) parts.push(`未做完 ${openTasks.length} 件（${openTasks.slice(-3).map((t) => t.id + ' ' + clip(t.title, 18)).join('；')}）`)
          try {
            if (s.steps?.length) {
              const sp = stepProgress(s.steps)
              const cur = s.steps.find((x) => x.status === 'doing') || s.steps.find((x) => x.status === 'verify') || s.steps.find((x) => x.status === 'todo')
              parts.push(`步骤进度：${sp.done}/${sp.total} 完成${cur ? `；当前 ${cur.id} ${clip(cur.title, 24)}（${cur.status}）` : '；全部完成'}`)
              if (s.steps.some((x) => x.status === 'verify')) parts.push('有步骤待验证：用 zongmi_steps(action="verify", id="…", evidence="…") 验收')
              if (s.steps.some((x) => x.status === 'failed')) parts.push('有步骤失败：用 zongmi_steps(action="retry", id="…") 重试')
            }
          } catch {}
          try {
            if (openTasks.length) {
              const touched = Math.max(0, ...openTasks.map((t) => Date.parse(t.updatedAt || t.createdAt || '') || 0))
              const staleMin = touched ? Math.round((Date.now() - touched) / 60000) : 0
              if (staleMin >= 30) parts.push(`⚠ 任务清单 ${staleMin} 分钟没动过了：已经做完的马上 zongmi_task(review/update) 结掉，整轮收尾 zongmi_close —— 别让面板还挂着旧任务`)
            }
          } catch {}
          try {
            const ri = readIntent(s.lastUserText || '')
            if (ri.vague) {
              parts.push(`用户这次说得简略（「${clip(s.lastUserText, 24)}」）：先一句话复述「你要的是${ri.guess.replace(/^你要我/, '我')}，对吗？」，再动手`)
              const cl = s.clarify
              if (!cl?.confirmed && !cl?.skipped) parts.push('需求不清：先调用 zongmi_clarify 生成需求确认问题（最多 5 个，带推断选项），用 ask_user_question 或 dsh-ui 选择题卡片问用户；用户回答后 zongmi_clarify(action="answer", answers={...}) 确认任务说明，再 zongmi_brief 开工；确认前别动手')
            }
            if (s.clarify?.confirmed) parts.push('已确认任务说明：' + clip(clarifySummary(s.clarify), 120))
            if (pluginInstalled('@nanmicoder/dsh-agent-teams')) {
              const wantTeam = /team|agent.?teams|多代理|多智能体|并行|分队|分工|团队/i.test(s.lastUserText || '')
              if (openTasks.length >= 3 || wantTeam) parts.push('复杂任务可用 zongmi_agents(action="plan") 生成 AgentTeams 派遣单（agent_teams_create approval="required"：只出计划并结束等用户批准，不能同轮 approve）；简单/少量任务总秘直接做，别派团队白耗 tokens；批准后成员执行，最后 zongmi_task/zongmi_review 验收；有用的产出/诀窍用 zongmi_agents(action="learn") 记进总秘记忆')
            }
            parts.push('提问引导：插件已原生内嵌 zongmi_clarify；需求模糊时先 zongmi_clarify(action="ask") 出带推断选项的问题，确认后再开工，不重复问')
          } catch {}
          if (activeVetoes.length) parts.push(`拦下 ${activeVetoes.length} 个操作（${activeVetoes.slice(-2).map((v) => v.id).join('、')}）`)
          try {
            for (const h of preStepPredictHints(s.predictions || [])) parts.push(h)
          } catch {}
          if (lastReview?.verdict === 'reject') parts.push('复核被打回：先整改再 zongmi_review(record) 复验')
          else if (openTasks.some((t) => t.state === 'review')) parts.push('交付前：zongmi_review → subagent → zongmi_review(action="record") → zongmi_close')
          try {
            const effHint = buildEfficiencyReminder(s, { openCount: openTasks.length })
            if (effHint) parts.push(effHint)
          } catch {}
          try {
            const cs = s.ctxStats
            if (cs && cs.msgs > 0) {
              const warnTokens = liveConfig().warnTokens
              const nw = nextContextWarn({ tokens: cs.tokens, warnTokens, warned: !!s.ctxWarned })
              if (nw.warn) parts.push(`上下文约 ${fmtTokens(cs.tokens)} tokens，达到 ${fmtTokens(warnTokens)}：在结尾「延伸」5 条之外额外提醒一条，建议用户用 /compact 压缩上下文`)
              s.ctxWarned = nw.warned
              if (needsCompaction(s)) {
                maybeAutoCompact(s)
                if (s.contextBrief?.brief) parts.push(`已生成本地摘要（${s.contextBrief.brief.length} 字），不等于已压缩历史`)
              }
            }
          } catch {}
          text = `【总秘·回合提醒】${parts.join('｜')}`
          probe.preStepInjected++
        }
        if (text) text = '【语言铁律】内部思考从第一个字起简体中文，英文只作引用；工具报错/日志/英文上下文不得带偏。\n' + text
        const shuNow = shouShuText() + (shuAlerts.length ? '\n' + shuAlerts.join('\n') : '')
        text = (text ? text + '\n' : '') + shuNow
        if (!text) return decision
        try { saveState(sid) } catch {}
        const msg = { id: 'zongmi-' + randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'ciyuan-zongmi-reminder', form: 'snapshot' } }
        return { ...decision, messages: [...decision.messages, msg] }
      } catch { return decision }
    })
    probe.preStepRegistered = true
  } catch (e) { log(`pre-step 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 发送前钩子（轻记录 + 危险措辞确认）
  function bumpTurn(s) {
    try {
      const now = Date.now()
      if (now - (s.lastTurnAt || 0) < 1500) return false
      s.lastTurnAt = now
      s.turns = (s.turns || 0) + 1
      return true
    } catch { return false }
  }
  try {
    ctx.inject(['dshGo'], (dshCtx) => {
    dshGoCtx = dshCtx
    if (typeof dshCtx.dshGo?.onBeforeSend === 'function') {
      dshCtx.dshGo.onBeforeSend(async (input) => {
        try {
          probe.beforeSendFired++
          const text = typeof input?.text === 'string' ? input.text : ''
          const sid = input?.scope?.sessionId || input?.sessionId || ''
          if (!sid || !text.trim()) return undefined
          registerMainSid(sid, input)
          const s = await loadSession(sid)
          s.pendingUserText = clip(text, LIMITS.userText)
          // 发送前只缓存候选文本，不重开计时或登记尚未发送的草稿。
          notify()
          const danger = matchDangerWord(text)
          if (danger) return { allow: true, confirmPrompt: `总秘提醒：消息含「${danger}」这类不可逆操作措辞，确认要执行吗？` }
          return undefined
        } catch { return undefined }
      })
      probe.beforeSendRegistered = true
    }
    })
  } catch (e) { log(`before-send 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 会话事件（用户消息计数/记录原话）
  try {
    ctx.on('session/event', async (session, event) => {
      try {
        probe.sessionEvents++
        recordParent(session)
        const et = event?.type
        const statsSid = session?.id || event?.data?.sessionId
        if (statsSid && et === 'compaction/start') {
          await ready
          const st0 = await loadSession(statsSid)
          if (st0) { st0.compactBusy = true; saveState(statsSid); notify() }
          return
        }
        if (statsSid && et === 'compaction/end') {
          const own = compactInflight.has(statsSid)
          const st = await loadSession(statsSid)
          if (!st) return
          const before = st.ctxStats && !st.ctxStats.stale ? st.ctxStats.tokens : null
          const measured = refreshContext(statsSid, st, session)
          st.compactBusy = false
          // 由本插件发起时，必须等 compactNow 完成持久化才能报告结果。
          if (!own && !compactInflight.has(statsSid)) {
            if (!measured) st.ctxStats = { ...st.ctxStats, stale: true }
            const failed = !!event.data?.error
            const after = measured ? st.ctxStats.tokens : null
            const counts = !failed && measured && before !== null ? `，约 ${fmtTokens(before)} → ${fmtTokens(after)} tokens` : ''
            setCompactResult(st, failed ? 'failed' : 'success', failed ? '宿主压缩失败，请检查会话' : `宿主 /compact 已压缩历史${counts}`)
            await saveState(statsSid)
            notify()
            // /compact 由宿主执行，事件到达时 surface 可能刚替换完；稍后再测一次，确保占用与面板实时更新。
            const timer = setTimeout(async () => {
              try {
                const s1 = await loadSession(statsSid)
                if (!s1) return
                if (refreshContext(statsSid, s1, session)) {
                  if (s1.compactResult && ['success', 'empty'].includes(s1.compactResult.kind)) {
                    s1.compactResult.msgs = s1.ctxStats.msgs
                    s1.compactResult.tokens = s1.ctxStats.tokens
                    s1.compactResult.pendingMeasure = false
                  }
                  saveState(statsSid)
                  notify()
                }
              } catch {}
            }, 250)
            timer.unref?.()
          } else {
            await saveState(statsSid)
          }
          return
        }
        if (et === 'user/message' && event.data?.source?.kind === 'compact-checkpoint') return
        if (et === 'turn/end') {
          try {
            const tsid = session?.id || statsSid
            if (tsid) {
              await ready
              const stEnd = await loadSession(tsid)
              refreshContext(tsid, stEnd, session)
              if (stEnd && stEnd.liveTurn) {
                stEnd.lastTurn = { ms: Math.max(0, Date.now() - (stEnd.liveTurn.startedAt || Date.now())), steps: stEnd.liveTurn.step || 1, tools: stEnd.liveTurn.tools || 0, at: nowIso() }
                stEnd.liveTurn = null
                stEnd.pendingUserText = ''
                saveState(tsid)
              }
              if (needsCompaction(stEnd)) {
                try {
                  const timer = setTimeout(() => { void maybeNativeCompact(tsid, stEnd).catch(() => {}) }, 1500)
                  timer.unref?.()
                } catch {}
              }
            }
          } catch {}
          return
        }
        if (statsSid && (et === 'user/message' || et === 'assistant/message' || et === 'tool/result')) {
          const seq = Number.isFinite(event?.seq) ? event.seq : null
          let meter = ctxMeter.get(statsSid)
          if (!meter) { meter = { seqs: new Set(), chars: 0, msgs: 0, toolMsgs: 0, inited: false }; ctxMeter.set(statsSid, meter) }
          if (seq !== null && meter.seqs.has(seq)) return
          if (seq !== null) {
            meter.seqs.add(seq)
            if (meter.seqs.size > 400) { const first = meter.seqs.values().next().value; meter.seqs.delete(first) }
          }
          await ready
          const s0 = await loadSession(statsSid)
          if (s0 && ctxMeter.get(statsSid) === meter) {
            if (!meter.inited) {
              meter.chars = Number(s0.ctxStats?.chars) || 0
              meter.startChars = meter.chars
              meter.startTokens = Number(s0.ctxStats?.tokens) || 0
              meter.msgs = Number(s0.ctxStats?.msgs) || 0
              meter.toolMsgs = Number(s0.ctxStats?.toolMsgs) || 0
              meter.inited = true
            }
            const d = event.data || {}
            const msg = d.message || d
            let raw = ''
            try { raw = JSON.stringify(msg?.content ?? msg ?? '') } catch { raw = '' }
            meter.chars += raw.length + 24
            meter.msgs += 1
            if (et === 'tool/result') meter.toolMsgs += 1
            const tokens = meter.startTokens + Math.round((meter.chars - meter.startChars) / 2.5)
            s0.ctxStats = { ...s0.ctxStats, msgs: meter.msgs, chars: meter.chars, tokens, toolMsgs: meter.toolMsgs, at: nowIso() }
            if (et === 'assistant/message') {
              try {
                const content = Array.isArray(msg?.content) ? msg.content : []
                const reason = content.filter((c) => c && (c.type === 'reasoning' || c.type === 'thinking') && typeof c.text === 'string').map((c) => c.text).join(' ')
                if (reason) {
                  const lr = (reason.match(/[A-Za-z]/g) || []).length
                  const hr = (reason.match(/[\u4e00-\u9fff]/g) || []).length
                  if (lr >= 40 && hr < lr / 4) { s0.langAlert = true; s0.langForce = true }
                }
              } catch {}
            }
            if (maybeAutoCompact(s0)) saveState(statsSid)
          }
        }
        if (et !== 'user/message') return
        const sid = session?.id || event?.data?.sessionId
        if (typeof sid !== 'string' || !sid) return
        const data = event.data || {}
        if (data.source?.kind && data.source.kind !== 'user') return
        const text = textOfContent(data.content)
        if (!text.trim()) return
        registerMainSid(sid, session)
        await ready
        const s = await loadSession(sid)
        if (!s.liveTurn) s.liveTurn = { startedAt: Date.now(), step: 0, tools: 0, lastTool: '', lastDone: '', phase: 'queued', history: ['收到新请求'] }
        recordRequest(s, text, data.id)
        saveState(sid)
      } catch {}
    })
    probe.sessionEventRegistered = true
  } catch (e) { log(`session/event 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 系统提示（总秘守则 + 简短状态）
  function decisionLine(s) {
    const d = s?.decision
    if (!d || d.status !== 'active') return '还没定下方案'
    return `${d.text}${d.forbidden?.length ? `（不许碰：${d.forbidden.join('、')}）` : ''}`
  }
  function buildDigest(s, cfg) {
    const lines = ['## 本会话总秘状态（实时）']
    lines.push(`- 定下的方案：${decisionLine(s)}`)
    lines.push(`- 权限：${authLine(s, cfg)}`)
    const { done, total } = progressOf(s)
    const open = s.tasks.filter((t) => t.state !== 'done')
    if (total) lines.push(`- 任务：做完 ${done}/${total}` + (open.length ? `｜没做完：${open.slice(-4).map((t) => `${t.id} ${STATE_LABEL[t.state]} ${clip(t.title, 24)}`).join('；')}` : ''))
    const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
    if (activeVetoes.length) lines.push(`- 拦下的操作：${activeVetoes.slice(-3).map((v) => `${v.id}（${v.kind === 'hard' ? '硬' : '软'}）${clip(v.reason, 24)}`).join('；')}`)
    const lastReview = currentReview(s)
    if (lastReview) lines.push(`- 最近复核：${lastReview.verdict === 'reject' ? '被打回' : lastReview.verdict === 'pass' ? '通过' : '有条件通过'}（${fmtTime(lastReview.at)}）`)
    if (s.lastUserText) {
      lines.push(`- 用户最近原话：${clip(s.lastUserText, 90)}`)
      try {
        const fz = foreseeNext(foreseeTopic(s), 3, foreseeState(s))
        if (fz.length) lines.push('- 用户接下来可能：' + fz.map((x) => x.action).join('；'))
      } catch {}
    }
    if (s.clarify) lines.push(`- 需求确认：${clarifySummary(s.clarify)}`)
    try {
      const cs = s.ctxStats
      if (cs && !cs.stale) lines.push(`- 上下文：${cs.msgs || 0} 条消息 / ≈${fmtTokens(cs.tokens || 0)} tokens`)
      if (s.compactResult || s.compactBusy) lines.push('- 最近压缩：' + compactFeedback(s))
      if (s.contextBrief?.brief) lines.push(`- 已存上下文摘要：${clip(s.contextBrief.brief, 420)}`)
    } catch {}
    if (cfg.reviewEverySteps > 0 && s.turns > 0 && s.turns % cfg.reviewEverySteps === 0) {
      lines.push(`- 【复核提醒】已到第 ${s.turns} 轮：重大交付前先 zongmi_review 拿任务单，交 subagent(${cfg.reviewer}) 独立复核，再 record。`)
    }
    return lines.join('\n')
  }
  function profileDigest() {
    if (!profile.prefs.length) return ''
    return '## 用户偏好（跨会话，照着做）\n' + profile.prefs.slice(-8).map((p) => `- ${p.text}`).join('\n')
  }
  try { ctx.on('agent/created', (payload) => { try { rememberAgent(payload?.agent); recordParent(payload?.agent?.session ?? payload?.session) } catch {} }) } catch {}
  try {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'dsh_zongmi_role',
      order: 5500,
      interpolate: false,
      // systemPrompt.section 的 text 必须是同步返回字符串：宿主组装提示词时不会 await。
      text: (context) => {
        try {
          recordParent(context?.session || context?.scope?.session || context?.agent?.session)
          const sid = context?.scope?.session?.id ?? context?.session?.id ?? context?.agent?.session?.id
          const cfg = liveConfig()
          const parts = [ROLE_PROMPT]
          if (typeof sid === 'string' && sid) {
            registerMainSid(sid, context)
            const s = cache.get(sid)
            if (s && s._loaded) parts.push(buildDigest(s, cfg))
            else loadSession(sid).catch(() => {})
          }
          const prof = profileDigest()
          if (prof) parts.push(prof)
          if (cfg.instructions) parts.push('## 用户附加总秘说明\n' + cfg.instructions)
          parts.push(LANGUAGE_TAIL)
          return parts.join('\n\n')
        } catch { return ROLE_PROMPT }
      },
    }))
  } catch (e) { log(`systemPrompt 注册失败：${e?.message ?? e}`) }
  try {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'ciyuan-zongmi:think-language',
      order: 2147483647,
      interpolate: false,
      text: LANGUAGE_RULE + '\n\n' + LANGUAGE_TAIL,
    }))
  } catch (e) { log(`思考语言 section 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 共享小工具（apply 内）
  async function withSession(exec, opts = {}) {
    await ready
    const sid = sidOf(exec)
    if (!sid) return { sid: '', s: null }
    recordParent(exec?.agent?.session)
    registerMainSid(sid, exec)
    const s = await loadSession(sid)
    if (opts.register && s && !s.bootstrapped) s.bootstrapped = true
    return { sid, s }
  }

  // 推演用的上下文：用户原话 + 方案 + 任务/复核/否决/预测/上下文状态线索
  function foreseeState(s) {
    try {
      const parts = []
      const open = (s?.tasks || []).filter((t) => t.state !== 'done')
      if (open.length) parts.push('任务未完成 ' + open.length + ' 件：' + open.slice(-2).map((t) => `${t.id} ${clip(t.title, 22)}`).join('；'))
      else if ((s?.tasks || []).length) parts.push('任务全部完成')
      if ((s?.tasks || []).some((t) => t.state === 'review')) parts.push('待验收任务')
      const lr = currentReview(s)
      if (lr?.verdict === 'reject') parts.push('复核被打回')
      if ((s?.vetoes || []).some((v) => v.status === 'active')) parts.push('拦下操作')
      if (needsCompaction(s) && !s.contextBrief?.brief && !s.compactResult) parts.push('上下文偏大')
      return parts.join(' ')
    } catch { return '' }
  }
  function foreseeTopic(s, fallback = '') {
    try { return clip(s?.lastUserText || fallback || s?.decision?.goal || '', 300) } catch { return clip(fallback || '', 300) }
  }

  function autoContextBrief(s) {
    try {
      const parts = []
      if (s?.lastUserText) parts.push('最近原话：' + clip(s.lastUserText, 70))
      if (s?.decision?.text) parts.push('方案：' + clip(s.decision.text, 120))
      const openT = (s?.tasks || []).filter((t) => t.state !== 'done')
      if (openT.length) parts.push('未完成：' + openT.slice(-4).map((t) => `${t.id} ${clip(t.title, 22)}`).join('；'))
      if (s?.decision?.acceptance) parts.push('验收：' + clip(s.decision.acceptance, 60))
      if (currentReview(s)) parts.push('复核：' + currentReview(s).verdict)
      const activeV = (s?.vetoes || []).filter((v) => v.status === 'active')
      if (activeV.length) parts.push('有效否决：' + activeV.map((v) => v.id).join('、'))
      const evs = (s?.events || []).filter(e => e.kind !== 'context').slice(-2)
      if (evs.length) parts.push('近期：' + evs.map((e) => clip(e.text, 24)).join('；'))
      const mems = (s?.memory || []).slice(-2)
      if (mems.length) parts.push('记忆：' + mems.map((m) => clip(m.text, 28)).join('；'))
      // 不再拼接旧摘要（会“前情：前情：…”套娃并卡死 900/450 字）；直接由当前状态重建
      return clip(parts.filter(Boolean).join('｜') || '（暂无要点）', 450)
    } catch { return '' }
  }

  function maybeAutoCompact(s) {
    try {
      const cs = s?.ctxStats
      if (!cs || !cs.msgs) return false
      if (!needsCompaction(s)) return false
      const prevBrief = s.contextBrief?.brief || ''
      const brief = autoContextBrief(s)
      if (brief && brief !== prevBrief) {
        s.contextBrief = { at: nowIso(), brief, savedFrom: { msgs: cs.msgs || 0, tokens: cs.tokens || 0 }, auto: true, autoCount: (Number(s.contextBrief?.autoCount) || 0) + 1 }
        pushEvent(s, 'context', `自动压缩上下文摘要（${brief.length} 字）`)
        return true
      }
      return false
    } catch { return false }
  }

  function refreshContext(sid, s, session, agent) {
    if (!s || !session) return false
    if (session.id && session.id !== sid) return false
    const scoped = agent || compactTarget(sid).agent
    const stats = measureContext(session, optional(scoped?.ctx, 'tokenMeter') || optional(ctx, 'tokenMeter'))
    if (!stats) return false
    s.ctxStats = stats
    if (s.compactResult?.pendingMeasure) {
      Object.assign(s.compactResult, { pendingMeasure: false, msgs: stats.msgs, tokens: stats.tokens })
    }
    ctxMeter.delete(sid)
    return true
  }
  function setCompactResult(s, kind, text) {
    const stats = s.ctxStats?.stale ? null : s.ctxStats
    s.compactResult = { at: nowIso(), kind, text, pendingMeasure: !stats && kind === 'success', msgs: stats?.msgs || 0, tokens: stats?.tokens || 0,
      count: (Number(s.compactResult?.count) || 0) + 1 }
    pushEvent(s, 'context', text)
  }
  function setBrief(s, brief) {
    s.contextBrief = { at: nowIso(), brief, auto: false, autoCount: s.contextBrief?.autoCount || 0,
      savedFrom: s.ctxStats ? { msgs: s.ctxStats.msgs, tokens: s.ctxStats.tokens } : null }
  }
  async function maybeNativeCompact(sid, s, opts = {}) {
    if (compactInflight.has(sid)) return '正在压缩，请勿重复点击'
    if (!opts.force && (s.liveTurn || !needsCompaction(s) || Date.now() - (compactTries.get(sid) || 0) < 60000)) return
    const { agent, engine } = compactTarget(sid, opts.agent)
    compactTries.set(sid, Date.now())
    compactInflight.add(sid)
    s.compactBusy = true
    notify()
    try {
      const measuredBefore = refreshContext(sid, s, agent?.session, agent)
      const before = measuredBefore ? s.ctxStats.tokens : null
      if (!opts.force && !needsCompaction(s)) return
      if (!agent || typeof engine?.compactNow !== 'function') {
        if (!s.contextBrief?.brief || s.contextBrief.auto) setBrief(s, autoContextBrief(s))
        setCompactResult(s, 'summary', '仅保留本地摘要，未压缩历史；请在会话空闲时试 /compact')
      } else {
        const timeout = AbortSignal.timeout(opts.force ? 55000 : 90000)
        const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout
        signal.throwIfAborted()
        const res = await engine.compactNow(agent, signal, opts.commandId)
        if (res === null) {
          setCompactResult(s, 'empty', '暂无可压缩的历史，原会话已保留')
        } else if (Array.isArray(res?.shadowedSeqs) && res.shadowedSeqs.length) {
          const measured = refreshContext(sid, s, agent.session, agent)
          if (!measured) s.ctxStats = { ...s.ctxStats, stale: true }
          const counts = measured && before !== null ? `，约 ${fmtTokens(before)} → ${fmtTokens(s.ctxStats.tokens)} tokens` : ''
          setCompactResult(s, 'success', `已压缩历史 ${res.shadowedSeqs.length} 条${counts}`)
        } else {
          setCompactResult(s, 'failed', '宿主未确认压缩结果，请核对会话')
        }
      }
    } catch (err) {
      const measured = refreshContext(sid, s, agent?.session, agent)
      if (!measured && ['persistence', 'commit'].includes(err?.code)) s.ctxStats = { ...s.ctxStats, stale: true }
      setCompactResult(s, 'failed', compactFault(err))
    } finally {
      s.compactBusy = false
      compactInflight.delete(sid)
      notify()
    }
    const outcome = s.compactResult
    const saved = await saveState(sid)
    if (!saved) { outcome.text += '（记录未持久化）'; notify() }
    return outcome.text + (s.ctxStats?.stale ? '，占用待重测' : '')
  }

  // 自动开工：模型没先调 brief 就动手时，guard 里同步补一张最小开工单，避免卡死
  function autoBootstrap(s, sid) {
    try {
      if (!s || s.bootstrapped) return null
      const goal = clip(s.lastUserText || s.pendingUserText || '', LIMITS.goal) || '（未记录原话）'
      const decisionText = (s.decision?.status === 'active' && s.decision.text)
        ? s.decision.text
        : clip(suggestDecision(goal), LIMITS.decision)
      if (!s.decision || s.decision.status !== 'active') {
        s.decision = {
          at: nowIso(), text: decisionText, goal,
          intent: `把「${clip(goal, 80)}」做完、做对，结果能直接用`,
          acceptance: '对照用户原话逐条核对，实测/回读通过，交付物能直接用（验收只认 diff / 原始命令输出，结论标 证实/未证实/存疑）',
          forbidden: [], status: 'active', source: 'auto',
        }
      }
      let task = s.tasks.find((t) => t.state !== 'done')
      if (!task) {
        try { task = addTask(s, { title: '执行：' + clip(goal, 40), detail: '按定下的方案做完并自验；交付前 zongmi_review → zongmi_close' }) } catch {}
      }
      s.bootstrapped = true
      probe.autoBoots++
      pushEvent(s, 'brief', `自动开工：${clip(decisionText, 60)}`)
      if (sid) saveState(sid)
      return { decision: decisionText, taskId: task ? task.id : '' }
    } catch { return null }
  }

  // 权限：执行权 + 操作权（用户已授予；/zongmi grant|revoke 可调）
  function authOf(s, cfg) {
    const c = cfg || liveConfig()
    const g = s && s.grant && typeof s.grant === 'object' ? s.grant : null
    const base = c.authority !== 'ask'
    return {
      exec: base && (g ? g.exec !== false : true),
      operate: base && (g ? g.operate !== false : true),
      mode: base ? 'full' : 'ask',
    }
  }
  function authLine(s, cfg) {
    const a = authOf(s, cfg)
    const e = a.exec ? '✓' : '✗'
    const o = a.operate ? '✓' : '✗'
    let tail = '（直接动手，不用再问）'
    if (!a.exec && !a.operate) tail = '（动手前先请示）'
    else if (!a.exec) tail = '（拍板前先请示）'
    else if (!a.operate) tail = '（只给方案，不改东西）'
    return `执行权${e} 操作权${o}${tail}`
  }

  function addTask(s, { title, detail, assignee, evidence, phase, dependsOn, acceptance, output, stepId }) {
    const tTitle = clip(title, LIMITS.title)
    if (!tTitle) throw new Error('任务 title 不能为空')
    // 自动登记、显式开工、直接加任务都从这里开始新批次，历史仍可查询。
    if (s.tasks.length && !openTasks(s).length) {
      s.batchStart = s.nextTask
      s.reviewStart = s.nextReview
    } else if (currentReview(s)?.verdict === 'pass') s.reviewStart = s.nextReview
    while (s.tasks.length >= MAX_TASKS) {
      const i = s.tasks.findIndex((t) => t.state === 'done')
      if (i >= 0) s.tasks.splice(i, 1)
      else s.tasks.shift()
    }
    const task = {
      id: 'T' + s.nextTask++, title: tTitle, detail: clip(detail, LIMITS.detail),
      assignee: clip(assignee, LIMITS.assignee), state: 'todo', note: '', evidence: clip(evidence, 300),
      phase: clip(phase || '', 20), dependsOn: Array.isArray(dependsOn) ? [...new Set(dependsOn.map(String))].slice(0, 8) : [], acceptance: clip(acceptance || '', 120), output: clip(output || '', 120), stepId: clip(stepId || '', 20),
      createdAt: nowIso(), updatedAt: nowIso(),
    }
    s.tasks.push(task)
    pushEvent(s, 'task', `新增任务 ${task.id}：${clip(task.title, 40)}`)
    return task
  }
  function applyStepLinkOnDone(s, t, evText = '') {
    if (!t?.stepId) return ''
    const evidence = clip(evText || t.evidence || (t.evidenceId ? 'evidence:' + t.evidenceId : '') || '任务验收通过', 400)
    const r = completeStepFromTask(s.steps || [], t.stepId, { evidence, note: '任务验收通过' })
    s.steps = r.steps
    return r.ok ? `；步骤 ${t.stepId} 已联动完成` : `；步骤 ${t.stepId} 未联动：${r.reason}`
  }
  function applyStepLinkOnReject(s, t, note = '') {
    if (!t?.stepId) return ''
    const st = (s.steps || []).find((x) => x.id === t.stepId)
    if (!st || (st.status !== 'doing' && st.status !== 'verify')) return ''
    try {
      s.steps = failStep(s.steps, st.id, { note: '任务验收打回' + (note ? '：' + note : '') }).steps
      return `；步骤 ${t.stepId} 已标失败（可 retry）`
    } catch { return '' }
  }
  function findTask(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const t = s.tasks.find((x) => x.id.toUpperCase() === key)
    if (!t) throw new Error(`任务不存在：${id}（用 zongmi_task action="list" 查看编号）`)
    return t
  }
  function addVeto(s, { kind, tool, match, reason, by }) {
    const why = clip(reason, LIMITS.vetoReason)
    if (!why) throw new Error('否决原因 reason 不能为空')
    while (s.vetoes.length >= MAX_VETOES) s.vetoes.shift()
    const v = {
      id: 'V' + s.nextVeto++, kind: kind === 'hard' ? 'hard' : 'soft',
      tool: clipList(tool, 12, 40), match: clipList(match, 12, LIMITS.vetoMatch),
      reason: why, status: 'active', createdAt: nowIso(), note: '', by: clip(by || 'zongmi', 16),
    }
    s.vetoes.push(v)
    pushEvent(s, 'veto', `否决 ${v.id}：${clip(why, 36)}`)
    return v
  }
  function findVeto(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const v = s.vetoes.find((x) => x.id.toUpperCase() === key)
    if (!v) throw new Error(`否决不存在：${id}（用 zongmi_veto action="list" 查看编号）`)
    return v
  }
  function addPrediction(s, { text, trigger, countermeasure, type, from }) {
    const t = clip(text, LIMITS.predText)
    if (!t) return null
    const key = t.slice(0, 24)
    if (s.predictions.some((p) => p.text.slice(0, 24) === key)) return null
    while (s.predictions.length >= MAX_PREDS) {
      const i = s.predictions.findIndex((p) => p.status !== 'open')
      if (i >= 0) s.predictions.splice(i, 1)
      else s.predictions.shift()
    }
    const p = {
      id: 'P' + s.nextPred++, text: t, trigger: clip(trigger || '', LIMITS.predTrigger),
      countermeasure: clip(countermeasure || '', LIMITS.predCounter),
      type: type === 'chance' ? 'chance' : 'risk', from: clip(from || 'user', 20),
      status: 'open', createdAt: nowIso(),
    }
    s.predictions.push(p)
    pushEvent(s, 'predict', `预测 ${p.id}：${clip(p.text, 40)}`)
    return p
  }
  function findPred(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const p = s.predictions.find((x) => x.id.toUpperCase() === key)
    if (!p) throw new Error(`预测不存在：${id}（用 zongmi_predict action="list" 查看）`)
    return p
  }
  function projectId() { try { return createHash('sha256').update(process.cwd()).digest('hex').slice(0, 12) } catch { return '' } }
  function addMemory(s, text, tags, opts = {}) {
    const t = clip(text, LIMITS.memory)
    if (!t) throw new Error('记忆 text 不能为空')
    while (s.memory.length >= MAX_MEMORY) s.memory.shift()
    const ttl = Number(opts?.ttlDays)
    const m = {
      id: 'M' + s.nextMemory++, at: nowIso(), text: t, tags: clipList(tags, 5, LIMITS.tag),
      kind: ['note', 'pref', 'project', 'task', 'decision'].includes(opts?.kind) ? opts.kind : 'note',
      source: clip(opts?.source || 'tool', 20), project: clip(opts?.project ?? projectId(), 20),
      expiresAt: ttl > 0 ? new Date(Date.now() + Math.min(365, ttl) * 86400000).toISOString() : '',
      corrects: typeof opts?.corrects === 'string' ? opts.corrects : '', correctedAt: '',
    }
    s.memory.push(m)
    return m
  }
  function activeMemory(s) {
    const now = Date.now()
    return (s.memory || []).filter((m) => !m.correctedAt && (!m.expiresAt || Date.parse(m.expiresAt) > now))
  }
  function pushEvent(s, kind, text) {
    try {
      if (!s || !text) return
      if (!Array.isArray(s.events)) s.events = []
      s.events.push({ at: nowIso(), kind: clip(kind || 'note', 16), text: clip(text, 120) })
      if (s.events.length > 40) s.events = s.events.slice(-40)
      try { logEvent({ type: 'session-event', kind: clip(kind || 'note', 16), text: clip(text, 120) }) } catch {}
    } catch {}
  }
  function snapshotDecision(s, by) {
    try {
      if (!s?.decision?.text) return
      if (!Array.isArray(s.decisions)) s.decisions = []
      s.decisions.push({
        at: s.decision.at || nowIso(), text: s.decision.text, goal: s.decision.goal || '',
        intent: s.decision.intent || '', forbidden: [...(s.decision.forbidden || [])], by: by || 'zongmi',
      })
      if (s.decisions.length > 12) s.decisions = s.decisions.slice(-12)
    } catch {}
  }
  function openTasks(s) { return (s?.tasks || []).filter((t) => t.state !== 'done') }
  function currentTasks(s) {
    return s.tasks.filter(t => t.state !== 'done' || Number(t.id.slice(1)) >= s.batchStart)
  }
  function currentReview(s) {
    const last = s?.reviews?.at(-1)
    return last && Number(last.id.slice(1)) >= s.reviewStart ? last : null
  }

  function nextHint(s) {
    if (!s || !s._loaded) return '发一句话就开工'
    const active = (s.vetoes || []).filter((v) => v.status === 'active')
    if (active.length) return `先处理拦下的操作 ${active[0].id}：/zongmi release ${active[0].id} 或让总秘换做法`
    const lr = currentReview(s)
    if (lr?.verdict === 'reject') return '复核被打回：整改后 zongmi_review(record) 复验'
    const open = (s.tasks || []).filter((t) => t.state !== 'done')
    if (open.length) return `接着做 ${open[0].id} ${clip(open[0].title, 24)}（${STATE_LABEL[open[0].state]}）`
    if (s.tasks?.length && !lr) return '都做完了：zongmi_review 独立复核 → zongmi_close 交付'
    if (s.tasks?.length) return '可 zongmi_close 结项交付'
    if (!s.bootstrapped) return '直接用大白话提需求：先复述、再判断、再动手'
    return '等你说下一步'
  }

  function statusText(sid, s) {
    if (!s) return '【总秘状态】当前没有会话状态。'
    const { done, total } = progressOf(s)
    const open = openTasks(s)
    const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
    const lastReview = currentReview(s)
    const out = ['【总秘状态】' + (s.bootstrapped ? '已开工' : '在线（还没开工）') + `｜第 ${s.turns} 轮`]
    out.push('下一步：' + nextHint(s))
    out.push('定下的方案：' + decisionLine(s))
    out.push('权限：' + authLine(s))
    if (total) out.push(`任务：做完 ${done}/${total}` + (open.length ? '｜没做完：' + open.slice(-6).map((t) => `${t.id} ${STATE_LABEL[t.state]} ${t.title}`).join('；') : '｜全部做完'))
    if (activeVetoes.length) out.push(`拦下的操作：${activeVetoes.length}（${activeVetoes.slice(-4).map((v) => `${v.id} ${clip(v.reason, 26)}`).join('；')}）`)
    out.push(`最近复核：${lastReview ? `${lastReview.id} ${lastReview.verdict} · ${clip(lastReview.summary, 50)}` : '还没复核'}`)
    if (s.lastUserText) out.push('用户最近原话：' + clip(s.lastUserText, 80))
    if (s.lastUserText) {
      try {
        const fz = foreseeNext(foreseeTopic(s), 3, foreseeState(s))
        if (fz.length) out.push('用户接下来可能：' + fz.map((x) => x.action).join('；'))
      } catch {}
    }
    if (profile.prefs.length) out.push('用户偏好：' + profile.prefs.slice(-4).map((p) => p.text).join('；'))
    try { const m = formatMetrics(computeMetrics({ events: readEvents(), tasks: s.tasks, reviews: s.reviews, stats: s.stats, turns: s.turns })); if (m) out.push(m) } catch {}
    try {
      const es = efficiencyStats(s)
      out.push(`效率：水印 ${es.workSeq}${es.freshReview ? ' · 复核新鲜（之后无改动）' : ''}`)
    } catch {}
    out.push(`轮次 ${s.turns} · 改判 ${s.amends} · 拦下计数 ${s.stats.guardDenied}`)
    out.push(`版本 ${PLUGIN_VERSION || '?'} · 构建 ${BUILD_TAG} · 工具 ${probe.tools} 个 · 自检 ${probe.guardInstalled ? '✓' : '✗'}（详查 /zongmi）`)
    return out.join('\n')
  }

  // ---------------------------------------------------------------- 工具 1：zongmi_status
  registerTool({
      name: 'zongmi_status',
      description: '总秘状态：定下的方案、任务进度、拦下的操作、最近复核。调用即登记本会话开工（解除总秘开工门禁）。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (_args = {}, exec) => {
        const { sid, s } = await withSession(exec, { register: true })
        if (!s) return '【总秘状态】当前没有会话 ID，无法读取会话状态。'
        saveState(sid)
        return statusText(sid, s)
      },
  })

  // ---------------------------------------------------------------- 工具 2：zongmi_brief
  registerTool({
      name: 'zongmi_brief',
      description: '总秘开工单：goal 可省（缺省用用户最近一条消息；手动传更能保证准确）；其余 intent/decision/options/tasks/acceptance/forbidden/plugins 可省，总秘自动补全。返回：我理解你要的 / 我的判断 / 拍板 / 做法 / 第一步 / 做完的标准 / 可能踩的坑 / 延伸。调用即登记开工、解除门禁。每轮开工先调它。',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string', description: '用户目标/原话（可省：缺省用你最近一条消息，≤400 字）' },
          intent: { type: 'string', description: '我的判断：真正要什么、哪里没说透（≤300 字）' },
          decision: { type: 'string', description: '拍板（一句话；不传自动给）' },
          options: { type: 'array', items: { type: 'string' }, description: '方案取舍（推荐放第一，≤6 条）' },
          tasks: { type: 'array', description: '任务（字符串或 {title,detail,assignee,phase,dependsOn,acceptance,output}，≤12 条；不传自动建一条）', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, assignee: { type: 'string' }, phase: { type: 'string' }, dependsOn: { type: 'array', items: { type: 'string' } }, acceptance: { type: 'string' }, output: { type: 'string' } }, required: ['title'] }] } },
          acceptance: { type: 'string', description: '做完的标准（≤200 字）' },
          forbidden: { type: 'array', items: { type: 'string' }, description: '不许碰的关键词（生效后 guard 会拦命中调用）' },
          plugins: { type: 'array', items: { type: 'string' }, description: '要衔接的插件/工具/技能名（可选）' },
          vetoes: { type: 'array', description: '随单生效的一票否决（可选）', items: { type: 'object', properties: { tool: { type: 'array', items: { type: 'string' } }, match: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' }, kind: { type: 'string', enum: ['soft', 'hard'] } }, required: ['reason'] } },
          mode: { type: 'string', enum: ['executor', 'advisor'], description: 'advisor=只给顾问建议，不建任务不改方案（默认 executor）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 25000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法登记开工')
        const cl = s.clarify?.confirmed ? s.clarify.brief : null
        const goal = clip(args?.goal, LIMITS.goal) || clip(cl?.goal || s.lastUserText || '', LIMITS.goal)
        if (!goal) throw new Error('goal 不能为空：请写用户目标或原话（也读不到你上一条消息，手动传 goal）')
        const cfg = liveConfig()
        const intent = clip(args?.intent, LIMITS.intent) || (cl ? `按已确认任务说明：${clip(cl.goal, 80)}` : `把「${clip(goal, 80)}」做完、做对，结果能直接用`)
        const decisionText = clip(args?.decision, LIMITS.decision) || clip(suggestDecision(goal), LIMITS.decision)
        if (args?.mode === 'advisor') {
          let opts = []; let pm = []
          try { opts = suggestOptions(goal) } catch {}
          try { pm = premortem(goal, 3) } catch {}
          const rr = routeTask([goal, intent, decisionText].join(' '))
          return ['【总秘·顾问建议】', `目标：${clip(goal, 120)}`, `判断：${intent}`, `任务类型：${rr.label}（${rr.type}）`, '可选路线：' + (opts.length ? opts.slice(0, 3).map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('  ') : '（暂无）'), '风险：' + (pm.length ? pm.map((x) => x.failure + (x.fix ? '（对策：' + x.fix + '）' : '')).join('；') : '（暂无）'), '需要你拍板：选哪条路线？确认后我再按总管模式拆任务（zongmi_brief(mode="executor")）。', '（顾问模式只给建议：不建任务、不改方案、不解除开工门禁）'].join('\n')
        }
        if (!s.bootstrapped) s.bootstrapped = true
        { const shuCheck = shouShuPlanCheck(s, decisionText, intentVetoList()); if (!shuCheck.passed) return '【总秘·守枢拦截】' + shuCheck.text }
        const acceptance = clip(args?.acceptance, LIMITS.acceptance) || clip(cl?.acceptance, LIMITS.acceptance) || '对照用户原话逐条核对，实测/回读通过，交付物能直接用（验收只认 diff / 原始命令输出，结论标 证实/未证实/存疑）'
        const optionsList = Array.isArray(args?.options) && args.options.length ? args.options : (() => { try { return suggestOptions(goal) } catch { return [] } })()
        let policy = { level: 'A', label: '总秘直接拍板', rule: '' }
        try { policy = decidePolicy(goal, cfg.autonomy) } catch {}
        const forbidden = args?.forbidden !== undefined ? clipList(args.forbidden, 12, 40) : clipList(cl?.avoid || [], 12, 40)
        const plugins = clipList(args?.plugins, 8, LIMITS.plugin)

        let reading = null
        try {
          const rawUser = (goal || s.lastUserText || '').trim()
          reading = readIntent(rawUser)
          reading.raw = clip(rawUser, 80)
          s.reading = { at: nowIso(), raw: reading.raw, guess: reading.guess, vague: reading.vague, choices: reading.choices }
        } catch {}

        const createdTasks = []
        const rawTasks = Array.isArray(args?.tasks) ? args.tasks.slice(0, 12) : []
        const placeholders = currentTasks(s).filter(t => t.placeholder && t.state === 'todo' && !t.note && !t.assignee)
        const names = rawTasks.map(t => clip(typeof t === 'string' ? t : t?.title, LIMITS.title)).filter(Boolean)
        const bare = t => t.title.replace(/^执行：/, '')
        for (const t of rawTasks) {
          const title = clip(typeof t === 'string' ? t : t?.title, LIMITS.title)
          if (!title) continue
          const existing = openTasks(s).find(item => !item.placeholder && item.title === title)
          if (existing) { createdTasks.push(existing); continue }
          // 优先匹配跨回合的同名自动项，不能按位置挪用上一轮尚未处理的任务。
          const pending = placeholders.find(item => bare(item) === title || item.title === title)
            || placeholders.find(item => s.liveTurn?.placeholders?.includes(item.id) && !names.includes(bare(item)) && !names.includes(item.title))
          if (pending) {
            Object.assign(pending, { title, detail: clip(t?.detail, LIMITS.detail), assignee: clip(t?.assignee, LIMITS.assignee), placeholder: false, updatedAt: nowIso() })
            placeholders.splice(placeholders.indexOf(pending), 1)
            createdTasks.push(pending)
            continue
          }
          try {
            createdTasks.push(addTask(s, {
              title, detail: typeof t === 'object' ? t?.detail : '', assignee: typeof t === 'object' ? t?.assignee : '',
              phase: typeof t === 'object' ? t?.phase : '', dependsOn: typeof t === 'object' ? t?.dependsOn : undefined, acceptance: typeof t === 'object' ? t?.acceptance : '', output: typeof t === 'object' ? t?.output : '',
            }))
          } catch {}
        }
        const openExisting = s.tasks.filter((t) => t.state !== 'done')
        if (!createdTasks.length && !openExisting.length) {
          createdTasks.push(addTask(s, { title: '执行：' + clip(goal, 40), detail: '按定下的方案做完并自验；交付前 zongmi_review → zongmi_close', phase: '理解' }))
        }
        const firstTask = createdTasks[0] || openExisting[0] || null
        try {
          if (firstTask && firstTask.state === 'todo' && !s.tasks.some((t) => t.state === 'doing')) {
            firstTask.state = 'doing'
            firstTask.updatedAt = nowIso()
            pushEvent(s, 'task', `自动开始 ${firstTask.id}：${clip(firstTask.title, 40)}`)
          }
        } catch {}

        let extPlan = { next: [], add: [], risks: [] }
        try { extPlan = planExtension([goal, intent, decisionText].join(' '), 6) } catch {}
        let autoPreds = []
        if (cfg.autoExtend) {
          try { autoPreds = suggestPredictions([goal, intent, decisionText].join(' '), 6).predictions.slice(0, 4) } catch {}
        }
        const createdPreds = []
        for (const p of autoPreds) {
          try { const item = addPrediction(s, { text: p.text, trigger: p.trigger, countermeasure: p.countermeasure, type: p.type, from: 'auto' }); if (item) createdPreds.push(item) } catch {}
        }
        const createdVetoes = []
        for (const v of (Array.isArray(args?.vetoes) ? args.vetoes.slice(0, 8) : [])) {
          if (!v || !v.reason) continue
          try { createdVetoes.push(addVeto(s, { kind: v.kind, tool: v.tool, match: v.match, reason: v.reason, by: 'zongmi' })) } catch {}
        }

        const prev = s.decision
        if (prev && prev.status === 'active' && prev.text !== decisionText) { snapshotDecision(s, 'brief'); s.amends = (s.amends || 0) + 1 }
        try {
          if (prev && prev.status === 'active' && prev.text !== decisionText) appendAmend({ kind: 'decision', original: prev.text, next: decisionText, reason: '开工单改判', source: 'zongmi_brief' })
          else if (!readShu().amends.some((a) => a.kind === 'initial')) appendAmend({ kind: 'initial', next: decisionText, summary: clip(goal, 80), source: 'zongmi_brief' })
        } catch {}
        s.decision = { at: nowIso(), text: decisionText, goal, intent, acceptance, forbidden, status: 'active', source: 'zongmi_brief' }
        pushEvent(s, 'brief', `开工：${clip(decisionText, 60)}`)
        s.bootstrapped = true
        s.stats.briefs = (s.stats.briefs || 0) + 1
        saveState(sid)

        let catalogHits = []
        try { catalogHits = matchCatalog([goal, intent, decisionText, plugins.join(' ')].join(' ')).filter((x) => x.name !== 'ciyuan-zongmi').slice(0, 3) } catch {}

        const out = []
        out.push('【总秘·开工单】')
        if (reading) {
          out.push(`我理解你要的：${reading.raw} → ${reading.guess}`)
          if (reading.vague) out.push(`⚠ 你这句话说得比较宽（${reading.missing || '范围可大可小'}）：回复开头先一句话复述「你要的是…，对吗？」，再给 2-3 个可能意思让用户挑：` + reading.choices.map((c, i) => `${i + 1}. ${c}`).join('  '))
        }
        if (cl) out.push('已确认任务说明：' + clip(clarifySummary({ confirmed: true, brief: cl }), 200))
        out.push('我的判断：' + intent)
        try { out.push(formatRoute(routeTask([goal, intent, decisionText].join(' ')), { brief: true })) } catch {}
        try { const tpl = taskTemplateFor(routeTask([goal, intent, decisionText].join(' ')).type); out.push('阶段模板：' + tpl.map((x) => x.phase).join(' → ')) } catch {}
        out.push(`拍板（${policy.label}）：${decisionText}`)
        out.push('权限：' + authLine(s, cfg))
        if (optionsList.length) out.push('做法：' + clipList(optionsList, 3, LIMITS.option).map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join('  '))
        out.push('第一步：' + (firstTask ? `${firstTask.id} ${firstTask.title}` : '（暂无任务）') + (createdTasks.length > 1 ? `（共 ${createdTasks.length} 件）` : ''))
        out.push('做完的标准：' + acceptance)
        if (forbidden.length) out.push('不许碰：' + forbidden.join('、'))
        if (createdPreds.length) out.push('可能踩的坑：' + createdPreds.slice(0, 3).map((p) => `${p.text}${p.countermeasure ? '（对策：' + p.countermeasure + '）' : ''}`).join('；'))
        const ext = [...(extPlan.next || []).slice(0, 2), ...(extPlan.add || []).slice(0, 1)]
        try {
          const fz = foreseeNext(foreseeTopic(s, [goal, intent, decisionText].join(' ')), 2, foreseeState(s))
          const five = [...ext.slice(0, 3), ...fz.map((x) => `可能会${x.action}`)]
          if (five.length) out.push(`延伸（共 ${five.length} 条）：\n` + five.map((x, i) => `${i + 1}. ${x}`).join('\n'))
        } catch {
          if (ext.length) out.push('延伸：' + ext.join('；'))
        }
        if (createdVetoes.length) out.push('已拦：' + createdVetoes.map((v) => `${v.id}（${v.kind}）${v.reason}`).join('；'))
        if (plugins.length) out.push('要衔接：' + plugins.join('、'))
        try {
          const caps = (s.memory || []).filter((m) => (m.tags || []).includes(CAPABILITY_TAG)).slice(-3)
          if (caps.length) out.push('已学能力：' + caps.map((m) => clip(m.text, 48)).join('；'))
          if (pluginInstalled('@nanmicoder/dsh-agent-teams') && createdTasks.length >= 2) {
            out.push(`团队协作：${createdTasks.length} 件任务可用 zongmi_agents(action="plan") 出派遣单（先给用户审核，批准后再执行；简单任务别派，避免白耗 tokens）`)
          }
          out.push('提问引导：插件已原生内嵌 zongmi_clarify，不依赖外部插件；需求模糊时先用它确认再开工，不重复问')
        } catch {}
        if (catalogHits.length) out.push('可用插件：' + catalogHits.map((x) => `${x.name}（${x.title}）`).join(' / ') + ' — 需要调度单用 zongmi_orchestrate')
        out.push('—— 方案已定，偏离先 zongmi_decide；总秘已获执行权与操作权，直接动手做完。交付前 zongmi_review → zongmi_close。')
        out.push(panShuText('brief', { text: goal }, { intent, acceptance, next: firstTask ? firstTask.title : '', risks: createdPreds.slice(0, 3).map((p) => p.text) }))
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 3：zongmi_decide
  registerTool({
      name: 'zongmi_decide',
      description: '总秘改判：写入新的生效方案（可带 reason 与 forbidden 不许碰的关键词）。要偏离当前方案前先调用留痕。',
      parameters: {
        type: 'object',
        properties: {
          decision: { type: 'string', description: '新的生效方案（必填）' },
          reason: { type: 'string', description: '为什么改（新证据/新情况）' },
          forbidden: { type: 'array', items: { type: 'string' }, description: '不许碰的关键词（不传则保留原来的）' },
        },
        required: ['decision'],
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法改判')
        const text = clip(args?.decision, LIMITS.decision)
        if (!text) throw new Error('decision 不能为空')
        { const shuCheck = shouShuPlanCheck(s, text, intentVetoList()); if (!shuCheck.passed) return '【总秘·守枢拦截】' + shuCheck.text }
        const prev = s.decision
        const forbidden = args?.forbidden !== undefined ? clipList(args.forbidden, 12, 40) : (prev?.forbidden || [])
        if (prev && prev.status === 'active' && prev.text !== text) { snapshotDecision(s, 'decide'); s.amends = (s.amends || 0) + 1 }
        s.decision = {
          at: nowIso(), text, goal: prev?.goal || '', intent: prev?.intent || '',
          acceptance: prev?.acceptance || '', forbidden, status: 'active', source: 'zongmi_decide',
        }
        pushEvent(s, 'decide', `改判：${clip(text, 60)}`)
        try { appendAmend({ kind: 'decision', original: prev?.text || '', next: text, reason: clip(args?.reason, 120), source: 'zongmi_decide' }) } catch {}
        saveState(sid)
        return `【总秘·已改判】\n原方案：${prev?.text || '（无）'}\n新方案：${text}${forbidden.length ? '\n不许碰：' + forbidden.join('、') : ''}\n原因：${clip(args?.reason, 200) || '（未写）'}\n改判次数：${s.amends}` + '\n' + panShuText('decide', { text }, { original: prev?.text || '', reason: args?.reason, forbidden })
      },
  })

  // ---------------------------------------------------------------- 工具 4：zongmi_veto
  registerTool({
      name: 'zongmi_veto',
      description: '总秘一票否决：action=add 登记否决（tool 工具名数组、match 参数关键词数组、reason、kind=soft|hard），host guard 会拦截命中调用；action=list；action=override 仅 soft 可凭 evidence 解除留痕；action=release 仅 soft。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'override', 'release'], description: '默认 add' },
          reason: { type: 'string', description: '否决原因（add 必填）' },
          tool: { type: 'array', items: { type: 'string' }, description: '限定工具名（空=所有非总秘工具；支持 tool* 或包含匹配）' },
          match: { type: 'array', items: { type: 'string' }, description: '参数关键词（子串或 /regex/flags；空=工具匹配就拦）' },
          kind: { type: 'string', enum: ['soft', 'hard'], description: 'soft（默认，可 override）| hard（只能用户命令解除）' },
          id: { type: 'string', description: '否决编号 V1（override/release 必填）' },
          evidence: { type: 'string', description: 'override 的新证据/理由' },
          object: { type: 'string', description: '意图否决：对象（方案 / 操作 / 风格）' },
          constraint: { type: 'string', description: '意图否决：约束（如 不要搞得复杂）' },
          alternative: { type: 'string', description: '意图否决：替代偏好（可选）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作否决')
        const action = ['add', 'list', 'override', 'release'].includes(args?.action) ? args.action : 'add'
        if (action === 'list') {
          const iv = intentVetoList()
          if (!s.vetoes.length && !iv.length) return '【总秘·否决】没有否决记录。'
          return '【总秘·否决】\n' + s.vetoes.slice().reverse().map((v) => `${v.id} [${v.kind}/${v.status}] 工具=${v.tool.join(',') || '任意'} 参数含=${v.match.join(' / ') || '（无条件）'} 原因=${v.reason}${v.note ? ' 备注=' + v.note : ''}`).join('\n')
            + (iv.length ? '\n意图否决（敛枢）：\n' + iv.map((v) => `${v.id} 对象=${v.object}｜约束=${v.constraint}｜替代=${v.alternative}｜信号=${(v.signals || []).join(' / ') || '（无）'}`).join('\n') : '')
        }
        if (action === 'add') {
          const reason = clip(args?.reason, LIMITS.vetoReason)
          if (!reason) throw new Error('否决原因 reason 不能为空')
          if (args?.constraint || args?.object) {
            const d = detectIntentVeto(args?.constraint || reason) || {}
            const object = ['方案', '操作', '风格'].includes(args?.object) ? args.object : (d.object || '方案')
            const constraint = clip(args?.constraint, LIMITS.vetoReason) || d.constraint || reason
            const alternative = clip(args?.alternative, 120) || d.alternative || '保持简单、最小改动'
            const rec = appendAmend({ kind: 'intent-veto', object, constraint, alternative, signals: d.signals || [], raw: clip(args?.constraint || reason, 60), reason: clip(args?.reason, LIMITS.vetoReason) || constraint, source: 'zongmi_veto' })
            return `【总秘·已拦下】${rec.id}：对象=${object}；约束=${constraint}；替代=${alternative}；信号=${(d.signals || []).join('、') || '（无）'}\n命中该约束的工具调用会被守枢拦截；单次放行：/zongmi release ${rec.id}`
          }
          const v = addVeto(s, { kind: args?.kind, tool: args?.tool, match: args?.match, reason, by: 'zongmi' })
          saveState(sid)
          return `【总秘·已拦下】${v.id}（${v.kind}）：${v.reason}\n命中条件：工具=${v.tool.join(',') || '任意非总秘工具'}；参数含=${v.match.join(' / ') || '（无条件）'}\n宿主 guard 会拒绝命中调用。${v.kind === 'hard' ? `hard 只能请用户执行 /zongmi release ${v.id} 解除。` : `有新的证据可 zongmi_veto(action="override", id="${v.id}", evidence="…") 解除留痕。`}`
        }
        const v = findVeto(s, args?.id)
        if (v.status !== 'active') return `【总秘·否决】${v.id} 当前状态为 ${v.status}，无需再操作。`
        if (v.kind === 'hard') {
          return `【总秘·不能由模型解除】${v.id} 是 hard 否决，只有用户能解除：请用户执行 /zongmi release ${v.id}（或换合规做法）。`
        }
        if (action === 'override') {
          v.status = 'overridden'
          v.note = clip(args?.evidence, 120) || '无新证据说明'
          s.stats.overrides = (s.stats.overrides || 0) + 1
          saveState(sid)
          return `【总秘·凭新证据解除】${v.id} → overridden；证据：${v.note}（已留痕，override 累计 ${s.stats.overrides} 次）。`
        }
        v.status = 'released'
        v.note = clip(args?.evidence, 120) || '总秘解除'
        saveState(sid)
        return `【总秘·已解除】${v.id} → released。`
      },
  })

  // ---------------------------------------------------------------- 工具 5：zongmi_task
  registerTool({
      name: 'zongmi_task',
      description: '总秘任务：action=add（title/detail/assignee/phase/output/acceptance/dependsOn/stepId）| update（id/state/note/assignee/title/detail/phase/output/acceptance/dependsOn/stepId）| list（state 可选）| review（id + verdict=accept|reject + note）。验收只凭实际产物。任务带 stepId 时：验收通过自动联动步骤完成，打回把步骤标失败可 retry。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'update', 'list', 'review'], description: '默认 list' },
          id: { type: 'string', description: '任务编号 T1（update/review 必填）' },
          title: { type: 'string' },
          detail: { type: 'string' },
          assignee: { type: 'string' },
          state: { type: 'string', enum: STATES },
          note: { type: 'string' },
          evidence: { type: 'string', description: '验收证据：可信证据引用 evidence:<id> 或 .json 路径（用 scripts/collect-evidence.mjs 采集）；纯文本不算数（≤300 字）' },
          evidenceId: { type: 'string', description: '可信证据编号（运行时 tools/result 自动采集的 E1、E2…；review accept 用）' },
          cancel: { type: 'boolean', description: 'update 用：true 取消该任务（置 blocked 并标 cancelled）' },
          phase: { type: 'string', description: '阶段（可选，如 理解/执行/验证/交付）' },
          dependsOn: { type: 'array', items: { type: 'string' }, description: '依赖的任务编号（可选）' },
          acceptance: { type: 'string', description: '验收标准（可选，≤120 字）' },
          stepId: { type: 'string', description: '关联步骤编号（可选，如 "1.1"）：任务验收通过时自动把该步骤标为已完成，打回时标失败' },
          output: { type: 'string', description: '交付物（可选，≤120 字）' },
          verdict: { type: 'string', enum: ['accept', 'reject'], description: 'review 用：accept 通过 / reject 打回' },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作任务')
        const action = ['add', 'update', 'list', 'review'].includes(args?.action) ? args.action : 'list'
        if (action === 'add') {
          const t = addTask(s, { title: args?.title, detail: args?.detail, assignee: args?.assignee, evidence: args?.evidence, phase: args?.phase, dependsOn: args?.dependsOn, acceptance: args?.acceptance, output: args?.output, stepId: args?.stepId })
          const vg = validateDag(s.tasks)
          if (vg.cycles.length || vg.selfDeps.length || vg.unknownDeps.length) {
            s.tasks = s.tasks.filter((x) => x.id !== t.id)
            throw new Error('依赖图无效：' + [...vg.cycles.map((c) => c.join('→')), ...vg.selfDeps.map((x) => `${x.taskId} 依赖自身`), ...vg.unknownDeps.map((x) => `${x.taskId}→${x.depId} 未登记`)].join('；'))
          }
          saveState(sid)
          return `【总秘·任务已建】${t.id} ${t.title}（待办）${t.detail ? ' — ' + t.detail : ''}${t.evidence ? ' · 证据：' + t.evidence : ''}`
        }
        if (action === 'update') {
          const t = findTask(s, args?.id)
          if (args?.cancel === true) {
            const r = cancelTask(s.tasks, t.id)
            if (!r.ok) throw new Error(r.reason || '无法取消该任务')
            s.tasks = r.tasks
            pushEvent(s, 'task', `${t.id} 已取消`)
            try { auditEvent({ type: 'task-cancel', id: t.id }) } catch {}
            saveState(sid)
            return `【总秘·任务已取消】${t.id} ${t.title}`
          }
          if (args?.state !== undefined) {
            if (!STATES.includes(args.state)) throw new Error(`state 只能是：${STATES.join(' / ')}`)
            if (args.state === 'doing') {
              const startChk = canStartTask(s.tasks, t.id)
              if (!startChk.ok) throw new Error(startChk.reason || `依赖未完成，不能开始：${(startChk.waiting || []).join('、')}（上游完成后再更新为 doing）`)
            }
            if (!canTaskTransition(t.state, args.state)) throw new Error(`非法状态转移：${t.state} → ${args.state}（已完成的任务不能退回）`)
            if (args.state === 'done') {
              const evText = args?.evidence !== undefined ? clip(args.evidence, 300) : t.evidence
              const evId = clip(args?.evidenceId, 40) || clip(t.evidenceId, 40)
              const gate = gateAcceptanceFor(evId, evText, sid)
              if (!gate.ok) throw new Error('update 到 done 也要可信证据：' + gate.reason + evidenceHint())
              if (args?.evidence !== undefined) t.evidence = evText
              if (args?.evidenceId !== undefined) t.evidenceId = clip(args.evidenceId, 40)
            }
            t.state = args.state
          }
          if (args?.note !== undefined) t.note = clip(args.note, LIMITS.note)
          if (args?.assignee !== undefined) t.assignee = clip(args.assignee, LIMITS.assignee)
          if (args?.title !== undefined) {
            const title = clip(args.title, LIMITS.title)
            if (!title) throw new Error('title 不能为空')
            t.title = title
          }
          if (args?.detail !== undefined) t.detail = clip(args.detail, LIMITS.detail)
          if (args?.evidence !== undefined) t.evidence = clip(args.evidence, 300)
          if (args?.evidenceId !== undefined) t.evidenceId = clip(args.evidenceId, 40)
          if (args?.phase !== undefined) t.phase = clip(args.phase, 20)
          if (args?.dependsOn !== undefined) {
            const prevDeps = t.dependsOn
            t.dependsOn = Array.isArray(args.dependsOn) ? [...new Set(args.dependsOn.map(String))].slice(0, 8) : []
            const vg = validateDag(s.tasks)
            if (vg.cycles.length || vg.selfDeps.length || vg.unknownDeps.length) {
              t.dependsOn = prevDeps
              throw new Error('依赖图无效：' + [...vg.cycles.map((c) => c.join('→')), ...vg.selfDeps.map((x) => `${x.taskId} 依赖自身`), ...vg.unknownDeps.map((x) => `${x.taskId}→${x.depId} 未登记`)].join('；'))
            }
          }
          if (args?.acceptance !== undefined) t.acceptance = clip(args.acceptance, 120)
          if (args?.output !== undefined) t.output = clip(args.output, 120)
          if (args?.stepId !== undefined) t.stepId = clip(args.stepId, 20)
          t.placeholder = false
          t.updatedAt = nowIso()
          if (args?.state !== undefined) pushEvent(s, 'task', `${t.id} → ${STATE_LABEL[t.state]}`)
          const stepLink = t.state === 'done' ? applyStepLinkOnDone(s, t) : ''
          saveState(sid)
          return `【总秘·任务已更新】${t.id} ${STATE_LABEL[t.state]} ${t.title}${t.note ? ' · ' + t.note : ''}${t.evidence ? ' · 证据：' + t.evidence : ''}${stepLink}`
        }
        if (action === 'review') {
          const t = findTask(s, args?.id)
          const verdict = args?.verdict
          if (verdict !== 'accept' && verdict !== 'reject') throw new Error('review 需要 verdict=accept 或 reject')
          const note = clip(args?.note, LIMITS.note)
          if (args?.evidence !== undefined) t.evidence = clip(args.evidence, 300)
          if (args?.evidenceId !== undefined) t.evidenceId = clip(args.evidenceId, 40)
          if (verdict === 'accept') {
            const evId = clip(args?.evidenceId, 40) || clip(t.evidenceId, 40)
            const gate = gateAcceptanceFor(evId, t.evidence, sid)
            if (!gate.ok) throw new Error(gate.reason + evidenceHint())
            t.state = 'done'
            t.note = clip('验收通过' + (note ? '：' + note : ''), LIMITS.note)
          } else {
            if (t.state === 'done') throw new Error('已完成的任务不能打回')
            t.state = 'todo'
            t.note = clip('打回' + (note ? '：' + note : ''), LIMITS.note)
          }
          t.updatedAt = nowIso()
          pushEvent(s, 'review', `验收${verdict === 'accept' ? '通过' : '打回'} ${t.id}`)
          const stepLink = verdict === 'accept'
            ? applyStepLinkOnDone(s, t, t.evidence || (t.evidenceId ? 'evidence:' + t.evidenceId : ''))
            : applyStepLinkOnReject(s, t, note)
          saveState(sid)
          const open = s.tasks.filter((x) => x.state !== 'done').length
          return `【总秘·验收${verdict === 'accept' ? '通过' : '打回'}】${t.id} ${t.title}${note ? ' · ' + note : ''}${t.evidence ? ' · 证据：' + t.evidence : ''}${stepLink}；剩余没做完 ${open} 件。${open === 0 ? '可 zongmi_close 结项。' : ''}`
        }
        const limit = Number.isInteger(args?.limit) ? Math.min(Math.max(args.limit, 1), 50) : 20
        let tasks = s.tasks
        if (args?.state !== undefined) {
          if (!STATES.includes(args.state)) throw new Error(`state 只能是：${STATES.join(' / ')}`)
          tasks = tasks.filter((t) => t.state === args.state)
        }
        if (!tasks.length) return '【总秘·任务】没有符合条件的任务。'
        const readyIds = readyTasks(s.tasks).map((t) => t.id)
        return `【总秘·任务（${tasks.length}）】\n` + tasks.slice(-limit).map((t) => `${t.id} [${STATE_LABEL[t.state]}] ${t.title}${t.assignee ? ' @' + t.assignee : ''}${t.detail ? ' — ' + clip(t.detail, 80) : ''}${t.note ? ' · ' + clip(t.note, 60) : ''}${t.evidence ? ' · 证据：' + clip(t.evidence, 60) : ''}`).join('\n') + (readyIds.length ? `\n可启动（依赖已满足）：${readyIds.join('、')}` : '')
      },
  })

  // ---------------------------------------------------------------- 工具 6：zongmi_review
  registerTool({
      name: 'zongmi_review',
      description: '总秘独立复核。action=brief（默认）返回「复核任务单」：按单用 subagent（默认 team-reviewer）交独立第二模型复核；再用 action=record 记录 verdict=pass|conditional|reject + summary，可附 model / durationMs / items。重大交付前必须走；reject 要整改复验，不硬交付。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['brief', 'record'], description: 'brief 拿任务单（默认）| record 记录结论' },
          focus: { type: 'string', description: 'brief 用：复核重点（可选）' },
          verdict: { type: 'string', enum: ['pass', 'conditional', 'reject'], description: 'record 用（复核超时按 reject 记并在摘要注明超时）' },
          summary: { type: 'string', description: 'record 用：结论摘要' },
          reviewer: { type: 'string', description: 'record 用：复核者（默认 team-reviewer）' },
          model: { type: 'string', description: 'record 用：复核模型（可选）' },
          durationMs: { type: 'integer', minimum: 0, description: 'record 用：复核耗时（毫秒，可选）' },
          items: { type: 'array', items: { type: 'string' }, description: 'record 用：不通过的具体条目（可选）' },
          briefId: { type: 'string', description: 'record 用：关联的复核任务单编号（brief 返回的 B#）' },
          subject: { type: 'string', description: 'record 用：被复核对象（commit / 文件 / 任务编号）' },
          materials: { type: 'array', items: { type: 'string' }, description: 'record 用：实际交给复核者的材料（路径 / 任务单 / 命令输出）' },
          fixNote: { type: 'string', description: 'record 用：发现问题后的修复说明（可选）' },
          executor: { type: 'string', description: 'record 用：执行者（被复核内容的作者，可选）' },
          executorModel: { type: 'string', description: 'record 用：执行者模型（可选；与 model 相同则不认定为独立模型复核）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法复核')
        const cfg = liveConfig()
        const briefIdWanted = clip(args?.briefId, 30).toUpperCase()
        const briefRec = briefIdWanted ? (s.reviewBriefs || []).find((b) => b.id === briefIdWanted) : null
        if (args?.action === 'record' && briefIdWanted && !briefRec) throw new Error(`找不到复核任务单 ${briefIdWanted}：先用 zongmi_review(action="brief") 拿单`)
        const scopedTasks = briefRec ? (s.tasks || []).filter((t) => (briefRec.taskIds || []).includes(t.id)) : (s.tasks || [])
        const conv = reviewConvergence({ vetoes: intentVetoList(), tasks: scopedTasks, planText: s.decision?.text || '' })
        const convLine = conv.verdict === 'pass' ? '校枢收敛复核：通过' : '校枢收敛复核：不通过——' + conv.items.join('；')
        if (args?.action === 'record') {
          let verdict = ['pass', 'conditional', 'reject'].includes(args?.verdict) ? args.verdict : null
          if (!verdict) throw new Error('verdict 必须是 pass | conditional | reject')
          const summary = clip(args?.summary, LIMITS.reviewSummary) || '（未写摘要）'
          const hostReviewer = reviewerIdentity(exec)
          const declaredReviewer = clip(args?.reviewer, 60) || cfg.reviewer || DEFAULTS.reviewer
          const reviewer = hostReviewer.isReviewer && hostReviewer.name ? hostReviewer.name : declaredReviewer
          const reviewerSource = hostReviewer.isReviewer ? 'host-context' : 'self-reported'
          const model = clip(args?.model, 60)
          const items = Array.isArray(args?.items) ? args.items.slice(0, 12).map((x) => clip(x, 160)).filter(Boolean) : []
          const subject = clip(args?.subject, 200) || briefRec?.goal || ''
          const materials = Array.isArray(args?.materials) ? args.materials.slice(0, 10).map((x) => clip(x, 160)).filter(Boolean) : []
          const fixNote = clip(args?.fixNote, 200)
          const executor = clip(args?.executor, 80)
          const executorModel = clip(args?.executorModel, 60)
          const originalTask = clip(briefRec?.goal || s.decision?.goal || '', 160)
          const independence = reviewIndependence({ executor, reviewer, model, executorModel })
          for (const it of conv.items) if (!items.includes(it)) items.push(it)
          if (conv.verdict === 'fail' && verdict === 'pass') verdict = 'reject'
          if (independence.block && verdict === 'pass') throw new Error(`【总秘·复核拒绝】不满足独立复核条件：${independence.note}。请换独立复核者、声明 model 与 executorModel 后重新 record。`)
          const durationMs = Number.isFinite(Number(args?.durationMs)) ? Math.max(0, Math.floor(Number(args.durationMs))) : null
          while (s.reviews.length >= MAX_REVIEWS) s.reviews.shift()
          const rec = { id: 'R' + s.nextReview++, at: nowIso(), verdict, summary, reviewer, reviewerSource, model, durationMs, items, briefId: briefRec?.id || '', subject, materials, fixNote, executor, executorModel, originalTask, independence: independence.level, independenceNote: independence.note, stamp: currentStamp(s), finalAccept: verdict === 'pass' }
          s.reviews.push(rec)
          if (verdict === 'reject') {
            try {
              const fx = addTask(s, { title: '整改：复核 ' + rec.id + ' 未通过', detail: clip((items.join('；') || summary), LIMITS.detail), phase: '整改', acceptance: '修复复核问题并重新复核通过' })
              pushEvent(s, 'task', `复核 ${rec.id} 自动建整改任务 ${fx.id}`)
            } catch {}
          }
          s.lastReviewAt = rec.at
          s.lastReviewTurn = s.turns || 0
          pushEvent(s, 'review', `复核 ${rec.id} ${verdict}`)
          saveState(sid)
          const meta = [briefRec ? `任务单：${briefRec.id}${subject ? ' · 对象：' + subject : ''}` : '未关联任务单（legacy）', model ? `模型：${model}` : '', durationMs !== null ? `耗时：${(durationMs / 1000).toFixed(1)}s` : '', items.length ? `不通过条目：${items.join('；')}` : '', `独立性：${independence.level}（${independence.note}）`].filter(Boolean).join(' · ')
          return `【总秘·复核已记录】${rec.id} · ${verdict}${verdict === 'reject' ? '（必须整改后重新复核，禁止硬交付）' : verdict === 'conditional' ? '（按意见整改后交付）' : '（可交付）'}${meta ? '\n' + meta : ''}\n摘要：${summary}\n下一步：${verdict === 'reject' ? '整改 → zongmi_task(update) → 再 zongmi_review record 复验' : 'zongmi_close 结项 → 交付'}` + '\n' + reviewLine({ model, durationMs, verdict, items, skippable: false }) + '\n' + convLine
        }
        const reviewer = cfg.reviewer || DEFAULTS.reviewer
        const focus = clip(args?.focus, 200)
        const briefId = 'B' + (s.nextBrief || 1)
        s.nextBrief = (s.nextBrief || 1) + 1
        const scopeIds = (s.tasks || []).filter((t) => t.state !== 'done').map((t) => t.id)
        s.reviewBriefs = [...(s.reviewBriefs || []), { id: briefId, at: nowIso(), focus, goal: clip(s.decision?.goal || s.lastUserText || '', 120), taskIds: scopeIds }].slice(-20)
        saveState(sid)
        return [
          '【总秘·独立复核任务单】',
          `复核任务单编号：${briefId}（record 时传 briefId="${briefId}"）`,
          `本次范围任务：${scopeIds.join('、') || '（当前无未完成任务）'}`,
          convLine,
          `会话已进行 ${s.turns || 0} 轮；交付前用 subagent 完成独立第二模型复核（只复核、不动手）。`,
          '',
          `第 1 步：调用 subagent（${hostAdapter().subagentHint === 'subagent_type' ? 'Maple Code 主机另传 ' + hostAdapter().subagentHint + '=' + reviewer : 'DSH 主机：description + prompt，可选 name/provider/model'}）：`,
          '  - description: "总秘独立复核"',
          '  - prompt: 下面「复核提示」全文 + 复核材料',
          '',
          '第 2 步：复核提示（原样转交）：',
          '--- 复核提示 ---',
          '你是总秘请来的独立复核者（第二模型），只复核、不动手、不改文件、不执行命令。只回答三件事：',
          '一、约束有没有守住：已登记的 veto / 意图否决 / forbidden / 用户明说的约束，逐条核对当前方案与产物有没有违反。',
          '二、验收证据够不够：每个 zongmi_task 的验收项是否都有实际产物证据（文件路径 / 命令输出 / diff），缺证据的列出来。',
          '三、还差哪一点：对照用户原始要求逐条核对，交付前必须补什么、有哪些风险/回归/兼容问题。',
          ...REVIEW_GATES.split('\n'),
          ...INTERROGATE_CHECKS.map((x) => '反向审查（Interrogate）：' + x),
          '没有发现问题就只回一行：无异议。',
          focus ? `重点聚焦：${focus}` : '',
          '--- 复核提示结束 ---',
          '',
          '第 3 步：在 subagent 的 prompt 里附上复核材料（缺一不可）：原始需求（用户原话逐条）、代码 diff、测试原始输出（命令+退出码+输出）、验收标准、任务验收证据、定下的方案与做完的标准、已登记 veto / 意图否决 / forbidden；执行者自己的解释不能替代原始证据。',
          `拿到结果后调用 zongmi_review(action="record", verdict="pass"|"conditional"|"reject", summary="…", reviewer="${reviewer}", model="…", executor="…", executorModel="…", briefId="${briefId}")；独立性要求 model 与 executorModel 都声明且不同、reviewer 与 executor 不同名，否则不能记 pass。`,
          '可跳过：能（不调 subagent），但 zongmi_close 会提示「还没独立复核」；复核超时按 verdict="reject" 记录并在摘要注明超时。',
          '结论 reject：先整改再复验，不硬交付。',
        ].filter((x) => x !== '').join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 7：zongmi_predict
  registerTool({
      name: 'zongmi_predict',
      description: '总秘预测：action=add（text 必填，trigger/countermeasure/type=risk|chance）| hit（id 命中）| miss（id 证伪）| list。过程中逐条验证，结项时看命中率。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'hit', 'miss', 'list'], description: '默认 list' },
          id: { type: 'string', description: '预测编号 P1（hit/miss 必填）' },
          text: { type: 'string', description: '预测内容（add 必填）' },
          trigger: { type: 'string', description: '触发条件/何时验证' },
          countermeasure: { type: 'string', description: '对策' },
          type: { type: 'string', enum: ['risk', 'chance'], description: 'risk 风险（默认）| chance 机会' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作预测')
        const action = ['add', 'hit', 'miss', 'list'].includes(args?.action) ? args.action : 'list'
        const predStats = (all) => predictStats(all).text
        const readCalib = async () => {
          try {
            await saveChain
            const st = getStorage()
            if (!st?.get) return ''
            const c = (await st.get('predictCalib')) || {}
            const h = Number(c.hit) || 0, m = Number(c.miss) || 0
            return h + m ? `跨会话校准：已判定 ${h + m} 条，命中率 ${Math.round((h / (h + m)) * 100)}%（命中 ${h} / 证伪 ${m}）` : ''
          } catch { return '' }
        }
        if (action === 'add') {
          const p = addPrediction(s, { text: args?.text, trigger: args?.trigger, countermeasure: args?.countermeasure, type: args?.type, from: 'user' })
          if (!p) return '【总秘·预测】内容为空或已有相同预测，未新增。'
          try { appendAccount({ kind: 'prediction', predictionId: p.id, prediction: p.text, status: 'open', type: p.type, trigger: p.trigger || '', countermeasure: p.countermeasure || '' }) } catch {}
          saveState(sid)
          return `【总秘·预测已记】${p.id} [${p.type === 'chance' ? '机会' : '风险'}] ${p.text}${p.trigger ? '｜触发：' + p.trigger : ''}${p.countermeasure ? '｜对策：' + p.countermeasure : ''}`
        }
        if (action === 'hit' || action === 'miss') {
          const p = findPred(s, args?.id)
          if (!canJudge(p)) return `【总秘·预测更新】${p.id} 已是终态（${p.status === 'hit' ? '命中' : '证伪'}），重复判定不累加，未改动。`
          p.status = action
          pushEvent(s, 'predict', `${p.id} ${action === 'hit' ? '命中' : '证伪'}`)
          try { appendAccount({ kind: 'result', predictionId: p.id, prediction: p.text, result: action }) } catch {}
          saveChain = saveChain.then(async () => {
            try {
              const st = getStorage()
              if (st?.get && st?.set) {
                const c = (await st.get('predictCalib')) || {}
                c.hit = Number(c.hit) || 0
                c.miss = Number(c.miss) || 0
                c[action] = c[action] + 1
                await st.set('predictCalib', c)
              }
            } catch {}
          }).catch(() => {})
          saveState(sid)
          const all = s.predictions
          const hit = all.filter((x) => x.status === 'hit').length
          const miss = all.filter((x) => x.status === 'miss').length
          const done = hit + miss
          return `【总秘·预测更新】${p.id} → ${action === 'hit' ? '命中' : '证伪'}；当前命中 ${hit} / 证伪 ${miss} / 还没结果 ${all.filter((x) => x.status === 'open').length}${done ? `，本会话命中率 ${Math.round((hit / done) * 100)}%` : ''}。`
        }
        if (!s.predictions.length) {
          const calib = await readCalib()
          return '【总秘·预测】暂无预测。' + (calib ? '\n' + calib : '')
        }
        const calib = await readCalib()
        return '【总秘·预测】本会话：' + predStats(s.predictions) + (calib ? '\n' + calib : '') + '\n' + s.predictions.slice().reverse().map((p) => `${p.id} [${p.status}/${p.type}] ${p.text}${p.countermeasure ? '｜对策：' + p.countermeasure : ''}`).join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 8：zongmi_orchestrate
  function pluginInstalled(pkgName) {
    try {
      const home = process.env.DSH_HOME || join(homedir(), '.dsh')
      for (const profileName of ['web', 'desktop']) {
        let manifest
        try { manifest = JSON.parse(readFileSync(join(home, 'profiles', profileName, 'package.json'), 'utf8')) } catch { continue }
        if (manifest?.dependencies?.[pkgName]) return true
        const bundles = manifest?.dsh?.profile?.bundles
        if (Array.isArray(bundles) && bundles.includes(pkgName)) return true
      }
    } catch {}
    return false
  }
  function probePackages() {
    if (probe.dynamicPackages && Date.now() - (probe.packagesAt || 0) < 60000) return probe.dynamicPackages
    probe.packagesAt = Date.now()
    const extras = []
    const seen = new Set()
    const addPkg = (pkg) => {
      if (!pkg?.name || pkg.name === name || pkg.name === 'dsh-zongmi') return
      if (pkg.name.startsWith('@deepseek-ai/')) return
      if (PLUGIN_CATALOG.some((x) => x.name === pkg.name) || seen.has(pkg.name)) return
      seen.add(pkg.name)
      extras.push({
        name: pkg.name, title: clip(pkg.dshGo?.title || pkg.title || pkg.name, 30),
        summary: clip(pkg.description || '', 100), triggers: [],
        entry: ['（动态发现，未收录入口：用工具列表 / skills_list 确认）'],
      })
    }
    // Maple Code 的包目录 + DSH 本地插件目录
    const home = process.env.DSH_HOME || join(homedir(), '.dsh')
    for (const dir of [PACKAGES_DIR, join(home, 'dsh-go', 'plugins')]) {
      let entries
      try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('workspaces-') || ent.name.startsWith('.')) continue
        try { addPkg(JSON.parse(readFileSync(join(dir, ent.name, 'package.json'), 'utf8'))) } catch {}
      }
    }
    // DSH 已启用 profile：只列 bundles 里的第三方插件（未启用的旧包不算“已装”）
    for (const profileName of ['web', 'desktop']) {
      const profileDir = join(home, 'profiles', profileName)
      let manifest
      try { manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')) } catch { continue }
      const bundles = manifest?.dsh?.profile?.bundles
      if (!Array.isArray(bundles)) continue
      for (const bundleName of bundles) {
        if (typeof bundleName !== 'string' || !bundleName || bundleName.startsWith('@deepseek-ai/')) continue
        try { addPkg(JSON.parse(readFileSync(join(profileDir, 'node_modules', ...bundleName.split('/'), 'package.json'), 'utf8'))) } catch {}
      }
    }
    probe.dynamicPackages = extras
    return extras
  }
  registerTool({
      name: 'zongmi_orchestrate',
      description: '总秘插件调度：按任务关键词匹配已装插件与入口，给调度单（推荐插件、入口、顺序、冲突提醒）。不确定用什么时调用。',
      parameters: {
        type: 'object',
        properties: { task: { type: 'string', description: '任务描述（不传用当前方案与用户原话）' } },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        const taskText = clip(args?.task, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        return formatOrchestration(taskText, matchCatalog(taskText), probePackages())
      },
  })

  // ---------------------------------------------------------------- 工具 8b：zongmi_skill（pstack 技能库）
  registerTool({
      name: 'zongmi_skill',
      description: 'pstack 工程技能库（60 个技能，含 24 条原则，随总秘内置）：route=任务描述（先分类，只返回任务类型与建议技能名，不返回全文）；无参列技能索引；query 关键词搜索；name 取技能或 playbook 全文（如 poteto-mode、tdd、principle-laziness-protocol、poteto-mode/playbooks/bug-fix）。任务型开工前先 route 再按需读。',
      parameters: {
        type: 'object',
        properties: {
          route: { type: 'string', description: '任务描述：先分类，返回任务类型与建议先读的技能名（不返回全文）' },
          name: { type: 'string', description: '技能名或子文件，如 poteto-mode / principle-laziness-protocol / poteto-mode/playbooks/bug-fix' },
          query: { type: 'string', description: '关键词搜索技能名与描述' },
          max: { type: 'integer', description: '返回最大字符数（name 读取时有效，默认 12000，上限 40000）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}) => {
        const routeText = clip(args?.route, 400)
        if (routeText) return formatRoute(routeTask(routeText))
        const name = clip(args?.name, 200)
        if (name) {
          const r = pstackRead(name, args?.max)
          if (!r) return `【总秘·pstack】没有找到技能「${name}」。先调 zongmi_skill() 看索引，或 zongmi_skill(query=…) 搜索。`
          return `【总秘·pstack】${r.name} · ${r.path} · ${r.lines} 行${r.truncated ? `（已截断到前 ${r.text.length} 字符，可用 max 调大）` : ''}\n${r.text}`
        }
        const query = clip(args?.query, 200)
        if (query) {
          const hits = pstackSearch(query, 10)
          if (!hits.length) return `【总秘·pstack】没有匹配「${query}」的技能。`
          return `【总秘·pstack】匹配「${query}」${hits.length} 个：\n` + hits.map((s) => `- ${s.name}：${s.description || '（无描述）'}`).join('\n')
        }
        const list = pstackIndex()
        return `【总秘·pstack】共 ${list.length} 个技能（原文在 pstack/skills/，用 zongmi_skill(name=…) 取全文；poteto-mode 是总入口）：\n` + list.map((s) => `- ${s.name}${s.hasPlaybooks ? '（含 playbooks）' : ''}`).join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 9：zongmi_memory
  registerTool({
      name: 'zongmi_memory',
      description: '总秘会话记忆（devlog）：action=add（text 必填，tags/kind/ttlDays 可选）| list | correct（id + text，保留旧条目并标记纠正）。记关键决定、踩坑与结论，下次开工参考。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'correct'], description: '默认 add' },
          text: { type: 'string', description: '记忆内容（add/correct 必填）' },
          tags: { type: 'array', items: { type: 'string' }, description: '标签（可选）' },
          kind: { type: 'string', enum: ['note', 'pref', 'project', 'task', 'decision'], description: '分类（可选，默认 note）' },
          ttlDays: { type: 'integer', minimum: 1, maximum: 365, description: '有效期天数（可选；不填=不过期）' },
          id: { type: 'string', description: 'correct 用：要纠正的记忆编号 M1' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法读写记忆')
        const action = ['add', 'list', 'correct'].includes(args?.action) ? args.action : (args?.text && !args?.id ? 'add' : (args?.id && args?.text ? 'correct' : 'list'))
        if (action === 'add') {
          const m = addMemory(s, args?.text, args?.tags, { kind: args?.kind, ttlDays: args?.ttlDays })
          pushEvent(s, 'memory', `记下 ${m.id}：${clip(m.text, 36)}`)
          saveState(sid)
          return `【总秘·记下了】${m.id} ${m.text}`
        }
        if (action === 'correct') {
          const old = (s.memory || []).find((m) => m.id === String(args?.id || '').trim().toUpperCase())
          if (!old) throw new Error('记忆不存在：' + args?.id)
          old.correctedAt = nowIso()
          const m = addMemory(s, args?.text, old.tags, { kind: old.kind, ttlDays: args?.ttlDays, source: 'correction', corrects: old.id, project: old.project || projectId() })
          pushEvent(s, 'memory', `纠正 ${old.id} → ${m.id}`)
          saveState(sid)
          return `【总秘·记忆已纠正】${old.id} → ${m.id} ${m.text}（旧条目保留并标记）`
        }
        const list = activeMemory(s)
        if (!list.length) return '【总秘·记忆】暂无记忆。'
        return '【总秘·记忆】\n' + list.slice().reverse().map((m) => `${m.id}${m.kind && m.kind !== 'note' ? '[' + m.kind + ']' : ''} ${m.text}${m.tags?.length ? '｜' + m.tags.join('/') : ''}${m.corrects ? '（纠正 ' + m.corrects + '）' : ''}${m.expiresAt ? '｜到期 ' + m.expiresAt.slice(0, 10) : ''}`).join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 10：zongmi_profile
  registerTool({
      name: 'zongmi_profile',
      description: '总秘·用户偏好档案（跨会话）：action=add（text 必填，用户长期偏好：语气/格式/禁令/习惯）| list | remove（id）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'remove'], description: '默认 list' },
          text: { type: 'string', description: '偏好内容（add 必填）' },
          id: { type: 'string', description: '偏好编号 U1（remove 必填）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}) => {
        await ready
        await ensureProfile()
        const action = ['add', 'list', 'remove'].includes(args?.action) ? args.action : (args?.text ? 'add' : 'list')
        if (action === 'add') {
          const text = clip(args?.text, LIMITS.pref)
          if (!text) throw new Error('偏好 text 不能为空')
          if (profile.prefs.some((p) => p.text === text)) return '已有相同偏好。'
          while (profile.prefs.length >= MAX_PREFS) profile.prefs.shift()
          const item = { id: 'U' + profile.next++, text, at: nowIso() }
          profile.prefs.push(item)
          saveProfile()
          return `【总秘·偏好已记】${item.id} ${item.text}（跨会话生效）`
        }
        if (action === 'remove') {
          const key = String(args?.id || '').trim().toUpperCase()
          const before = profile.prefs.length
          profile.prefs = profile.prefs.filter((p) => p.id.toUpperCase() !== key)
          if (profile.prefs.length === before) throw new Error('偏好不存在：' + args?.id)
          saveProfile()
          return `偏好 ${key} 已删除。`
        }
        return profile.prefs.length ? '【总秘·用户偏好】\n' + profile.prefs.map((p) => `${p.id} ${p.text}`).join('\n') : '暂无用户偏好（zongmi_profile(action="add", text="…") 添加）。'
      },
  })

  // ---------------------------------------------------------------- 工具 11：zongmi_close
  registerTool({
      name: 'zongmi_close',
      description: '总秘结项：汇总做完多少、复核结论、拦下的操作，判断能不能交付。交付给用户前调用。',
      parameters: { type: 'object', properties: { note: { type: 'string', description: '结项备注（可选）' } }, additionalProperties: false },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法结项')
        saveState(sid)
        const open = openTasks(s)
        const { done, total } = progressOf(s)
        const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
        const lastReview = currentReview(s)
        const gaps = []
        const preds = s.predictions || []
        for (const g of closePredictGaps(preds)) gaps.push(g)
        if (open.length) gaps.push(`还有 ${open.length} 件没做完：` + open.slice(0, 6).map((t) => `${t.id} ${STATE_LABEL[t.state]} ${t.title}`).join('；'))
        { const openSteps = (s.steps || []).filter((x) => x.status !== 'done'); if (openSteps.length) gaps.push(`还有 ${openSteps.length} 个步骤没完成：` + openSteps.slice(0, 6).map((x) => `${x.id} ${x.title}（${x.status}）`).join('；')) }
        if (lastReview?.verdict === 'reject') gaps.push(`最近复核 ${lastReview.id} 被打回，还没复验：` + clip(lastReview.summary, 80))
        if (lastReview && lastReview.verdict === 'conditional' && lastReview.independence && lastReview.independence !== 'independent') gaps.push(`最近复核 ${lastReview.id} 独立性不足（${lastReview.independence}）：模型身份不明/同模型，不能作为独立复核交付`)
        if (lastReview && lastReview.verdict === 'pass' && lastReview.independence && lastReview.independence !== 'independent') gaps.push(`最近复核 ${lastReview.id} 独立性不足（${lastReview.independence}）`)
        if (!lastReview && s.tasks.length > 0) gaps.push('还没独立复核：重大交付前先 zongmi_review → subagent → record')
        if (open.some((t) => t.state === 'review')) gaps.push('有任务待验收：先 zongmi_task(action="review", verdict="accept"|"reject")')
        for (const t of (s.tasks || [])) { const waiting = unmetDependencies(t, s.tasks || []); if (waiting.length && t.state !== 'todo') gaps.push(`${t.id} 依赖未完成：${waiting.join('、')}`) }
        if (activeVetoes.length) gaps.push(`还有 ${activeVetoes.length} 条拦下的操作没解除：` + activeVetoes.map((v) => v.id).join('、'))
        for (const t of s.tasks) if (t.state === 'done' && !t.evidence && !t.evidenceId) gaps.push(`挂证缺失：${t.id}「${clip(t.title, 20)}」已完成但没有验证证据`)
        for (const t of s.tasks) if (t.state === 'done' && t.evidence && !t.evidenceId && evidenceWeak(t.evidence)) gaps.push(`证据太弱：${t.id}「${clip(t.title, 20)}」只写了结论，须补 diff / 原始输出 / 文件路径`)
        { const stale = staleReviewGap(s); if (stale) gaps.push(stale) }
        const out = ['【总秘·结项】']
        let replayLine = ''
        let closeVerdict = ''
        try {
          const shu = readShu()
          replayLine = closeReplay({ amends: shu.amends, decisions: s.decisions || [], decision: s.decision }).line
          closeVerdict = gaps.length ? '不可交付' : '可交付'
          appendClose({ replay: replayLine, evidence: `验收证据 ${s.tasks.filter((t) => t.evidence).length}/${s.tasks.length}`, gaps: gaps.slice(0, 12), verdict: closeVerdict, note: clip(args?.note, 200) || '' })
        } catch {}
        out.push(`任务：做完 ${done} / 共 ${total}` + (open.length ? `｜没做完 ${open.length}` : '｜全部做完'))
        out.push(`复核：${lastReview ? `${lastReview.id} ${lastReview.verdict} · ${clip(lastReview.summary, 100)}` : '还没复核'}`)
        if (total > 0) {
          const withEv = s.tasks.filter((t) => t.evidence).length
          const noEv = s.tasks.filter((t) => t.state === 'done' && !t.evidence)
          out.push(`验收证据：${withEv}/${s.tasks.length} 件任务挂了证据` + (noEv.length ? '；已完成但缺证据：' + noEv.slice(0, 6).map((t) => t.id).join('、') : ''))
        }
        if (s.decisions?.length) out.push('决策时间线：' + s.decisions.slice(-5).map((d) => `${fmtTime(d.at)} ${d.by || ''} ${clip(d.text, 60)}`).join(' → '))
        { const pl = closePredictLine(preds); if (pl) out.push(pl) }
        if (activeVetoes.length) out.push('拦下的操作：' + activeVetoes.map((v) => `${v.id}(${v.kind})`).join('、'))
        if (args?.note) out.push('备注：' + clip(args.note, 200))
        if (replayLine) out.push('回放：' + replayLine)
        if (replayLine) out.push('敛枢结项：' + closeVerdict + '（回放与验收证据已并入敛枢）')
        try { out.push('决策记录：' + decisionRecord(s)) } catch {}
        try { out.push(reflectReport(s)) } catch {}
        try { logEvent({ type: 'delivery', verdict: gaps.length ? 'blocked' : 'ready', gaps: gaps.length }) } catch {}
        out.push('结论：' + (gaps.length ? '还不能交付——先补齐：\n- ' + gaps.join('\n- ') : '可以交付（交付前对照用户原话逐条核对）'))
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 12：zongmi_premortem
  registerTool({
      name: 'zongmi_premortem',
      description: '总秘·事前验尸：动手前先假设「这事最后黄了」，倒推最可能的失败原因、早期信号与对策；adopt=true 把前几条落成预测（到点验证）。plan 不传用当前方案。',
      parameters: {
        type: 'object',
        properties: {
          plan: { type: 'string', description: '要做的事（不传用当前方案/目标）' },
          adopt: { type: 'boolean', description: '是否把失败原因落成预测（默认 false）' },
          count: { type: 'number', description: '条数（默认 5，最多 8）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        const plan = clip(args?.plan, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const n = Number.isFinite(Number(args?.count)) ? Math.min(8, Math.max(2, Math.floor(Number(args.count)))) : 5
        const list = premortem(plan, n)
        const out = ['【总秘·事前验尸】假设这事最后黄了——' + clip(plan || '（通用）', 60)]
        list.forEach((x, i) => out.push(`${i + 1}. 最可能：${x.failure}\n   早期信号：${x.signal}\n   对策：${x.fix}`))
        if (args?.adopt && s) {
          const made = []
          for (const x of list.slice(0, 3)) {
            const p = addPrediction(s, { text: x.failure, trigger: x.signal, countermeasure: x.fix, type: 'risk', from: 'premortem' })
            if (p) made.push(p)
          }
          if (made.length) { saveState(sid); out.push('已落成预测：' + made.map((p) => p.id).join('、') + '（到点用 zongmi_predict hit/miss 验证）') }
        }
        try { const xt = xiaoShuText(readShu()); if (xt) out.push(xt) } catch {}
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 13：zongmi_tradeoff
  registerTool({
      name: 'zongmi_tradeoff',
      description: '总秘·权衡台：把几个方案按标准打分（默认：见效快/成本低/风险小/可回退/长期值，可自定义 criteria 与 weights），给推荐与「什么情况下该改选」。options 必填。',
      parameters: {
        type: 'object',
        properties: {
          options: { type: 'array', items: { type: 'string' }, description: '候选方案（2-6 个）' },
          criteria: { type: 'array', items: { type: 'string' }, description: '评判标准（可选，默认五条）' },
          weights: { type: 'array', items: { type: 'number' }, description: '各标准权重（可选，默认 1）' },
        },
        required: ['options'],
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}) => {
        const r = scoreTradeoff(args?.options, args?.criteria, args?.weights)
        if (!r.best) return '【总秘·权衡台】没有可打分的方案（请传 options）。'
        const out = ['【总秘·权衡台】标准：' + r.crit.map((c, i) => `${c}×${r.weights[i]}`).join(' · ')]
        r.scored.forEach((o, i) => out.push(`${i + 1}. ${clip(o.text, 40)} → ${o.total} 分（${o.scores.map((v, k) => `${r.crit[k]} ${v}`).join(' / ')}）`))
        out.push(`推荐：${r.best.text}（${r.best.total} 分）`)
        if (r.flip) out.push('改选条件：' + r.flip)
        out.push(panShuText('tradeoff', { options: args?.options, criteria: args?.criteria, weights: args?.weights }))
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 14：zongmi_reframe
  registerTool({
      name: 'zongmi_reframe',
      description: '总秘·升维：把用户这句话往上问一层——真正要达成的目标、杠杆点、十倍版、先停掉什么、一句话结论。用户盯着「怎么做」时先校正「为什么做」。',
      parameters: { type: 'object', properties: { goal: { type: 'string', description: '目标/用户原话（不传用当前方案）' } }, additionalProperties: false },
      output: TOOL_OUTPUT,
      timeoutMs: 12000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        const goal = clip(args?.goal, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const r = reframeGoal(goal)
        return ['【总秘·升维】' + clip(goal || '（通用）', 70), '一句话：' + r.oneLine, '往上一层（真正要的）：' + r.real, '杠杆点：' + r.lever, '十倍版：' + r.tenX, '先停掉：' + r.stop, '用法：升维是想远一步，不是否定用户；说完把落点收回到下一步动作。', panShuText('reframe', { text: goal })].join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 15：zongmi_understand
  registerTool({
      name: 'zongmi_understand',
      description: '总秘·读懂用户：判断用户这句话是否模糊，给出「我这样理解你的话」复述 + 没说清的点 + 2-3 个可能意思让用户一句话挑。text 不传用用户最近原话。',
      parameters: { type: 'object', properties: { text: { type: 'string', description: '用户原话（不传用最近一条用户消息）' } }, additionalProperties: false },
      output: TOOL_OUTPUT,
      timeoutMs: 10000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        const raw = clip(args?.text, LIMITS.userText) || clip(s?.lastUserText || '', LIMITS.userText)
        if (!raw) return '【总秘·读懂用户】没有可分析的话（请传 text）。'
        const r = readIntent(raw)
        if (s) {
          s.reading = { at: nowIso(), raw: clip(raw, 80), guess: r.guess, vague: r.vague, choices: r.choices }
          if (sid) saveState(sid)
        }
        const out = ['【总秘·读懂用户】用户原话：' + clip(raw, 80), '我这样理解：' + r.guess]
        out.push(r.vague ? `⚠ 表达比较宽：${r.missing || '范围可大可小'}` : '意思还算清楚，可以直接干')
        if (r.vague) out.push('可能的几种意思（让用户一句话挑）：' + r.choices.map((c, i) => `${i + 1}. ${c}`).join('  ') + '｜回复开头先复述「你要的是…，对吗？」再动手')
        out.push(panShuText('understand', { text: raw }))
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 15b：zongmi_clarify（内嵌提问引导）
  registerTool({
      name: 'zongmi_clarify',
      description: '总秘·需求确认（内嵌提问引导）：action=ask 生成目标/交付物/范围/验收/注意等关键问题（带推断选项）与任务说明草稿；action=answer 写入用户回答并确认任务说明；action=show 查看；action=skip 跳过。确认后 zongmi_brief 自动采用这份任务说明。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['ask', 'answer', 'show', 'skip'], description: '默认 ask' },
          raw: { type: 'string', description: 'ask 用：用户原话（缺省用最近一条用户消息）' },
          answers: { type: 'object', additionalProperties: true, description: 'answer 用：按问题 id 的回答，如 {goal:"full", acceptance:"test"}，也可传 free 文本' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 10000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec, { register: true })
        if (!s) throw new Error('当前没有会话 ID，无法做需求确认')
        const action = ['ask', 'answer', 'show', 'skip'].includes(args?.action) ? args.action : 'ask'
        const panLine = () => '\n' + panShuText('clarify', { text: clip(args?.raw, LIMITS.userText) || s.lastUserText || '' }, { questions: s.clarify?.questions || [], brief: s.clarify?.brief || null })
        if (action === 'ask') {
          const raw = clip(args?.raw, LIMITS.userText) || clip(s.lastUserText || '', LIMITS.userText)
          let vague = false
          try { vague = readIntent(raw).vague } catch {}
          const cl = buildClarify(raw, { vague })
          s.clarify = cl
          saveState(sid)
          const lines = ['【总秘·需求确认】先问清再动手（内嵌提问引导）']
          lines.push('我理解你要的：' + (raw ? `「${clip(raw, 80)}」` : '（还没记录原话，请把用户的话传 raw）'))
          cl.questions.forEach((q, i) => {
            lines.push(`${i + 1}. ${q.question}${q.default ? '（默认：' + q.default + '）' : ''}`)
            if (q.skipEffect) lines.push(`   跳过后果：${q.skipEffect}`)
            q.options.forEach((o, j) => lines.push(`   ${String.fromCharCode(65 + j)}. ${o.label}${o.desc ? '（' + o.desc + '）' : ''}  [${o.key}]`))
          })
          lines.push('下一步：用 ask_user_question（或 dsh-ui 选择题卡片）把上面问题给用户选，最多 5 个；用户答完后调用 zongmi_clarify(action="answer", answers={goal:..., answer...}) 确认任务说明，再 zongmi_brief 开工。用户不想回答就用 action="skip"。确认前不要动手。')
          return lines.join('\n') + panLine()
        }
        if (action === 'skip') {
          if (!s.clarify) s.clarify = buildClarify(s.lastUserText || '')
          s.clarify.skipped = true
          saveState(sid)
          return '【总秘·需求确认】已跳过；直接按原话 zongmi_brief 开工（拿不准仍可先问一句）。' + panLine()
        }
        if (action === 'show') {
          return ('【总秘·需求确认】' + (s.clarify ? clarifySummary(s.clarify) : '还没有需求确认记录。用 zongmi_clarify(action="ask") 生成。')) + panLine()
        }
        if (!s.clarify?.questions?.length) s.clarify = buildClarify(clip(args?.raw, LIMITS.userText) || s.lastUserText || '')
        applyClarify(s.clarify, args?.answers && typeof args.answers === 'object' ? args.answers : {})
        saveState(sid)
        const b = s.clarify.brief
        const lines = ['【总秘·需求确认】任务说明已确认，zongmi_brief 会自动采用：']
        lines.push('目标：' + b.goal)
        if (b.deliverable) lines.push('交付物：' + b.deliverable)
        if (b.constraints) lines.push('范围限制：' + b.constraints)
        if (b.acceptance) lines.push('验收标准：' + b.acceptance)
        if (b.avoid) lines.push('不碰：' + b.avoid)
        if (b.assumptions) lines.push('注意：' + b.assumptions)
        lines.push('下一步：调用 zongmi_brief（不用再传 goal/acceptance，会自动带上任务说明）再开工。')
        return lines.join('\n') + panLine()
      },
  })

  // ---------------------------------------------------------------- 工具：zongmi_steps（树形步骤）
  registerTool({
      name: 'zongmi_steps',
      description: '总秘·树形步骤：管理 1 / 1.1 / 1.2 层级的执行步骤与状态（todo 待执行 / doing 执行中 / done 已完成 / failed 失败 / verify 待验证）。action=list 列出进度；add 加步骤（title 必填，parent 可选）；start 开始；done 完成（子步骤须全完成）；submit 送验；verify 验收（pass=true 需 evidence）；fail 标失败；retry 重试；remove 删除未完成叶子。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'add', 'start', 'done', 'submit', 'verify', 'fail', 'retry', 'remove'], description: '默认 list' },
          title: { type: 'string', description: 'add 用：步骤标题' },
          parent: { type: 'string', description: 'add 用：父步骤编号（如 "1"；省略为顶层）' },
          id: { type: 'string', description: 'start/done/submit/verify/fail/retry/remove 用：步骤编号（如 "1.1"）' },
          note: { type: 'string', description: '可选：备注/失败原因' },
          evidence: { type: 'string', description: 'verify 用：通过验收的证据（命令输出/文件路径/diff）；pass=true 时必填' },
          pass: { type: 'boolean', description: 'verify 用：true 通过（默认）| false 打回' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 8000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec, { register: true })
        if (!s) throw new Error('当前没有会话 ID，无法操作步骤')
        const action = String(args?.action || 'list')
        s.steps = normalizeSteps(s.steps)
        const id = String(args?.id || '')
        let steps = s.steps
        let step = null
        if (action === 'add') { const r = addStep(steps, { title: args?.title, parent: args?.parent, note: args?.note }); steps = r.steps; step = r.step }
        else if (action === 'start') { const r = startStep(steps, id); steps = r.steps; step = r.step }
        else if (action === 'done') { const r = doneStep(steps, id, { note: args?.note, evidence: args?.evidence }); steps = r.steps; step = r.step }
        else if (action === 'submit') { const r = requestVerify(steps, id); steps = r.steps; step = r.step }
        else if (action === 'verify') { const r = verifyStep(steps, id, { pass: args?.pass !== false, evidence: args?.evidence, note: args?.note }); steps = r.steps; step = r.step }
        else if (action === 'fail') { const r = failStep(steps, id, { note: args?.note }); steps = r.steps; step = r.step }
        else if (action === 'retry') { const r = retryStep(steps, id); steps = r.steps; step = r.step }
        else if (action === 'remove') { const r = removeStep(steps, id); steps = r.steps; step = r.step }
        else if (action !== 'list') throw new Error(`未知 action：${action}`)
        s.steps = steps
        if (action !== 'list') await saveState(sid)
        const p = stepProgress(steps)
        const head = action === 'list'
          ? '【总秘·步骤】'
          : `【总秘·步骤 ${action}】${step?.id || ''} ${step?.title || ''}${step ? ' → ' + (step.status || '') : ''}`
        return head + '\n' + renderSteps(steps) + (p.total > 0 ? '' : '\n用 zongmi_steps(action="add", title="…") 建 1 → 1.1 层级步骤。')
      },
  })

  // ---------------------------------------------------------------- 工具 15c：zongmi_agents（AgentTeams 派遣）
  registerTool({
      name: 'zongmi_agents',
      description: '总秘·agents 派遣：action=list 看 AgentTeams 可用情况与已学能力；action=plan 按当前任务生成 agent_teams_create(approval="required") 可执行派遣单（内置纪律：简单/少量任务不建议派，任务≥3件、复杂或用户明确要求并行才派，避免白耗 tokens）；action=learn 把 agent 产出/做法写进总秘记忆（text 必填）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'plan', 'learn'], description: '默认：有 text 用 learn，有 tasks 用 plan，否则 list' },
          goal: { type: 'string', description: 'plan 用：任务目标（可省，用当前方案/用户原话）' },
          tasks: { type: 'array', description: 'plan 用：任务数组（字符串或 {title,detail,assignee,input,output,acceptance,files,dependsOn}；缺省用当前未完成任务）', items: { anyOf: [{ type: 'string' }, { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, input: { type: 'string' }, output: { type: 'string' }, acceptance: { type: 'string' }, files: { type: 'array', items: { type: 'string' } }, dependsOn: { type: 'array', items: { type: 'string' } } }, required: ['title'] }] } },
          name: { type: 'string', description: 'plan 用：团队名（可省）' },
          description: { type: 'string', description: 'plan 用：团队目的（可省）' },
          complex: { type: 'boolean', description: 'plan 用：任务复杂但件数少时也可强制派' },
          text: { type: 'string', description: 'learn 用：agent 产出/做法摘要' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 12000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec, { register: true })
        if (!s) throw new Error('当前没有会话 ID，无法操作 agents')
        const caps = () => (s.memory || []).filter((m) => (m.tags || []).includes(CAPABILITY_TAG))
        const action = ['list', 'plan', 'learn'].includes(args?.action) ? args.action : (args?.text ? 'learn' : (args?.tasks ? 'plan' : 'list'))
        if (action === 'list') {
          let version = ''
          try {
            const home = process.env.DSH_HOME || join(homedir(), '.dsh')
            for (const pn of ['web', 'desktop']) {
              const pkg = JSON.parse(readFileSync(join(home, 'profiles', pn, 'node_modules', '@nanmicoder', 'dsh-agent-teams', 'package.json'), 'utf8'))
              if (pkg?.version) { version = pkg.version; break }
            }
          } catch {}
          return formatAgentList({ installed: pluginInstalled('@nanmicoder/dsh-agent-teams'), version, caps: caps() })
        }
        if (action === 'learn') {
          const text = clip(args?.text, 500)
          if (!text) throw new Error('text 不能为空：把 agent 的产出/做法摘要传进来')
          const m = addMemory(s, formatCapability(text), ['agent-teams', CAPABILITY_TAG])
          pushEvent(s, 'memory', `学到 ${m.id}：${clip(m.text, 36)}`)
          await saveState(sid)
          return `【总秘·已学】${m.text}`
        }
        const goal = clip(args?.goal, 200) || clip(s.decision?.goal || s.lastUserText || '', 200)
        const rawTasks = Array.isArray(args?.tasks) && args.tasks.length
          ? args.tasks
          : openTasks(s).map((t) => ({ title: t.title, detail: t.detail, input: t.input, output: t.output, acceptance: t.acceptance }))
        const list = rawTasks.length ? rawTasks : (goal ? [{ title: goal }] : [])
        if (!list.length) throw new Error('没有可派遣的任务：先 zongmi_brief 开工或传 tasks')
        const assessment = assessTask({ goal, tasks: list, complex: args?.complex === true })
        const decision = { use: assessment.use, count: assessment.count, reason: assessment.reason }
        const plan = buildAgentPlan({ goal, tasks: list, name: args?.name, description: args?.description, count: decision.count })
        let registered = ''
        if (decision.use && !plan.invalid) {
          const idMap = new Map()
          let added = 0
          let addedSteps = 0
          for (const pt of plan.plan.tasks) {
            const subject = clip(pt.subject, LIMITS.title)
            let t = s.tasks.find((x) => x.title === subject)
            if (!t) {
              const st = addStep(s.steps, { title: subject })
              s.steps = st.steps
              t = addTask(s, { title: subject, detail: pt.description, stepId: st.step.id })
              added++
              addedSteps++
            } else if (!t.stepId) {
              const st = addStep(s.steps, { title: subject })
              s.steps = st.steps
              t.stepId = st.step.id
              addedSteps++
            }
            idMap.set(pt.id, t.id)
          }
          for (const pt of plan.plan.tasks) {
            const t = s.tasks.find((x) => x.id === idMap.get(pt.id))
            if (!t || !Array.isArray(pt.dependencies) || !pt.dependencies.length) continue
            t.dependsOn = [...new Set(pt.dependencies.map((d) => idMap.get(d)).filter(Boolean))]
          }
          if (added || addedSteps) saveState(sid)
          registered = `\n【已登记计划】新建 ${added} 个任务、${addedSteps} 个步骤（stepId 已关联）；审批后成员执行，每步用 zongmi_steps/zongmi_task 推进，验收通过自动完成步骤。`
        }
        if (decision.use) pushEvent(s, 'agents', `派遣单：${clip(goal, 40)}`)
        return formatAgentPlan({ plan, decision, goal, tasks: list }) + '\n' + formatAssessment(assessment) + registered
      },
  })

  // ---------------------------------------------------------------- 工具 16：zongmi_export
  registerTool({
      name: 'zongmi_export',
      description: '总秘·跨软件导出：返回可粘贴到任意 Agent 软件（Claude Code / Cursor / Codex / Gemini CLI / Cline / Windsurf 等）的通用总秘提示词；target 可选，给出该软件该放哪个文件。',
      parameters: {
        type: 'object',
        properties: {
          target: { type: 'string', description: '目标软件（可选）' },
          format: { type: 'string', enum: ['prompt', 'soul'], description: 'prompt（默认）：跨软件提示词；soul：zongmi-soul 收敛包' },
          action: { type: 'string', enum: ['export', 'import'], description: 'soul 用：export（默认）| import' },
          payload: { type: 'string', description: 'soul import 用：收敛包 JSON 文本' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 12000,
      execute: async (args = {}) => {
        if (args?.format === 'soul') {
          if (args?.action === 'import') {
            let soul
            try { soul = JSON.parse(String(args?.payload || '')) } catch { throw new Error('payload 不是有效 JSON') }
            const r = importSoul(soul, undefined, { home: homeId() })
            return `【总秘·收敛包导入】${r.empty ? '他人导入（空壳）' : '同源导入'}：写入 ${r.imported} 条；${r.note}`
          }
          const soul = exportSoul(readShu(), { home: homeId() })
          return '【总秘·收敛包】zongmi-soul.json（复制后可在其他环境 import）\n' + JSON.stringify(soul, null, 2)
        }
        const t = clip(args?.target, 40)
        if (t) {
          const a = adapterContent(t)
          return `【总秘·接入文件】${a.target} → 放到 ${a.file}\n\n${a.content}`
        }
        return ['【总秘·PORTABLE 提示词】（整段复制到任意软件的系统提示/规则文件即可）', '', PORTABLE_PROMPT].join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 18：zongmi_foresee（用户下一步推演）
  registerTool({
      name: 'zongmi_foresee',
      description: '总秘·用户下一步推演：根据用户原话、当前方案与会话上下文，推演用户接下来最可能做的行为/操作、原因、苗头信号和可以提前做的准备。只是推测不是事实；adopt=true 可把前几条落成预测。text 缺省用用户最近原话。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '用户原话/要推演的文本（可省：缺省用用户最近原话+当前方案）' },
          count: { type: 'number', description: '条数（默认 3，2-5）' },
          adopt: { type: 'boolean', description: '把前几条落成预测（默认 false）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        const raw = clip(args?.text, 300) || foreseeTopic(s) || [s?.decision?.goal, s?.decision?.text].filter(Boolean).join(' ')
        const n = Number.isFinite(Number(args?.count)) ? Math.min(5, Math.max(2, Math.floor(Number(args.count)))) : 3
        const list = foreseeNext(raw, n, foreseeState(s))
        const out = ['【总秘·用户下一步推演】依据：' + clip(raw || '（通用）', 70)]
        list.forEach((x, i) => out.push(`${i + 1}. 可能会${x.action}\n   为什么：${x.why}｜苗头：${x.cue}｜提前准备：${x.prep}`))
        if (args?.adopt && s) {
          const made = []
          for (const x of list.slice(0, 3)) {
            const p = addPrediction(s, { text: `用户可能会${x.action}`, trigger: x.cue, countermeasure: x.prep, type: 'chance', from: 'foresee' })
            if (p) made.push(p)
          }
          if (made.length) { saveState(sid); out.push('已落成预测：' + made.map((p) => p.id).join('、') + '（到点用 zongmi_predict hit/miss 验证）') }
        }
        try { const xt = xiaoShuText(readShu()); if (xt) out.push(xt) } catch {}
        out.push('说明：以上是根据现有信息做的推测，不是事实；挑最像的 1-2 条提前准备即可。')
        return out.join('\n')
      },
  })

  // ---------------------------------------------------------------- 工具 19：zongmi_context（上下文压缩 / 检索）
  registerTool({
      name: 'zongmi_context',
      description: '总秘·上下文管理：status 看当前上下文占用（消息数/估算 tokens/已存摘要）；compact 把当前上下文要点压缩成摘要存入本会话状态（brief 可传模型整理的要点，缺省自动从方案/任务/预测/记忆生成）；search 在摘要、记忆、任务、预测、事件里按关键词检索；recall 读回已存摘要；clear 清空摘要。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['status', 'compact', 'search', 'recall', 'clear', 'stage', 'stages'], description: '默认 status；stage 生成阶段摘要，stages 读最近阶段摘要' },
          brief: { type: 'string', description: 'compact 用：要保存的要点摘要（≤450 字）；缺省自动生成' },
          query: { type: 'string', description: 'search 用：关键词' },
          limit: { type: 'number', description: 'search 用：最多几条（默认 8，最多 20）' },
        },
        additionalProperties: false,
      },
      output: TOOL_OUTPUT,
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作上下文')
        const action = ['status', 'compact', 'search', 'recall', 'clear', 'stage', 'stages'].includes(args?.action) ? args.action : 'status'
        const cs = s.ctxStats || null
        if (action === 'status') {
          const out = ['【总秘·上下文】']
          if (cs?.stale) out.push('占用待重测，不沿用压缩前的数字。')
          else if (cs) out.push(`当前约 ${cs.msgs || 0} 条消息 · ≈${fmtTokens(cs.tokens || 0)} tokens · 工具结果 ${cs.toolMsgs || 0} 条（${fmtTime(cs.at)} 更新）`)
          else out.push('还没统计到上下文占用（下一轮 pre-step 会更新）')
          out.push(`已存摘要：${s.contextBrief?.brief ? `有（${s.contextBrief.brief.length} 字，${fmtTime(s.contextBrief.at)}${s.contextBrief.auto ? '，自动' : ''}${s.contextBrief.autoCount ? ` ×${s.contextBrief.autoCount}` : ''}）` : '无'}`)
          if (s.contextBrief?.brief) out.push('摘要开头：' + clip(s.contextBrief.brief, 120))
          out.push(compactFeedback(s))
          return out.join('\n')
        }
        if (action === 'compact') {
          const prevLen = s.contextBrief?.brief?.length || 0
          const brief = clip(args?.brief, 450) || autoContextBrief(s)
          setBrief(s, brief)
          pushEvent(s, 'context', `生成本地摘要（${brief.length} 字）`)
          const saved = await saveState(sid)
          return `【总秘·本地摘要】${saved ? '已保存' : '仅在内存中'} ${brief.length} 字，未压缩历史\n对照：摘要 ${prevLen} 字 → ${brief.length} 字\n保留：方案 / 未完成任务 / 验收 / 复核 / 预测 / 摘要要点\n丢了：对话历史不删，只存本地要点摘要\n取回：zongmi_context(action="recall")（${brief.length} 字）\n要真正缩上下文：面板「压缩上下文（/compact）」按钮或 /compact\n摘要：${brief}`
        }
        if (action === 'search') {
          const q = clip(args?.query, 60)
          if (!q) return '【总秘·上下文检索】请传 query 关键词。'
          const lim = Number.isFinite(Number(args?.limit)) ? Math.min(20, Math.max(1, Math.floor(Number(args.limit)))) : 8
          const hits = []
          const pushHit = (kind, text) => { if (text && String(text).toLowerCase().includes(q.toLowerCase()) && hits.length < lim) hits.push(`[${kind}] ${clip(text, 120)}`) }
          pushHit('摘要', s.contextBrief?.brief)
          for (const m of s.memory) pushHit('记忆', m.text)
          for (const t of s.tasks) pushHit('任务', `${t.title} ${t.detail || ''} ${t.note || ''}`)
          for (const p of s.predictions) pushHit('预测', `${p.text} ${p.trigger || ''}`)
          for (const e of s.events) pushHit('动态', e.text)
          for (const d of s.decisions) pushHit('旧方案', `${d.text} ${d.goal || ''}`)
          return hits.length ? `【总秘·上下文检索】「${q}」命中 ${hits.length} 条：\n` + hits.join('\n') : `【总秘·上下文检索】「${q}」没找到相关记录。`
        }
        if (action === 'recall') {
          return s.contextBrief?.brief
            ? `【总秘·上下文摘要】（${fmtTime(s.contextBrief.at)}）\n${s.contextBrief.brief}`
            : '【总秘·上下文】还没存过摘要。用 zongmi_context(action="compact") 生成一份。'
        }
        if (action === 'stage') {
          const sum = buildStageSummary(s, clip(args?.brief, 450))
          s.stageSummaries = [...(s.stageSummaries || []), sum].slice(-20)
          pushEvent(s, 'context', `阶段摘要 ${sum.text.length} 字`)
          await saveState(sid)
          return `【总秘·阶段摘要】${sum.text}`
        }
        if (action === 'stages') {
          const list = s.stageSummaries || []
          if (!list.length) return '【总秘·阶段摘要】还没有阶段摘要。先 zongmi_context(action="stage") 生成一份。'
          const last = list[list.length - 1]
          return `【总秘·阶段摘要·最近】${fmtTime(last.at)}${last.phase ? ' · ' + last.phase : ''}\n${last.text}`
        }
        s.contextBrief = null
        pushEvent(s, 'context', '清空上下文摘要')
        if (sid) saveState(sid)
        return '【总秘·上下文】已清空摘要。'
      },
  })

  // ---------------------------------------------------------------- 工具 17：zongmi（自检）
  registerTool({
      name: 'zongmi',
      description: '总秘自检：检查 guard / pre-step / before-send / 面板 / 胶囊 / 技能 / 存储 / 配置，返回诊断文本。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: TOOL_OUTPUT,
      timeoutMs: 20000,
      execute: async (_args = {}, exec) => {
        const { s } = await withSession(exec)
        await ready
        await ensureProfile()
        const cfg = liveConfig()
        const extra = probePackages()
        const lines = [
          '【总秘·自检】',
          `guard：${probe.guardInstalled ? '已安装' : '未安装'}（调用 ${probe.guardCalls} · 拒绝 ${probe.guardDenied}）`,
          `pre-step：${probe.preStepRegistered ? '已注册' : '未注册'}（触发 ${probe.preStepCalls} · 注入 ${probe.preStepInjected}）`,
          `session/event：${probe.sessionEventRegistered ? '已注册' : '未注册'}（收到 ${probe.sessionEvents}）`,
          `before-send：${probe.beforeSendRegistered ? '已注册' : '未注册'}（触发 ${probe.beforeSendFired}）`,
          `工具 ${probe.tools} 个 · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'} · 技能 ${probe.skill ? '✓' : '✗'}`,
          `构建：${BUILD_TAG} · 实时任务 jobs ${jobsSvc || optional(ctx, 'jobs') ? '✓' : '待注入'} · 原生压缩 ${compactionSvc ? '✓' : '待注入'}`,
          `宿主：${getDshGo() ? 'dshGo 桥（Maple Code / DSH-Go）' : 'DSH / 其他（无 dshGo 桥）'} · 平台适配：${hostPlatform().label}（${hostPlatform().platform}）· 存储：${getDshGo()?.storage ? 'dshGo 存储' : (fileStoreOf() ? '本地文件 ' + fileStoreOf().dir : '不可用（仅内存）')}`,
          `缓存会话 ${cache.size} · 主会话 ${mainSessions.size} · 动态目录 ${extra.length} 个额外包 · 自动开工 ${probe.autoBoots} 次`,
          `配置：复核每 ${cfg.reviewEverySteps} 轮 · 复核者 ${cfg.reviewer} · 自动延伸${cfg.autoExtend ? '开' : '关'} · 红线${cfg.redline ? '开' : '关'} · 模式 ${cfg.mode} · 决策权 ${cfg.autonomy} · 权限 ${cfg.authority} · 延伸提醒 ${fmtTokens(cfg.warnTokens)}`,
        ]
        if (s) lines.push(`本会话：开工${s.bootstrapped ? '是' : '否'} · 任务 ${s.tasks.length} · 拦下 ${s.vetoes.filter((v) => v.status === 'active').length} · 预测 ${s.predictions.length} · 复核 ${s.reviews.length} · 存储≈${stateBytes(s)} 字节`)
        try { lines.push(`全局：偏好 ${profile.prefs.length} 条`) } catch {}
        if (probe.lastError) lines.push('最近错误：' + clip(probe.lastError, 200))
        lines.push('总秘不可关闭：要停用只能在宿主插件管理里禁用/卸载 ciyuan-zongmi 插件本体（Maple Code：设置→插件）。')
        return lines.join('\n')
      },
  })

  // ---------------------------------------------------------------- /总秘自检（零依赖自检，只检查不改代码）
  function runSelfcheck() {
    const root = fileURLToPath(new URL('.', import.meta.url))
    const lines = []
    const problems = []
    const core = ['index.js', 'package.json', 'plugin-entry.json', 'lib', 'pstack', 'scripts']
    const missing = core.filter((p) => !existsSync(join(root, p)))
    lines.push(`核心文件：${missing.length ? '缺 ' + missing.join('、') : '齐全'}`)
    if (missing.length) problems.push('缺少核心文件：' + missing.join('、'))

    const staticScript = join(root, 'scripts', 'verify-static.mjs')
    if (existsSync(staticScript)) {
      let out = ''
      try {
        out = execFileSync(process.execPath, ['scripts/verify-static.mjs'], { cwd: root, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] })
      } catch (e) { out = String(e?.stdout || '') + String(e?.stderr || '') }
      const m = /STATIC:\s*(\d+)\s*pass\s*\/\s*(\d+)\s*fail/.exec(out)
      lines.push(`静态检查：${m ? `${m[1]} 通过 / ${m[2]} 失败` : '未得到结果'}`)
      if (!m || Number(m[2]) > 0) problems.push('静态检查未全过（跑 npm run test:static 查看 FAIL 行）')
    } else {
      lines.push('静态检查：未提供 scripts/verify-static.mjs（未执行）')
      problems.push('缺少 scripts/verify-static.mjs')
    }

    let testFiles = []
    try {
      testFiles = readdirSync(join(root, 'test'))
        .filter((f) => f.endsWith('.test.mjs') && !f.includes('api-integration'))
        .sort().map((f) => 'test/' + f)
    } catch {}
    if (testFiles.length) {
      const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...testFiles], {
        cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, ZONGMI_SELFCHECK: '1' },
      })
      const out = String(r.stdout || '') + String(r.stderr || '')
      const n = (re) => { const m = re.exec(out); return m ? Number(m[1]) : null }
      const tests = n(/^# tests (\d+)/m), pass = n(/^# pass (\d+)/m), fail = n(/^# fail (\d+)/m), skipped = n(/^# skipped (\d+)/m)
      lines.push(`离线测试：总数 ${tests ?? '?'} · 通过 ${pass ?? '?'} · 失败 ${fail ?? '?'} · 跳过 ${skipped ?? '?'}`)
      if (r.status !== 0 || fail !== 0 || tests === 0) problems.push('离线测试未全过')
    } else {
      lines.push('离线测试：测试文件未随包提供（未执行）')
      problems.push('找不到 test/*.test.mjs，无法运行自检测试')
    }

    try {
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      const pe = JSON.parse(readFileSync(join(root, 'plugin-entry.json'), 'utf8'))
      lines.push(`工具注册：${probe.tools} 个 · guard ${probe.guardInstalled ? '✓' : '✗'} · pre-step ${probe.preStepRegistered ? '✓' : '✗'}`)
      lines.push(`版本：${pkg.version}（与 plugin-entry ${pe.version} ${pe.version === pkg.version ? '一致' : '不一致'}）`)
      if (pe.version !== pkg.version) problems.push('package.json 与 plugin-entry.json 版本不一致')
      if (!probe.guardInstalled) problems.push('guard 未注册')
    } catch (e) { problems.push('入口配置读取失败：' + (e?.message ?? e)) }

    const ok = problems.length === 0
    return {
      ok,
      text: `【总秘·自检】\n${lines.join('\n')}\n问题清单：${ok ? '无' : '\n- ' + problems.join('\n- ')}\n修复建议：${ok ? '无需修复。' : '先跑 npm run test:static / npm run test:core 定位；缺文件请重新完整安装；改完再 /总秘自检。'}`,
    }
  }

  // ---------------------------------------------------------------- /zongmi 命令（没有 off）
  function selfcheckLine(s) {
    return `【总秘·自检】构建 ${BUILD_TAG} · guard ${probe.guardInstalled ? '✓' : '✗'}（拒绝 ${probe.guardDenied}）· pre-step ${probe.preStepRegistered ? '✓' : '✗'}（注入 ${probe.preStepInjected}）· before-send ${probe.beforeSendRegistered ? '✓' : '✗'} · session/event ${probe.sessionEventRegistered ? '✓' : '✗'} · 工具 ${probe.tools} · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'} · 技能 ${probe.skill ? '✓' : '✗'} · 存储 ${getStorage() ? '可用' : '不可用'} · 动态目录 ${probePackages().length} 个 · 本会话任务 ${s.tasks.length}/拦下 ${s.vetoes.filter((v) => v.status === 'active').length}/预测 ${s.predictions.filter((p) => p.status === 'open').length}`
  }

  const HELP_TEXT = [
    '总秘 /zongmi 命令：',
    'status                         状态总览',
    'brief [目标]                    记下目标（下条消息助手先 zongmi_brief 开工）',
    'decide <文本>                   用户拍板：覆盖当前方案',
    'veto <关键词>|<原因>            添加用户硬否决（参数含关键词的工具调用会被 guard 拦下）',
    'release <Vn|redline:id>         解除否决 / 单次放行内置红线（本会话）',
    'predict <文本>                  添加预测',
    'orchestrate [任务]              插件调度单',
    'review                          最近复核状态',
    'memory <文本>                   记会话记忆',
    'profile add <文本>|list|remove <id>  用户偏好（跨会话）',
    'close                           结项检查',
    'understand [原话]               读懂用户（复述 + 可能意思）',
    'tradeoff a|b|c                  权衡打分',
    'premortem [事]                  事前验尸',
    'reframe [事]                    升维',
    'foresee [原话]                  推演用户接下来可能的行为与操作（仅作推测）',
    '（另：/tp-download pause|resume <job-id> 暂停/继续后台下载；pause-all / resume-all 全部）',
    'context [status|compact <要点>|search <词>|recall|clear]  上下文压缩管理',
    'export                          导出通用总秘提示词',
    'authority                       查看总秘权限（执行权/操作权）',
    'grant [exec|operate]            授予总秘执行权/操作权（默认已全授）',
    'revoke [exec|operate]           收回总秘执行权/操作权（收回后动手前先请示）',
    '（不带子命令）                  自检 + 状态总览（等同 doctor + status）',
    'doctor                          只输出自检摘要',
    '总秘自检                        零依赖自检：核心文件/语法/配置/工具注册 + 离线测试（/总秘自检）',
    'help                            本帮助',
    '（没有 off：总秘不可关闭，只能在设置→插件里禁用 ciyuan-zongmi 插件本体。）',
  ].join('\n')

  try {
    ctx.inject(['commands'], (cmdCtx) => {
    try {
    cmdCtx.effect(() => cmdCtx.commands.register({
      name: '总秘自检',
      description: '总秘自检：检查核心文件、语法/配置、工具注册并运行离线测试，输出问题清单与修复建议（只检查不改代码）',
      input: { hint: '' },
      handler: async () => {
        try { const r = runSelfcheck(); return { kind: r.ok ? 'success' : 'error', text: r.text } } catch (e) { return { kind: 'error', text: `【总秘·自检】执行失败：${e?.message ?? e}` } }
      },
    }))
    cmdCtx.effect(() => cmdCtx.commands.register({
      name: 'zongmi',
      description: '总秘：status | brief | decide <文本> | veto <关键词>|<原因> | release <id> | predict <文本> | orchestrate [任务] | review | close | memory <文本> | profile | understand | tradeoff | premortem | reframe | export | authority | grant | revoke | doctor | help',
      input: { hint: '（默认自检）| status | decide <文本> | veto <关键词>|<原因> | release <id> | help' },
      handler: async (invocation, extra) => {
        try {
          const inv = typeof invocation === 'string' ? { rawInput: invocation } : (invocation && typeof invocation === 'object' ? invocation : {})
          const sid = inv?.agent?.session?.id || inv?.agent?.id || inv?.session?.id || inv?.scope?.sessionId
            || extra?.agent?.session?.id || extra?.session?.id || extra?.scope?.sessionId || ''
          const raw = String(inv.rawInput ?? inv.input ?? inv.args ?? inv.text ?? '').trim()
          const m = /^(\S*)\s*([\s\S]*)$/.exec(raw) || []
          const sub = (m[1] || 'selfcheck').toLowerCase()
          const arg = (m[2] || '').trim()
          if (sub === 'help') return { kind: 'success', text: HELP_TEXT }
          if (sub === 'off' || sub === 'disable' || sub === 'stop' || sub === 'close-plugin') {
            return { kind: 'error', text: '总秘不可关闭：没有关闭命令（/zongmi off 无效），也不会被模型在本会话关掉。唯一停用方式：在 Maple Code「设置→插件」里禁用或卸载 ciyuan-zongmi 插件本体。' }
          }
          if (!sid) return { kind: 'error', text: '当前没有会话，无法执行总秘命令。' }
          registerMainSid(sid, inv?.agent ? inv : (extra && typeof extra === 'object' ? extra : inv))
          await ready
          await ensureProfile()
          const s = await loadSession(sid)

          if (sub === 'status') { s.bootstrapped = true; saveState(sid); return { kind: 'success', text: statusText(sid, s) } }
          if (sub === 'selfcheck') { s.bootstrapped = true; saveState(sid); return { kind: 'success', text: statusText(sid, s) + '\n' + selfcheckLine(s) } }
          if (sub === 'doctor') { saveState(sid); return { kind: 'success', text: selfcheckLine(s) } }
          if (sub === 'authority') {
            const a = authOf(s)
            const tail = a.exec && a.operate ? '（直接动手，不用再问）' : (!a.exec && !a.operate ? '（动手前先请示）' : (!a.exec ? '（拍板前先请示）' : '（只给方案，不改东西）'))
            return { kind: 'success', text: `总秘权限：执行权 ${a.exec ? '✓' : '✗'} · 操作权 ${a.operate ? '✓' : '✗'}${tail}` }
          }
          if (sub === 'grant' || sub === 'revoke') {
            const val = sub === 'grant'
            const what = (arg || '').toLowerCase()
            if (!s.grant || typeof s.grant !== 'object') s.grant = { exec: true, operate: true }
            if (!what || what === 'all' || what === '全部') { s.grant.exec = val; s.grant.operate = val }
            else if (what === 'exec' || what === '执行' || what === '执行权') s.grant.exec = val
            else if (what === 'operate' || what === '操作' || what === '操作权') s.grant.operate = val
            else return { kind: 'error', text: '用法：/zongmi grant|revoke [exec|operate]' }
            s.grant.at = nowIso()
            pushEvent(s, 'authority', `权限${val ? '授予' : '收回'}：${what || '全部'}`)
            try { logEvent({ type: 'authority', exec: s.grant.exec, operate: s.grant.operate }) } catch {}
            saveState(sid)
            return { kind: 'success', text: `已${val ? '授予' : '收回'}总秘${what || '执行权与操作权'}：执行权 ${s.grant.exec ? '✓' : '✗'} · 操作权 ${s.grant.operate ? '✓' : '✗'}` }
          }
          if (sub === 'authorize') {
            const seg = String(arg || '').trim().split(/\s+/)
            const kind = String(seg[0] || '').toLowerCase()
            const target = seg.slice(1).join(' ').trim()
            try {
              s.onceGrants = grantOnceAuth(Array.isArray(s.onceGrants) ? s.onceGrants : [], { kind, target })
              saveState(sid)
              pushEvent(s, 'authority', `一次性授权：${kind} → ${target}`)
              return { kind: 'success', text: `已登记一次性授权：${kind} · 目标「${target}」。只生效一次（目标必须匹配），用后即消耗。` }
            } catch (e) {
              return { kind: 'error', text: (e && e.message) || '一次性授权失败' }
            }
          }
          if (sub === 'brief') {
            if (arg) s.lastUserText = clip(arg, LIMITS.userText)
            saveState(sid)
            return { kind: 'success', text: arg ? `总秘已记下目标：「${clip(arg, 120)}」。下一条消息先让助手调用 zongmi_brief 开工，再动手。` : '直接把需求发给助手即可：总秘门禁会要求它先 zongmi_brief 开工。' }
          }
          if (sub === 'decide') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi decide <新方案文本>' }
            s.bootstrapped = true
            const prev = s.decision
            if (prev && prev.status === 'active' && prev.text !== clip(arg, LIMITS.decision)) { snapshotDecision(s, 'user'); s.amends = (s.amends || 0) + 1 }
            s.decision = {
              at: nowIso(), text: clip(arg, LIMITS.decision), goal: prev?.goal || '', intent: prev?.intent || '',
              acceptance: prev?.acceptance || '', forbidden: prev?.forbidden || [], status: 'active', source: 'user_cmd',
            }
            pushEvent(s, 'decide', `用户拍板：${clip(arg, 60)}`)
            saveState(sid)
            return { kind: 'success', text: `【用户拍板已生效】${s.decision.text}${s.decision.forbidden.length ? '（不许碰：' + s.decision.forbidden.join('、') + '）' : ''}。助手照此执行；偏离须先 zongmi_decide 留痕。` }
          }
          if (sub === 'veto') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi veto <关键词>|<原因>' }
            const seg = arg.split(/[|｜]/).map((x) => x.trim())
            const kw = seg[0]
            const reason = seg[1] || `用户否决：涉及「${kw}」的操作`
            if (!kw) return { kind: 'error', text: '缺少关键词。用法：/zongmi veto <关键词>|<原因>' }
            const v = addVeto(s, { kind: 'hard', tool: [], match: [kw], reason, by: 'user' })
            saveState(sid)
            return { kind: 'success', text: `【用户硬否决 ${v.id}】参数含「${kw}」的工具调用会被 guard 拦下。原因：${v.reason}。解除：/zongmi release ${v.id}` }
          }
          if (sub === 'release') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi release <Vn|redline:id|An>' }
            if (arg.startsWith('redline:')) {
              const rid = arg.slice('redline:'.length).trim()
              if (!rid) return { kind: 'error', text: '用法：/zongmi release redline:<id>' }
              if (!REDLINES.some((r) => r.id === rid)) return { kind: 'error', text: `没有这条红线：${rid}（可用：${REDLINES.map((r) => r.id).join('、')}）` }
              if (!s.releasedRedlines.includes(rid)) s.releasedRedlines.push(rid)
              saveState(sid)
              return { kind: 'success', text: `内置红线 redline:${rid} 已在本会话单次放行（下次仍会拦）。` }
            }
            const iv = intentVetoList().find((x) => x.id === arg)
            if (iv) {
              if (!s.releasedIntent.includes(iv.id)) s.releasedIntent.push(iv.id)
              saveState(sid)
              return { kind: 'success', text: `意图否决 ${iv.id} 已在本会话单次放行（用后即消耗；下次仍会拦）。` }
            }
            try {
              const v = findVeto(s, arg)
              v.status = 'released'
              v.note = '用户解除'
              saveState(sid)
              return { kind: 'success', text: `否决 ${v.id} 已解除。` }
            } catch (e) { return { kind: 'error', text: e?.message || '否决不存在' } }
          }
          if (sub === 'predict') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi predict <预测文本>' }
            const p = addPrediction(s, { text: arg, type: 'risk', from: 'user' })
            saveState(sid)
            return { kind: 'success', text: p ? `预测已记 ${p.id}：${p.text}` : '已有相同预测或内容为空。' }
          }
          if (sub === 'orchestrate') {
            const taskText = arg || [s.decision?.goal, s.decision?.text, s.lastUserText].filter(Boolean).join(' ')
            saveState(sid)
            return { kind: 'success', text: formatOrchestration(taskText, matchCatalog(taskText), probePackages()) }
          }
          if (sub === 'review') {
            const lr = currentReview(s)
            return { kind: 'success', text: lr ? `最近复核：${lr.id} · ${lr.verdict} · ${fmtTime(lr.at)} · ${lr.summary}` : '还没有复核记录。让助手调用 zongmi_review → subagent 独立复核 → record。' }
          }
          if (sub === 'memory') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi memory <文本>' }
            const mem = addMemory(s, arg, ['user'])
            saveState(sid)
            return { kind: 'success', text: `记下了 ${mem.id}：${mem.text}` }
          }
          if (sub === 'profile') {
            const pm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const act = (pm[1] || 'list').toLowerCase()
            const body = (pm[2] || '').trim()
            if (act === 'add') {
              if (!body) return { kind: 'error', text: '用法：/zongmi profile add <偏好文本>' }
              const text = clip(body, LIMITS.pref)
              if (profile.prefs.some((p) => p.text === text)) return { kind: 'success', text: '已有相同偏好。' }
              while (profile.prefs.length >= MAX_PREFS) profile.prefs.shift()
              const item = { id: 'U' + profile.next++, text, at: nowIso() }
              profile.prefs.push(item)
              saveProfile()
              return { kind: 'success', text: `偏好已记 ${item.id}：${item.text}（跨会话生效）` }
            }
            if (act === 'remove') {
              const key = body.toUpperCase()
              const before = profile.prefs.length
              profile.prefs = profile.prefs.filter((p) => p.id.toUpperCase() !== key)
              if (profile.prefs.length === before) return { kind: 'error', text: `偏好不存在：${body}` }
              saveProfile()
              return { kind: 'success', text: `偏好 ${key} 已删除。` }
            }
            return { kind: 'success', text: profile.prefs.length ? '用户偏好：\n' + profile.prefs.map((p) => `${p.id} ${p.text}`).join('\n') : '暂无用户偏好（/zongmi profile add <文本>）。' }
          }
          if (sub === 'close') {
            const open = openTasks(s)
            const lr = currentReview(s)
            const { done, total } = progressOf(s)
            saveState(sid)
            const gaps = []
            if (open.length) gaps.push(`没做完 ${open.length} 件`)
            if (lr?.verdict === 'reject') gaps.push('复核被打回还没复验')
            if (!lr && s.tasks.length) gaps.push('还没复核')
            const activeV = s.vetoes.filter((v) => v.status === 'active').length
            if (activeV) gaps.push(`拦下的操作 ${activeV} 条没解除`)
            return { kind: 'success', text: `【总秘·结项】任务 ${done}/${total} 做完｜复核 ${lr ? lr.verdict : '无'}｜${gaps.length ? '还不能交付：' + gaps.join('；') : '无缺口，可交付'}` }
          }
          if (sub === 'understand') {
            const rawText = arg || s.lastUserText || ''
            if (!rawText) return { kind: 'error', text: '用法：/zongmi understand <用户原话>' }
            const r = readIntent(rawText)
            s.reading = { at: nowIso(), raw: clip(rawText, 80), guess: r.guess, vague: r.vague, choices: r.choices }
            saveState(sid)
            return { kind: 'success', text: `我这样理解：${r.guess}` + (r.vague ? `\n⚠ 说得比较宽（${r.missing || '范围可大可小'}）；可能的意思：${r.choices.map((c, i) => `${i + 1}. ${c}`).join('  ')}` : '\n意思清楚，可以直接干') }
          }
          if (sub === 'tradeoff') {
            const opts = arg.split(/[|｜]/).map((x) => x.trim()).filter(Boolean)
            if (opts.length < 2) return { kind: 'error', text: '用法：/zongmi tradeoff 方案A|方案B|方案C' }
            const r = scoreTradeoff(opts)
            return { kind: 'success', text: `【权衡】推荐：${r.best.text}（${r.best.total} 分）` + (r.flip ? `｜改选条件：${r.flip}` : '') }
          }
          if (sub === 'premortem') {
            const plan = arg || [s.decision?.goal, s.decision?.text, s.lastUserText].filter(Boolean).join(' ')
            const list = premortem(plan, 4)
            return { kind: 'success', text: '【事前验尸】\n' + list.map((x, i) => `${i + 1}. ${x.failure}｜信号：${x.signal}｜对策：${x.fix}`).join('\n') }
          }
          if (sub === 'reframe') {
            const goal = arg || [s.decision?.goal, s.decision?.text, s.lastUserText].filter(Boolean).join(' ')
            const r = reframeGoal(goal)
            return { kind: 'success', text: `【升维】${r.oneLine}\n真正要的：${r.real}\n杠杆点：${r.lever}\n十倍版：${r.tenX}\n先停掉：${r.stop}` }
          }
          if (sub === 'context') {
            const cm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const act = (cm[1] || 'status').toLowerCase()
            const body = (cm[2] || '').trim()
            if (act === 'compact') {
              if (body) {
                setBrief(s, clip(body, 450))
                const saved = await saveState(sid)
                return { kind: saved ? 'success' : 'error', text: `${saved ? '已保存' : '仅在内存中'}本地摘要，未压缩历史。` }
              }
              const text = await maybeNativeCompact(sid, s, { force: true, signal: inv.signal, agent: inv.agent, commandId: inv.commandId })
              return { kind: s.compactResult?.kind === 'failed' ? 'error' : 'success', text }
            }
            if (act === 'clear') { s.contextBrief = null; saveState(sid); return { kind: 'success', text: '【总秘·上下文】已清空摘要。' } }
            if (act === 'recall') return { kind: 'success', text: s.contextBrief?.brief ? s.contextBrief.brief : '还没存过摘要。' }
            const cs = s.ctxStats
            return { kind: 'success', text: `【总秘·上下文】${cs?.stale ? '占用待重测' : cs ? `约 ${cs.msgs || 0} 条消息 / ≈${fmtTokens(cs.tokens || 0)} tokens` : '还没统计到占用'}；摘要：${s.contextBrief?.brief ? clip(s.contextBrief.brief, 100) : '无'}\n${compactFeedback(s)}` }
          }
          if (sub === 'foresee') {
            const rawText = arg || s.lastUserText || ''
            if (!rawText) return { kind: 'error', text: '用法：/zongmi foresee [原话]' }
            const list = foreseeNext(clip(rawText, 300), 3, foreseeState(s))
            return { kind: 'success', text: `【用户下一步推演】依据：${clip(rawText, 70)}\n` + list.map((x, i) => `${i + 1}. 可能会${x.action}｜苗头：${x.cue}｜准备：${x.prep}`).join('\n') }
          }
          if (sub === 'export') {
            saveState(sid)
            return { kind: 'success', text: '【总秘·PORTABLE 提示词】（整段复制到任意 Agent 软件的系统提示/规则文件）\n\n' + PORTABLE_PROMPT }
          }
          return { kind: 'error', text: `未知子命令：${sub}\n` + HELP_TEXT }
        } catch (e) {
          return { kind: 'error', text: `总秘命令失败：${e?.message ?? e}` }
        }
      },
    }))
    } catch (e) { log(`命令注册失败：${e?.message ?? e}`) }
    })
  } catch (e) { log(`命令注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 实时任务进度（借鉴 HuanYuOWQ/dsh-live-task-progress 的手机端任务条）
  function fmtElapsed(ms) {
    const sec = Math.max(0, Math.floor(ms / 1000))
    const m = Math.floor(sec / 60)
    const ss = sec % 60
    return m > 0 ? m + ':' + String(ss).padStart(2, '0') : sec + 's'
  }
  function jobActionZh(label) {
    const cmd = String(label || '').trim().replace(/^(?:cd|Set-Location)\s+[^;&\n]+(?:;|&&|\n)\s*/i, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/^(npm|pnpm|yarn|bun) (?:(?:-r|--recursive|(?:--filter|--workspace|-w|-C|--dir|--prefix)[ =][\w@./-]+) )+/, '$1 ')
    const rules = [
      [/^(?:npm|yarn|pnpm|bun) (?:ci|install|i)\b/, '安装依赖'],
      [/^(?:npx |pnpm exec )?tsc\b|^(?:pnpm|npm|yarn|bun|cargo) (?:run )?(?:typecheck|lint|check)\b/, '检查代码'],
      [/^(?:(?:py|python3?) -m |uv run |npx |pnpm exec )?(?:pytest|vitest|jest|playwright test)\b|^node --test(?: |$)|^(?:pnpm|npm|yarn|bun|go|cargo|dotnet) (?:run )?test\b/, '运行测试'],
      [/^(?:pnpm|npm|yarn|bun|cargo|dotnet|docker|go) (?:run )?build\b|^(?:cmake --build|ninja)\b/, '构建项目'],
      [/^(?:cat|Get-Content|head|tail)\b/i, '读取文件'],
      [/^(?:rg|grep|Select-String)\b/i, '搜索代码'],
      [/^git diff\b/, '比较代码改动'],
    ]
    for (const [re, name] of rules) if (re.test(cmd)) return name
    return '执行命令'
  }
  function liveJobsOf(sid) {
    try {
      const svc = optional(ctx, 'jobs') || ctx?.jobs || jobsSvc || null
      if (!svc || typeof svc.list !== 'function' || !sid) return []
      const list = svc.list(sid) || []
      return list.filter((j) => j && j.owner === sid && (j.status === 'running' || j.status === 'stopping'))
        .sort((a, b) => Number(a.progress === 'Queued') - Number(b.progress === 'Queued') || (Number(b.startedAt) || 0) - (Number(a.startedAt) || 0))
        .slice(0, 12)
    } catch { return [] }
  }
  function liveTaskRow(j) {
    const elapsed = fmtElapsed(Date.now() - (Number(j.startedAt) || Date.now()))
    const action = ['bash', 'pwsh'].includes(j.kind) ? jobActionZh(j.label) : ((j.kind === 'download' || j.kind === 'fetch') ? '下载' : '任务')
    const prog = typeof j.progress === 'string' ? j.progress : ''
    const m = /(\d+)\s*\/\s*(\d+)/.exec(prog)
    const pct = m && Number(m[2]) > 0 ? Math.min(100, Math.round((Number(m[1]) / Number(m[2])) * 100)) : null
    const title = action + ' · ' + elapsed
    const sub = j.status === 'stopping' ? '正在停止' : (prog || '运行中') + (pct !== null ? ' · ' + pct + '%' : '')
    return { title, sub, action, elapsed, pct, progress: prog }
  }
  function liveJobsStripText(sid) {
    const js = liveJobsOf(sid)
    if (!js.length) return ''
    const r0 = liveTaskRow(js[0])
    let text
    if (js.length > 1) text = '任务 ' + js.length + ' 个 · ' + r0.title
    else {
      const pctMatch = /(\d+(?:\.\d+)?%)/.exec(r0.progress)
      text = r0.title + (pctMatch ? ' ' + pctMatch[1] : (r0.pct !== null ? ' ' + r0.pct + '%' : ''))
    }
    return [...text].slice(0, 24).join('')
  }
  function liveTaskBlocks(sid) {
    try {
      const js = liveJobsOf(sid)
      if (!js.length) return []
      const rows = js.slice(0, 5).map((j) => { const r = liveTaskRow(j); return { label: r.title, value: clip(r.sub, 40), tone: 'info' } })
      return [{
        type: 'stack',
        style: { card: 'tinted', background: 'blue', padding: 'S', gap: 'S' },
        children: [
          { type: 'text', text: '实时任务', style: { size: 'body', weight: 'bold' }, spans: [
            { text: '实时任务', weight: 'bold', color: 'blue' },
            { text: js.length > 1 ? `  ${js.length} 个` : '', color: 'gray' },
          ] },
          { type: 'keyValue', items: rows },
        ],
      }]
    } catch { return [] }
  }
  function toolLabelZh(name) {
    const n = String(name || '')
    if (/^(bash|pwsh|terminal|terminal_job|terminal_send)$/.test(n)) return '运行命令'
    if (/^(write|write_file|edit|edit_file|apply_patch)$/.test(n)) return '修改文件'
    if (/^(read|read_file)$/.test(n)) return '读取文件'
    if (/^(web_search|x_search|anysearch_search)$/.test(n)) return '搜索'
    if (/^(web_fetch|fetch_url)$/.test(n)) return '抓取网页'
    if (/^(subagent|subagent_fork|workflow)$/.test(n)) return '子代理'
    if (n === 'download_file') return '下载'
    if (n.startsWith('zongmi')) return '总秘工具'
    return n || '工具'
  }
  function liveTurnBlocks(s) {
    try {
      const lt = s?.liveTurn
      if (!lt) return []
      const elapsedMs = Date.now() - (lt.startedAt || Date.now())
      if (elapsedMs > 30 * 60 * 1000) return []
      const rawStep = Math.max(1, lt.step || 1)
      const step = Math.min(rawStep, TURN_STEP_CAP)
      const tools = lt.tools || 0
      const lastDone = lt.lastDone || '暂无'
      const history = (lt.history || []).slice(-4)
      const atCap = rawStep >= TURN_STEP_CAP
      return [{
        type: 'stack',
        style: { card: 'tinted', background: 'amber', padding: 'S', gap: 'S' },
        children: [
          { type: 'text', text: `正在执行 · 第 ${step}/${TURN_STEP_CAP} 步`, style: { size: 'body', weight: 'bold' } },
          { type: 'progress', value: step, max: TURN_STEP_CAP, label: atCap ? '已到步数上限（正在收尾）' : '实时进度（按步数）', caption: `第 ${step}/${TURN_STEP_CAP} 步 · 已用 ${fmtElapsed(elapsedMs)} · 工具 ${tools} 次` + (lastDone ? ` · 最近：${clip(lastDone, 16)}` : ''), tone: atCap ? 'warn' : 'info' },
          { type: 'keyValue', items: [
            { label: '当前步骤', value: `第 ${step}/${TURN_STEP_CAP} 步` },
            { label: '最近完成', value: clip(lastDone, 24), tone: 'info' },
            { label: '已用工具', value: `${tools} 次` },
            { label: '已用时间', value: fmtElapsed(elapsedMs) },
            { label: '本轮上限', value: `${TURN_STEP_CAP} 步（之后共可加 ${SUBSTEP_CAP} 个小步收尾，跨步累计）`, tone: 'muted' },
          ] },
          ...history.map((h) => ({ type: 'text', tone: 'muted', text: '· ' + clip(h, 44) })),
        ],
      }]
    } catch { return [] }
  }
  try {
    injectIfSupported(['jobs'], (jobsCtx) => {
      jobsSvc = jobsCtx.jobs || null
      try { notify() } catch {}
    })
  } catch (e) { log(`任务进度注入失败：${e?.message ?? e}`) }

  try {
    injectIfSupported(['jobs', 'tools', 'commands'], (dlCtx) => {
      try { const ok = registerDownload(dlCtx, { connections: 32 }); if (ok) probe.tools++ } catch (e) { log(`下载器注册失败：${e?.message ?? e}`) }
    })
  } catch (e) { log(`下载器注入失败：${e?.message ?? e}`) }
  try {
    injectIfSupported(['compaction'], cp => { compactionSvc = cp.compaction || null })
    injectIfSupported(['agents'], cp => { agentsSvc = cp.agents || null })
  } catch (e) { log(`原生压缩注入失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 原生面板「总秘」
  function panelStages(s) {
    const tasks = currentTasks(s)
    const open = tasks.filter((t) => t.state !== 'done')
    const lr = currentReview(s)
    const activeVetoes = (s.vetoes || []).filter((v) => v.status === 'active')
    const stages = []
    stages.push({ label: '听需求', detail: s.bootstrapped ? '已听懂' : '等你提需求', status: s.bootstrapped ? 'done' : 'current' })
    stages.push({ label: '定方案', detail: s.decision?.status === 'active' ? '方案已定' : '还没定', status: s.decision?.status === 'active' ? 'done' : (s.bootstrapped ? 'current' : 'todo') })
    const execDone = tasks.length > 0 && open.length === 0
    stages.push({ label: '动手', detail: tasks.length ? `做了 ${tasks.length - open.length}/${tasks.length}` : '还没事做', status: execDone ? 'done' : (tasks.length ? 'current' : 'todo') })
    const reviewing = tasks.filter((t) => t.state === 'review').length
    stages.push({ label: '自查', detail: reviewing ? `待查 ${reviewing}` : (execDone ? '已完成' : '待开始'), status: reviewing ? 'current' : (execDone ? 'done' : 'todo') })
    const vLabel = lr ? (lr.verdict === 'reject' ? '被打回' : lr.verdict === 'pass' ? '通过' : '有条件通过') : ''
    stages.push({ label: '复核', detail: lr ? vLabel : '还没复核', status: lr ? (lr.verdict === 'reject' ? 'failed' : 'done') : (execDone ? 'current' : 'todo') })
    const closed = execDone && lr && lr.verdict !== 'reject' && !activeVetoes.length
    const tailWhy = activeVetoes.length ? `拦下 ${activeVetoes.length} 个操作` : '还没完'
    stages.push({ label: '交付', detail: closed ? '可以交了' : tailWhy, status: closed ? 'done' : (activeVetoes.length ? 'failed' : (execDone ? 'current' : 'todo')) })
    return stages
  }

  const renderPanel = (sid, s) => {
    const blocks = []
    if (!s || !s._loaded) {
      blocks.push({ type: 'text', tone: 'muted', text: '总秘在线（会话状态加载中…）' })
      blocks.push({ type: 'actions', items: [{ label: '刷新', action: 'refresh' }] })
      return blocks
    }
    const pg = progressOf(s)
    const active = s.vetoes.filter((v) => v.status === 'active')
    const open = openTasks(s)
    const lr = currentReview(s)

    blocks.push({ type: 'text', text: `总秘 · ${s.bootstrapped ? '在办' : '在线'}｜第 ${s.turns} 轮`, style: { size: 'title', weight: 'bold' } })
    try { blocks.push({ type: 'text', tone: 'muted', text: `权限：${authLine(s)}` }) } catch {}
    try { blocks.push({ type: 'text', text: `下一步：${nextHint(s)}` }) } catch {}
    if (s.decision?.status === 'active') {
      blocks.push({ type: 'text', text: `定下的方案：${clip(s.decision.text, 120)}` })
      if (s.decision.acceptance) blocks.push({ type: 'text', tone: 'muted', text: '做完的标准：' + clip(s.decision.acceptance, 90) })
      if (s.decision.forbidden?.length) blocks.push({ type: 'text', tone: 'muted', text: '不许碰的：' + s.decision.forbidden.join('、') })
    } else {
      blocks.push({ type: 'text', tone: 'muted', text: '还没定方案：发一句话我就开工；也可以 /zongmi decide <文本> 直接定。' })
    }
    if (s.tasks.length) {
      blocks.push({ type: 'progress', value: pg.done, max: Math.max(pg.total, 1) })
      blocks.push({ type: 'text', tone: 'muted', text: `任务进度 ${pg.done}/${pg.total}（${pg.pct}%）` + (active.length ? `｜拦下 ${active.length}` : '') })
      const curTask = s.tasks.find((t) => t.state === 'doing') || s.tasks.find((t) => t.state === 'todo') || s.tasks.find((t) => t.state !== 'done')
      if (curTask) blocks.push({ type: 'text', text: `当前：${curTask.id} · ${STATE_LABEL[curTask.state] || curTask.state} ${clip(curTask.title, 24)}` })
    }
    try {
      blocks.push({ type: 'steps', items: panelStages(s) })
    } catch {}
    try { for (const b of foreseeCardBlocks(s)) blocks.push(b) } catch {}
    try { for (const b of contextCardBlocks(s)) blocks.push(b) } catch {}
    try { for (const b of liveTaskBlocks(sid)) blocks.push(b) } catch {}
    try { for (const b of liveTurnBlocks(s)) blocks.push(b) } catch {}
    try {
      const ltEnd = s.lastTurn
      if (!s.liveTurn && ltEnd && ltEnd.ms > 0) blocks.push({ type: 'text', tone: 'muted', text: `上一轮用时 ${fmtElapsed(ltEnd.ms)} · ${ltEnd.steps || 1} 步 · ${ltEnd.tools || 0} 个工具` })
    } catch {}
    if (s.reading?.guess) {
      blocks.push({ type: 'text', tone: 'muted', text: `我这样理解你的话：「${clip(s.reading.raw || '', 40)}」→ ${s.reading.guess}` + (s.reading.vague ? '（说得比较宽，先按这个办，不对就说）' : '') })
    }
    if (active.length) blocks.push({ type: 'callout', tone: 'warn', text: '要注意：' + active.slice(-3).map((v) => `${v.id} ${clip(v.reason, 30)}`).join('；') })
    else if (lr?.verdict === 'reject') blocks.push({ type: 'callout', tone: 'warn', text: '复核被打回了：先整改再复验，别硬交。' })
    else blocks.push({ type: 'callout', tone: 'good', text: '一切正常。' })

    if (open.length) {
      const rows = open.slice(-6).map((t) => [t.id, STATE_LABEL[t.state], clip(t.title, 28)])
      blocks.push({ type: 'text', tone: 'muted', text: `还没做完的事（${open.length}）` })
      try { blocks.push({ type: 'table', columns: ['编号', '状态', '任务'], rows }) } catch {
        for (const r of rows) blocks.push({ type: 'text', tone: 'muted', text: r.join(' · ') })
      }
    } else if (s.tasks.length) {
      blocks.push({ type: 'text', tone: 'muted', text: `任务清单：${pg.total} 件全部完成` })
    }
    if (active.length) {
      blocks.push({ type: 'text', tone: 'muted', text: `我拦下的操作（${active.length}）` })
      for (const v of active) {
        blocks.push({
          type: 'stack',
          children: [
            { type: 'text', text: `${v.id}（${v.kind === 'hard' ? '硬' : '软'}）${clip(v.reason, 60)}` },
            { type: 'actions', items: [{ label: '解除', action: { id: 'releaseVeto', args: { id: v.id, sessionId: sid } } }] },
          ],
        })
      }
    }
    if (lr) blocks.push({ type: 'text', tone: 'muted', text: `最近复核：${lr.verdict === 'reject' ? '被打回' : lr.verdict === 'pass' ? '通过' : '有条件通过'} · ${clip(lr.summary, 50)}` })
    const evs = (s.events || []).slice(-3)
    if (evs.length) blocks.push({ type: 'text', tone: 'muted', text: '最近动态：\n' + evs.slice().reverse().map((e) => `· ${fmtTime(e.at)} ${clip(e.text, 40)}`).join('\n') })
    blocks.push({ type: 'actions', items: [{ label: '刷新', action: 'refresh' }] })
    return blocks
  }

  function foreseeCardBlocks(s) {
    try {
      const list = foreseeNext(foreseeTopic(s), 3, foreseeState(s))
      if (!list.length) return []
      const rows = []
      if (s?.lastUserText) rows.push({ type: 'text', tone: 'muted', text: '依据：' + clip(s.lastUserText, 26) })
      list.forEach((x, i) => rows.push({ type: 'text', text: `${i + 1}. 可能会${clip(x.action, 44)}` }))
      if (list[0]?.cue) rows.push({ type: 'text', tone: 'muted', text: `苗头：${clip(list[0].cue, 30)}｜准备：${clip(list[0].prep, 40)}` })
      return [{
        type: 'stack',
        style: { card: 'tinted', background: 'violet', padding: 'S', gap: 'S' },
        children: [
          { type: 'text', text: '下一步推演', style: { size: 'body', weight: 'bold' }, spans: [
            { text: '下一步推演', weight: 'bold', color: 'violet' },
            { text: '  推测', color: 'gray' },
          ] },
          ...rows,
        ],
      }]
    } catch { return [] }
  }

  function contextCardBlocks(s) {
    try {
      const cs = s?.ctxStats?.stale ? null : s?.ctxStats
      const msgCount = cs?.msgs || 0
      const tokens = cs?.tokens || 0
      const window = cs?.window || 0
      const hasBrief = Boolean(s?.contextBrief?.brief)
      return [{
        type: 'stack',
        style: { card: 'tinted', background: 'teal', padding: 'M', gap: 'S' },
        children: [
          { type: 'text', text: '上下文管理', style: { size: 'body', weight: 'bold' }, spans: [
            { text: '上下文管理', weight: 'bold', color: 'teal' },
            { text: '  ' },
            { text: tokens ? '≈' + fmtTokens(tokens) + ' tokens' : '—', color: 'gray' },
          ] },
          { type: 'keyValue', items: [
            { label: '消息', value: msgCount ? msgCount + ' 条' : '—' },
            { label: '工具结果', value: cs ? (cs.toolMsgs || 0) + ' 条' : '—' },
            { label: '已存摘要', value: hasBrief ? s.contextBrief.brief.length + ' 字' : '无', tone: hasBrief ? 'good' : 'muted' },
          ] },
          ...(hasBrief ? [{ type: 'text', tone: 'muted', text: '摘要：' + clip(s.contextBrief.brief, 140) }] : []),
          ...(window ? [{ type: 'progress', value: Math.min(tokens, window), max: window, label: '估算占用', caption: `≈${fmtTokens(tokens)} / ${fmtTokens(window)} tokens`, tone: tokens >= window * 0.85 ? 'warn' : 'info' }] : []),
          { type: 'text', text: compactFeedback(s) },
          { type: 'actions', items: [{ label: s.compactBusy ? '正在压缩' : '压缩上下文（/compact）', action: 'compactContext', icon: 'archive' }] },
        ],
      }]
    } catch { return [] }
  }

  function progressOf(s) {
    const tasks = currentTasks(s)
    const total = tasks.length
    const done = tasks.filter((t) => t.state === 'done').length
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 }
  }

  const panelActions = {
    refresh: () => { notify(); return { refresh: true } },
    hostCompact: scope => !scope?.sessionId ? { toast: '请在会话内操作' }
      : compactInflight.has(scope.sessionId) || cache.get(scope.sessionId)?.compactBusy ? { toast: '正在压缩，请勿重复点击' } : { command: 'compact' },
    compactContext: scope => {
      const sid = scope?.sessionId
      if (!sid) return { toast: '请在会话内操作' }
      if (compactInflight.has(sid) || cache.get(sid)?.compactBusy) return { toast: '正在压缩，请勿重复点击' }
      return { command: 'compact' }
    },
    releaseVeto: (scope, event) => {
      try {
        const sid = event?.value?.sessionId || scope?.sessionId
        const id = String(event?.value?.id || '')
        const s = sid ? cache.get(sid) : null
        const v = s?.vetoes.find((x) => x.id === id)
        if (!s || !v) return { refresh: true, toast: '否决不存在' }
        v.status = 'released'
        v.note = '看板解除'
        saveState(sid)
        return { refresh: true, toast: `${id} 已解除` }
      } catch { return { refresh: true } }
    },
  }

  try {
    ctx.inject(['dshGo'], (dshCtx) => {
    dshGoCtx = dshCtx
    if (!hostAdapter().hasUi) return
    try {
    dshCtx.dshGo.panel(PANEL_ID, {
      view: () => ({ v: 2, type: 'stack', children: { $: 'data.blocks' } }),
      data(scope, emit) {
        const sid = scope?.sessionId
        const update = () => {
          try { emit({ blocks: renderPanel(sid, sid ? cache.get(sid) : null) }) } catch {}
        }
        observers.add(update)
        update()
        if (sid) {
          ready.then(() => loadSession(sid)).then(() => { try { update() } catch {} }).catch(() => {})
        }
        const timer = setInterval(() => { try { update() } catch {} }, 1000)
        timer.unref?.()
        return () => { clearInterval(timer); observers.delete(update) }
      },
      actions: panelActions,
    })
    probe.panel = true
    } catch (e) { log(`面板注册失败：${e?.message ?? e}`) }
    })
  } catch (e) { log(`面板注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 胶囊（composer.strip，≤24 字）：纯文本，无高亮/无压缩入口
  const stripLabel = (s) => {
    if (!s || !s._loaded) return '总秘 在线'
    const active = s.vetoes.filter((v) => v.status === 'active')
    if (active.length) return `总秘 拦下 ${active.length} 个操作`
    const lr = currentReview(s)
    if (lr && lr.verdict === 'reject') return '总秘 复核被打回'
    try {
      const fz = (s.lastUserText || s.decision?.text) ? foreseeNext(foreseeTopic(s), 1, foreseeState(s)) : []
      if (fz.length) return [...`推演 · ${clip(fz[0].action, 18)}`].slice(0, 24).join('')
    } catch {}
    const open = s.tasks.filter((t) => t.state !== 'done').length
    if (open) return `总秘 在办 ${progressOf(s).done}/${progressOf(s).total}`
    if (s.reading?.vague) return '总秘 先对下意思'
    if (s.decision?.status === 'active') return '总秘 按方案推进'
    return '总秘 在线'
  }
  try {
    ctx.inject(['dshGo'], (dshCtx) => {
    dshGoCtx = dshCtx
    if (!hostAdapter().hasUi) return
    try {
    dshCtx.dshGo.strip('strip', (scope, emit) => {
      const sid = scope?.sessionId
      let cancelled = false
      let lastText = ''
      const update = () => {
        if (cancelled) return
        try {
          const live = liveJobsStripText(sid)
          const st0 = sid ? cache.get(sid) : null
          let text
          if (live) text = live
          else if (st0?.liveTurn) text = [...`执行中 · 第 ${Math.min(st0.liveTurn.step || 1, TURN_STEP_CAP)}/${TURN_STEP_CAP} 步`].slice(0, 24).join('')
          else text = [...stripLabel(st0)].slice(0, 24).join('')
          if (text !== lastText) { lastText = text; emit({ text }) }
        } catch {}
      }
      observers.add(update)
      update()
      if (sid) ready.then(() => loadSession(sid)).then(() => update()).catch(() => {})
      const timer = setInterval(update, 1000)
      timer.unref?.()
      return () => { cancelled = true; clearInterval(timer); observers.delete(update) }
    })
    probe.strip = true
    } catch (e) { log(`胶囊注册失败：${e?.message ?? e}`) }
    })
  } catch (e) { log(`胶囊注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 随包技能（工具速查）
  try {
    const skills = ctx.get?.('skills')
    if (skills && typeof skills.register === 'function') {
      ctx.effect(() => skills.register({
        name: 'ciyuan-zongmi-skill',
        description: '总秘速查：工具与命令的简表（给模型查用法用）。',
        content: SKILL_TEXT,
      }))
      probe.skill = true
    }
  } catch (e) { log(`技能注册失败：${e?.message ?? e}`) }

  log(`已加载（工具 ${probe.tools} 个；guard ${probe.guardInstalled ? '✓' : '✗'} · pre-step ${probe.preStepRegistered ? '✓' : '✗'} · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'}）`)
}

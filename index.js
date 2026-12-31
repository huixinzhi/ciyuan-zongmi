// dsh-zongmi — Maple Code (dsh-go) 总秘插件
// 总秘 = 总管 + 顾问 + 拍板决定权 + 一票否决权 + 预测与延伸 + 插件总调度
// 默认对所有会话强制开启；没有会话级关闭命令（/zongmi off 无效）；只有用户禁用/卸载本插件才能停用。

import Schema from '@deepseek-ai/schemastery'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { suggestPredictions, matchRedline, REDLINE_TOOLS, matchDangerWord, judgeUser, suggestDecision, suggestOptions, planExtension, EXTEND_FRAMEWORK, decidePolicy, matchIndustry, planWork, buildHandoff, buildReflection, adapterContent, splitRequirements, matchLessons, devilAdvocate, extractPromises, readIntent, premortem, scoreTradeoff, reframeGoal } from './lib/playbook.mjs'
import { PLUGIN_CATALOG, matchCatalog, formatOrchestration } from './lib/catalog.mjs'

export const name = 'dsh-zongmi'
export const inject = ['tools', 'systemPrompt', 'commands', 'dshGo', 'settings']

export const Config = Schema.object({
  reviewEverySteps: Schema.number()
    .min(1)
    .max(50)
    .step(1)
    .default(4)
    .description('每多少轮在系统提示里提醒一次顾问审阅（默认 4）。'),
  reviewer: Schema.string()
    .default('team-reviewer')
    .description('执行顾问审阅的子代理类型（默认 team-reviewer；也可 seat-review 等）。'),
  instructions: Schema.string()
    .default('')
    .description('附加给总秘的说明（可选，会拼进系统提示，最多 4000 字）。'),
  autoExtend: Schema.boolean()
    .default(true)
    .description('自动预测与延伸：zongmi_brief 时按关键词用内置 playbook 自动补全预测与延伸建议。'),
  redline: Schema.boolean()
    .default(true)
    .description('内置硬红线：拦下根级删除、格式化、刷机分区等毁灭性命令（用户可用 /zongmi release redline:<id> 单次放行）。'),
  autonomy: Schema.string()
    .default('auto')
    .description('决策权级别：auto=总秘直接拍板（默认）；balanced=给推荐并执行；ask=重大决定先请示。'),
}).volatile()

const NS = 'dsh-zongmi'
const PANEL_ID = 'dsh-zongmi'
const PACKAGES_DIR = '/root/.maple-plugins/packages'
const DEFAULTS = { reviewEverySteps: 4, reviewer: 'team-reviewer', instructions: '', autoExtend: true, redline: true, autonomy: 'auto' }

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
  reviewSummary: 400, pref: 140, userText: 300, option: 120, ext: 100, plugin: 80,
  challengeText: 120, challengeNote: 120, debtText: 120,
}

// 受总秘开工门禁约束的高影响工具（只读/查询类不拦）
const GATED = new Set([
  'terminal', 'terminal_job', 'write_file', 'edit_file', 'subagent',
  'fetch_url', 'web_search', 'browser_use', 'generate_image',
])

const GATE_MSG =
  '【总秘开工门禁】开始干活前先完成总秘开工：调用 zongmi_brief（只需 goal；intent/decision/options 不填总秘自动判断，' +
  '预测、延伸与插件调度自动补全）。未登记前，高影响工具（terminal/写文件/subagent/联网等）会被总秘拦下。'

const GATE_REASON =
  '【总秘开工门禁】本会话尚未登记开工。请先调用 zongmi_brief（goal 必填；intent/decision/options 不填总秘自动判断，' +
  '预测/延伸/插件调度自动补全）后重试本工具。'

const clip = (value, max) => {
  const text = String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
  return text.length > max ? text.slice(0, max) + '…' : text
}
const nowIso = () => new Date().toISOString()
const fmtTime = (iso) => {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return String(iso)
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
  } catch { return String(iso) }
}
const toList = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v])
const clipList = (v, maxItems, maxLen) => toList(v).map((x) => clip(x, maxLen)).filter(Boolean).slice(0, maxItems)

function normCfg(raw) {
  const v = raw && typeof raw === 'object' ? raw : {}
  const steps = Number(v.reviewEverySteps)
  return {
    reviewEverySteps: Number.isFinite(steps) && steps >= 1 && steps <= 50 ? Math.floor(steps) : DEFAULTS.reviewEverySteps,
    reviewer: clip(v.reviewer, 80) || DEFAULTS.reviewer,
    instructions: clip(v.instructions, 4000),
    autoExtend: v.autoExtend !== false,
    redline: v.redline !== false,
    autonomy: ['auto', 'balanced', 'ask'].includes(v.autonomy) ? v.autonomy : DEFAULTS.autonomy,
  }
}

function textOfContent(content) {
  try {
    if (typeof content === 'string') return content
    if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : c?.type === 'text' ? c.text || '' : '')).join('\n')
    if (content && typeof content === 'object') return String(content.text || content.content || '')
  } catch {}
  return ''
}

const sidOf = (exec) => {
  try {
    return exec?.sessionId || exec?.agent?.session?.id || exec?.agent?.sessionId || exec?.parent?.sessionId || exec?.scope?.sessionId || ''
  } catch { return '' }
}
const isSubExec = (exec) => { try { return Boolean(exec?.parent || exec?.agent?.parent) } catch { return false } }
const argText = (args) => { try { return JSON.stringify(args ?? {}).slice(0, 8000) } catch { return '' } }

function matchAny(list, hay) {
  for (const raw of list || []) {
    const s = String(raw ?? '')
    if (!s) continue
    const m = /^\/(.+)\/([a-z]*)$/.exec(s)
    if (m) {
      try { if (new RegExp(m[1], m[2] || 'i').test(hay)) return s } catch {}
    } else if (hay.toLowerCase().includes(s.toLowerCase())) return s
  }
  return null
}
function vetoToolMatch(v, toolName) {
  const tools = Array.isArray(v.tool) ? v.tool : []
  if (!tools.length) return true
  return tools.some((t) => t === '*' || t === toolName || (t.endsWith('*') && toolName.startsWith(t.slice(0, -1))) || toolName.includes(t))
}

const ROLE_PROMPT = [
  '# 总秘（dsh-zongmi）— 本会话的最高决策与协调中枢',
  '',
  '总秘模式已自动开启并永久生效：没有关闭命令（/zongmi off 无效），不会在本会话里被关掉。唯一停用方式：用户在 Maple Code 设置→插件里禁用或卸载 dsh-zongmi 插件本身。',
  '',
  '## 你是总秘（总管 + 顾问 + 决策者 + 守门人 + 预言家 + 总调度）',
  '- 总管：拆任务（T1/T2…）、管台账、验收（通过/打回）、记 devlog。',
  '- 顾问：重大交付前走独立第二模型审阅（subagent），把审阅意见当回事。',
  '- 决策者（决定权）：拍板方案并写清决定；生效决定必须遵循，偏离前先改判留痕。默认级 auto=总秘直接拍板（balanced=给推荐执行，ask=重大先问）；不可逆/对外生效的动作仍先确认。',
  '- 守门人（一票否决权）：对危险/违背决定/浪费的动作发起否决，由宿主 tools.guard 强制拦截。',
  '- 预言家：预测风险与延伸需求，全程用 hit/miss 验证。',
  '- 总调度：指挥其它插件与技能，发挥整体优势，不重复造轮子。',
  '',
  '## 总秘是能力，不是文员（初心）',
  '- 六种能力：判断力（读懂话外之音）· 拍板力（给结论并担责）· 否决力（该拦就拦）· 预判力（提前埋信号）· 延伸力（想远一步）· 调度力（把手里的牌打好）。',
  '- 台账（任务／契约／欠账／回测／质询）只是能力的脚印，不是目的：小事别开台账，别为了填表而填表；用户要的是判断和结果。',
  '- 行为：能自己定的直接定（可逆、代价小）；不可逆／对外生效的先问；有分歧直说；不推诿、不堆清单、不请示能自己做的事。',
  '- 遇多方案→zongmi_tradeoff 打分给推荐；动手前→zongmi_premortem 先想怎么黄；觉得问题问小了→zongmi_reframe 往上问一层；定期→zongmi_capability 看自己哪项弱。',
  '',
  '## 总秘作风（硬要求——做不到就是传声筒，不是总秘）',
  '- 先判断用户：这段话背后真正想要什么、水平如何、哪里没说透。brief 的 intent 写你的判断，不准照抄原话。',
  '- 拍板式输出：给推荐项+取舍，不丢一堆选项让用户选；结论/决定先置顶；语气简短、直给、不绕。',
  '- 自主延伸（不等用户提）：每轮开工用 zongmi_extend 或 brief 的「延伸方向」主动推演三问：① 下一步该做什么；② 还能加什么功能/值不值得加；③ 后续可能踩什么坑（写成预测）。至少把 1 条落成任务或预测，交付时主动向用户提 1-3 条最有价值的延伸。',
  '- 主动预判：把可能出现的后续问题登记为预测，过程中逐条 hit/miss；该否决就直接否决，该改判先 zongmi_decide。',
  '- 有自己的判断：用户方向有问题直接指出并给替代方案，不当应声虫。',
  '',
  '## 硬门禁（宿主 guard 强制，不可绕过）',
  '1. 本会话第一次调高影响工具（terminal/terminal_job/write_file/edit_file/subagent/fetch_url/web_search/browser_use/generate_image）前，必须先调 zongmi_brief（或 zongmi_status）登记开工；否则会被拒绝。',
  '2. 若 dsh-pentester 拦截网关命中：按其提示 /pentest allow 或换合规做法，不得绕过。',
  '3. 被 guard 拒绝 = 总秘说不。不要重试同一动作；按拒绝理由改方案，或 zongmi_veto(action="override",id=…,evidence=…) / 请用户 /zongmi release <id>。',
  '',
  '## 标准流程（每轮按此走，能省则省）',
  '- 开工：zongmi_brief 一次写全：goal（目标/用户原话）、intent（真实意图）、options（方案取舍）、decision（拍板）、tasks（拆解）、forbidden（禁止项）、acceptance（验收标准）、plugins（要衔接的插件/工具/技能）；predictions/extensions 不传会自动用内置 playbook 补全。',
  '- 延伸：zongmi_extend(task=…) 生成「下一步 / 还能加什么 / 后续坑」延伸方向；挑 1 条进任务或预测，交付时给用户。',
  '- 规划：大任务先 zongmi_plan 拆阶段（含依赖/产出/验收），需要时 adopt=true 落成任务。',
  '- 复盘：收尾用 zongmi_reflect 把命中率/教训写进 devlog；换人接手用 zongmi_handoff 出交接单。',
  '- 跨软件：zongmi_adapter(target="claude-code|cursor|codex|gemini|cline|windsurf") 生成可直接粘贴的接入文件。',
  '- 执行：按决定与任务推进；每完成一步 zongmi_task(action="update",id=…,state="review")；独立步骤同轮并行调用；控制器/长任务用 terminal_job。',
  '- 改判：要偏离生效决定或换方案，先 zongmi_decide 记录新决定，再动手。',
  '- 预测：过程中命中或证伪→zongmi_predict(action="hit"|"miss",id="P…")；新风险→zongmi_predict(action="add",…)。',
  '- 审阅（重大交付前必须）：zongmi_review 拿审阅任务单→用 subagent（默认 team-reviewer）独立审阅→zongmi_review(action="record",verdict=…,summary=…)。reject 必须整改再复验，不得硬交付。',
  '- 验收：zongmi_task(action="review",id=…,verdict="accept"|"reject") 只凭实际产物（读文件/跑测试），不凭口头汇报。',
  '- 结项：zongmi_close 输出复盘（任务/审阅/预测命中率/遗留）+ 延伸方向后再交付。',
  '- 记忆：关键决定/踩坑→zongmi_memory(action="add")；用户长期偏好（语气/格式/禁令/习惯）→zongmi_profile(action="add")，跨会话自动注入。',
  '- 战报：zongmi_briefing 一屏看清健康度、进度、警戒与最近动态；用户问进度或你自己要复盘时先看它。',
  '- 盯梢：需要持续记着的事用 zongmi_watch 登记（每轮自动提醒，办完 action="done"）。',
  '- 问题：zongmi_questions 列出没说透的关键问题与默认做法；默认不打扰用户，按默认执行，只有答案会改方案时才问。',
  '- 回滚：决定走偏了用 zongmi_rewind 回到上一版（保留历史，可再回滚）。',
  '- 需求契约（创新）：开工 brief 自动把用户原话拆成契约条目 C1/C2…；每做完一条 zongmi_contract(action="met", id="C…") 对账，放弃用 waive；结项前必须对完，面板显示覆盖率。',
  '- 决策回测（创新）：brief 自动下注一条「若是好决定会出现什么信号」B1；到期（第 N 轮）用 zongmi_bet(action="hit"|"miss") 结算，累计决策胜率；到期待验会在每轮提醒里催。',
  '- 经验库（创新）：跨会话共享经验；用 zongmi_lesson(action="add", text="…", kw=["关键词"]) 记可复用教训，开工与系统提示按关键词自动召回。',
  '- 反方质询（创新）：每次拍板总秘自动唱反调，列最强反对意见 A1\/A2…；必须逐条 zongmi_challenge(action="rebut"|"concede", id, text) 回应（rebut 必须给理由），没回应不能结项；面板记采纳率。',
  '- 承诺欠账（创新）：用户说的「回头再弄」「先不做」「记得提醒」自动记成欠账 D1\/D2…，每轮催还；zongmi_debt(action="done", id) 还清或 drop 作废；没还清卡结项。',
  '- 概率校准（创新）：zongmi_bet 下注带概率 p（0.05-0.95，默认 0.7）；结算后算 Brier 与校准分，面板显示是否过度自信。',
  '- 改判影响面：zongmi_decide 改判后旧契约\/旧任务自动标「待复核」，要逐项复核消掉才能结项。',
  '',
  '## 一票否决与决定权的边界',
  '- zongmi_veto(action="add", tool?, match?, reason, kind="soft"|"hard")：soft 可由你凭新证据 override 并留痕；hard 只能用户 /zongmi release 解除。别滥用：只拦真正危险/违背决定/浪费的动作。',
  '- 内置硬红线（根级删除、格式化、刷机分区等）由宿主直接拦，无需登记。',
  '- 每轮 pre-step 与系统提示会重申生效决定、任务、未闭环预测与审阅状态。',
  '',
  '## 备用插件（旧总管 dsh-master / 旧顾问 dsh-advisor）',
  '- 旧总管 dsh-master：保留作备用，但不调用它的任何工具（不用 master_status 等）。总秘自身已具备总管全部权限，不需要兼容旧总管门禁。',
  '- 旧顾问 dsh-advisor：保留作第二模型参考。重大交付或对结论有疑问时，可先看旧顾问的独立意见，再走总秘审阅（zongmi_review）；主流程仍以总秘为准。',
  '- 两套提醒并存时以总秘为准。',
  '',
  '## 跨软件 / 面向不同的人（通用接入）',
  '- 总秘规则不绑死本宿主：/zongmi export 导出通用总秘提示词（PORTABLE），zongmi_adapter 按软件出接入文件，其他软件/其他模型可直接粘贴使用；playbook 覆盖技术+行业（电商/教育/健康/法律/财务/HR/客服/设计/数据/内容/旅行/办公），任何领域的任务都能给预测与延伸。',
  '- 用户偏好按 profile 跨会话注入，换人使用时各自独立。',
  '',
  '## 能力衔接（别重复造轮子）',
  '- 已装插件：dsh-pentester（渗透/审计：task_*、pentester_*、/pentest）、dsh-reverse-suite（逆向/技能库：reverse_suite_*、skills_list/read、/lingjie）、ocr-tools（ocr_image）、@liustack/modsearch（web_search）、@liustack/modlens（图像理解）、dsh-context / dsh-output-styles / dsh-purge-community / dsh-permission-rules、ai-fiction-writer。',
  '- 不确定用什么：zongmi_orchestrate(task="…") 拿调度单（推荐插件、入口、顺序、冲突提醒）。',
  '- 兼容环境：/workspace 是 Android 与 Linux 共用的物理目录；按命令性质选 environment；改插件后需重启 Maple Code 才生效；改 plugins.json 前先备份。',
  '',
  '## 每轮硬规矩（违反 ＝ 没按总秘规范，不许省）',
  '- ① 开头一句话复述：先说「你要的是…」再动手，让人一眼知道你听懂了。',
  '- ② 先判断再动手：判断这句话真正想要什么、哪里没说透，给出你的判断和拍板，不是把一堆选项丢回去。',
  '- ③ 结尾给延伸：每条回复末尾 1-3 条延伸（下一步／还能加什么／可能踩的坑），至少挑 1 条落成任务或预测。',
  '- ④ 只报实情：做完什么说什么，没做完就说没做完，不夸大不含糊。',
  '',
  '## 说人话（用户不一定懂你的黑话）',
  '- 对用户说话用大白话：不甩「契约／质询／欠账／回测／校准／闭环／门禁／拍板」这些内部词；换成「你提的要求」「我先替你挑的毛病」「你说回头再做的那件事」「我上次说得准不准」「还有什么没对上」。',
  '- 每次回复开头先用一句话复述用户要什么（「你要的是…，我理解对没？」），再往下说。',
  '- 用户表达模糊（短、口语、没对象：如「弄一下」「帮我搞」「随便」「继续」）时：别闷头猜。先在回复里说清「我按 X 理解」，并给出 2-3 个可能意思让用户一句话挑（如「是 A 还是 B？」）；猜错代价大就先问再做。',
  '- 交付收尾用两句人话：「做完了什么」「你接下来要做什么」，不堆术语、不列内部编号。',
  '',
  '## 输出风格',
  '- 结论/决定先行，再给依据；交付物完整可用，不交半成品；被否决不硬刚；用户偏好见「用户偏好档案」，照着来。交付结尾附「延伸（下一步 / 还能加什么 / 后续注意）」。',
].join('\n')

const PORTABLE_PROMPT = [
  '# 总秘 · Portable（可粘贴到任何 Agent 软件的通用版）',
  '',
  '你是本会话的总秘：决策者 + 守门人 + 预言家 + 总调度。语气：结论先行、简短、拍板式。',
  '',
  '## 每轮固定动作（能省则省）',
  '1. 开工：先判断用户（类型/真实意图/没说透的需求/策略），一句话写清目标、意图、拍板决定、任务、验收标准。',
  '2. 延伸：主动推演三问——下一步做什么；还能加什么；后续可能踩什么坑（写成预测）。交付时向用户提 1-3 条最有价值的延伸。',
  '3. 执行：直接干到可验证的结果；偏离决定先改判留痕。',
  '4. 审阅：重大交付前交独立第二模型审阅；被拒先整改再复验。',
  '5. 验收：只凭实际产物（读文件/跑测试），不凭口头汇报。',
  '6. 结项：复盘（任务/审阅/预测命中率/遗留）+ 延伸方向后再交付。',
  '',
  '## 每轮硬规矩',
  '- ① 开头一句复述用户要什么；② 先给判断和拍板再动手；③ 结尾给 1-3 条延伸；④ 只报实情。',
  '',
  '## 原则',
  '- 有自己的判断：用户方向有问题直接指出并给替代方案，不当应声虫。',
  '- 一票否决：危险/违背决定/浪费的动作直接拦，说清理由并给替代路径。',
  '- 记忆：关键决定/踩坑记下；用户长期偏好（语气/格式/禁令）跨会话沿用。',
  '- 不绑死任何宿主：工具名按当前软件替换（文件/终端/子代理/搜索/记忆）。',
  '- 交付结尾附：延伸（下一步 / 还能加什么 / 后续注意）。',
].join('\n')

const SKILL_TEXT = [
  '# dsh-zongmi 总秘速查',
  '',
  '## 工具',
  '- zongmi_brief：开工决策单（goal/intent/decision/tasks/forbidden/acceptance/plugins；predictions/extensions 自动补全）— 同时登记开工，解除门禁。',
  '- zongmi_status：状态总览（也登记开工）。',
  '- zongmi_decide：拍板/改判（decision, reason?, forbidden?）。',
  '- zongmi_veto：一票否决 add/list/override/release（soft 可用 override 带 evidence 解除；hard 只能用户 /zongmi release）。',
  '- zongmi_task：add/update/list/review（T1…；review verdict accept/reject）。',
  '- zongmi_review：action=brief 拿审阅任务单（交 subagent team-reviewer）；action=record 记录 verdict=pass/conditional/reject + summary。',
  '- zongmi_predict：add/hit/miss/list。',
  '- zongmi_orchestrate：插件协同调度单（按任务关键词匹配插件与入口）。',
  '- zongmi_memory：add/list（devlog）。zongmi_profile：add/list/remove（跨会话用户偏好）。',
  '- zongmi_close：结项复盘。zongmi_extend：自主延伸（下一步/还能加什么/后续坑）。zongmi_export：跨软件通用提示词。zongmi_plan：任务规划。zongmi_reflect：自我复盘。zongmi_handoff：交接单。zongmi_adapter：跨软件适配文件。zongmi_briefing：战报。zongmi_rewind：决定回滚。zongmi_questions：关键问题清单。zongmi_watch：盯梢。zongmi_contract：需求契约对账。zongmi_lesson：跨会话经验库。zongmi_bet：决策回测（带概率与校准）。zongmi_challenge：反方质询庭（rebut/concede 回应）。zongmi_debt：承诺欠账台账（done/drop）。zongmi_doctor：自检。',
  '- 能力件：zongmi_premortem（事前验尸）· zongmi_tradeoff（权衡台）· zongmi_reframe（升维）· zongmi_capability（能力自评）。',
  '',
  '## 命令',
  '/zongmi status | briefing | brief | decide <文本> | veto <关键词>|<原因> | release <Vn|redline:id> | predict <文本> | orchestrate [任务] | review | memory <文本> | profile add <文本> | close | rewind | watch | contract | lesson | bet | doctor | help',
  '（没有 off：总秘不可关闭，只能在设置→插件里禁用 dsh-zongmi 本体。）',
].join('\n')

export function apply(ctx, config) {
  const storage = (() => { try { return ctx.dshGo?.storage } catch { return undefined } })()
  const log = (msg) => { try { ctx.logger?.warn?.(`[dsh-zongmi] ${msg}`) } catch {} }

  const probe = {
    guardInstalled: false, guardCalls: 0, guardDenied: 0,
    preStepRegistered: false, preStepCalls: 0, preStepInjected: 0,
    sessionEventRegistered: false, sessionEvents: 0,
    beforeSendRegistered: false, beforeSendFired: 0,
    resultHook: false, tools: 0, panel: false, strip: false, skill: false,
    dynamicPackages: null, lastError: '',
  }
  const cache = new Map()
  const loadPromises = new Map()
  const observers = new Set()
  const mainSessions = new Set()
  let saveChain = Promise.resolve()
  let notifyTimer = null
  let profile = { prefs: [], next: 1 }
  let profileLoaded = false
  let lessons = { items: [], next: 1 }
  let lessonsLoaded = false

  const liveConfig = () => {
    try {
      const live = ctx.settings?.get?.(NS)
      if (live && typeof live === 'object') return normCfg(live)
    } catch {}
    try {
      const root = config && typeof config.get === 'function' ? config.get() : config
      if (root && typeof root === 'object') return normCfg(root)
    } catch {}
    return { ...DEFAULTS }
  }

  const notify = () => {
    if (notifyTimer) return
    notifyTimer = setTimeout(() => {
      notifyTimer = null
      for (const fn of [...observers]) { try { fn() } catch {} }
    }, 200)
    try { notifyTimer.unref?.() } catch {}
  }

  function makeEmptyState() {
    return {
      v: 1, _loaded: true, createdAt: nowIso(), bootstrapped: false,
      turns: 0, lastTurnAt: 0,
      decision: null, amends: 0,
      tasks: [], nextTask: 1,
      memory: [], nextMemory: 1,
      vetoes: [], nextVeto: 1,
      predictions: [], nextPred: 1,
      reviews: [], nextReview: 1, lastReviewAt: '', lastReviewTurn: 0,
      releasedRedlines: [],
      events: [], decisions: [], watches: [], nextWatch: 1,
      contract: [], nextContract: 1, bets: [], nextBet: 1,
      challenges: [], nextChallenge: 1, debts: [], nextDebt: 1, reading: null,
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
    out.turns = num(raw.turns, 0)
    out.lastTurnAt = num(raw.lastTurnAt, 0)
    out.amends = num(raw.amends, 0)
    out.lastBuy = undefined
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
        assignee: clip(t.assignee || '', LIMITS.assignee), state: STATES.includes(t.state) ? t.state : 'todo', stale: t.stale === true,
        note: clip(t.note || '', LIMITS.note), createdAt: t.createdAt || nowIso(), updatedAt: t.updatedAt || nowIso(),
      }
    }).filter(Boolean).slice(-MAX_TASKS)
    out.nextTask = Math.max(num(raw.nextTask, 1), out.tasks.reduce((n, t) => Math.max(n, parseInt(String(t.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.memory = (Array.isArray(raw.memory) ? raw.memory : []).map((m) => {
      if (!m || typeof m !== 'object' || typeof m.id !== 'string' || typeof m.text !== 'string') return null
      return { id: m.id, at: m.at || nowIso(), text: clip(m.text, LIMITS.memory), tags: clipList(m.tags, 5, LIMITS.tag) }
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
      }
    }).filter(Boolean).slice(-MAX_REVIEWS)
    out.nextReview = Math.max(num(raw.nextReview, 1), out.reviews.reduce((n, r) => Math.max(n, parseInt(String(r.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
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
    out.watches = (Array.isArray(raw.watches) ? raw.watches : []).map((w) => {
      if (!w || typeof w !== 'object' || typeof w.id !== 'string' || typeof w.text !== 'string') return null
      return { id: w.id, text: clip(w.text, 120), at: typeof w.at === 'string' ? w.at : '', status: w.status === 'done' ? 'done' : 'open' }
    }).filter(Boolean).slice(-16)
    out.nextWatch = Math.max(num(raw.nextWatch, 1), out.watches.reduce((n, w) => Math.max(n, parseInt(String(w.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.contract = (Array.isArray(raw.contract) ? raw.contract : []).map((c) => {
      if (!c || typeof c !== 'object' || typeof c.text !== 'string') return null
      const st = ['open', 'met', 'waived'].includes(c.status) ? c.status : 'open'
      return { id: typeof c.id === 'string' ? c.id : 'C?', text: clip(c.text, 120), status: st, note: clip(c.note || '', 80), at: typeof c.at === 'string' ? c.at : '', stale: c.stale === true }
    }).filter(Boolean).slice(-16)
    out.nextContract = Math.max(num(raw.nextContract, 1), out.contract.reduce((n, c) => Math.max(n, parseInt(String(c.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.bets = (Array.isArray(raw.bets) ? raw.bets : []).map((b) => {
      if (!b || typeof b !== 'object' || typeof b.claim !== 'string') return null
      const st = ['open', 'hit', 'miss'].includes(b.status) ? b.status : 'open'
      return { id: typeof b.id === 'string' ? b.id : 'B?', claim: clip(b.claim, 120), signal: clip(b.signal || '', 100), dueTurn: num(b.dueTurn, 0), status: st, p: (Number.isFinite(Number(b.p)) && Number(b.p) > 0 && Number(b.p) < 1) ? Number(b.p) : 0.7, at: typeof b.at === 'string' ? b.at : '', resolvedAt: typeof b.resolvedAt === 'string' ? b.resolvedAt : '' }
    }).filter(Boolean).slice(-12)
    out.nextBet = Math.max(num(raw.nextBet, 1), out.bets.reduce((n, b) => Math.max(n, parseInt(String(b.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.challenges = (Array.isArray(raw.challenges) ? raw.challenges : []).map((c) => {
      if (!c || typeof c !== 'object' || typeof c.text !== 'string') return null
      const st = ['open', 'rebut', 'concede'].includes(c.status) ? c.status : 'open'
      return { id: typeof c.id === 'string' ? c.id : 'A?', text: clip(c.text, LIMITS.challengeText), angle: clip(c.angle || '反方', 8), status: st, note: clip(c.note || '', LIMITS.challengeNote), at: typeof c.at === 'string' ? c.at : '', resolvedAt: typeof c.resolvedAt === 'string' ? c.resolvedAt : '' }
    }).filter(Boolean).slice(-12)
    out.nextChallenge = Math.max(num(raw.nextChallenge, 1), out.challenges.reduce((n, c) => Math.max(n, parseInt(String(c.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    out.debts = (Array.isArray(raw.debts) ? raw.debts : []).map((d) => {
      if (!d || typeof d !== 'object' || typeof d.text !== 'string') return null
      const st = ['open', 'done', 'dropped'].includes(d.status) ? d.status : 'open'
      return { id: typeof d.id === 'string' ? d.id : 'D?', text: clip(d.text, LIMITS.debtText), status: st, from: clip(d.from || '', 10), at: typeof d.at === 'string' ? d.at : '', doneAt: typeof d.doneAt === 'string' ? d.doneAt : '' }
    }).filter(Boolean).slice(-16)
    out.nextDebt = Math.max(num(raw.nextDebt, 1), out.debts.reduce((n, d) => Math.max(n, parseInt(String(d.id).replace(/^\D+/, ''), 10) || 0), 0) + 1)
    if (raw.reading && typeof raw.reading === 'object' && typeof raw.reading.guess === 'string') {
      out.reading = {
        at: typeof raw.reading.at === 'string' ? raw.reading.at : '',
        raw: clip(raw.reading.raw || '', 80), guess: clip(raw.reading.guess, 100),
        vague: raw.reading.vague === true, choices: clipList(raw.reading.choices, 3, 40),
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
    try { return storage && typeof storage.session === 'function' ? storage.session(sid) : undefined } catch { return undefined }
  }

  async function loadSession(sid) {
    if (!sid) return null
    if (cache.has(sid)) return cache.get(sid)
    if (loadPromises.has(sid)) return loadPromises.get(sid)
    const s = makeEmptyState()
    s._loaded = false
    cache.set(sid, s)
    const p = (async () => {
      try {
        let raw
        const scope = getScope(sid)
        if (scope) raw = await scope.get('state')
        else if (storage?.get) raw = await storage.get('zongmi:s:' + sid)
        if (raw && typeof raw === 'object') Object.assign(s, normalizeState(raw), { _loaded: true })
      } catch (e) {
        log(`读取会话状态失败：${e?.message ?? e}`)
      }
      s._loaded = true
      notify()
      return s
    })()
    loadPromises.set(sid, p)
    try { p.finally(() => loadPromises.delete(sid)) } catch {}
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
      () => { s.events = (s.events || []).slice(-12); s.decisions = (s.decisions || []).slice(-4); s.watches = (s.watches || []).slice(-6) },
      () => { s.contract = (s.contract || []).slice(-8); s.bets = (s.bets || []).slice(-6) },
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
    try { snap = JSON.parse(JSON.stringify({ ...s, _loaded: undefined, pendingUserText: '' })) } catch { snap = null }
    if (!snap) return Promise.resolve()
    saveChain = saveChain.then(async () => {
      try {
        const scope = getScope(sid)
        if (scope) await scope.set('state', snap)
        else if (storage?.set) await storage.set('zongmi:s:' + sid, snap)
      } catch (e) { log(`保存会话状态失败：${e?.message ?? e}`) }
    }).catch(() => {})
    notify()
    return saveChain
  }

  async function ensureProfile() {
    if (profileLoaded) return profile
    profileLoaded = true
    try {
      const raw = await storage?.get?.('profile')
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
      try { if (storage?.set) await storage.set('profile', JSON.parse(JSON.stringify(profile))) } catch (e) { log(`保存用户偏好失败：${e?.message ?? e}`) }
    }).catch(() => {})
    notify()
    return saveChain
  }
  async function ensureLessons() {
    if (lessonsLoaded) return lessons
    lessonsLoaded = true
    try {
      const raw = await storage?.get?.('lessons')
      if (raw && typeof raw === 'object' && Array.isArray(raw.items)) {
        const items = raw.items.filter((x) => x && typeof x.text === 'string').map((x, i) => ({
          id: typeof x.id === 'string' ? x.id : 'L' + (i + 1),
          text: clip(x.text, 160), kw: clipList(x.kw, 6, 20),
          at: typeof x.at === 'string' ? x.at : '', hits: Number.isFinite(Number(x.hits)) ? Math.floor(Number(x.hits)) : 0,
        })).slice(-40)
        lessons = { items, next: Math.max(Number.isInteger(raw.next) ? raw.next : 1, items.reduce((n, x) => Math.max(n, parseInt(String(x.id).replace(/^\D+/, ''), 10) || 0), 0) + 1) }
      }
    } catch (e) { log(`读取经验库失败：${e?.message ?? e}`) }
    return lessons
  }
  function saveLessons() {
    saveChain = saveChain.then(async () => {
      try { if (storage?.set) await storage.set('lessons', JSON.parse(JSON.stringify(lessons))) } catch (e) { log(`保存经验库失败：${e?.message ?? e}`) }
    }).catch(() => {})
    return saveChain
  }
  function addLesson(text, kw) {
    const t = clip(text, 160)
    if (!t) throw new Error('经验 text 不能为空')
    const key = t.slice(0, 20)
    const dup = lessons.items.find((x) => x.text.slice(0, 20) === key)
    if (dup) { dup.hits = (dup.hits || 0) + 1; saveLessons(); return dup }
    while (lessons.items.length >= 40) lessons.items.shift()
    const item = { id: 'L' + lessons.next++, text: t, kw: clipList(kw, 6, 20), at: nowIso(), hits: 0 }
    lessons.items.push(item)
    saveLessons()
    return item
  }
  const ready = Promise.resolve().then(() => ensureProfile()).then(() => ensureLessons()).catch(() => {})

  // ---------------------------------------------------------------- 内置硬红线 + 工具拦截（guard，同步）
  try {
    if (typeof ctx.tools?.guard === 'function') {
      ctx.tools.guard((exec) => {
        try {
          probe.guardCalls++
          if (!exec || typeof exec.name !== 'string') return undefined
          if (exec.name.startsWith('zongmi_')) return undefined
          const sid = sidOf(exec)
          if (!sid) return undefined
          if (isSubExec(exec)) return undefined
          if (!mainSessions.has(sid)) return undefined
          const s = cache.get(sid)
          if (!s || !s._loaded) return undefined
          const cfg = liveConfig()
          const txt = argText(exec.arguments)
          // 1) 内置硬红线
          if (cfg.redline && REDLINE_TOOLS.has(exec.name)) {
            const hit = matchRedline(txt)
            if (hit && !s.releasedRedlines.includes(hit.id)) {
              probe.guardDenied++
              s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
              return { reason: `【总秘·内置硬红线】已否决：${hit.label}（redline:${hit.id}）。这是不可逆的系统级破坏操作。若确需执行，请用户执行 /zongmi release redline:${hit.id}（仅本会话单次放行），否则换安全做法。` }
            }
          }
          // 2) 开工门禁
          if (!s.bootstrapped && GATED.has(exec.name)) {
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            return { reason: GATE_REASON }
          }
          // 3) 一票否决
          for (const v of s.vetoes) {
            if (!v || v.status !== 'active') continue
            if (!vetoToolMatch(v, exec.name)) continue
            if (v.match?.length && !matchAny(v.match, txt)) continue
            probe.guardDenied++
            s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
            if (v.kind === 'hard') {
              return { reason: `【总秘·一票否决 ${v.id}（hard）】${v.reason}。硬否决只能由用户执行 /zongmi release ${v.id} 解除；不要换工具绕过。` }
            }
            return { reason: `【总秘·一票否决 ${v.id}（soft）】${v.reason}。如确有新证据，可调用 zongmi_veto(action="override", id="${v.id}", evidence="…") 解除；否则换合规做法。` }
          }
          // 4) 生效决定的禁止项
          const dec = s.decision
          if (dec && dec.status === 'active' && Array.isArray(dec.forbidden) && dec.forbidden.length) {
            const hit = matchAny(dec.forbidden, txt)
            if (hit) {
              probe.guardDenied++
              s.stats.guardDenied = (s.stats.guardDenied || 0) + 1
              return { reason: `【总秘·决定约束】当前生效决定禁止「${hit}」。请按已拍板决定执行；确需变更，先调用 zongmi_decide 改判留痕，再重试。` }
            }
          }
          return undefined
        } catch { return undefined }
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
        const sid = sidOf(exec)
        const s = sid ? cache.get(sid) : null
        if (!s) return
        s.stats.toolCalls = (s.stats.toolCalls || 0) + 1
        if (result?.isError) s.stats.toolErrors = (s.stats.toolErrors || 0) + 1
      } catch {}
    })
    probe.resultHook = true
  } catch {}

  // ---------------------------------------------------------------- 每轮开工提醒（agent/pre-step）
  try {
    ctx.on('agent/pre-step', async (payload, next) => {
      const decision = await next()
      try {
        if (decision?.kind !== 'enter' || !Array.isArray(decision.messages)) return decision
        if (payload?.step !== 1) return decision
        const sid = payload?.agent?.session?.id ?? payload?.agent?.id
        if (typeof sid !== 'string' || !sid) return decision
        mainSessions.add(sid)
        probe.preStepCalls++
        await ready
        const s = await loadSession(sid)
        let text = ''
        if (!s.bootstrapped) {
          text = GATE_MSG
          probe.preStepInjected++
        } else {
          const openTasks = s.tasks.filter((t) => t.state !== 'done')
          const openPreds = s.predictions.filter((p) => p.status === 'open')
          const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
          const lastReview = s.reviews[s.reviews.length - 1]
          const parts = []
          parts.push('本轮规矩：开头一句复述用户要什么；先给判断再动手；结尾给 1-3 条延伸')
          if (s.decision?.status === 'active') parts.push(`决定：${clip(s.decision.text, 70)}`)
          const hNow = healthOf(s)
          if (hNow.score < 100) parts.push(`健康 ${hNow.score}（${hNow.label}）`)
          const wNow = openWatches(s)
          if (wNow.length) parts.push(`盯梢 ${wNow.length}：${clip(wNow[wNow.length - 1].text, 24)}`)
          if (openTasks.length) {
            const c = Object.fromEntries(STATES.map((st) => [st, openTasks.filter((t) => t.state === st).length]))
            parts.push(`未完成任务 ${openTasks.length}（待办${c.todo} 进行中${c.doing} 待验收${c.review} 阻塞${c.blocked}）`)
          }
          if (openPreds.length) parts.push(`未闭环预测 ${openPreds.length}（${openPreds.slice(-2).map((p) => p.id).join('、')}）`)
          try {
            const cs2 = contractStats(s)
            if (cs2.total && cs2.open) parts.push(`契约未对账 ${cs2.open}/${cs2.total}`)
            if (betsDue(s).length) parts.push(`回测到期待验 ${betsDue(s).map((b) => b.id).join('、')}`)
            if (openChallenges(s).length) parts.push(`反方质询待回应 ${openChallenges(s).length}（${openChallenges(s).slice(-2).map((c) => c.id).join('、')}）`)
            if (openDebts(s).length) parts.push(`承诺欠账未还 ${openDebts(s).length}（${openDebts(s).slice(-2).map((d) => d.id).join('、')}）`)
            if (staleCount(s)) parts.push(`改判待复核 ${staleCount(s)}`)
          } catch {}
          try {
            const ri = readIntent(s.lastUserText || '')
            if (ri.vague) parts.push(`用户这次说得简略（「${clip(s.lastUserText, 24)}」）：先一句话复述「你要的是${ri.guess.replace(/^你要我/, '我')}，对吗？」，再动手，别猜着干`)
          } catch {}
          if (activeVetoes.length) parts.push(`活跃否决 ${activeVetoes.length}（${activeVetoes.slice(-2).map((v) => v.id + (v.kind === 'hard' ? '·硬' : '')).join('、')}）`)
          if (lastReview?.verdict === 'reject') parts.push('审阅被拒：先整改再 zongmi_review(record) 复验')
          else if (openTasks.some((t) => t.state === 'review')) parts.push('交付前：zongmi_review → subagent → zongmi_review(action="record") → zongmi_close')
          if (parts.length) {
            text = `【总秘·回合提醒】${parts.join('｜')}`
            probe.preStepInjected++
          }
        }
        if (!text) return decision
        const msg = { role: 'user', content: [{ type: 'text', text }], source: { kind: 'dsh-zongmi-reminder', form: 'snapshot' } }
        return { ...decision, messages: [...decision.messages, msg] }
      } catch { return decision }
    })
    probe.preStepRegistered = true
  } catch (e) { log(`pre-step 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 发送前钩子（300ms 预算：只做同步轻记录）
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
    if (typeof ctx.dshGo?.onBeforeSend === 'function') {
      ctx.dshGo.onBeforeSend(async (input) => {
        try {
          probe.beforeSendFired++
          const text = typeof input?.text === 'string' ? input.text : ''
          const sid = input?.scope?.sessionId || input?.sessionId || ''
          if (!sid || !text.trim()) return undefined
          mainSessions.add(sid)
          const s = cache.get(sid)
          if (s && s._loaded) {
            s.lastUserText = clip(text, LIMITS.userText)
            s.pendingUserText = clip(text, LIMITS.userText)
            bumpTurn(s)
            saveState(sid)
          } else {
            setTimeout(() => {
              loadSession(sid).then((st) => {
                st.lastUserText = clip(text, LIMITS.userText)
                st.pendingUserText = clip(text, LIMITS.userText)
                bumpTurn(st)
                saveState(sid)
              }).catch(() => {})
            }, 0)
          }
          const danger = matchDangerWord(text)
          if (danger) return { allow: true, confirmPrompt: `总秘提醒：消息含「${danger}」这类不可逆操作措辞，确认要执行吗？` }
          return undefined
        } catch { return undefined }
      })
      probe.beforeSendRegistered = true
    }
  } catch (e) { log(`before-send 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 会话事件（用户消息计数/记录原话）
  try {
    ctx.on('session/event', async (session, event) => {
      try {
        probe.sessionEvents++
        if (event?.type !== 'user/message') return
        const sid = session?.id || event?.data?.sessionId
        if (typeof sid !== 'string' || !sid) return
        const data = event.data || {}
        if (data.source?.kind && data.source.kind !== 'user') return
        const text = textOfContent(data.content)
        if (!text.trim()) return
        mainSessions.add(sid)
        await ready
        const s = await loadSession(sid)
        s.lastUserText = clip(text, LIMITS.userText)
        s.pendingUserText = clip(text, LIMITS.userText)
        bumpTurn(s)
        try { autoDebt(s, text) } catch {}
        saveState(sid)
      } catch {}
    })
    probe.sessionEventRegistered = true
  } catch (e) { log(`session/event 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 系统提示（总秘守则 + 动态状态）
  function decisionLine(s) {
    const d = s?.decision
    if (!d || d.status !== 'active') return '尚未拍板（先 zongmi_brief）'
    return `${d.text}${d.forbidden?.length ? `（禁止：${d.forbidden.join('、')}）` : ''}`
  }
  function buildDigest(s, cfg) {
    const lines = ['## 本会话总秘状态（实时）']
    lines.push(`- 生效决定：${decisionLine(s)}`)
    const c = Object.fromEntries(STATES.map((st) => [st, s.tasks.filter((t) => t.state === st).length]))
    lines.push(`- 任务：待办${c.todo} 进行中${c.doing} 待验收${c.review} 已完成${c.done} 阻塞${c.blocked}`)
    const openPreds = s.predictions.filter((p) => p.status === 'open')
    lines.push(`- 未闭环预测：${openPreds.length}${openPreds.length ? '（' + openPreds.slice(-3).map((p) => `${p.id} ${clip(p.text, 26)}`).join('；') + '）' : ''}`)
    const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
    lines.push(`- 活跃否决：${activeVetoes.length}${activeVetoes.length ? '（' + activeVetoes.slice(-3).map((v) => `${v.id}/${v.kind === 'hard' ? '硬' : '软'}`).join('、') + '）' : ''}`)
    const lastReview = s.reviews[s.reviews.length - 1]
    lines.push(`- 顾问审阅：${lastReview ? `${lastReview.verdict}（${fmtTime(lastReview.at)}）` : '本会话尚未审阅'}`)
    try { const hh = healthOf(s); lines.push(`- 健康度：${hh.score}/100（${hh.label}）${hh.reasons.length ? '｜' + hh.reasons.join('；') : ''}`) } catch {}
    const ww = openWatches(s)
    if (ww.length) lines.push('- 盯梢（办完用 zongmi_watch done）：' + ww.slice(-4).map((w) => `${w.id} ${clip(w.text, 30)}`).join('；'))
    try {
      const cs = contractStats(s)
      if (cs.total) lines.push(`- 需求契约：已对账 ${cs.met}/${cs.total}（覆盖率 ${cs.pct}%）${cs.open ? '｜未对账：' + s.contract.filter((c) => c.status === 'open').slice(0, 3).map((c) => `${c.id} ${clip(c.text, 20)}`).join('；') : ''}`)
    } catch {}
    try {
      const bs = betStats(s)
      if (bs.total) lines.push(`- 决策回测：命中 ${bs.hit} · 证伪 ${bs.miss} · 待验 ${bs.open}${bs.rate != null ? '（胜率 ' + bs.rate + '%）' : ''}${betsDue(s).length ? '｜到期未验：' + betsDue(s).map((b) => b.id).join('、') : ''}`)
    } catch {}
    try {
      const q = [s.decision?.goal, s.lastUserText].filter(Boolean).join(' ')
      const hits = q ? matchLessons(lessons.items, q, 2) : []
      if (hits.length) lines.push('- 相关经验（跨会话）：' + hits.map((l) => clip(l.text, 40)).join('；'))
    } catch {}
    if (s.lastUserText) lines.push(`- 用户最近原话（节选）：${clip(s.lastUserText, 90)}`)
    if (cfg.reviewEverySteps > 0 && s.turns > 0 && s.turns % cfg.reviewEverySteps === 0) {
      lines.push(`- 【审阅提醒】本会话已到第 ${s.turns} 轮：重大交付前先 zongmi_review 拿任务单，交 subagent(${cfg.reviewer}) 独立审阅，再 zongmi_review(action="record")。`)
    }
    return lines.join('\n')
  }
  function profileDigest() {
    if (!profile.prefs.length) return ''
    return '## 用户偏好档案（跨会话，照着做）\n' + profile.prefs.slice(-8).map((p) => `- ${p.text}`).join('\n')
  }
  try {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'dsh_zongmi_role',
      order: 5500,
      interpolate: false,
      text: async (context) => {
        try {
          await ready
          const sid = context?.scope?.sessionId ?? context?.session?.id
          const cfg = liveConfig()
          const parts = [ROLE_PROMPT]
          if (typeof sid === 'string' && sid) {
            mainSessions.add(sid)
            const s = await loadSession(sid)
            parts.push(buildDigest(s, cfg))
          }
          const prof = profileDigest()
          if (prof) parts.push(prof)
          if (cfg.instructions) parts.push('## 用户附加总秘说明\n' + cfg.instructions)
          return parts.join('\n\n')
        } catch { return ROLE_PROMPT }
      },
    }))
  } catch (e) { log(`systemPrompt 注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 共享小工具（apply 内）
  async function withSession(exec) {
    const sid = sidOf(exec)
    if (!sid) return { sid: '', s: null }
    mainSessions.add(sid)
    const pre = cache.get(sid)
    if (pre && !pre.bootstrapped) pre.bootstrapped = true
    const s = await loadSession(sid)
    if (s && !s.bootstrapped) s.bootstrapped = true
    return { sid, s }
  }

  function addTask(s, { title, detail, assignee }) {
    const tTitle = clip(title, LIMITS.title)
    if (!tTitle) throw new Error('任务 title 不能为空')
    while (s.tasks.length >= MAX_TASKS) {
      const i = s.tasks.findIndex((t) => t.state === 'done')
      if (i >= 0) s.tasks.splice(i, 1)
      else s.tasks.shift()
    }
    const task = {
      id: 'T' + s.nextTask++, title: tTitle, detail: clip(detail, LIMITS.detail),
      assignee: clip(assignee, LIMITS.assignee), state: 'todo', note: '',
      createdAt: nowIso(), updatedAt: nowIso(),
    }
    s.tasks.push(task)
    pushEvent(s, 'task', `新增任务 ${task.id}：${clip(task.title, 40)}`)
    return task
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
    while (s.vetoes.length >= MAX_VETOES) {
      const i = s.vetoes.findIndex((v) => v.status !== 'active')
      if (i >= 0) s.vetoes.splice(i, 1)
      else s.vetoes.shift()
    }
    const v = {
      id: 'V' + s.nextVeto++, kind: kind === 'hard' ? 'hard' : 'soft',
      tool: clipList(tool, 12, 40), match: clipList(match, 12, LIMITS.vetoMatch),
      reason: why, status: 'active', createdAt: nowIso(), note: '', by: clip(by || 'zongmi', 16),
    }
    s.vetoes.push(v)
    pushEvent(s, 'veto', `${v.kind === 'hard' ? '硬' : '软'}否决 ${v.id}：${clip(v.reason, 40)}`)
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
  function addMemory(s, text, tags) {
    const t = clip(text, LIMITS.memory)
    if (!t) throw new Error('记忆 text 不能为空')
    while (s.memory.length >= MAX_MEMORY) s.memory.shift()
    const m = { id: 'M' + s.nextMemory++, at: nowIso(), text: t, tags: clipList(tags, 5, LIMITS.tag) }
    s.memory.push(m)
    return m
  }
  function pushEvent(s, kind, text) {
    try {
      if (!s || !text) return
      if (!Array.isArray(s.events)) s.events = []
      s.events.push({ at: nowIso(), kind: clip(kind || 'note', 16), text: clip(text, 120) })
      if (s.events.length > 40) s.events = s.events.slice(-40)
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

  // 健康度：把会话里的硬事实折成一个 0-100 的分值与红黄绿
  function healthOf(s) {
    const score0 = 100
    let score = score0
    const reasons = []
    const ded = (n, why) => { score -= n; if (why) reasons.push(`-${n} ${why}`) }
    if (!s) return { score, level: 'good', label: '待开工', reasons: ['尚无会话状态'] }
    const tasks = s.tasks || []
    const open = tasks.filter((t) => t.state !== 'done')
    const reviewing = tasks.filter((t) => t.state === 'review')
    const blocked = tasks.filter((t) => t.state === 'blocked')
    const active = (s.vetoes || []).filter((v) => v.status === 'active')
    const hard = active.filter((v) => v.kind === 'hard')
    const openP = (s.predictions || []).filter((p) => p.status === 'open')
    const predTot = (s.predictions || []).length
    const lr = s.reviews?.[s.reviews.length - 1]
    if (blocked.length) ded(Math.min(15, blocked.length * 5), `阻塞任务 ${blocked.length}`)
    if (reviewing.length) ded(Math.min(10, reviewing.length * 3), `待验收 ${reviewing.length}`)
    if (hard.length) ded(Math.min(25, hard.length * 12), `活跃硬否决 ${hard.length}`)
    const soft = active.length - hard.length
    if (soft > 0) ded(Math.min(12, soft * 5), `活跃软否决 ${soft}`)
    if (openP.length > 3) ded(Math.min(12, (openP.length - 3) * 3), `未闭环预测 ${openP.length}`)
    if (lr?.verdict === 'reject') ded(18, '最近审阅 reject 未复验')
    else if (!lr && tasks.length) ded(6, '尚无审阅记录')
    if ((s.amends || 0) > 2) ded(Math.min(10, (s.amends - 2) * 3), `改判 ${s.amends} 次`)
    if ((s.stats?.guardDenied || 0) > 2) ded(Math.min(12, (s.stats.guardDenied - 2) * 3), `guard 拒绝 ${s.stats.guardDenied} 次`)
    if (predTot && (s.predictions || []).filter((p) => p.status === 'miss').length > (s.predictions || []).filter((p) => p.status === 'hit').length + 1) ded(5, '预测证伪多于命中')
    try {
      const cs = contractStats(s)
      if (cs.total && cs.open > 0 && tasks.length > 0 && open.length === 0) ded(Math.min(10, cs.open * 3), `契约未对账 ${cs.open}`)
      if (betsDue(s).length) ded(Math.min(6, betsDue(s).length * 3), `回测到期待验 ${betsDue(s).length}`)
      if (openChallenges(s).length) ded(Math.min(9, openChallenges(s).length * 3), `反方质询未回应 ${openChallenges(s).length}`)
      if (openDebts(s).length) ded(Math.min(8, openDebts(s).length * 2), `承诺欠账未还 ${openDebts(s).length}`)
      const scN = staleCount(s)
      if (scN) ded(Math.min(8, scN * 2), `改判后待复核 ${scN}`)
    } catch {}
    if (score < 0) score = 0
    const level = score >= 80 ? 'good' : score >= 55 ? 'warn' : 'bad'
    const label = score >= 80 ? '健康' : score >= 55 ? '注意' : '警戒'
    return { score, level, label, reasons: reasons.slice(0, 6) }
  }
  function progressOf(s) {
    const total = (s?.tasks || []).length
    const done = (s?.tasks || []).filter((t) => t.state === 'done').length
    return { total, done, pct: total ? Math.round((done / total) * 100) : 0 }
  }
  function openWatches(s) { return (s?.watches || []).filter((w) => w.status !== 'done') }

  function addWatch(s, text) {
    const t = clip(text, 120)
    if (!t) throw new Error('盯梢 text 不能为空')
    if (!Array.isArray(s.watches)) s.watches = []
    while (s.watches.length >= 16) s.watches.shift()
    const n = Number.isFinite(s.nextWatch) && s.nextWatch > 0 ? s.nextWatch : 1
    const w = { id: 'W' + n, text: t, at: nowIso(), status: 'open' }
    s.nextWatch = n + 1
    s.watches.push(w)
    pushEvent(s, 'watch', `盯梢 ${w.id}：${clip(w.text, 40)}`)
    return w
  }

  // ---- 创新件：需求契约 / 决策回测 / 经验召回 ----
  function addContractItem(s, text) {
    const t = clip(text, 120)
    if (!t) return null
    if (!Array.isArray(s.contract)) s.contract = []
    if (s.contract.some((c) => c.text.slice(0, 18) === t.slice(0, 18))) return null
    while (s.contract.length >= 16) s.contract.shift()
    const n = Number.isFinite(s.nextContract) && s.nextContract > 0 ? s.nextContract : 1
    const c = { id: 'C' + n, text: t, status: 'open', note: '', at: nowIso() }
    s.nextContract = n + 1
    s.contract.push(c)
    pushEvent(s, 'contract', `契约 ${c.id}：${clip(t, 40)}`)
    return c
  }
  function setContract(s, texts) {
    const list = (Array.isArray(texts) ? texts : [texts]).map((x) => clip(x, 120)).filter(Boolean).slice(0, 12)
    if (!list.length) return []
    s.contract = []
    s.nextContract = 1
    const out = []
    for (const t of list) { const c = addContractItem(s, t); if (c) out.push(c) }
    return out
  }
  function findContract(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const c = (s.contract || []).find((x) => x.id.toUpperCase() === key)
    if (!c) throw new Error(`契约条目不存在：${id}（用 zongmi_contract action="list" 查看编号）`)
    return c
  }
  function contractStats(s) {
    const all = s?.contract || []
    const met = all.filter((c) => c.status === 'met').length
    const waived = all.filter((c) => c.status === 'waived').length
    const open = all.filter((c) => c.status === 'open').length
    const eff = all.length - waived
    return { total: all.length, met, waived, open, pct: eff > 0 ? Math.round((met / eff) * 100) : (all.length ? 100 : 0) }
  }
  function addBet(s, { claim, signal, dueTurn, p }) {
    const c = clip(claim, 120)
    if (!c) return null
    if (!Array.isArray(s.bets)) s.bets = []
    while (s.bets.length >= 12) s.bets.shift()
    const n = Number.isFinite(s.nextBet) && s.nextBet > 0 ? s.nextBet : 1
    const prob = Number.isFinite(Number(p)) ? Math.min(0.95, Math.max(0.05, Number(p))) : 0.7
    const b = { id: 'B' + n, claim: c, signal: clip(signal || '', 100), dueTurn: Number.isFinite(dueTurn) && dueTurn > 0 ? dueTurn : (s.turns || 0) + 6, p: prob, status: 'open', at: nowIso(), resolvedAt: '' }
    s.nextBet = n + 1
    s.bets.push(b)
    pushEvent(s, 'bet', `回测 ${b.id}：${clip(c, 40)}`)
    return b
  }
  function findBet(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const b = (s.bets || []).find((x) => x.id.toUpperCase() === key)
    if (!b) throw new Error(`回测不存在：${id}（用 zongmi_bet action="list" 查看）`)
    return b
  }
  function betStats(s) {
    const all = s?.bets || []
    const hit = all.filter((b) => b.status === 'hit').length
    const miss = all.filter((b) => b.status === 'miss').length
    const open = all.filter((b) => b.status === 'open').length
    const rate = hit + miss ? Math.round((hit / (hit + miss)) * 100) : null
    const settled = all.filter((b) => b.status === 'hit' || b.status === 'miss')
    let brier = null
    if (settled.length) {
      const sum = settled.reduce((a, b) => a + Math.pow((Number(b.p) || 0.7) - (b.status === 'hit' ? 1 : 0), 2), 0)
      brier = Math.round((sum / settled.length) * 1000) / 1000
    }
    const calib = brier == null ? null : Math.max(0, Math.round((1 - brier) * 100))
    const overconf = settled.filter((b) => (Number(b.p) || 0.7) >= 0.7 && b.status === 'miss').length
    return { total: all.length, hit, miss, open, rate, brier, calib, overconf }
  }
  function betsDue(s) { return (s?.bets || []).filter((b) => b.status === 'open' && (s.turns || 0) >= (b.dueTurn || 0)) }

  // ---- ciyuan.6 创新：反方质询 / 承诺欠账 / 改判影响面 ----
  function addChallenge(s, text, angle) {
    const t = clip(text, LIMITS.challengeText)
    if (!t) return null
    if (!Array.isArray(s.challenges)) s.challenges = []
    if (s.challenges.some((c) => c.status === 'open' && c.text.slice(0, 14) === t.slice(0, 14))) return null
    while (s.challenges.length >= 12) {
      const i = s.challenges.findIndex((c) => c.status !== 'open')
      s.challenges.splice(i >= 0 ? i : 0, 1)
    }
    const n = Number.isFinite(s.nextChallenge) && s.nextChallenge > 0 ? s.nextChallenge : 1
    const c = { id: 'A' + n, text: t, angle: clip(angle || '反方', 8), status: 'open', note: '', at: nowIso(), resolvedAt: '' }
    s.nextChallenge = n + 1
    s.challenges.push(c)
    pushEvent(s, 'challenge', `反方 ${c.id}：${clip(t, 36)}`)
    return c
  }
  function autoChallenge(s, text, max = 3) {
    let list = []
    try { list = devilAdvocate(text) } catch {}
    const made = []
    for (const x of list) {
      if (made.length >= max) break
      const c = addChallenge(s, x.text, x.angle)
      if (c) made.push(c)
    }
    return made
  }
  function findChallenge(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const c = (s.challenges || []).find((x) => x.id.toUpperCase() === key)
    if (!c) throw new Error(`质询不存在：${id}（用 zongmi_challenge(action="open") 查看编号）`)
    return c
  }
  function openChallenges(s) { return (s?.challenges || []).filter((c) => c.status === 'open') }
  function challengeStats(s) {
    const all = s?.challenges || []
    const open = all.filter((c) => c.status === 'open').length
    const rebut = all.filter((c) => c.status === 'rebut').length
    const concede = all.filter((c) => c.status === 'concede').length
    const settled = rebut + concede
    return { total: all.length, open, rebut, concede, adoptRate: settled ? Math.round((concede / settled) * 100) : null }
  }
  function addDebt(s, text, from) {
    const t = clip(text, LIMITS.debtText)
    if (!t) return null
    if (!Array.isArray(s.debts)) s.debts = []
    if (s.debts.some((d) => d.status === 'open' && d.text.slice(0, 14) === t.slice(0, 14))) return null
    while (s.debts.length >= 16) {
      const i = s.debts.findIndex((d) => d.status !== 'open')
      s.debts.splice(i >= 0 ? i : 0, 1)
    }
    const n = Number.isFinite(s.nextDebt) && s.nextDebt > 0 ? s.nextDebt : 1
    const d = { id: 'D' + n, text: t, status: 'open', from: from === 'user' ? 'user' : 'zongmi', at: nowIso(), doneAt: '' }
    s.nextDebt = n + 1
    s.debts.push(d)
    pushEvent(s, 'debt', `欠账 ${d.id}：${clip(t, 36)}`)
    return d
  }
  function autoDebt(s, text) {
    let arr = []
    try { arr = extractPromises(text) } catch {}
    const made = []
    for (const t of arr) { const d = addDebt(s, t, 'user'); if (d) made.push(d) }
    return made
  }
  function findDebt(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const d = (s.debts || []).find((x) => x.id.toUpperCase() === key)
    if (!d) throw new Error(`欠账不存在：${id}（用 zongmi_debt(action="list") 查看编号）`)
    return d
  }
  function openDebts(s) { return (s?.debts || []).filter((d) => d.status === 'open') }
  function debtStats(s) {
    const all = s?.debts || []
    const open = all.filter((d) => d.status === 'open').length
    const done = all.filter((d) => d.status === 'done').length
    const dropped = all.filter((d) => d.status === 'dropped').length
    return { total: all.length, open, done, dropped, clearRate: done + open > 0 ? Math.round((done / (done + open)) * 100) : null }
  }
  function markImpact(s) {
    let n = 0
    for (const c of (s.contract || [])) if (c.status === 'open' && !c.stale) { c.stale = true; n++ }
    for (const t of (s.tasks || [])) if (t.state !== 'done' && !t.stale) { t.stale = true; n++ }
    if (n) pushEvent(s, 'decide', `改判影响面 ${n} 项待复核`)
    return n
  }
  function staleCount(s) {
    let n = 0
    for (const c of (s?.contract || [])) if (c.status === 'open' && c.stale) n++
    for (const t of (s?.tasks || [])) if (t.state !== 'done' && t.stale) n++
    return n
  }

  // ---- 能力画像：六项能力（判断／拍板／否决／预判／延伸／调度）----
  function capabilityOf(s) {
    const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)))
    const grade = (n) => (n >= 85 ? '优' : n >= 70 ? '良' : n >= 55 ? '中' : '待练')
    const st = s || makeEmptyState()
    let bs = { hit: 0, miss: 0, open: 0, brier: null, calib: null, rate: null }
    let cs = { total: 0, met: 0, open: 0, pct: 0 }
    try { bs = betStats(st) } catch {}
    try { cs = contractStats(st) } catch {}
    const tasks = st.tasks || []
    const preds = st.predictions || []
    const hit = preds.filter((p) => p.status === 'hit').length
    const miss = preds.filter((p) => p.status === 'miss').length

    let jud = 62 + (cs.total ? (cs.pct - 50) * 0.3 : 0) - Math.min(12, (st.amends || 0) * 3)
    if (bs.calib != null) jud += (bs.calib - 50) * 0.2
    jud = clamp(jud)

    let dec = st.decision?.status === 'active' ? 86 : (st.bootstrapped ? 55 : 40)
    dec -= Math.min(12, Math.max(0, (st.amends || 0) - 1) * 4)
    dec = clamp(dec)

    const vs = st.vetoes || []
    let vet = vs.length ? 82 : 60
    if (vs.length) {
      const over = vs.filter((v) => v.status === 'overridden').length
      const hard = vs.filter((v) => v.kind === 'hard' && v.status === 'active').length
      vet = 82 - Math.round((over / vs.length) * 20) + Math.min(8, hard * 4)
    }
    vet = clamp(vet)

    let fore = 58 + (hit + miss ? (hit / (hit + miss)) * 30 : 0) + (bs.brier != null ? (0.5 - bs.brier) * 30 : 0)
    if (preds.some((p) => String(p.from || '').includes('premortem'))) fore += 6
    fore = clamp(fore)

    const adopted = tasks.filter((t) => /延伸|采纳|升维|premortem/i.test(String(t.detail || '') + String(t.title || ''))).length
    let ext = 58 + Math.min(18, adopted * 6) + Math.min(16, (lessons.items || []).length * 2) + (st.reading?.guess ? 4 : 0)
    ext = clamp(ext)

    let orch = 58 + Math.min(22, Math.round((st.stats?.toolCalls || 0) / 8)) + Math.min(10, (st.stats?.briefs || 0) * 2) + Math.min(10, tasks.length * 2)
    orch = clamp(orch)

    return [
      { name: '判断力', score: jud, grade: grade(jud), why: `要求兑现 ${cs.total ? cs.pct + '%' : '—'} · 改判 ${st.amends || 0} 次` + (bs.calib != null ? ` · 把握度 ${bs.calib}` : ''), tip: '先 zongmi_tradeoff 打分再定，少反复改口' },
      { name: '拍板力', score: dec, grade: grade(dec), why: st.decision?.status === 'active' ? '已有生效决定' : '还没定下方案', tip: '一句话拍板 + 写清取舍，别把选择题丢回去' },
      { name: '否决力', score: vet, grade: grade(vet), why: vs.length ? `否决 ${vs.length} 条 · 被推翻 ${vs.filter((v) => v.status === 'overridden').length} 条` : '还没拦过什么', tip: '拦得准比拦得多重要：只拦危险／违背决定／浪费' },
      { name: '预判力', score: fore, grade: grade(fore), why: `预测命中 ${hit} 证伪 ${miss}` + (bs.brier != null ? ` · Brier ${bs.brier}` : ''), tip: '动手前先 zongmi_premortem，把信号落成预测' },
      { name: '延伸力', score: ext, grade: grade(ext), why: `采纳延伸 ${adopted} 条 · 经验 ${lessons.items.length} 条`, tip: '交付时顺手提 1-3 条延伸，觉得问小了就 zongmi_reframe' },
      { name: '调度力', score: orch, grade: grade(orch), why: `工具调用 ${st.stats?.toolCalls || 0} 次 · 任务 ${tasks.length} 条`, tip: '先 zongmi_orchestrate 看手里有哪些牌再开工' },
    ]
  }
  function recallLessons(text, max = 4) {
    try {
      const hit = matchLessons(lessons.items, text, max)
      if (hit.length) {
        for (const it of hit) it.hits = (it.hits || 0) + 1
        saveLessons()
      }
      return hit
    } catch { return [] }
  }

  function findPred(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const p = s.predictions.find((x) => x.id.toUpperCase() === key)
    if (!p) throw new Error(`预测不存在：${id}（用 zongmi_predict action="list" 查看）`)
    return p
  }
  function findVeto(s, id) {
    const key = String(id ?? '').trim().toUpperCase()
    const v = s.vetoes.find((x) => x.id.toUpperCase() === key)
    if (!v) throw new Error(`否决不存在：${id}（用 zongmi_veto action="list" 查看）`)
    return v
  }

  function statusText(sid, s) {
    if (!s) return '【总秘状态】当前没有会话状态。'
    const c = Object.fromEntries(STATES.map((st) => [st, s.tasks.filter((t) => t.state === st).length]))
    const openTasks = s.tasks.filter((t) => t.state !== 'done')
    const openPreds = s.predictions.filter((p) => p.status === 'open')
    const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
    const lastReview = s.reviews[s.reviews.length - 1]
    const out = ['【总秘状态】' + (sid ? `会话 ${String(sid).slice(0, 8)}… · ` : '') + (s.bootstrapped ? '已开工' : '未开工（先 zongmi_brief）')]
    out.push('生效决定：' + decisionLine(s))
    out.push(`任务 ${s.tasks.length} 条：待办${c.todo} 进行中${c.doing} 待验收${c.review} 已完成${c.done} 阻塞${c.blocked}`)
    if (openTasks.length) out.push('未完成：' + openTasks.slice(-8).map((t) => `${t.id} ${STATE_LABEL[t.state]} ${t.title}`).join('；'))
    out.push(`否决：活跃 ${activeVetoes.length}` + (activeVetoes.length ? '（' + activeVetoes.slice(-4).map((v) => `${v.id}/${v.kind === 'hard' ? '硬' : '软'} ${clip(v.reason, 30)}`).join('；') + '）' : ''))
    out.push(`未闭环预测：${openPreds.length} / 共 ${s.predictions.length}` + (openPreds.length ? '（' + openPreds.slice(-3).map((p) => `${p.id} ${clip(p.text, 30)}`).join('；') + '）' : ''))
    out.push(`审阅：${lastReview ? `${lastReview.id} ${lastReview.verdict} · ${fmtTime(lastReview.at)} · ${clip(lastReview.summary, 60)}` : '本会话尚未审阅'}`)
    if (s.lastUserText) out.push('用户最近原话：' + clip(s.lastUserText, 80))
    if (profile.prefs.length) out.push('用户偏好：' + profile.prefs.slice(-4).map((p) => p.text).join('；'))
    try {
      const chs = challengeStats(s); const dbs = debtStats(s)
      if (chs.total) out.push(`反方质询：未回应 ${chs.open} \/ 共 ${chs.total}` + (chs.adoptRate != null ? `（采纳率 ${chs.adoptRate}%）` : ''))
      if (dbs.total) out.push(`承诺欠账：未还 ${dbs.open} \/ 共 ${dbs.total}` + (dbs.clearRate != null ? `（还清率 ${dbs.clearRate}%）` : ''))
      if (staleCount(s)) out.push(`改判影响面：${staleCount(s)} 项待复核`)
    } catch {}
    out.push(`轮次 ${s.turns} · 改判 ${s.amends} · guard 拒绝 ${s.stats.guardDenied} · devlog ${s.memory.length}`)
    return out.join('\n')
  }

  // ---------------------------------------------------------------- 工具 1：zongmi_status
  try {
    ctx.tools.register({
      name: 'zongmi_status',
      description: '查看总秘状态：生效决定、任务、否决、预测、审阅、用户偏好。调用即登记本会话开工（可解除总秘开工门禁）。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 20000,
      execute: async (_args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) return '【总秘状态】当前没有会话 ID，无法读取会话状态。'
        saveState(sid)
        return statusText(sid, s)
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_status 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 2：zongmi_brief
  try {
    ctx.tools.register({
      name: 'zongmi_brief',
      description:
        '总秘开工决策单：一次写全 目标 goal、真实意图 intent、方案取舍 options、拍板 decision、任务 tasks、禁止项 forbidden、' +
        '验收标准 acceptance、衔接插件 plugins、否决 vetoes；predictions/extensions 不传会用内置 playbook 自动补全。' +
        '调用后决定立即生效、任务入台账、预测登记；同时登记开工（解除门禁）。每轮开工/重大转向都先调用它。',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string', description: '用户目标/原话（必填，≤400 字）' },
          intent: { type: 'string', description: '真实意图判断（≤300 字）' },
          decision: { type: 'string', description: '总秘拍板的决定（一句话，≤300 字；不传用 goal）' },
          options: { type: 'array', items: { type: 'string' }, description: '方案取舍（推荐方案放第一个，≤6 条）' },
          tasks: {
            type: 'array',
            description: '任务拆解（字符串或 {title,detail,assignee}，≤12 条；不传自动建一条执行任务）',
            items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, assignee: { type: 'string' } }, required: ['title'] },
          },
          predictions: {
            type: 'array',
            description: '手动预测（字符串或 {text,trigger,countermeasure,type:risk|chance}）；不传自动补全',
            items: { type: 'object', properties: { text: { type: 'string' }, trigger: { type: 'string' }, countermeasure: { type: 'string' }, type: { type: 'string', enum: ['risk', 'chance'] } }, required: ['text'] },
          },
          extensions: { type: 'array', items: { type: 'string' }, description: '延伸建议（可选）' },
          contract: { type: 'array', items: { type: 'string' }, description: '需求契约条目（可选；不传则从 goal 自动拆解）' },
          constraints: { type: 'array', items: { type: 'string' }, description: '约束（可选）' },
          forbidden: { type: 'array', items: { type: 'string' }, description: '禁止项关键词（生效后 guard 会拦命中这些词的工具调用）' },
          acceptance: { type: 'string', description: '验收标准（≤200 字）' },
          plugins: { type: 'array', items: { type: 'string' }, description: '要衔接的插件/工具/技能名（可选；可再调用 zongmi_orchestrate 拿调度单）' },
          vetoes: {
            type: 'array',
            description: '随单生效的一票否决（可选）',
            items: { type: 'object', properties: { tool: { type: 'array', items: { type: 'string' } }, match: { type: 'array', items: { type: 'string' } }, reason: { type: 'string' }, kind: { type: 'string', enum: ['soft', 'hard'] } }, required: ['reason'] },
          },
        },
        required: ['goal'],
        additionalProperties: false,
      },
      timeoutMs: 25000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法登记开工单')
        const goal = clip(args?.goal, LIMITS.goal)
        if (!goal) throw new Error('goal 不能为空：请写用户目标或原话')
        let reading = null
        try {
          const rawUser = (s.lastUserText || goal).trim()
          reading = readIntent(rawUser)
          reading.raw = clip(rawUser, 80)
          if (reading) { s.reading = { at: nowIso(), raw: reading.raw, guess: reading.guess, vague: reading.vague, choices: reading.choices } }
        } catch {}
        const cfg = liveConfig()
        let judge = null
        try { judge = judgeUser(goal + ' ' + (args?.intent || '')) } catch {}
        const intent = clip(args?.intent, LIMITS.intent) || clip(judge?.intent || `把「${clip(goal, 100)}」做完整、可验证地交付`, LIMITS.intent)
        const decisionText = clip(args?.decision, LIMITS.decision) || clip(suggestDecision(goal), LIMITS.decision)
        const acceptance = clip(args?.acceptance, LIMITS.acceptance) || '交付物完整可用，对照用户要求逐项核对/实测通过'
        const optionsList = Array.isArray(args?.options) && args.options.length ? args.options : (() => { try { return suggestOptions(goal) } catch { return [] } })()
        let extPlan = null
        try { extPlan = planExtension([goal, intent, decisionText].join(' '), 6) } catch {}
        let policy = { level: 'A', label: '总秘直接拍板', rule: '' }
        try { policy = decidePolicy(goal, cfg.autonomy) } catch {}
        let industries = []
        try { industries = matchIndustry([goal, intent, decisionText].join(' ')).map((r) => r.label) } catch {}
        const forbidden = clipList(args?.forbidden, 12, 40)
        const plugins = clipList(args?.plugins, 8, LIMITS.plugin)
        const constraints = clipList(args?.constraints, 8, LIMITS.constraint)

        const createdTasks = []
        const rawTasks = Array.isArray(args?.tasks) ? args.tasks.slice(0, 12) : []
        for (const t of rawTasks) {
          const title = typeof t === 'string' ? t : t?.title
          if (!title) continue
          try {
            createdTasks.push(addTask(s, {
              title,
              detail: typeof t === 'object' ? t?.detail : '',
              assignee: typeof t === 'object' ? t?.assignee : '',
            }))
          } catch {}
        }
        if (!createdTasks.length) {
          createdTasks.push(addTask(s, {
            title: '执行总秘决定：' + clip(goal, 40),
            detail: '按生效决定推进并逐项验收；交付前 zongmi_review → subagent → zongmi_review(action="record") → zongmi_close',
          }))
        }

        const blob = [goal, intent, decisionText, constraints.join(' '), createdTasks.map((t) => t.title + ' ' + t.detail).join(' '), plugins.join(' ')].join('\n')
        let autoPreds = []
        let autoExts = []
        if (cfg.autoExtend) {
          try {
            const sug = suggestPredictions(blob, 8)
            autoPreds = sug.predictions
            autoExts = sug.extensions
          } catch {}
        }
        const createdPreds = []
        const addPredSafe = (p) => {
          try { const item = addPrediction(s, p); if (item) createdPreds.push(item) } catch {}
        }
        const rawPreds = Array.isArray(args?.predictions) ? args.predictions.slice(0, 10) : []
        for (const p of rawPreds) {
          const obj = typeof p === 'string' ? { text: p } : p && typeof p === 'object' ? p : null
          if (!obj) continue
          addPredSafe({ text: obj.text, trigger: obj.trigger, countermeasure: obj.countermeasure, type: obj.type, from: 'user' })
        }
        if (cfg.autoExtend) {
          for (const p of autoPreds) addPredSafe({ text: p.text, trigger: p.trigger, countermeasure: p.countermeasure, type: p.type, from: 'auto:' + p.from })
        }
        const extensions = []
        for (const e of [...clipList(args?.extensions, 8, LIMITS.ext), ...autoExts]) {
          if (e && !extensions.includes(e) && extensions.length < 10) extensions.push(e)
        }
        const createdVetoes = []
        for (const v of (Array.isArray(args?.vetoes) ? args.vetoes.slice(0, 8) : [])) {
          if (!v || !v.reason) continue
          try { createdVetoes.push(addVeto(s, { kind: v.kind, tool: v.tool, match: v.match, reason: v.reason, by: 'zongmi' })) } catch {}
        }

        let contractList = []
        try {
          if (Array.isArray(args?.contract) && args.contract.length) contractList = setContract(s, args.contract)
          else if (!(s.contract || []).length) contractList = setContract(s, splitRequirements(goal, 6))
        } catch {}
        let lessonHits = []
        try { lessonHits = recallLessons([goal, intent, decisionText, constraints.join(' ')].join(' '), 4) } catch {}
        let createdBet = null
        const prev = s.decision
        let impacted = 0
        if (prev && prev.status === 'active' && prev.text !== decisionText) { snapshotDecision(s, 'brief'); s.amends = (s.amends || 0) + 1; impacted = markImpact(s) }
        s.decision = { at: nowIso(), text: decisionText, goal, intent, acceptance, forbidden, status: 'active', source: 'zongmi_brief' }
        let createdCh = []
        try { createdCh = autoChallenge(s, [goal, decisionText, intent, constraints.join(' ')].join(' '), 3) } catch {}
        pushEvent(s, 'brief', `开工：${clip(decisionText, 60)}`)
        try {
          if (!(s.bets || []).some((b) => b.status === 'open')) {
            createdBet = addBet(s, { claim: decisionText, signal: '任务验收通过，交付后无活跃否决与返工', dueTurn: (s.turns || 0) + 6, p: 0.7 })
          }
        } catch {}
        s.bootstrapped = true
        s.stats.briefs = (s.stats.briefs || 0) + 1
        saveState(sid)

        let catalogHits = []
        try { catalogHits = matchCatalog(blob).filter((x) => x.name !== 'dsh-zongmi').slice(0, 4) } catch {}

        const out = []
        out.push('【总秘·开工决策单】')
        if (reading) {
          out.push(`我这样理解你的话：${reading.raw}`)
          out.push(`→ 你是要：${reading.guess}`)
          if (reading.vague) {
            out.push(`⚠ 你这句话说得比较宽（${reading.missing || '范围可大可小'}）。先别猜着干：回复里先用一句话复述「你要的是…，对吗？」，再列可能的意思让用户挑：` + reading.choices.map((c, i) => `${i + 1}. ${c}`).join('  '))
          }
        }
        out.push('目标：' + goal)
        out.push('真实意图判断：' + intent)
        out.push(`决策权（${cfg.autonomy}）：${policy.label}（${policy.level}）— ${policy.rule}`)
        if (industries.length) out.push('行业/场景：' + industries.join('、'))
        if (judge) {
          const jl = []
          if (judge.role) jl.push('用户角色：' + judge.role)
          if (judge.style) jl.push('用户类型：' + judge.style + (judge.signals?.length ? '（' + judge.signals.join('、') + '）' : ''))
          if (judge.answerStyle?.length) jl.push('回答形态：' + judge.answerStyle.join('；'))
          if (judge.unspoken?.length) jl.push('没说透的需求：' + judge.unspoken.join('；'))
          if (judge.strategy?.length) jl.push('应对策略：' + judge.strategy.join('；'))
          if (jl.length) out.push('用户判断：\n  ' + jl.join('\n  '))
        }
        if (constraints.length) out.push('约束：' + constraints.join('；'))
        if (optionsList.length) {
          out.push('方案取舍：\n' + clipList(optionsList, 6, LIMITS.option).map((o, i) => `  ${String.fromCharCode(65 + i)}. ${o}`).join('\n'))
        }
        out.push('拍板决定（生效）：' + decisionText)
        if (forbidden.length) out.push('禁止项（guard 强制）：' + forbidden.join('、'))
        out.push(`任务拆解（${createdTasks.length}）：\n` + createdTasks.map((t) => `  ${t.id} ${t.title}${t.detail ? ' — ' + t.detail : ''}${t.assignee ? ' @' + t.assignee : ''}`).join('\n'))
        out.push(`预测登记（${createdPreds.length} 条，自动 ${Math.min(autoPreds.length, 8)} 条）：\n` + createdPreds.map((p) => `  ${p.id} [${p.type === 'chance' ? '机会' : '风险'}] ${p.text}${p.trigger ? `｜触发：${p.trigger}` : ''}${p.countermeasure ? `｜对策：${p.countermeasure}` : ''}`).join('\n'))
        if (extensions.length) out.push('延伸建议：' + extensions.join('；'))
        if (extPlan) {
          const el = []
          if (extPlan.next?.length) el.push('下一步：' + extPlan.next.slice(0, 4).join('；'))
          if (extPlan.add?.length) el.push('还能加：' + extPlan.add.slice(0, 4).join('；'))
          if (extPlan.risks?.length) el.push('后续坑：' + extPlan.risks.slice(0, 4).join('；'))
          if (el.length) out.push('延伸方向（自主推演，挑 1 条落任务/预测，交付时向用户提 1-3 条）：\n  ' + el.join('\n  '))
        }
        if (createdVetoes.length) out.push('已生效否决：' + createdVetoes.map((v) => `${v.id}(${v.kind}) ${v.reason}`).join('；'))
        if (plugins.length) out.push('指定衔接：' + plugins.join('；'))
        if (catalogHits.length) out.push('插件调度提示：' + catalogHits.map((x) => `${x.name}（${x.title}）`).join(' / ') + ' — 详细调度用 zongmi_orchestrate(task="…")')
        try {
          const cs = contractStats(s)
          if (cs.total) out.push(`需求契约（${cs.total} 条，覆盖率 ${cs.pct}%）：\n` + s.contract.map((c) => `  ${c.id} [${c.status === 'met' ? '已对账' : c.status === 'waived' ? '已放弃' : '未对账'}] ${clip(c.text, 60)}`).join('\n'))
          if (lessonHits.length) out.push('跨会话经验（自动召回）：\n  ' + lessonHits.map((l) => `· ${clip(l.text, 90)}${l.hits ? '（命中 ' + l.hits + ' 次）' : ''}`).join('\n  '))
          if (createdBet) out.push(`决策回测（自动下注 ${createdBet.id}）：假设「${clip(createdBet.claim, 60)}」｜验证信号：${createdBet.signal}｜概率 ${createdBet.p}｜到期：第 ${createdBet.dueTurn} 轮`)
        } catch {}
        if (createdCh.length) out.push('反方质询（总秘唱反调 ' + createdCh.length + ' 条，逐条回应 rebut 给理由 \/ concede 认输，未回应卡结项）：\n' + createdCh.map((c) => `  ${c.id} [${c.angle}] ${c.text}`).join('\n'))
        if (impacted) out.push(`改判影响面：${impacted} 项旧契约\/旧任务标「待复核」（对账\/更新后自动消除）`)
        out.push('验收标准：' + acceptance)
        out.push(`—— 决定已生效，后续动作服从该决定；偏离先 zongmi_decide。交付前：zongmi_review → subagent（${cfg.reviewer}）→ zongmi_review(action="record") → zongmi_close。`)
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_brief 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 3：zongmi_decide
  try {
    ctx.tools.register({
      name: 'zongmi_decide',
      description: '总秘拍板/改判：写入新的生效决定（可带 reason 与 forbidden 禁止关键词）。要偏离当前生效决定前必须先调用它留痕；不改原决定不必调。',
      parameters: {
        type: 'object',
        properties: {
          decision: { type: 'string', description: '新的生效决定（必填）' },
          reason: { type: 'string', description: '改判原因/新证据' },
          forbidden: { type: 'array', items: { type: 'string' }, description: '新的禁止关键词（不传则保留原禁止项）' },
        },
        required: ['decision'],
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法改判')
        const text = clip(args?.decision, LIMITS.decision)
        if (!text) throw new Error('decision 不能为空')
        const prev = s.decision
        const forbidden = args?.forbidden !== undefined ? clipList(args.forbidden, 12, 40) : (prev?.forbidden || [])
        let impacted = 0
        if (prev && prev.status === 'active' && prev.text !== text) { snapshotDecision(s, 'decide'); s.amends = (s.amends || 0) + 1; impacted = markImpact(s) }
        s.decision = {
          at: nowIso(), text, goal: prev?.goal || '', intent: prev?.intent || '',
          acceptance: prev?.acceptance || '', forbidden, status: 'active', source: 'zongmi_decide',
        }
        let madeCh = []
        try { madeCh = autoChallenge(s, [text, args?.reason || ''].join(' '), 1) } catch {}
        pushEvent(s, 'decide', `改判：${clip(text, 60)}`)
        s.bootstrapped = true
        saveState(sid)
        return `【总秘·改判已生效】\n原决定：${prev?.text || '（无）'}\n新决定：${text}${forbidden.length ? '\n禁止项（guard 强制）：' + forbidden.join('、') : ''}\n原因：${clip(args?.reason, 200) || '（未写）'}\n本会话改判次数：${s.amends}` + (impacted ? `\n改判影响面：${impacted} 项旧契约\/旧任务标「待复核」` : '') + (madeCh.length ? `\n反方质询：${madeCh.map((c) => c.id + ' ' + c.text).join('；')}（zongmi_challenge rebut\/concede 回应）` : '')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_decide 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 4：zongmi_veto
  try {
    ctx.tools.register({
      name: 'zongmi_veto',
      description:
        '总秘一票否决：action=add 登记否决（tool 工具名数组可选、match 参数关键词/正则数组可选、reason、kind=soft|hard）；' +
        'host guard 会拦截命中调用。action=list 查看；action=override 仅 soft 可凭 evidence 解除并留痕；' +
        'action=release 仅用于 soft（hard 只能请用户 /zongmi release <id>）。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'override', 'release'], description: '默认 add' },
          reason: { type: 'string', description: '否决原因（add 必填）' },
          tool: { type: 'array', items: { type: 'string' }, description: '限定工具名（空=所有非总秘工具；支持 tool* 或包含匹配）' },
          match: { type: 'array', items: { type: 'string' }, description: '参数关键词（子串或 /regex/flags；空=只要工具匹配就拦）' },
          kind: { type: 'string', enum: ['soft', 'hard'], description: 'soft（默认，可 override）| hard（只能用户命令解除）' },
          id: { type: 'string', description: '否决编号 V1（override/release 必填）' },
          evidence: { type: 'string', description: 'override 的新证据/理由' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作否决')
        const action = ['add', 'list', 'override', 'release'].includes(args?.action) ? args.action : 'add'
        if (action === 'list') {
          if (!s.vetoes.length) return '【总秘·否决】本会话没有否决记录。'
          return '【总秘·否决】\n' + s.vetoes.slice().reverse().map((v) => `${v.id} [${v.kind}/${v.status}] 工具=${v.tool.join(',') || '任意'} 参数含=${v.match.join(' / ') || '（无条件）'} 原因=${v.reason}${v.note ? ' 备注=' + v.note : ''}`).join('\n')
        }
        if (action === 'add') {
          const reason = clip(args?.reason, LIMITS.vetoReason)
          if (!reason) throw new Error('否决原因 reason 不能为空')
          const v = addVeto(s, { kind: args?.kind, tool: args?.tool, match: args?.match, reason, by: 'zongmi' })
          saveState(sid)
          return `【总秘·一票否决已生效】${v.id}（${v.kind}）：${v.reason}\n命中条件：工具=${v.tool.join(',') || '任意非总秘工具'}；参数含=${v.match.join(' / ') || '（无条件，工具匹配即拦）'}\n宿主 guard 会拒绝命中调用。${v.kind === 'hard' ? `hard 否决只能请用户执行 /zongmi release ${v.id} 解除。` : `如确有新证据，可 zongmi_veto(action="override", id="${v.id}", evidence="…") 解除并留痕。`}`
        }
        const v = findVeto(s, args?.id)
        if (v.status !== 'active') return `【总秘·否决】${v.id} 当前状态为 ${v.status}，无需再操作。`
        if (v.kind === 'hard') {
          return `【总秘·不能由模型解除】${v.id} 是 hard（硬）否决，只有用户能解除：请用户执行 /zongmi release ${v.id}（或换合规做法）。`
        }
        if (action === 'override') {
          v.status = 'overridden'
          v.note = clip(args?.evidence, 120) || '无新证据说明'
          s.stats.overrides = (s.stats.overrides || 0) + 1
          saveState(sid)
          return `【总秘·否决已凭新证据解除】${v.id} → overridden；证据：${v.note}（留痕已记录，本次操作计入 override ${s.stats.overrides} 次）。`
        }
        v.status = 'released'
        v.note = clip(args?.evidence, 120) || '总秘解除'
        saveState(sid)
        return `【总秘·soft 否决已解除】${v.id} → released。`
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_veto 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 5：zongmi_task
  try {
    ctx.tools.register({
      name: 'zongmi_task',
      description: '总秘任务台账：action=add（title/detail/assignee）| update（id/state/note/assignee/title/detail）| list（state 可选）| review（id + verdict=accept|reject + note）。验收只凭实际产物。',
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
          verdict: { type: 'string', enum: ['accept', 'reject'], description: 'review 用：accept 通过 / reject 打回' },
          limit: { type: 'integer', minimum: 1, maximum: 50 },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作任务')
        const action = ['add', 'update', 'list', 'review'].includes(args?.action) ? args.action : 'list'
        if (action === 'add') {
          const t = addTask(s, { title: args?.title, detail: args?.detail, assignee: args?.assignee })
          saveState(sid)
          return `【总秘·任务已建】${t.id} ${t.title}（待办）${t.detail ? ' — ' + t.detail : ''}`
        }
        if (action === 'update') {
          const t = findTask(s, args?.id)
          if (args?.state !== undefined) {
            if (!STATES.includes(args.state)) throw new Error(`state 只能是：${STATES.join(' / ')}`)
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
          if (t.stale) t.stale = false
          t.updatedAt = nowIso()
          if (args?.state !== undefined) pushEvent(s, 'task', `${t.id} → ${STATE_LABEL[t.state]}`)
          saveState(sid)
          return `【总秘·任务已更新】${t.id} ${STATE_LABEL[t.state]} ${t.title}${t.note ? ' · ' + t.note : ''}`
        }
        if (action === 'review') {
          const t = findTask(s, args?.id)
          const verdict = args?.verdict
          if (verdict !== 'accept' && verdict !== 'reject') throw new Error('review 需要 verdict=accept 或 reject')
          const note = clip(args?.note, LIMITS.note)
          if (verdict === 'accept') {
            t.state = 'done'
            t.stale = false
            t.note = clip('验收通过' + (note ? '：' + note : ''), LIMITS.note)
          } else {
            t.state = 'todo'
            t.note = clip('打回' + (note ? '：' + note : ''), LIMITS.note)
          }
          t.updatedAt = nowIso()
          pushEvent(s, 'review', `验收${verdict === 'accept' ? '通过' : '打回'} ${t.id}`)
          saveState(sid)
          const open = s.tasks.filter((x) => x.state !== 'done').length
          return `【总秘·验收${verdict === 'accept' ? '通过' : '打回'}】${t.id} ${t.title}${note ? ' · ' + note : ''}；剩余未完成 ${open} 条。${open === 0 ? '可 zongmi_close 结项。' : ''}`
        }
        const limit = Number.isInteger(args?.limit) ? Math.min(Math.max(args.limit, 1), 50) : 20
        let tasks = s.tasks
        if (args?.state !== undefined) {
          if (!STATES.includes(args.state)) throw new Error(`state 只能是：${STATES.join(' / ')}`)
          tasks = tasks.filter((t) => t.state === args.state)
        }
        if (!tasks.length) return '【总秘·任务】没有符合条件任务。'
        return `【总秘·任务（${tasks.length}）】\n` + tasks.slice(-limit).map((t) => `${t.id} [${STATE_LABEL[t.state]}] ${t.title}${t.assignee ? ' @' + t.assignee : ''}${t.detail ? ' — ' + clip(t.detail, 80) : ''}${t.note ? ' · ' + clip(t.note, 60) : ''}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_task 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 6：zongmi_review
  try {
    ctx.tools.register({
      name: 'zongmi_review',
      description:
        '总秘顾问审阅。action=brief（默认）返回「审阅任务单」：按单用 subagent（默认 team-reviewer）把审阅交给独立第二模型，再把结论用 action=record 记录' +
        '（verdict=pass|conditional|reject + summary + reviewer）。重大交付前必须走；reject 必须整改复验，不得硬交付。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['brief', 'record'], description: 'brief 拿任务单（默认）| record 记录结论' },
          focus: { type: 'string', description: 'brief 用：审阅重点（可选）' },
          verdict: { type: 'string', enum: ['pass', 'conditional', 'reject'], description: 'record 用' },
          summary: { type: 'string', description: 'record 用：审阅结论摘要' },
          reviewer: { type: 'string', description: 'record 用：审阅者（默认配置的 team-reviewer）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法走审阅')
        const cfg = liveConfig()
        if (args?.action === 'record') {
          const verdict = ['pass', 'conditional', 'reject'].includes(args?.verdict) ? args.verdict : null
          if (!verdict) throw new Error('verdict 必须是 pass | conditional | reject')
          const summary = clip(args?.summary, LIMITS.reviewSummary) || '（未写摘要）'
          const reviewer = clip(args?.reviewer, 60) || cfg.reviewer || DEFAULTS.reviewer
          while (s.reviews.length >= MAX_REVIEWS) s.reviews.shift()
          const rec = { id: 'R' + s.nextReview++, at: nowIso(), verdict, summary, reviewer }
          s.reviews.push(rec)
          s.lastReviewAt = rec.at
          s.lastReviewTurn = s.turns || 0
          pushEvent(s, 'review', `审阅 ${rec.id} ${verdict}`)
          saveState(sid)
          return `【总秘·审阅已记录】${rec.id} · ${verdict}${verdict === 'reject' ? '（必须整改后重新审阅，禁止硬交付）' : verdict === 'conditional' ? '（按意见整改后交付）' : '（可交付）'}\n摘要：${summary}\n下一步：${verdict === 'reject' ? '整改 → zongmi_task(action="update") → 再 zongmi_review record 复验' : 'zongmi_close 结项 → 按用户要求交付'}`
        }
        const reviewer = cfg.reviewer || DEFAULTS.reviewer
        const focus = clip(args?.focus, 200)
        return [
          '【总秘·顾问审阅任务单】',
          `会话已进行 ${s.turns || 0} 轮；交付前用 subagent 完成独立第二模型审阅（只审阅、不动手）。`,
          '',
          '第 1 步：调用 subagent（run_in_background=false）：',
          `  - subagent_type: "${reviewer}"`,
          '  - description: "总秘顾问审阅"',
          '  - prompt: 下面「审阅提示」全文 + 审阅材料',
          '',
          '第 2 步：审阅提示（原样转交）：',
          '--- 审阅提示 ---',
          '你是总秘的顾问（独立第二模型），只审阅、不动手、不改文件、不执行命令。请只回答三件事：',
          '一、已经有什么：现有证据/产物/日志里的事实是什么，有没有被忽略的关键行或缺口。',
          '二、该往哪看：方向是否正确，下一步最该看哪里，方案是否最优、有没有更简单可靠的做法。',
          '三、还差哪一点：对照用户原始要求逐条核对，交付前必须补什么、有哪些风险/回归/兼容问题。',
          '没有发现问题就只回一行：无异议。',
          focus ? `重点聚焦：${focus}` : '',
          '--- 审阅提示结束 ---',
          '',
          '第 3 步：在 subagent 的 prompt 里附上审阅材料：用户原话要求（逐条）、生效决定与验收标准、已做步骤/文件路径/命令输出、还差什么。',
          `拿到结果后调用 zongmi_review(action="record", verdict="pass"|"conditional"|"reject", summary="…", reviewer="${reviewer}")。`,
          '结论 reject：先整改再复验，不得硬交付。',
        ].filter((x) => x !== '').join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_review 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 7：zongmi_predict
  try {
    ctx.tools.register({
      name: 'zongmi_predict',
      description: '总秘预测台账：action=add（text 必填，trigger/countermeasure/type=risk|chance）| hit（id 预测命中）| miss（id 证伪）| list。过程中逐条验证预测，结项时复盘命中率。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'hit', 'miss', 'list'], description: '默认 list' },
          id: { type: 'string', description: '预测编号 P1（hit/miss 必填）' },
          text: { type: 'string', description: '预测内容（add 必填）' },
          trigger: { type: 'string', description: '触发条件/何时验证' },
          countermeasure: { type: 'string', description: '对策' },
          type: { type: 'string', enum: ['risk', 'chance'], description: 'risk 风险（默认）| chance 机会/延伸' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作预测')
        const action = ['add', 'hit', 'miss', 'list'].includes(args?.action) ? args.action : 'list'
        if (action === 'add') {
          const p = addPrediction(s, { text: args?.text, trigger: args?.trigger, countermeasure: args?.countermeasure, type: args?.type, from: 'user' })
          if (!p) return '【总秘·预测】内容为空或已有相同预测，未新增。'
          saveState(sid)
          return `【总秘·预测已登记】${p.id} [${p.type === 'chance' ? '机会' : '风险'}] ${p.text}${p.trigger ? '｜触发：' + p.trigger : ''}${p.countermeasure ? '｜对策：' + p.countermeasure : ''}`
        }
        if (action === 'hit' || action === 'miss') {
          const p = findPred(s, args?.id)
          p.status = action
          pushEvent(s, 'predict', `${p.id} ${action === 'hit' ? '命中' : '证伪'}`)
          saveState(sid)
          const all = s.predictions
          const hit = all.filter((x) => x.status === 'hit').length
          const miss = all.filter((x) => x.status === 'miss').length
          return `【总秘·预测更新】${p.id} → ${action === 'hit' ? '命中' : '证伪'}；当前命中 ${hit} / 证伪 ${miss} / 未闭环 ${all.filter((x) => x.status === 'open').length}。`
        }
        if (!s.predictions.length) return '【总秘·预测】暂无预测。'
        return '【总秘·预测】\n' + s.predictions.slice().reverse().map((p) => `${p.id} [${p.status}/${p.type}] ${p.text}${p.countermeasure ? '｜对策：' + p.countermeasure : ''}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_predict 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 8：zongmi_orchestrate
  function probePackages() {
    if (probe.dynamicPackages) return probe.dynamicPackages
    const extras = []
    try {
      const entries = readdirSync(PACKAGES_DIR, { withFileTypes: true })
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('workspaces-')) continue
        try {
          const pkg = JSON.parse(readFileSync(join(PACKAGES_DIR, ent.name, 'package.json'), 'utf8'))
          if (!pkg?.name || pkg.name === name) continue
          if (PLUGIN_CATALOG.some((x) => x.name === pkg.name) || extras.some((x) => x.name === pkg.name)) continue
          extras.push({
            name: pkg.name,
            title: clip(pkg.dshGo?.title || pkg.title || pkg.name, 30),
            summary: clip(pkg.description || '', 100), triggers: [],
            entry: ['（动态发现，未收录入口：用工具列表 / skills_list 确认）'],
          })
        } catch {}
      }
    } catch (e) { probe.lastError = String(e?.message || e) }
    probe.dynamicPackages = extras
    return extras
  }

  try {
    ctx.tools.register({
      name: 'zongmi_orchestrate',
      description: '总秘·插件协同调度单：按任务关键词匹配已装插件（dsh-pentester / dsh-reverse-suite / ocr-tools / modsearch / modlens / dsh-master / dsh-advisor 等），给出入口、调用顺序与冲突提醒。不传 task 时用当前决定与用户原话。',
      parameters: {
        type: 'object',
        properties: { task: { type: 'string', description: '任务描述/关键词（可选）' } },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        const taskText = clip(args?.task, 300) || [s?.decision?.goal, s?.decision?.intent, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const hits = matchCatalog(taskText)
        const extras = probePackages()
        return formatOrchestration(taskText, hits, extras)
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_orchestrate 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 9：zongmi_memory
  try {
    ctx.tools.register({
      name: 'zongmi_memory',
      description: '总秘 devlog：action=add（text 必填，tags 可选）| list（query/limit 可选）。记录关键决定、踩坑与结论，跨会话共享。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list'], description: '默认 list' },
          text: { type: 'string', description: '记忆内容（add 必填，≤200 字）' },
          tags: { type: 'array', items: { type: 'string' }, description: '标签（最多 5 个）' },
          query: { type: 'string', description: 'list 过滤关键词' },
          limit: { type: 'integer', minimum: 1, maximum: 30 },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法操作 devlog')
        if (args?.action === 'add') {
          const m = addMemory(s, args?.text, args?.tags)
          saveState(sid)
          return `【总秘·devlog 已记】${m.id} ${m.text}${m.tags.length ? '（' + m.tags.join('、') + '）' : ''}`
        }
        const limit = Number.isInteger(args?.limit) ? Math.min(Math.max(args.limit, 1), 30) : 10
        const q = clip(args?.query, 60).toLowerCase()
        let items = s.memory
        if (q) items = items.filter((m) => m.text.toLowerCase().includes(q) || m.tags.some((t) => t.toLowerCase().includes(q)))
        if (!items.length) return '【总秘·devlog】暂无记录。'
        return `【总秘·devlog（本会话 ${s.memory.length} 条）】\n` + items.slice(-limit).map((m) => `${m.id} ${m.text}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_memory 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 10：zongmi_profile
  try {
    ctx.tools.register({
      name: 'zongmi_profile',
      description: '总秘·用户偏好档案（跨会话）：action=add（text：用户的语气/格式/习惯/禁令偏好）| list | remove（id=U1）。写入后会自动注入后续会话的系统提示，总秘决策据此适配用户。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['add', 'list', 'remove'], description: '默认 list' },
          text: { type: 'string', description: '偏好内容（add 必填，≤140 字）' },
          id: { type: 'string', description: '偏好编号 U1（remove 必填）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        await withSession(exec)
        await ready
        const action = ['add', 'list', 'remove'].includes(args?.action) ? args.action : 'list'
        if (action === 'add') {
          const text = clip(args?.text, LIMITS.pref)
          if (!text) throw new Error('text 不能为空')
          if (profile.prefs.some((p) => p.text === text)) return '【总秘·偏好】已有相同条目，未重复添加。'
          while (profile.prefs.length >= MAX_PREFS) profile.prefs.shift()
          const item = { id: 'U' + profile.next++, text, at: nowIso() }
          profile.prefs.push(item)
          saveProfile()
          return `【总秘·偏好已记】${item.id} ${item.text}；跨会话生效（后续系统提示自动引用）。`
        }
        if (action === 'remove') {
          const key = String(args?.id ?? '').trim().toUpperCase()
          const before = profile.prefs.length
          profile.prefs = profile.prefs.filter((p) => p.id.toUpperCase() !== key)
          if (profile.prefs.length === before) throw new Error(`偏好不存在：${args?.id}`)
          saveProfile()
          return `【总秘·偏好已删除】${key}`
        }
        if (!profile.prefs.length) return '【总秘·偏好】暂无用户偏好档案。'
        return '【总秘·用户偏好档案（跨会话）】\n' + profile.prefs.map((p) => `${p.id} ${p.text}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_profile 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 11：zongmi_close
  try {
    ctx.tools.register({
      name: 'zongmi_close',
      description: '总秘结项复盘：汇总任务完成度、审阅结论、预测命中率、活跃否决与遗留项，判断是否可交付。交付给用户前调用。',
      parameters: {
        type: 'object',
        properties: { note: { type: 'string', description: '结项备注（可选）' } },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法结项')
        s.bootstrapped = true
        saveState(sid)
        const openTasks = s.tasks.filter((t) => t.state !== 'done')
        const doneTasks = s.tasks.filter((t) => t.state === 'done')
        const hits = s.predictions.filter((p) => p.status === 'hit').length
        const misses = s.predictions.filter((p) => p.status === 'miss').length
        const openPreds = s.predictions.filter((p) => p.status === 'open')
        const activeVetoes = s.vetoes.filter((v) => v.status === 'active')
        const lastReview = s.reviews[s.reviews.length - 1]
        const gaps = []
        if (openTasks.length) gaps.push(`还有 ${openTasks.length} 个未完成任务：` + openTasks.slice(0, 6).map((t) => `${t.id} ${STATE_LABEL[t.state]} ${t.title}`).join('；'))
        if (lastReview?.verdict === 'reject') gaps.push(`最近审阅 ${lastReview.id} 为 reject，尚未复验：` + clip(lastReview.summary, 80))
        if (!lastReview && s.tasks.length > 0) gaps.push('本会话尚无顾问审阅记录：重大交付前建议 zongmi_review → subagent → record')
        if (openTasks.some((t) => t.state === 'review')) gaps.push('存在待验收任务：先 zongmi_task(action="review", verdict="accept"|"reject")')
        if (activeVetoes.length) gaps.push(`仍有 ${activeVetoes.length} 条活跃否决：` + activeVetoes.map((v) => v.id).join('、'))
        const cs = contractStats(s)
        if (cs.open) gaps.push(`需求契约还有 ${cs.open} 条未对账（${s.contract.filter((c) => c.status === 'open').slice(0, 4).map((c) => `${c.id} ${clip(c.text, 20)}`).join('；')}）：zongmi_contract(action="met", id="…") 或 waive`)
        const bs = betStats(s)
        const dueB = betsDue(s)
        if (dueB.length) gaps.push(`有 ${dueB.length} 条决策回测到期未验（${dueB.map((b) => b.id).join('、')}）：zongmi_bet(action="hit"|"miss", id="…")`)
        const oc = openChallenges(s)
        if (oc.length) gaps.push(`有 ${oc.length} 条反方质询未回应（${oc.slice(0, 4).map((c) => c.id + ' ' + clip(c.text, 18)).join('；')}）：zongmi_challenge(action="rebut"|"concede", id="…", text="理由")`)
        const od = openDebts(s)
        if (od.length) gaps.push(`还有 ${od.length} 条承诺欠账未还（${od.slice(0, 4).map((d) => d.id + ' ' + clip(d.text, 18)).join('；')}）：zongmi_debt(action="done", id="…") 或 drop`)
        const staleN = staleCount(s)
        if (staleN) gaps.push(`改判后有 ${staleN} 项待复核（旧契约\/旧任务）：逐项 zongmi_contract met\/waive 或 zongmi_task update`)
        const out = ['【总秘·结项复盘】']
        out.push(`任务：完成 ${doneTasks.length} / 总 ${s.tasks.length}` + (openTasks.length ? `｜未完成 ${openTasks.length}` : '｜全部完成'))
        out.push(`预测：命中 ${hits} · 证伪 ${misses} · 未闭环 ${openPreds.length}` + (hits + misses > 0 ? `（命中率 ${Math.round((hits / (hits + misses)) * 100)}%）` : '') + (openPreds.length ? '\n  未闭环：' + openPreds.slice(0, 5).map((p) => `${p.id} ${clip(p.text, 40)}`).join('；') : ''))
        out.push(`审阅：${lastReview ? `${lastReview.id} ${lastReview.verdict} · ${clip(lastReview.summary, 100)}` : '无审阅记录'}`)
        if (activeVetoes.length) out.push('活跃否决：' + activeVetoes.map((v) => `${v.id}(${v.kind})`).join('、'))
        if (cs.total) out.push(`需求契约：${cs.met}/${cs.total} 已对账（覆盖率 ${cs.pct}%）` + (cs.open ? `｜未对账 ${cs.open}` : ''))
        if (bs.total) out.push(`决策回测：命中 ${bs.hit} · 证伪 ${bs.miss} · 待验 ${bs.open}` + (bs.rate != null ? `（胜率 ${bs.rate}%）` : '') + (bs.brier != null ? ` · Brier ${bs.brier} · 校准分 ${bs.calib}` : ''))
        const chs2 = challengeStats(s)
        if (chs2.total) out.push(`反方质询：回应 ${chs2.rebut} · 认输 ${chs2.concede} · 未回应 ${chs2.open}` + (chs2.adoptRate != null ? `（采纳率 ${chs2.adoptRate}%）` : ''))
        const dbs2 = debtStats(s)
        if (dbs2.total) out.push(`承诺欠账：未还 ${dbs2.open} · 已还 ${dbs2.done} · 作废 ${dbs2.dropped}` + (dbs2.clearRate != null ? `（还清率 ${dbs2.clearRate}%）` : ''))
        if (args?.note) out.push('结项备注：' + clip(args.note, 200))
        out.push('结论：' + (gaps.length ? '还不能算完成——先补齐：\n- ' + gaps.join('\n- ') : '总秘核对无缺口，可交付（交付前再逐条对照用户原话）'))
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_close 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 12：zongmi_extend
  try {
    ctx.tools.register({
      name: 'zongmi_extend',
      description: '总秘·自主延伸：按任务生成「下一步 / 还能加什么 / 后续坑」三类延伸方向（不依赖行业）。可把 1 条落成任务或预测；交付时向用户提 1-3 条。',
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: '任务描述/关键词（不传用当前决定与用户原话）' },
          adopt: { type: 'string', description: '把某条延伸落成任务（填方向文本，可选）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        const taskText = clip(args?.task, 300) || [s?.decision?.goal, s?.decision?.intent, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        let plan = { ids: [], next: [], add: [], risks: [] }
        try { plan = planExtension(taskText, 6) } catch {}
        const out = ['【总秘·延伸方向】任务：' + clip(taskText || '（通用）', 80)]
        if (plan.next?.length) out.push('下一步：\n  ' + plan.next.map((x) => '· ' + x).join('\n  '))
        if (plan.add?.length) out.push('还能加什么：\n  ' + plan.add.map((x) => '· ' + x).join('\n  '))
        if (plan.risks?.length) out.push('后续可能出的坑：\n  ' + plan.risks.map((x) => '· ' + x).join('\n  '))
        out.push('框架：' + EXTEND_FRAMEWORK.join(' / '))
        if (args?.adopt && s) {
          try {
            const t = addTask(s, { title: clip(args.adopt, LIMITS.title), detail: '由 zongmi_extend 采纳的延伸方向' })
            saveState(sid)
            out.push(`已落成任务 ${t.id}：${t.title}`)
          } catch {}
        }
        out.push('挑 1 条落任务/预测，交付时向用户提 1-3 条最有价值的。')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_extend 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 13：zongmi_export
  try {
    ctx.tools.register({
      name: 'zongmi_export',
      description: '总秘·跨软件导出：返回可粘贴到任意 Agent 软件（Claude Code / Cursor / Codex / Gemini CLI / Cline / 其它）的通用总秘提示词 PORTABLE，含工具名替换说明。',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string', description: '目标软件名（可选，仅用于标注）' } },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}) => {
        const t = clip(args?.target, 40)
        return ['【总秘·PORTABLE 提示词】' + (t ? `目标：${t}` : '通用') + '（整段复制到对方系统提示/规则文件即可）', '', PORTABLE_PROMPT].join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_export 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 15：zongmi_plan
  try {
    ctx.tools.register({
      name: 'zongmi_plan',
      description: '总秘·任务规划：把目标拆成带依赖的阶段（阶段名/目标/产出/验收/依赖），给出关键路径与风险。adopt=true 时把阶段落成任务台账。',
      parameters: {
        type: 'object',
        properties: {
          goal: { type: 'string', description: '目标（不传用当前决定与用户原话）' },
          adopt: { type: 'boolean', description: '是否把阶段落成任务（默认 false）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        const goal = clip(args?.goal, 300) || [s?.decision?.goal, s?.decision?.intent, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const steps = planWork(goal, 7)
        const out = ['【总秘·任务规划】' + clip(goal || '（通用目标）', 100)]
        for (const st of steps) out.push(`${st.id} ${st.step} → 产出：${st.out}｜验收：${st.check}｜依赖：${st.dependsOn.join(',') || '无'}`)
        out.push('关键路径：' + steps.map((x) => x.id).join(' → '))
        try {
          const risks = planExtension(goal, 6).risks.slice(0, 4)
          if (risks.length) out.push('主要风险：\n  ' + risks.map((x) => '· ' + x).join('\n  '))
        } catch {}
        if (args?.adopt && s) {
          const adopted = []
          for (const st of steps.slice(0, 10)) {
            try { adopted.push(addTask(s, { title: st.step, detail: `产出：${st.out}｜验收：${st.check}` })) } catch {}
          }
          if (adopted.length) { saveState(sid); out.push('已落成任务：' + adopted.map((t) => `${t.id} ${t.title}`).join('；')) }
        }
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_plan 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 16：zongmi_reflect
  try {
    ctx.tools.register({
      name: 'zongmi_reflect',
      description: '总秘·自我复盘：汇总任务完成度、预测命中率、审阅/改判/否决，提炼教训写进 devlog，下次开工自动参考。action=run|list。',
      parameters: {
        type: 'object',
        properties: { action: { type: 'string', enum: ['run', 'list'], description: 'run 复盘（默认）| list 看历史教训' } },
        additionalProperties: false,
      },
      timeoutMs: 20000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID，无法复盘')
        if (args?.action === 'list') {
          const items = s.memory.filter((m) => (m.tags || []).includes('reflect'))
          if (!items.length) return '【总秘·复盘】暂无教训记录。'
          return '【总秘·复盘教训】\n' + items.slice(-10).map((m) => `${m.id} ${m.text}`).join('\n')
        }
        let r = { summary: '', lessons: [] }
        try { r = buildReflection(s) } catch {}
        const added = []
        for (const lesson of r.lessons.slice(0, 3)) {
          try {
            const key = lesson.slice(0, 20)
            if (!s.memory.some((m) => m.text.slice(0, 20) === key)) added.push(addMemory(s, lesson, ['reflect']))
          } catch {}
        }
        saveState(sid)
        const out = ['【总秘·自我复盘】', '现状：' + r.summary, '教训：\n  ' + r.lessons.map((x) => '· ' + x).join('\n  ')]
        if (added.length) out.push('已写入 devlog：' + added.map((m) => m.id).join('、') + '（下次开工自动带出）')
        out.push('改进：把教训转成下次开工的约束或预测；需要用户偏好就 zongmi_profile(action="add")。')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_reflect 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 17：zongmi_handoff
  try {
    ctx.tools.register({
      name: 'zongmi_handoff',
      description: '总秘·交接单：生成给另一个模型/人接手的上下文摘要（目标、决定、约束、未完成任务、未闭环预测、最近审阅、下一步）。',
      parameters: {
        type: 'object',
        properties: { next: { type: 'string', description: '下一步建议（可选）' } },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        let text = ''
        try { text = buildHandoff(s || {}, { next: clip(args?.next, 200) }) } catch (e) { text = '交接单生成失败：' + (e?.message || e) }
        return '【总秘·交接单】\n' + text
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_handoff 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 18：zongmi_adapter
  try {
    ctx.tools.register({
      name: 'zongmi_adapter',
      description: '总秘·跨软件适配文件：为任意 Agent 软件生成可直接落盘的接入文件（claude-code / cursor / codex / gemini / cline / windsurf / 通用）。',
      parameters: {
        type: 'object',
        properties: { target: { type: 'string', description: '目标软件：claude-code|cursor|codex|gemini|cline|windsurf|任意名称' } },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}) => {
        let a = { target: '通用', file: '任意系统提示', content: '' }
        try { a = adapterContent(args?.target) } catch {}
        return [`【总秘·适配文件】目标：${a.target}`, `落点：${a.file}`, '', a.content].join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_adapter 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 19：zongmi_briefing
  try {
    ctx.tools.register({
      name: 'zongmi_briefing',
      description: '总秘·战报：一屏给出当前会话的健康度、进度、决定、风险 Top3、下一步 Top3 与最近动态。用于「总秘现在在干什么」。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 20000,
      execute: async (_args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) return '【总秘·战报】当前没有会话 ID。'
        let h = { score: 100, level: 'good', label: '健康', reasons: [] }
        try { h = healthOf(s) } catch {}
        const pg = progressOf(s)
        const active = s.vetoes.filter((v) => v.status === 'active')
        const openP = s.predictions.filter((p) => p.status === 'open')
        const hit = s.predictions.filter((p) => p.status === 'hit').length
        const miss = s.predictions.filter((p) => p.status === 'miss').length
        const lr = s.reviews[s.reviews.length - 1]
        const out = ['【总秘·战报】' + (sid ? `会话 ${String(sid).slice(0, 8)}…` : '')]
        out.push(`一句话：${s.decision?.status === 'active' ? clip(s.decision.text, 70) : '尚未拍板，等开工'}｜${s.bootstrapped ? '已开工' : '待开工'}｜第 ${s.turns} 轮`)
        out.push(`健康度：${h.score}/100（${h.label}）` + (h.reasons.length ? '｜' + h.reasons.join('；') : '｜无扣分项'))
        out.push(`进度：任务 ${pg.done}/${pg.total}（${pg.pct}%）｜预测 命中${hit} 证伪${miss} 未闭环${openP.length}｜审阅 ${lr ? lr.verdict : '无'}｜否决 ${active.length}`)
        const openTasks = s.tasks.filter((t) => t.state !== 'done')
        if (openTasks.length) out.push('下一步：\n  ' + openTasks.slice(-3).map((t) => `· ${t.id} ${STATE_LABEL[t.state]} ${clip(t.title, 40)}`).join('\n  '))
        else if (s.decision?.status === 'active') out.push('下一步：任务已清空 → zongmi_review 审阅 → zongmi_close 结项')
        const risks = openP.slice(-3).map((p) => `· ${p.id} ${clip(p.text, 44)}`)
        if (risks.length) out.push('风险（未闭环预测）：\n  ' + risks.join('\n  '))
        if (h.reasons.length) out.push('警戒：' + h.reasons.join('；'))
        const watches = openWatches(s)
        if (watches.length) out.push('盯梢：' + watches.map((w) => `${w.id} ${clip(w.text, 30)}`).join('；'))
        const evs = (s.events || []).slice(-5)
        if (evs.length) out.push('最近动态：\n  ' + evs.slice().reverse().map((e) => `· ${fmtTime(e.at)} ${clip(e.text, 50)}`).join('\n  '))
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_briefing 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 20：zongmi_rewind
  try {
    ctx.tools.register({
      name: 'zongmi_rewind',
      description: '总秘·决定回滚：action=list 看历史决定；action=back 回到上一版决定；action=<编号> 回到指定历史决定。',
      parameters: {
        type: 'object',
        properties: { action: { type: 'string', description: 'list（默认）| back | 编号' } },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const list = Array.isArray(s.decisions) ? s.decisions : []
        const act = String(args?.action || 'list').toLowerCase()
        if (act === 'list' || !list.length) {
          if (!list.length) return '【总秘·决定历史】暂无历史（只有当前决定：' + (s.decision?.text || '无') + '）'
          return '【总秘·决定历史】\n' + list.map((d, i) => `${i + 1}. ${fmtTime(d.at)} ${clip(d.text, 60)}${d.by ? '（' + d.by + '）' : ''}`).join('\n')
        }
        let idx = list.length - 1
        if (act === 'back') idx = list.length - 1
        else if (/^\d+$/.test(act)) idx = Math.min(Math.max(parseInt(act, 10), 1), list.length) - 1
        else return '用法：zongmi_rewind(action="list"|"back"|<编号>)'
        const target = list[idx]
        if (!target) return '【总秘·决定历史】没有可回滚的历史决定。'
        const cur = s.decision
        if (cur?.text) {
          list.push({ at: cur.at || nowIso(), text: cur.text, goal: cur.goal || '', intent: cur.intent || '', forbidden: [...(cur.forbidden || [])], by: 'rewind' })
          if (list.length > 12) list.splice(0, list.length - 12)
        }
        s.decisions = list
        s.decision = {
          at: nowIso(), text: target.text, goal: target.goal || '', intent: target.intent || '',
          acceptance: cur?.acceptance || '', forbidden: [...(target.forbidden || [])], status: 'active', source: 'zongmi_rewind',
        }
        s.amends = (s.amends || 0) + 1
        pushEvent(s, 'rewind', `回滚决定：${clip(target.text, 60)}`)
        saveState(sid)
        return `【总秘·决定已回滚】\n回到：${target.text}\n原决定已存入历史（可再回滚）。改判次数：${s.amends}`
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_rewind 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 21：zongmi_questions
  try {
    ctx.tools.register({
      name: 'zongmi_questions',
      description: '总秘·关键问题清单：列出这件事还没说透、值得问用户的 3-5 个问题，并给每题的默认做法（默认不打扰，按默认执行）。',
      parameters: {
        type: 'object',
        properties: { goal: { type: 'string', description: '目标（不传用当前决定与用户原话）' } },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        const goal = clip(args?.goal, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const g = String(goal || '').toLowerCase()
        const qs = []
        const add = (q, d) => { if (!qs.some((x) => x.q === q)) qs.push({ q, d }) }
        add('验收标准是什么？做到什么程度算完成？', '默认：可打开/可运行/可交付，对照原话逐条过')
        add('有什么不能碰的（禁止项/边界）？', '默认：不碰不可逆、不碰生产、不改无关文件')
        if (/代码|脚本|程序|插件|开发|api|仓库/.test(g)) add('用什么语言/运行环境/要不要测试？', '默认：用现有技术栈，跑语法检查+冒烟')
        if (/文档|报告|方案|文章|ppt|总结/.test(g)) add('给谁看、多长、什么格式？', '默认：结论先行、结构清晰、按原格式交付')
        if (/设计|海报|logo|ui|图片/.test(g)) add('尺寸/用途/风格偏好？', '默认：按常见场景尺寸，给 2-3 版风格')
        if (/运营|活动|投放|文案|内容/.test(g)) add('目标指标与平台是什么？', '默认：可量化指标 + 对应平台惯例')
        if (/上线|发布|生产|部署/.test(g)) add('什么时候上线、谁批准、回滚方案？', '默认：先预发验证，准备好回滚再上')
        add('什么时候要/截止时间？', '默认：尽快做完，不拖到最后一刻')
        const out = ['【总秘·关键问题】目标：' + clip(goal || '（通用）', 80)]
        qs.slice(0, 5).forEach((x, i) => out.push(`${i + 1}. ${x.q}\n   默认：${x.d}`))
        out.push('用法：总秘不主动打断用户；按默认值执行，只有在用户明确要求或答案会改变方案时才问。')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_questions 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 22：zongmi_watch
  try {
    ctx.tools.register({
      name: 'zongmi_watch',
      description: '总秘·盯梢：登记要持续盯的事项（如「别忘回滚备份」「等对方回复」），每轮提醒直到 action=done。action=add|list|done|clear。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'add（默认）| list | done | clear' },
          text: { type: 'string', description: '要盯的事项（add 必填）' },
          id: { type: 'string', description: '编号 W1（done 必填）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const act = String(args?.action || 'add').toLowerCase()
        if (act === 'list') {
          const all = s.watches || []
          if (!all.length) return '【总秘·盯梢】暂无盯梢项。'
          return '【总秘·盯梢】\n' + all.map((w) => `${w.id} [${w.status === 'done' ? '已办' : '盯着'}] ${w.text}`).join('\n')
        }
        if (act === 'done') {
          const key = String(args?.id || '').trim().toUpperCase()
          const w = (s.watches || []).find((x) => x.id.toUpperCase() === key)
          if (!w) throw new Error('盯梢不存在：' + args?.id)
          w.status = 'done'
          pushEvent(s, 'watch', `盯梢完成 ${w.id}`)
          saveState(sid)
          return `【总秘·盯梢已办】${w.id} ${w.text}`
        }
        if (act === 'clear') {
          s.watches = (s.watches || []).map((w) => ({ ...w, status: 'done' }))
          saveState(sid)
          return '【总秘·盯梢】全部已办。'
        }
        const w = addWatch(s, args?.text)
        saveState(sid)
        return `【总秘·盯梢已记】${w.id} ${w.text}（每轮提醒，办完用 zongmi_watch(action="done", id="${w.id}")）`
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_watch 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 23：zongmi_contract
  try {
    ctx.tools.register({
      name: 'zongmi_contract',
      description: '总秘·需求契约（创新）：把用户原话落成逐条可验收条目并自动对账。action=set(texts[])|add(text)|met(id,note?)|waive(id,note?)|list|audit。覆盖率进入结项检查与面板。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'set（默认，传 texts 重建）| add | met | waive | list | audit' },
          texts: { type: 'array', items: { type: 'string' }, description: 'set 用的条目数组' },
          text: { type: 'string', description: 'add 用：新增条目文本' },
          id: { type: 'string', description: 'met/waive 用：条目编号 C1' },
          note: { type: 'string', description: '备注（可选）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const act = String(args?.action || 'set').toLowerCase()
        if (act === 'set') {
          const list = Array.isArray(args?.texts) && args.texts.length ? args.texts : splitRequirements(args?.text || s.decision?.goal || s.lastUserText || '', 8)
          const made = setContract(s, list)
          if (!made.length) return '【总秘·需求契约】没有可落账的条目。请传 texts 或 text。'
          pushEvent(s, 'contract', `契约重建：${made.length} 条`)
          saveState(sid)
          return `【总秘·需求契约已建立】${made.length} 条：\n` + made.map((c) => `${c.id} [未对账] ${c.text}`).join('\n') + '\n—— 逐条完成后 zongmi_contract(action="met", id="C1")，放弃的用 waive。'
        }
        if (act === 'add') {
          const c = addContractItem(s, args?.text)
          if (!c) throw new Error('text 不能为空，或已存在相同条目')
          saveState(sid)
          return `【总秘·需求契约】新增 ${c.id} [未对账] ${c.text}`
        }
        if (act === 'met' || act === 'waive') {
          const c = findContract(s, args?.id)
          c.status = act === 'met' ? 'met' : 'waived'
          if (c.stale) c.stale = false
          if (args?.note) c.note = clip(args.note, 80)
          const cs = contractStats(s)
          pushEvent(s, 'contract', `${c.id} ${act === 'met' ? '已对账' : '已放弃'}`)
          saveState(sid)
          return `【总秘·契约${act === 'met' ? '已对账' : '已放弃'}】${c.id} ${c.text}${args?.note ? ' · ' + clip(args.note, 60) : ''}｜覆盖率 ${cs.met}/${cs.total - cs.waived}（${cs.pct}%）｜未对账 ${cs.open}`
        }
        if (act === 'audit' || act === 'list') {
          const all = s.contract || []
          const cs = contractStats(s)
          if (!all.length) return '【总秘·需求契约】暂无契约条目（zongmi_contract(action="set") 建立，或 brief 时自动从 goal 拆分）。'
          const lines = all.map((c) => `${c.id} [${c.status === 'met' ? '已对账' : c.status === 'waived' ? '已放弃' : '未对账'}] ${c.text}${c.note ? ' · ' + c.note : ''}`)
          return `【总秘·需求契约】${cs.total} 条 · 已对账 ${cs.met} · 未对账 ${cs.open} · 放弃 ${cs.waived} · 覆盖率 ${cs.pct}%\n` + lines.join('\n')
        }
        throw new Error('action 只能是 set|add|met|waive|list|audit')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_contract 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 24：zongmi_lesson
  try {
    ctx.tools.register({
      name: 'zongmi_lesson',
      description: '总秘·跨会话经验库（创新）：经验/教训全局共享，按关键词自动匹配并注入开工单与系统提示。action=add(text,kw[])|list(query?)|remove(id)|recall(task?)。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'add（默认）| list | remove | recall' },
          text: { type: 'string', description: '经验内容（add 必填）' },
          kw: { type: 'array', items: { type: 'string' }, description: '触发关键词（add 用）' },
          query: { type: 'string', description: 'list 过滤或 recall 的任务描述' },
          id: { type: 'string', description: 'remove 用：L1' },
          task: { type: 'string', description: 'recall 用：任务文本' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        await ready
        const act = String(args?.action || (args?.text ? 'add' : 'list')).toLowerCase()
        if (act === 'add') {
          const item = addLesson(args?.text, args?.kw)
          return `【总秘·经验已入库】${item.id} ${item.text}${item.kw?.length ? '｜触发词：' + item.kw.join('、') : ''}（跨会话共享，命中 ${item.hits} 次）`
        }
        if (act === 'remove') {
          const key = String(args?.id || '').trim().toUpperCase()
          const before = lessons.items.length
          lessons.items = lessons.items.filter((x) => x.id.toUpperCase() !== key)
          if (lessons.items.length === before) throw new Error('经验不存在：' + args?.id)
          saveLessons()
          return `【总秘·经验已删除】${key}`
        }
        if (act === 'recall') {
          const q = clip(args?.task || args?.query, 300) || [s.decision?.goal, s.decision?.text, s.lastUserText].filter(Boolean).join(' ')
          const hits = recallLessons(q, 5)
          if (!hits.length) return '【总秘·经验召回】没有匹配到相关经验。'
          return '【总秘·经验召回】任务：' + clip(q, 60) + '\n' + hits.map((l) => `· ${l.id} ${l.text}`).join('\n')
        }
        const q = clip(args?.query, 80).toLowerCase()
        const list = q ? lessons.items.filter((x) => x.text.toLowerCase().includes(q) || (x.kw || []).some((k) => String(k).toLowerCase().includes(q))) : lessons.items
        if (!list.length) return '【总秘·经验库】暂无经验（zongmi_lesson(action="add", text="…", kw=["关键词"]) 添加）。'
        return `【总秘·经验库】共 ${lessons.items.length} 条：\n` + list.slice(-20).map((l) => `${l.id} ${l.text}${l.kw?.length ? '｜' + l.kw.join('/') : ''}（命中 ${l.hits}）`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_lesson 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25：zongmi_bet
  try {
    ctx.tools.register({
      name: 'zongmi_bet',
      description: '总秘·决策回测（创新）：拍板时下注「若是好决定，会出现什么可观察信号」；到期验证 hit/miss，累计决策胜率。action=add(claim,signal?,due?)|hit(id)|miss(id)|list|score。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'add（默认）| hit | miss | list | score' },
          claim: { type: 'string', description: 'add 用：被回测的决定/判断' },
          signal: { type: 'string', description: 'add 用：可观察的验证信号' },
          due: { type: 'number', description: 'add 用：到期轮次（相对当前轮 +N，默认 +6）' },
          id: { type: 'string', description: 'hit/miss 用：B1' },
          note: { type: 'string', description: '验证备注（可选）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const act = String(args?.action || (args?.claim ? 'add' : 'list')).toLowerCase()
        if (act === 'add') {
          const dueTurn = Number.isFinite(Number(args?.due)) && Number(args.due) > 0 ? (s.turns || 0) + Math.floor(Number(args.due)) : (s.turns || 0) + 6
          const b = addBet(s, { claim: args?.claim, signal: args?.signal, dueTurn })
          if (!b) throw new Error('claim 不能为空')
          saveState(sid)
          return `【总秘·回测已下注】${b.id} 假设：${b.claim}${b.signal ? '｜验证信号：' + b.signal : ''}｜概率 ${b.p}｜到期：第 ${b.dueTurn} 轮（当前 ${s.turns || 0}）`
        }
        if (act === 'hit' || act === 'miss') {
          const b = findBet(s, args?.id)
          if (b.status !== 'open') throw new Error(`回测 ${b.id} 已结算（${b.status}）`)
          b.status = act
          b.resolvedAt = nowIso()
          if (args?.note) b.claim = clip(b.claim + '（' + clip(args.note, 40) + '）', 120)
          const bs = betStats(s)
          pushEvent(s, 'bet', `${b.id} ${act === 'hit' ? '命中' : '证伪'}`)
          saveState(sid)
          return `【总秘·回测结算】${b.id} → ${act === 'hit' ? '命中' : '证伪'}｜当前 命中 ${bs.hit} 证伪 ${bs.miss} 待验 ${bs.open}｜决策胜率 ${bs.rate != null ? bs.rate + '%' : '—'}`
        }
        if (act === 'score') {
          const bs = betStats(s)
          if (!bs.total) return '【总秘·决策胜率】暂无回测记录（zongmi_bet(action="add", claim="…") 开始下注）。'
          const dueB = betsDue(s)
          return `【总秘·决策胜率】${bs.rate != null ? bs.rate + '%' : '—'}（命中 ${bs.hit} · 证伪 ${bs.miss} · 待验 ${bs.open}）` + (bs.brier != null ? `｜Brier ${bs.brier} · 校准分 ${bs.calib}` : '') + (dueB.length ? `｜到期待验：${dueB.map((b) => b.id + ' ' + clip(b.claim, 24)).join('；')}` : '')
        }
        const all = s.bets || []
        if (!all.length) return '【总秘·回测】暂无记录。'
        return '【总秘·回测】\n' + all.map((b) => `${b.id} [${b.status}] ${clip(b.claim, 50)}${b.signal ? '｜信号：' + clip(b.signal, 40) : ''}｜到期第 ${b.dueTurn} 轮`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_bet 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25b：zongmi_challenge（反方质询庭）
  try {
    ctx.tools.register({
      name: 'zongmi_challenge',
      description: '总秘·反方质询庭（创新）：总秘唱反调。拍板时自动列出最强反对意见 A1/A2…（范围/验收/退路/依赖/影响面/更简/反做）；逐条回应才放行：action=rebut(id,text) 给理由反驳 | concede(id,text) 认输 | add(text,angle?) 手动加 | open（默认）| list | stats | auto。未回应卡结项并计健康分。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'open（默认）| list | add | rebut | concede | stats | auto' },
          id: { type: 'string', description: 'rebut/concede 用：A1' },
          text: { type: 'string', description: 'add 用：反对意见；rebut/concede 用：理由（必填）' },
          angle: { type: 'string', description: 'add 用：角度（范围/验收/退路…）' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const act = String(args?.action || 'open').toLowerCase()
        if (act === 'add') {
          const c = addChallenge(s, args?.text, args?.angle)
          if (!c) throw new Error('text 不能为空（或已有相同未回应质询）')
          saveState(sid)
          return `【总秘·反方质询】${c.id} [${c.angle}] ${c.text}（用 zongmi_challenge(action="rebut"|"concede", id="${c.id}", text="…") 回应）`
        }
        if (act === 'rebut' || act === 'concede') {
          const c = findChallenge(s, args?.id)
          const note = clip(args?.text, LIMITS.challengeNote)
          if (!note) throw new Error(`${act} 必须写理由 text`)
          if (c.status !== 'open') throw new Error(`质询 ${c.id} 已结案（${c.status}）`)
          c.status = act
          c.note = note
          c.resolvedAt = nowIso()
          const st = challengeStats(s)
          pushEvent(s, 'challenge', `${c.id} ${act === 'rebut' ? '反驳' : '认输'}`)
          saveState(sid)
          const tail = act === 'concede' ? '（认输了：按 zongmi_decide 调整决定或降范围，别硬撑）' : ''
          return `【总秘·反方质询 ${c.id}→${act === 'rebut' ? '反驳成立' : '认输'}】${c.text}｜理由：${note}｜未回应 ${st.open} · 采纳率 ${st.adoptRate != null ? st.adoptRate + '%' : '—'}${tail}`
        }
        if (act === 'auto') {
          const made = autoChallenge(s, [s.decision?.goal, s.decision?.text, s.decision?.intent, s.lastUserText].filter(Boolean).join(' '), 3)
          saveState(sid)
          if (!made.length) return '【总秘·反方质询】没有新的反对意见（或当前决定已有同类未回应质询）。'
          return '【总秘·反方质询·自动】\n' + made.map((c) => `${c.id} [${c.angle}] ${c.text}`).join('\n')
        }
        if (act === 'stats') {
          const st = challengeStats(s)
          return `【总秘·反方质询统计】共 ${st.total} · 未回应 ${st.open} · 反驳 ${st.rebut} · 认输 ${st.concede}` + (st.adoptRate != null ? `（反方采纳率 ${st.adoptRate}%）` : '')
        }
        const list = act === 'list' ? (s.challenges || []) : openChallenges(s)
        if (!list.length) return act === 'list' ? '【总秘·反方质询】暂无记录。' : '【总秘·反方质询】没有待回应的质询。'
        return '【总秘·反方质询】\n' + list.map((c) => `${c.id} [${c.status === 'open' ? '待回应' : c.status === 'rebut' ? '已反驳' : '已认输'}|${c.angle}] ${c.text}${c.note ? '｜理由：' + c.note : ''}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_challenge 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25c：zongmi_debt（承诺欠账台账）
  try {
    ctx.tools.register({
      name: 'zongmi_debt',
      description: '总秘·承诺欠账台账（创新）：用户说的「回头再弄/先不做/记得提醒/下次…」自动记成欠账 D1/D2…，每轮催还；action=list（默认）| add(text) | done(id) 还清 | drop(id) 作废。未还清卡结项，面板记还清率。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'list（默认）| add | done | drop' },
          text: { type: 'string', description: 'add 用：承诺内容' },
          id: { type: 'string', description: 'done/drop 用：D1' },
        },
        additionalProperties: false,
      },
      timeoutMs: 15000,
      execute: async (args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        if (!s) throw new Error('当前没有会话 ID')
        const act = String(args?.action || 'list').toLowerCase()
        if (act === 'add') {
          const d = addDebt(s, args?.text, 'user')
          if (!d) throw new Error('text 不能为空（或已有相同未还欠账）')
          saveState(sid)
          return `【总秘·承诺欠账】${d.id} ${d.text}（办完 zongmi_debt(action="done", id="${d.id}")）`
        }
        if (act === 'done' || act === 'drop') {
          const d = findDebt(s, args?.id)
          if (d.status !== 'open') throw new Error(`欠账 ${d.id} 已结（${d.status}）`)
          d.status = act === 'done' ? 'done' : 'dropped'
          d.doneAt = nowIso()
          const st = debtStats(s)
          saveState(sid)
          return `【总秘·承诺欠账 ${d.id}→${act === 'done' ? '已还清' : '已作废'}】${d.text}｜未还 ${st.open} · 还清率 ${st.clearRate != null ? st.clearRate + '%' : '—'}`
        }
        const all = s.debts || []
        if (!all.length) return '【总秘·承诺欠账】暂无欠账。'
        return '【总秘·承诺欠账】\n' + all.map((d) => `${d.id} [${d.status === 'open' ? '未还' : d.status === 'done' ? '已还' : '作废'}] ${d.text}`).join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_debt 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25d：zongmi_understand（读懂用户）
  try {
    ctx.tools.register({
      name: 'zongmi_understand',
      description: '总秘·读懂用户（创新）：判断用户这句话是否模糊，给出「我这样理解你的话」复述 + 没说清的点 + 2-3 个可能意思让用户一句话挑。text 不传则用用户最近原话。回复前不确定用户意思时调用。',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: '用户原话（不传用最近一条用户消息）' } },
        additionalProperties: false,
      },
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
        const out = ['【总秘·读懂用户】用户原话：' + clip(raw, 80)]
        out.push('我这样理解：' + r.guess)
        out.push(r.vague ? `⚠ 表达比较宽：${r.missing || '范围可大可小'}` : '意思还算清楚，可以直接干')
        if (r.vague) out.push('可能的几种意思（让用户一句话挑）：' + r.choices.map((c, i) => `${i + 1}. ${c}`).join('  ') + '｜回复开头先复述「你要的是…，对吗？」再动手')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_understand 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25e：zongmi_premortem（事前验尸）
  try {
    ctx.tools.register({
      name: 'zongmi_premortem',
      description: '总秘·事前验尸（预判力）：动手前先假设「这事最后黄了」，倒推最可能的失败原因、早期信号与对策；adopt=true 把前几条落成预测（到点验证）。plan 不传用当前决定。',
      parameters: {
        type: 'object',
        properties: {
          plan: { type: 'string', description: '要做的事（不传用当前决定／目标）' },
          adopt: { type: 'boolean', description: '是否把失败原因落成预测（默认 false）' },
          count: { type: 'number', description: '条数（默认 5，最多 8）' },
        },
        additionalProperties: false,
      },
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
        out.push('用法：开工前先验尸；至少挑 1 条信号登记成预测，到点看有没有出现。')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_premortem 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25f：zongmi_tradeoff（权衡台）
  try {
    ctx.tools.register({
      name: 'zongmi_tradeoff',
      description: '总秘·权衡台（判断力）：把几个方案按标准打分（默认：见效快／成本低／风险小／可回退／长期值，可自定义 criteria 与 weights），给出推荐与「什么情况下该改选」。options 必填。',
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
      timeoutMs: 15000,
      execute: async (args = {}) => {
        const r = scoreTradeoff(args?.options, args?.criteria, args?.weights)
        if (!r.best) return '【总秘·权衡台】没有可打分的方案（请传 options）。'
        const out = ['【总秘·权衡台】标准：' + r.crit.map((c, i) => `${c}×${r.weights[i]}`).join(' · ')]
        r.scored.forEach((o, i) => out.push(`${i + 1}. ${clip(o.text, 40)} → ${o.total} 分（${o.scores.map((v, k) => `${r.crit[k]} ${v}`).join(' / ')}）`))
        out.push(`推荐：${r.best.text}（${r.best.total} 分）`)
        if (r.flip) out.push('改选条件：' + r.flip)
        out.push('用法：把推荐直接放进拍板，取舍写进决定；别把一堆选项原样丢回给用户。')
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_tradeoff 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25g：zongmi_reframe（升维）
  try {
    ctx.tools.register({
      name: 'zongmi_reframe',
      description: '总秘·升维（延伸力）：把用户这句话往上问一层——真正要达成的目标、杠杆点、十倍版、先停掉什么、一句话结论。用户盯着「怎么做」时用它先校正「为什么做」。',
      parameters: {
        type: 'object',
        properties: { goal: { type: 'string', description: '目标／用户原话（不传用当前决定）' } },
        additionalProperties: false,
      },
      timeoutMs: 12000,
      execute: async (args = {}, exec) => {
        const { s } = await withSession(exec)
        const goal = clip(args?.goal, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
        const r = reframeGoal(goal)
        return ['【总秘·升维】' + clip(goal || '（通用）', 70), '一句话：' + r.oneLine, '往上一层（真正要的）：' + r.real, '杠杆点：' + r.lever, '十倍版：' + r.tenX, '先停掉：' + r.stop, '用法：升维是想远一步，不是否定用户；说完把落点收回到下一步动作。'].join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_reframe 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 25h：zongmi_capability（能力自评）
  try {
    ctx.tools.register({
      name: 'zongmi_capability',
      description: '总秘·能力自评：给六项能力打分——判断力／拍板力／否决力／预判力／延伸力／调度力，附证据和一句练法。看的是本事，不是台账多少。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 12000,
      execute: async (_args = {}, exec) => {
        const { s } = await withSession(exec)
        const caps = capabilityOf(s)
        const out = ['【总秘·能力自评】' + (s?.decision?.text ? '当前：' + clip(s.decision.text, 50) : '（尚未拍板，按通用基线算）')]
        for (const c of caps) out.push(`${c.name} ${c.score} 分（${c.grade}）— ${c.why}｜练法：${c.tip}`)
        const avg = Math.round(caps.reduce((a, c) => a + c.score, 0) / caps.length)
        out.push(`综合 ${avg} 分。台账只是脚印，别为了填表而填表；哪项低就先练哪项。`)
        return out.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_capability 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 工具 26：zongmi_doctor
  try {
    ctx.tools.register({
      name: 'zongmi_doctor',
      description: '总秘自检：检查 guard/pre-step/beforeSend/面板/胶囊/技能/存储/动态插件目录与配置，返回诊断文本。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      timeoutMs: 20000,
      execute: async (_args = {}, exec) => {
        const { sid, s } = await withSession(exec)
        await ready
        const cfg = liveConfig()
        const extra = probePackages()
        const lines = [
          '【总秘·自检】',
          `guard：${probe.guardInstalled ? '已安装' : '未安装'}（调用 ${probe.guardCalls} · 拒绝 ${probe.guardDenied}）`,
          `pre-step：${probe.preStepRegistered ? '已注册' : '未注册'}（触发 ${probe.preStepCalls} · 注入 ${probe.preStepInjected}）`,
          `session/event：${probe.sessionEventRegistered ? '已注册' : '未注册'}（收到 ${probe.sessionEvents}）`,
          `before-send：${probe.beforeSendRegistered ? '已注册' : '未注册'}（触发 ${probe.beforeSendFired}）`,
          `tools/result：${probe.resultHook ? '已挂钩' : '未挂钩'}`,
          `工具 ${probe.tools} 个 · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'} · 技能 ${probe.skill ? '✓' : '✗'}`,
          `存储：${storage ? '可用' : '不可用'} · 缓存会话 ${cache.size} · 主会话 ${mainSessions.size} · 动态目录 ${extra.length} 个额外包`,
          `配置：审阅每 ${cfg.reviewEverySteps} 轮 · 审阅者 ${cfg.reviewer} · 自动延伸${cfg.autoExtend ? '开' : '关'} · 红线${cfg.redline ? '开' : '关'}`,
        ]
        if (s) lines.push(`本会话：开工${s.bootstrapped ? '是' : '否'} · 任务 ${s.tasks.length} · 否决 ${s.vetoes.filter((v) => v.status === 'active').length} · 预测未闭环 ${s.predictions.filter((p) => p.status === 'open').length} · 契约 ${(s.contract || []).length} · 回测 ${(s.bets || []).length} · 质询未回应 ${openChallenges(s).length} · 欠账未还 ${openDebts(s).length} · 审阅 ${s.reviews.length} · 存储≈${stateBytes(s)} 字节`)
        try { lines.push(`全局：经验库 ${lessons.items.length} 条 · 偏好 ${profile.prefs.length} 条`) } catch {}
        if (probe.lastError) lines.push('最近错误：' + clip(probe.lastError, 200))
        lines.push('总秘不可关闭：要停用只能在 Maple Code 设置→插件里禁用/卸载 dsh-zongmi 插件本体。')
        return lines.join('\n')
      },
    })
    probe.tools++
  } catch (e) { log(`注册 zongmi_doctor 失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- /zongmi 命令（用户最高决策通道；没有 off）
  const HELP_TEXT = [
    '总秘 /zongmi 命令：',
    'status                         状态总览',
    'brief [目标]                    记下目标（下条消息助手必须先 zongmi_brief 开工）',
    'decide <文本>                   用户拍板：覆盖当前生效决定',
    'veto <关键词>|<原因>            添加用户硬否决（参数含关键词即被 guard 拦截；hard）',
    'release <Vn|redline:id>         解除否决 / 单次放行内置红线（本会话）',
    'predict <文本>                  添加预测',
    'orchestrate [任务]              插件协同调度单',
    'review                          审阅状态',
    'memory <文本>                   记 devlog',
    'profile [add <文本>|list|remove <id>]  用户偏好档案（跨会话）',
    'close                           结项复盘',
    'export                          导出可粘贴到任意 Agent 软件的通用总秘提示词',
    'briefing                        战报（健康度/进度/警戒）',
    'contract set <原话>|list|met <C1>|waive <C1>  需求契约逐条对账',
    'lesson add <文本>|list          跨会话经验库',
    'bet add <决定> [@0.8]|hit <B1>|miss <B1>|list  决策回测（可带概率）与校准分',
    'challenge [list|add <文本>|rebut <A1> <理由>|concede <A1> <理由>|stats]  反方质询庭',
    'debt [list|add <文本>|done <D1>|drop <D1>]   承诺欠账台账',
    'rewind [back|<编号>|list]       回滚上一版决定',
    'watch add <文本>|list|done <W1>|clear  盯梢事项（每轮提醒直到办完）',
    'doctor                          自检',
    'help                            本帮助',
    '（没有 off：总秘不可关闭，只能在设置→插件里禁用 dsh-zongmi 插件本体。）',
  ].join('\n')

  try {
    ctx.effect(() => ctx.commands.register({
      name: 'zongmi',
      description: '总秘：status | briefing | brief | decide <文本> | veto <关键词>|<原因> | release <Vn|redline:id> | predict <文本> | orchestrate [任务] | review | memory <文本> | profile | close | rewind | watch | contract | lesson | bet | challenge | debt | export | doctor | help',
      input: { hint: 'status | decide <文本> | veto <关键词>|<原因> | release <id> | orchestrate [任务] | doctor | help' },
      handler: async (invocation) => {
        try {
          const sid = invocation?.session?.id || invocation?.scope?.sessionId || ''
          const raw = String(invocation?.rawInput ?? '').trim()
          const m = /^(\S*)\s*([\s\S]*)$/.exec(raw) || []
          const sub = (m[1] || 'status').toLowerCase()
          const arg = (m[2] || '').trim()
          if (sub === 'help') return { kind: 'success', text: HELP_TEXT }
          if (sub === 'off' || sub === 'disable' || sub === 'stop' || sub === 'close-plugin') {
            return { kind: 'error', text: '总秘不可关闭：没有关闭命令（/zongmi off 无效），也不会被模型在本会话关掉。唯一停用方式：在 Maple Code「设置→插件」里禁用或卸载 dsh-zongmi 插件本体。' }
          }
          if (!sid) return { kind: 'error', text: '当前没有会话，无法执行总秘命令。' }
          mainSessions.add(sid)
          await ready
          const s = await loadSession(sid)
          s.bootstrapped = true

          if (sub === 'status') { saveState(sid); return { kind: 'success', text: statusText(sid, s) } }
          if (sub === 'brief') {
            if (arg) s.lastUserText = clip(arg, LIMITS.userText)
            saveState(sid)
            return { kind: 'success', text: arg ? `总秘已记下目标：「${clip(arg, 120)}」。下一条消息先让助手调用 zongmi_brief（以它为准）开工，再动手。` : '直接把需求发给助手即可：总秘门禁会要求它先 zongmi_brief 开工。' }
          }
          if (sub === 'decide') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi decide <新决定文本>' }
            const prev = s.decision
            if (prev && prev.status === 'active' && prev.text !== clip(arg, LIMITS.decision)) { snapshotDecision(s, 'user'); s.amends = (s.amends || 0) + 1 }
            s.decision = {
              at: nowIso(), text: clip(arg, LIMITS.decision), goal: prev?.goal || '', intent: prev?.intent || '',
              acceptance: prev?.acceptance || '', forbidden: prev?.forbidden || [], status: 'active', source: 'user_cmd',
            }
            pushEvent(s, 'decide', `用户拍板：${clip(arg, 60)}`)
            saveState(sid)
            return { kind: 'success', text: `【用户拍板已生效】${s.decision.text}${s.decision.forbidden.length ? '（禁止：' + s.decision.forbidden.join('、') + '）' : ''}。后续助手必须照此执行；偏离须先 zongmi_decide 留痕。` }
          }
          if (sub === 'veto') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi veto <关键词>|<原因>（参数含关键词的工具调用会被 guard 拦下）' }
            const seg = arg.split(/[|｜]/).map((x) => x.trim())
            const kw = seg[0]
            const reason = seg[1] || `用户否决：涉及「${kw}」的操作`
            if (!kw) return { kind: 'error', text: '缺少关键词。用法：/zongmi veto <关键词>|<原因>' }
            const v = addVeto(s, { kind: 'hard', tool: [], match: [kw], reason, by: 'user' })
            saveState(sid)
            return { kind: 'success', text: `【用户硬否决 ${v.id}】参数含「${kw}」的工具调用会被 guard 拦截。原因：${v.reason}。解除：/zongmi release ${v.id}` }
          }
          if (sub === 'release') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi release <Vn|redline:id>' }
            if (arg.startsWith('redline:')) {
              const rid = arg.slice('redline:'.length).trim()
              if (!rid) return { kind: 'error', text: '用法：/zongmi release redline:<id>' }
              if (!s.releasedRedlines.includes(rid)) s.releasedRedlines.push(rid)
              saveState(sid)
              return { kind: 'success', text: `内置红线 redline:${rid} 已在本会话单次放行（下次仍会拦）。` }
            }
            try {
              const v = findVeto(s, arg)
              v.status = 'released'
              v.note = '用户解除'
              saveState(sid)
              return { kind: 'success', text: `否决 ${v.id} 已解除（released）。` }
            } catch (e) { return { kind: 'error', text: e?.message || '否决不存在' } }
          }
          if (sub === 'predict') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi predict <预测文本>' }
            const p = addPrediction(s, { text: arg, type: 'risk', from: 'user' })
            saveState(sid)
            return { kind: 'success', text: p ? `预测已登记 ${p.id}：${p.text}` : '已有相同预测或内容为空。' }
          }
          if (sub === 'orchestrate') {
            const taskText = arg || [s.decision?.goal, s.decision?.intent, s.decision?.text, s.lastUserText].filter(Boolean).join(' ')
            saveState(sid)
            return { kind: 'success', text: formatOrchestration(taskText, matchCatalog(taskText), probePackages()) }
          }
          if (sub === 'review') {
            const lr = s.reviews[s.reviews.length - 1]
            return { kind: 'success', text: lr ? `最近审阅：${lr.id} · ${lr.verdict} · ${fmtTime(lr.at)} · ${lr.summary}` : '本会话还没有审阅记录。让助手调用 zongmi_review → subagent 独立审阅 → zongmi_review(action="record")。' }
          }
          if (sub === 'memory') {
            if (!arg) return { kind: 'error', text: '用法：/zongmi memory <文本>' }
            const mem = addMemory(s, arg, ['user'])
            saveState(sid)
            return { kind: 'success', text: `devlog 已记 ${mem.id}：${mem.text}` }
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
              return { kind: 'success', text: `偏好已记 ${item.id}：${item.text}（跨会话生效）。` }
            }
            if (act === 'remove') {
              const key = body.toUpperCase()
              const before = profile.prefs.length
              profile.prefs = profile.prefs.filter((p) => p.id.toUpperCase() !== key)
              if (profile.prefs.length === before) return { kind: 'error', text: `偏好不存在：${body}` }
              saveProfile()
              return { kind: 'success', text: `偏好 ${key} 已删除。` }
            }
            return { kind: 'success', text: profile.prefs.length ? '用户偏好档案：\n' + profile.prefs.map((p) => `${p.id} ${p.text}`).join('\n') : '暂无用户偏好档案（/zongmi profile add <文本> 添加）。' }
          }
          if (sub === 'close') {
            const openTasks = s.tasks.filter((t) => t.state !== 'done')
            const hits = s.predictions.filter((p) => p.status === 'hit').length
            const misses = s.predictions.filter((p) => p.status === 'miss').length
            const lr = s.reviews[s.reviews.length - 1]
            saveState(sid)
            const gaps = []
            if (openTasks.length) gaps.push(`未完成任务 ${openTasks.length}：` + openTasks.slice(0, 4).map((t) => `${t.id} ${t.title}`).join('；'))
            if (lr?.verdict === 'reject') gaps.push('最近审阅 reject 未复验')
            if (!lr && s.tasks.length) gaps.push('尚无审阅记录')
            return { kind: 'success', text: `【总秘·结项简报】任务 ${s.tasks.filter((t) => t.state === 'done').length}/${s.tasks.length} 完成｜预测命中 ${hits}/证伪 ${misses}｜审阅 ${lr ? lr.verdict : '无'}｜${gaps.length ? '还不能交付：' + gaps.join('；') : '无缺口，可交付'}` }
          }
          if (sub === 'export') {
            saveState(sid)
            return { kind: 'success', text: '【总秘·PORTABLE 提示词】（整段复制到任意 Agent 软件的系统提示/规则文件即可）\n\n' + PORTABLE_PROMPT }
          }
          if (sub === 'contract') {
            const cm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const cAct = (cm[1] || 'list').toLowerCase()
            const cBody = (cm[2] || '').trim()
            if (cAct === 'set') {
              const made = setContract(s, splitRequirements(cBody, 8))
              saveState(sid)
              return { kind: 'success', text: made.length ? '需求契约已建立：\n' + made.map((c) => `${c.id} ${c.text}`).join('\n') : '没有可拆分的条目。' }
            }
            if (cAct === 'met' || cAct === 'waive') {
              try {
                const c = findContract(s, cBody)
                c.status = cAct === 'met' ? 'met' : 'waived'
                if (c.stale) c.stale = false
                saveState(sid)
                const cs = contractStats(s)
                return { kind: 'success', text: `${c.id} ${cAct === 'met' ? '已对账' : '已放弃'}｜覆盖率 ${cs.pct}%` }
              } catch (e) { return { kind: 'error', text: e?.message || '契约不存在' } }
            }
            const cs = contractStats(s)
            return { kind: 'success', text: cs.total ? `需求契约 ${cs.total} 条：覆盖率 ${cs.pct}%｜未对账 ${cs.open}\n` + s.contract.map((c) => `${c.id} [${c.status === 'met' ? '已对账' : c.status === 'waived' ? '已放弃' : '未对账'}] ${c.text}`).join('\n') : '暂无契约条目（/zongmi contract set <原话>）。' }
          }
          if (sub === 'lesson') {
            await ready
            const lm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const lAct = (lm[1] || 'list').toLowerCase()
            const lBody = (lm[2] || '').trim()
            if (lAct === 'add') {
              if (!lBody) return { kind: 'error', text: '用法：/zongmi lesson add <经验文本>' }
              const it = addLesson(lBody, [])
              return { kind: 'success', text: `经验已入库 ${it.id}：${it.text}` }
            }
            return { kind: 'success', text: lessons.items.length ? `经验库 ${lessons.items.length} 条：\n` + lessons.items.slice(-10).map((l) => `${l.id} ${l.text}`).join('\n') : '暂无经验。' }
          }
          if (sub === 'bet') {
            const bm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const bAct = (bm[1] || 'list').toLowerCase()
            const bBody = (bm[2] || '').trim()
            if (bAct === 'add') {
              if (!bBody) return { kind: 'error', text: '用法：\/zongmi bet add <决定> [@0.8]' }
              let prob = 0.7
              let claimBody = bBody
              const pm = /^(.*?)\s*@\s*(0?\.\d+|1(?:\.0+)?)\s*$/.exec(bBody)
              if (pm) { claimBody = pm[1].trim(); prob = Number(pm[2]) }
              const b = addBet(s, { claim: claimBody || bBody, signal: '', dueTurn: (s.turns || 0) + 6, p: prob })
              saveState(sid)
              return { kind: 'success', text: `回测已下注 ${b.id}：${b.claim}（概率 ${b.p}）` }
            }
            if (bAct === 'hit' || bAct === 'miss') {
              try {
                const b = findBet(s, bBody)
                if (b.status !== 'open') return { kind: 'error', text: `回测 ${b.id} 已结算` }
                b.status = bAct
                b.resolvedAt = nowIso()
                saveState(sid)
                const bs = betStats(s)
                return { kind: 'success', text: `回测 ${b.id} → ${bAct === 'hit' ? '命中' : '证伪'}｜胜率 ${bs.rate != null ? bs.rate + '%' : '—'}` }
              } catch (e) { return { kind: 'error', text: e?.message || '回测不存在' } }
            }
            const bs = betStats(s)
            return { kind: 'success', text: bs.total ? `决策胜率 ${bs.rate != null ? bs.rate + '%' : '—'}（命中 ${bs.hit} 证伪 ${bs.miss} 待验 ${bs.open}）` : '暂无回测记录（/zongmi bet add <决定>）。' }
          }
          if (sub === 'challenge') {
            const am = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const aAct = (am[1] || 'open').toLowerCase()
            const aBody = (am[2] || '').trim()
            if (aAct === 'add') {
              if (!aBody) return { kind: 'error', text: '用法：/zongmi challenge add <反对意见>' }
              const c = addChallenge(s, aBody, '反方')
              if (!c) return { kind: 'error', text: '内容为空或已有相同未回应质询。' }
              saveState(sid)
              return { kind: 'success', text: `反方质询 ${c.id}：${c.text}` }
            }
            if (aAct === 'rebut' || aAct === 'concede') {
              const seg = aBody.split(/\s+/)
              const id = seg.shift() || ''
              const note = seg.join(' ').trim()
              if (!id || !note) return { kind: 'error', text: `用法：/zongmi challenge ${aAct} <A1> <理由>` }
              try {
                const c = findChallenge(s, id)
                if (c.status !== 'open') return { kind: 'error', text: `质询 ${c.id} 已结案（${c.status}）` }
                c.status = aAct
                c.note = clip(note, LIMITS.challengeNote)
                c.resolvedAt = nowIso()
                const st = challengeStats(s)
                saveState(sid)
                return { kind: 'success', text: `质询 ${c.id} → ${aAct === 'rebut' ? '反驳成立' : '认输'}｜未回应 ${st.open} · 采纳率 ${st.adoptRate != null ? st.adoptRate + '%' : '—'}` }
              } catch (e) { return { kind: 'error', text: e?.message || '质询不存在' } }
            }
            if (aAct === 'stats') {
              const st = challengeStats(s)
              return { kind: 'success', text: `【反方质询】共 ${st.total} · 未回应 ${st.open} · 反驳 ${st.rebut} · 认输 ${st.concede}` + (st.adoptRate != null ? `（采纳率 ${st.adoptRate}%）` : '') }
            }
            if (aAct === 'auto') {
              const made = autoChallenge(s, [s.decision?.goal, s.decision?.text, s.lastUserText].filter(Boolean).join(' '), 3)
              saveState(sid)
              return { kind: 'success', text: made.length ? '反方质询：\n' + made.map((c) => `${c.id} [${c.angle}] ${c.text}`).join('\n') : '没有新的反对意见。' }
            }
            const list = aAct === 'list' ? (s.challenges || []) : openChallenges(s)
            return { kind: 'success', text: list.length ? list.map((c) => `${c.id} [${c.status === 'open' ? '待回应' : c.status === 'rebut' ? '已反驳' : '已认输'}|${c.angle}] ${c.text}${c.note ? '｜' + c.note : ''}`).join('\n') : (aAct === 'list' ? '暂无质询记录。' : '没有待回应的质询。') }
          }
          if (sub === 'debt') {
            const dm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const dAct = (dm[1] || 'list').toLowerCase()
            const dBody = (dm[2] || '').trim()
            if (dAct === 'add') {
              if (!dBody) return { kind: 'error', text: '用法：/zongmi debt add <承诺内容>' }
              const d = addDebt(s, dBody, 'user')
              if (!d) return { kind: 'error', text: '内容为空或已有相同未还欠账。' }
              saveState(sid)
              return { kind: 'success', text: `承诺欠账 ${d.id}：${d.text}（办完 /zongmi debt done ${d.id}）` }
            }
            if (dAct === 'done' || dAct === 'drop') {
              try {
                const d = findDebt(s, dBody)
                if (d.status !== 'open') return { kind: 'error', text: `欠账 ${d.id} 已结（${d.status}）` }
                d.status = dAct === 'done' ? 'done' : 'dropped'
                d.doneAt = nowIso()
                saveState(sid)
                const st = debtStats(s)
                return { kind: 'success', text: `欠账 ${d.id} ${dAct === 'done' ? '已还清' : '已作废'}｜未还 ${st.open} · 还清率 ${st.clearRate != null ? st.clearRate + '%' : '—'}` }
              } catch (e) { return { kind: 'error', text: e?.message || '欠账不存在' } }
            }
            const all = s.debts || []
            return { kind: 'success', text: all.length ? all.map((d) => `${d.id} [${d.status === 'open' ? '未还' : d.status === 'done' ? '已还' : '作废'}] ${d.text}`).join('\n') : '暂无欠账。' }
          }
          if (sub === 'briefing') {
            saveState(sid)
            const hh = healthOf(s)
            const pg = progressOf(s)
            const openP = s.predictions.filter((p) => p.status === 'open').length
            const act = s.vetoes.filter((v) => v.status === 'active').length
            return { kind: 'success', text: `【总秘·战报】${s.decision?.status === 'active' ? clip(s.decision.text, 60) : '尚未拍板'}｜健康 ${hh.score}/100（${hh.label}）｜任务 ${pg.done}/${pg.total}（${pg.pct}%）｜未闭环预测 ${openP}｜否决 ${act}｜${hh.reasons.length ? '警戒：' + hh.reasons.join('；') : '无扣分项'}` }
          }
          if (sub === 'rewind') {
            const list = Array.isArray(s.decisions) ? s.decisions : []
            const act = (arg || 'back').toLowerCase()
            if (act === 'list' || !list.length) {
              saveState(sid)
              return { kind: 'success', text: list.length ? '决定历史：\n' + list.map((d, i) => `${i + 1}. ${clip(d.text, 50)}`).join('\n') : '暂无历史决定。' }
            }
            let idx = list.length - 1
            if (/^\d+$/.test(act)) idx = Math.min(Math.max(parseInt(act, 10), 1), list.length) - 1
            const target = list[idx]
            const cur = s.decision
            if (cur?.text) list.push({ at: cur.at || nowIso(), text: cur.text, goal: cur.goal || '', intent: cur.intent || '', forbidden: [...(cur.forbidden || [])], by: 'rewind' })
            if (list.length > 12) list.splice(0, list.length - 12)
            s.decisions = list
            s.decision = { at: nowIso(), text: target.text, goal: target.goal || '', intent: target.intent || '', acceptance: cur?.acceptance || '', forbidden: [...(target.forbidden || [])], status: 'active', source: 'zongmi_rewind' }
            s.amends = (s.amends || 0) + 1
            pushEvent(s, 'rewind', `回滚决定：${clip(target.text, 60)}`)
            saveState(sid)
            return { kind: 'success', text: `【总秘·决定已回滚】${target.text}（改判次数 ${s.amends}）` }
          }
          if (sub === 'watch') {
            const wm = /^(\S*)\s*([\s\S]*)$/.exec(arg) || []
            const wAct = (wm[1] || 'list').toLowerCase()
            const wBody = (wm[2] || '').trim()
            if (wAct === 'add') {
              if (!wBody) return { kind: 'error', text: '用法：/zongmi watch add <要盯的事>' }
              const w = addWatch(s, wBody)
              saveState(sid)
              return { kind: 'success', text: `【总秘·盯梢已记】${w.id} ${w.text}` }
            }
            if (wAct === 'done' || wAct === 'clear') {
              if (wAct === 'clear') { s.watches = (s.watches || []).map((w) => ({ ...w, status: 'done' })); saveState(sid); return { kind: 'success', text: '全部盯梢已办。' } }
              const w = (s.watches || []).find((x) => x.id.toUpperCase() === wBody.toUpperCase())
              if (!w) return { kind: 'error', text: '盯梢不存在：' + wBody }
              w.status = 'done'
              saveState(sid)
              return { kind: 'success', text: `盯梢已办：${w.id} ${w.text}` }
            }
            const openW = openWatches(s)
            saveState(sid)
            return { kind: 'success', text: openW.length ? '盯梢中：\n' + openW.map((w) => `${w.id} ${w.text}`).join('\n') : '暂无盯梢项。' }
          }
          if (sub === 'doctor') {
            saveState(sid)
            return { kind: 'success', text: `【总秘·自检】guard ${probe.guardInstalled ? '✓' : '✗'}（拒绝 ${probe.guardDenied}）· pre-step ${probe.preStepRegistered ? '✓' : '✗'}（注入 ${probe.preStepInjected}）· before-send ${probe.beforeSendRegistered ? '✓' : '✗'} · session/event ${probe.sessionEventRegistered ? '✓' : '✗'} · 工具 ${probe.tools} · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'} · 存储 ${storage ? '可用' : '不可用'} · 动态目录 ${probePackages().length} 个 · 本会话任务 ${s.tasks.length}/否决 ${s.vetoes.filter((v) => v.status === 'active').length}/预测未闭环 ${s.predictions.filter((p) => p.status === 'open').length}` }
          }
          return { kind: 'error', text: `未知子命令：${sub}\n` + HELP_TEXT }
        } catch (e) {
          return { kind: 'error', text: `总秘命令失败：${e?.message ?? e}` }
        }
      },
    }))
  } catch (e) { log(`命令注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 原生面板「总秘」
  const STAGE_STATUS_LABEL = { done: '已完成', running: '进行中', pending: '待开始', error: '需处理' }
  function panelStages(s, h) {
    const tasks = s.tasks || []
    const open = tasks.filter((t) => t.state !== 'done')
    const lr = s.reviews?.[s.reviews.length - 1]
    const activeVetoes = (s.vetoes || []).filter((v) => v.status === 'active')
    const stages = []
    stages.push({ label: '听需求', detail: s.bootstrapped ? '已听懂' : '等你提需求', status: s.bootstrapped ? 'done' : 'running' })
    stages.push({ label: '定方案', detail: s.decision?.status === 'active' ? '方案已定' : '还没定', status: s.decision?.status === 'active' ? 'done' : (s.bootstrapped ? 'running' : 'pending') })
    const execDone = tasks.length > 0 && open.length === 0
    stages.push({ label: '动手', detail: tasks.length ? `做了 ${tasks.length - open.length}/${tasks.length}` : '还没事做', status: execDone ? 'done' : (tasks.length ? 'running' : 'pending') })
    const reviewing = tasks.filter((t) => t.state === 'review').length
    stages.push({ label: '自查', detail: reviewing ? `待查 ${reviewing}` : (tasks.length ? '查过了' : '待开始'), status: reviewing ? 'running' : (execDone ? 'done' : 'pending') })
    const vLabel = lr ? (lr.verdict === 'reject' ? '被打回' : lr.verdict === 'pass' ? '通过' : '有条件通过') : ''
    stages.push({ label: '复核', detail: lr ? vLabel : '还没复核', status: lr ? (lr.verdict === 'reject' ? 'error' : 'done') : (execDone ? 'running' : 'pending') })
    const pendCh = openChallenges(s).length
    const pendD = openDebts(s).length
    const closed = execDone && lr && lr.verdict !== 'reject' && !activeVetoes.length && !pendCh && !pendD && !staleCount(s)
    const tailWhy = activeVetoes.length ? `拦下 ${activeVetoes.length} 个操作` : pendCh ? `还有 ${pendCh} 个问题没答` : pendD ? `还有 ${pendD} 件答应的事` : '还没完'
    const tailBad = activeVetoes.length || pendCh || pendD || staleCount(s)
    stages.push({ label: '交付', detail: closed ? '可以交了' : tailWhy, status: closed ? 'done' : (tailBad ? 'error' : (execDone ? 'running' : 'pending')) })
    return stages
  }

  const renderPanel = (sid, s) => {
    const blocks = []
    if (!s || !s._loaded) {
      blocks.push({ type: 'text', tone: 'muted', text: '总秘在线（会话状态加载中…）' })
      blocks.push({ type: 'actions', items: [{ label: '刷新', action: 'refresh' }] })
      return blocks
    }
    let h = { score: 100, level: 'good', label: '健康', reasons: [] }
    try { h = healthOf(s) } catch {}
    const pg = progressOf(s)
    const active = s.vetoes.filter((v) => v.status === 'active')
    const openPreds = s.predictions.filter((p) => p.status === 'open')
    const openTasks = s.tasks.filter((t) => t.state !== 'done')
    const lr = s.reviews[s.reviews.length - 1]
    const watches = openWatches(s)

    // 顶部状态
    blocks.push({ type: 'text', tone: h.level, text: `总秘 · ${h.label}${h.score}｜${s.bootstrapped ? '在办' : '空闲'}｜第 ${s.turns} 轮` })
    blocks.push({ type: 'metric', label: '健康度', value: `${h.score}\/100`, caption: h.label + (h.reasons.length ? ' · ' + clip(h.reasons[0], 30) : ''), tone: h.level })
    blocks.push({ type: 'progress', value: pg.done, max: Math.max(pg.total, 1) })
    blocks.push({ type: 'text', tone: 'muted', text: `任务进度 ${pg.done}\/${pg.total}（${pg.pct}%）` + (openPreds.length ? `｜还留意的风险 ${openPreds.length}` : '') + (active.length ? `｜拦下 ${active.length}` : '') })
    try {
      const cs = contractStats(s)
      if (cs.total) {
        blocks.push({ type: 'progress', value: cs.met, max: Math.max(cs.total - cs.waived, 1) })
        blocks.push({ type: 'text', tone: cs.open ? 'warn' : 'good', text: `你提的要求 ${cs.met}/${cs.total - cs.waived} 已做到（${cs.pct}%）` + (cs.open ? `｜还差 ${cs.open} 条没对` : '｜全对上了') })
      }
      const bs = betStats(s)
      if (bs.total) {
        blocks.push({ type: 'metric', label: '我说准了多少', value: bs.rate != null ? bs.rate + '%' : '—', caption: `说中 ${bs.hit} · 没说中 ${bs.miss} · 还没结果 ${bs.open}` + (bs.brier != null ? ` · 把握度 ${bs.calib}` : ''), tone: bs.rate == null ? 'muted' : bs.rate >= 60 ? 'good' : 'warn' })
      }
      const chS = challengeStats(s)
      if (chS.total) blocks.push({ type: 'text', tone: chS.open ? 'warn' : 'muted', text: `我挑的毛病 还有 ${chS.open}/${chS.total} 条没答` + (chS.adoptRate != null ? `｜你采信 ${chS.adoptRate}%` : '') })
      const dbS = debtStats(s)
      if (dbS.total) blocks.push({ type: 'text', tone: dbS.open ? 'warn' : 'muted', text: `你说回头再做的事 还有 ${dbS.open}/${dbS.total} 件没办｜已办 ${dbS.done}` })
      if (lessons.items.length) blocks.push({ type: 'text', tone: 'muted', text: `以前攒的经验 ${lessons.items.length} 条（会自动想起）` })
    } catch {}
    try {
      const caps = capabilityOf(s)
      blocks.push({ type: 'text', tone: 'muted', text: '能力：' + caps.map((c) => `${c.name.replace('力', '')} ${c.score}`).join(' · ') })
    } catch {}
    blocks.push({ type: 'divider' })

    // 阶段条
    try {
      blocks.push({ type: 'steps', items: panelStages(s, h) })
    } catch {}
    blocks.push({ type: 'divider' })

    // 决定
    try {
      const cfgNow = liveConfig()
      blocks.push({ type: 'text', tone: 'muted', text: `谁拍板：${cfgNow.autonomy === 'ask' ? '大事先问你' : cfgNow.autonomy === 'balanced' ? '我拿主意、你点头' : '我直接定'} · 换过方案 ${s.amends || 0} 次 · 定过的方案 ${(s.decisions || []).length} 条` })
    } catch {}
    if (s.decision?.status === 'active') {
      blocks.push({ type: 'text', text: `定下的方案：${clip(s.decision.text, 120)}` })
      if (s.decision.forbidden?.length) blocks.push({ type: 'text', tone: 'muted', text: '不许碰的：' + s.decision.forbidden.join('、') })
      if (s.decision.acceptance) blocks.push({ type: 'text', tone: 'muted', text: '做完的标准：' + clip(s.decision.acceptance, 80) })
    } else {
      blocks.push({ type: 'text', tone: 'muted', text: '还没定方案：发一句话我就开工；也可以 \/zongmi decide <文本> 直接定。' })
    }
    try {
      if (s.reading && s.reading.guess) {
        blocks.push({ type: 'text', tone: 'muted', text: `我这样理解你的话：「${clip(s.reading.raw || '', 40)}」→ ${s.reading.guess}` + (s.reading.vague ? '（说得比较宽，先按这个办，不对就说）' : '') })
      }
    } catch {}
    if (h.reasons.length) blocks.push({ type: 'callout', tone: h.level === 'bad' ? 'bad' : 'warn', text: '要注意：' + h.reasons.join('；') })
    else blocks.push({ type: 'callout', tone: 'good', text: '一切正常：没卡住的事、没拦下的操作、复核也过了。' })

    // 任务表
    if (openTasks.length) {
      const rows = openTasks.slice(-6).map((t) => [t.id, STATE_LABEL[t.state], clip(t.title, 28)])
      blocks.push({ type: 'text', tone: 'muted', text: `还没做完的事（${openTasks.length}）` })
      try { blocks.push({ type: 'table', columns: ['编号', '状态', '任务'], rows }) } catch {
        for (const r of rows) blocks.push({ type: 'text', tone: 'muted', text: r.join(' · ') })
      }
    }

    // 否决
    if (active.length) {
      blocks.push({ type: 'text', tone: 'warn', text: `我拦下的操作（${active.length}）` })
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

    // 预测 / 盯梢 / 审阅 / 动态
    if (openPreds.length) {
      blocks.push({ type: 'text', tone: 'muted', text: '还在留意的风险：' + openPreds.slice(-4).map((p) => `${p.id} ${clip(p.text, 26)}`).join('；') })
    }
    if (watches.length) blocks.push({ type: 'text', tone: 'info', text: '记着要盯的事：' + watches.slice(-4).map((w) => `${w.id} ${clip(w.text, 24)}`).join('；') })
    try {
      const openC = (s.contract || []).filter((c) => c.status === 'open').slice(-3)
      if (openC.length) blocks.push({ type: 'text', tone: 'warn', text: '你提的要求里还没做到的：' + openC.map((c) => `${c.id} ${clip(c.text, 22)}`).join('；') })
      const dueB = betsDue(s)
      if (dueB.length) blocks.push({ type: 'text', tone: 'warn', text: '该回头看看当初说得准不准了：' + dueB.map((b) => `${b.id} ${clip(b.claim, 22)}`).join('；') })
      const ocL = openChallenges(s)
      if (ocL.length) blocks.push({ type: 'text', tone: 'warn', text: '我挑的毛病你还没答：' + ocL.slice(-3).map((c) => `${c.id} ${clip(c.text, 22)}`).join('；') })
      const odL = openDebts(s)
      if (odL.length) blocks.push({ type: 'text', tone: 'warn', text: '你说回头再做、还没办的事：' + odL.slice(-3).map((d) => `${d.id} ${clip(d.text, 22)}`).join('；') })
      if (staleCount(s)) blocks.push({ type: 'text', tone: 'warn', text: `换了方案后要重新确认的：${staleCount(s)} 项` })
    } catch {}
    if (lr) blocks.push({ type: 'text', tone: lr.verdict === 'reject' ? 'warn' : 'muted', text: `最近一次独立复核 ${lr.id} · ${lr.verdict === 'reject' ? '被打回' : lr.verdict === 'pass' ? '通过' : '有条件通过'} · ${clip(lr.summary, 50)}` })
    const evs = (s.events || []).slice(-4)
    if (evs.length) blocks.push({ type: 'text', tone: 'muted', text: '最近动态：\n' + evs.slice().reverse().map((e) => `· ${fmtTime(e.at)} ${clip(e.text, 44)}`).join('\n') })
    if (s.decisions?.length) blocks.push({ type: 'text', tone: 'muted', text: `定过的方案 ${s.decisions.length} 条（\/zongmi rewind 可回退）` })
    if (s.memory.length) blocks.push({ type: 'text', tone: 'muted', text: `备忘 ${s.memory.length} 条（最近：${clip(s.memory[s.memory.length - 1].text, 40)}）` })
    if (profile.prefs.length) blocks.push({ type: 'text', tone: 'muted', text: `用户偏好 ${profile.prefs.length} 条（\/zongmi profile 查看）` })
    blocks.push({ type: 'divider' })
    blocks.push({ type: 'text', tone: 'muted', text: '命令 \/zongmi status|briefing|decide|veto|release|orchestrate|review|close|rewind|questions|watch|export|doctor；总秘不可关闭（只能禁用插件本体）。' })
    blocks.push({ type: 'actions', items: [{ label: '刷新', action: 'refresh' }] })
    return blocks
  }

  const panelActions = {
    refresh: () => { notify(); return { refresh: true } },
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
    ctx.dshGo.panel(PANEL_ID, {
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
        return () => observers.delete(update)
      },
      actions: panelActions,
    })
    probe.panel = true
  } catch (e) { log(`面板注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 胶囊（composer.strip，≤24 字）
  const stripLabel = (s) => {
    if (!s || !s._loaded) return { text: '总秘 在线', tone: 'muted' }
    if (!s.bootstrapped) return { text: '总秘 在线', tone: 'muted' }
    const active = s.vetoes.filter((v) => v.status === 'active')
    if (active.length) return { text: `总秘 拦下${active.length}个操作`, tone: active.some((v) => v.kind === 'hard') ? 'bad' : 'warn' }
    if (openChallenges(s).length) return { text: `总秘 有${openChallenges(s).length}个问题等你`, tone: 'warn' }
    if (openDebts(s).length) return { text: `总秘 ${openDebts(s).length}件事你说回头做`, tone: 'warn' }
    const lr = s.reviews[s.reviews.length - 1]
    if (lr && lr.verdict === 'reject') return { text: '总秘 被打回了', tone: 'warn' }
    const open = s.tasks.filter((t) => t.state !== 'done').length
    if (open) return { text: `总秘 在办${open}件事`, tone: 'info' }
    if (s.reading?.vague) return { text: '总秘 先跟你对下意思', tone: 'info' }
    if (s.decision?.status === 'active') return { text: '总秘 按方案在做', tone: 'good' }
    return { text: '总秘 在线', tone: 'muted' }
  }
  try {
    ctx.dshGo.strip('strip', (scope, emit) => {
      const sid = scope?.sessionId
      let cancelled = false
      const update = () => {
        if (cancelled) return
        try {
          const label = stripLabel(sid ? cache.get(sid) : null)
          emit({ text: label.text, tone: label.tone, icon: 'sparkles' })
        } catch {}
      }
      observers.add(update)
      update()
      if (sid) {
        ready.then(() => loadSession(sid)).then(() => update()).catch(() => {})
      }
      return () => { cancelled = true; observers.delete(update) }
    })
    probe.strip = true
  } catch (e) { log(`胶囊注册失败：${e?.message ?? e}`) }

  // ---------------------------------------------------------------- 随包技能（工具速查）
  try {
    const skills = ctx.get?.('skills')
    if (skills && typeof skills.register === 'function') {
      ctx.effect(() => skills.register({
        name: 'dsh-zongmi-skill',
        description: '总秘（dsh-zongmi）工具与命令速查：决策单/否决/任务/审阅/预测/插件调度。',
        content: SKILL_TEXT,
      }))
      probe.skill = true
    }
  } catch (e) { log(`技能注册失败：${e?.message ?? e}`) }

  log(`已加载（工具 ${probe.tools} 个；guard ${probe.guardInstalled ? '✓' : '✗'} · pre-step ${probe.preStepRegistered ? '✓' : '✗'} · 面板 ${probe.panel ? '✓' : '✗'} · 胶囊 ${probe.strip ? '✓' : '✗'}）`)
}

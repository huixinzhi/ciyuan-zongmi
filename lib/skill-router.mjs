// 总秘技能路由：先按任务分类，再给出按需加载的技能名（不把技能全文塞进上下文）。
export const TASK_TYPES = [
  { type: 'investigation', label: '调查分析', kw: [/调查|排查|分析|了解|看看|怎么工作|why|how does|investigat|analy[sz]e|explore/i], skills: ['how', 'why', 'principle-foundational-thinking', 'principle-prove-it-works'] },
  { type: 'bug-fix', label: '修复问题', kw: [/bug|报错|错误|崩溃|失败|修复|复现|fix|error|crash|broken|regress/i], skills: ['principle-fix-root-causes', 'tdd', 'principle-prove-it-works', 'poteto-mode/playbooks/bug-fix'] },
  { type: 'feature', label: '新功能', kw: [/新功能|新增|实现|feature|implement/i], skills: ['principle-outcome-oriented-execution', 'principle-sequence-verifiable-units', 'principle-prove-it-works', 'poteto-mode/playbooks/feature'] },
  { type: 'refactoring', label: '重构优化', kw: [/重构|清理|简化|重写|删掉|删除|refactor|simplify|cleanup|restructure/i], skills: ['principle-laziness-protocol', 'principle-subtract-before-you-add', 'principle-migrate-callers-then-delete-legacy-apis', 'poteto-mode/playbooks/refactoring'] },
  { type: 'architecture', label: '架构设计', kw: [/架构|设计|方案|模块边界|数据模型|architect|design|architecture|schema/i], skills: ['architect', 'arena', 'principle-foundational-thinking', 'principle-boundary-discipline', 'principle-type-system-discipline'] },
  { type: 'performance', label: '性能优化', kw: [/性能|变慢|太慢|卡顿|耗时|吞吐|延迟|perf|slow|latency|throughput|benchmark/i], skills: ['principle-explain-the-number', 'benchmark-checklist', 'poteto-mode/playbooks/perf-issue'] },
  { type: 'review', label: '审查复核', kw: [/审查|复核|评审|review|audit|interrogate/i], skills: ['interrogate', 'blast-radius', 'principle-prove-it-works'] },
  { type: 'prototype', label: '原型对比', kw: [/原型|试验|对比|多种方案|prototype|proof of concept|poc/i], skills: ['principle-exhaust-the-design-space', 'arena', 'poteto-mode/playbooks/prototype'] },
  { type: 'multi-phase', label: '跨阶段任务', kw: [/分阶段|多阶段|迁移|phased|multi-?phase|migration/i], skills: ['principle-sequence-verifiable-units', 'poteto-mode/playbooks/multi-phase-plan', 'principle-outcome-oriented-execution'] },
  { type: 'autonomous-run', label: '持续长任务', kw: [/通宵|持续|长任务|autonomous|overnight/i], skills: ['poteto-mode/playbooks/autonomous-run', 'principle-guard-the-context-window', 'principle-sequence-verifiable-units'] },
  { type: 'recovery', label: '恢复续跑', kw: [/恢复|中断|续跑|接着|resume|recover|continue|interrupted/i], skills: ['poteto-mode/playbooks/session-pickup', 'principle-make-operations-idempotent'] },
  { type: 'documentation', label: '文档整理', kw: [/文档|说明|readme|注释|doc\b|documentation|prose/i], skills: ['no-prose', 'technical-writing', 'unslop', 'principle-laziness-protocol'] },
]

export const WORKFLOWS = {
  architecture: ['architect（调查边界与数据结构）', 'arena（2-3 个方案对比）', '执行', 'interrogate（反向审查）', '验证'],
  prototype: ['定义取舍指标', 'arena（2-3 个原型）', '比较成本/风险/收益', '选型', '验证'],
  review: ['interrogate（对抗式审查）', 'blast-radius（影响面）', '按真实产物验证'],
}

const CORE = ['principle-laziness-protocol', 'principle-prove-it-works']

export function routeTask(text = '') {
  const t = String(text || '')
  let best = null
  TASK_TYPES.forEach((def) => {
    let score = 0
    for (const re of def.kw) {
      const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
      const m = t.match(g)
      if (m) score += m.length
    }
    if (score > 0 && (!best || score > best.score)) best = { def, score }
  })
  if (!best) return { type: 'general', label: '通用', score: 0, skills: [...CORE], workflow: [] }
  return {
    type: best.def.type,
    label: best.def.label,
    score: best.score,
    skills: [...new Set([...(best.def.skills || []), ...CORE])],
    workflow: WORKFLOWS[best.def.type] || [],
  }
}

export function formatRoute(route, { brief = false } = {}) {
  const r = route || routeTask('')
  if (brief) return `技能路由：${r.label}（${r.type}）；建议先读：${r.skills.slice(0, 4).join('、')}`
  return [
    `【总秘·技能路由】${r.label}（${r.type}）`,
    `按需先读：${r.skills.join('、')}`,
    ...(r.workflow?.length ? [`建议流程：${r.workflow.join(' → ')}`] : []),
    '（只给名字，不含正文；用 zongmi_skill(name=…) 取全文，playbook 传完整路径）',
  ].join('\n')
}

const M = (purpose, when = '', extra = {}) => ({
  purpose, when, notWhen: '', inputs: '任务上下文', outputs: '按技能说明的产出',
  deps: [], needsAgent: false, needsApproval: false, needsReview: false, taskTypes: [], triggers: [], ...extra,
})

export const SKILL_META = {
  'poteto-mode': M('总入口：按任务选 playbook 与原则', '任务较复杂、要看完整流程时', { notWhen: '一句话能答完的小事' }),
  'principle-laziness-protocol': M('偏删除、最小改动', '重构、评估改动大小、想加抽象时'),
  'principle-subtract-before-you-add': M('先删冗余再新增', '准备加功能或抽象之前'),
  'principle-prove-it-works': M('以真实产物验证', '宣布完成前', { needsReview: true }),
  'principle-fix-root-causes': M('修根因', '同一问题重复修不好时'),
  'principle-test-behavior-not-implementation': M('测行为不测实现', '写或改测试时', { needsReview: true }),
  'principle-sequence-verifiable-units': M('小步可验证', '多步任务/迁移/提交切分时'),
  'principle-explain-the-number': M('数字要能解释', '报告或依据测量数字前'),
  'principle-foundational-thinking': M('先定数据结构', '写核心逻辑前'),
  'principle-boundary-discipline': M('边界校验集中处理', '涉及外部输入/配置/权限'),
  'principle-type-system-discipline': M('让非法状态不可表示', '建模与接口设计时'),
  'principle-outcome-oriented-execution': M('面向目标收敛，不留过渡兼容垃圾', '计划内的重写/迁移', { needsApproval: true }),
  'principle-exhaust-the-design-space': M('多方案对比后再定', '有重大设计分歧时', { needsAgent: true }),
  'principle-guard-the-context-window': M('大块工作交给子代理，主线程留摘要', '上下文将满或任务很多时', { needsAgent: true }),
  'principle-make-operations-idempotent': M('可重复执行收敛到同一结果', '重试/恢复/批处理时'),
  'principle-migrate-callers-then-delete-legacy-apis': M('迁完调用方再删旧接口', '接口迁移时'),
  'no-prose': M('删除文档废话', '整理 README/规则文档时', { needsReview: true }),
  'technical-writing': M('技术写作规范', '文档/RFC/提交说明'),
  'unslop': M('去 AI 腔', '润色文案与说明'),
  'tdd': M('测试先行', '有廉价本地测试路径时'),
  'architect': M('架构设计与边界', '跨模块/新功能前'),
  'arena': M('多方案并行对比', '存在重大设计分歧时', { needsAgent: true, needsApproval: true }),
  'interrogate': M('对抗式审查', '有 diff 要挑毛病时', { needsAgent: true, needsReview: true }),
  'blast-radius': M('评估改动影响面', '小改动怕误伤时'),
  'benchmark-checklist': M('基准数字核对', '报告性能数字前'),
  how: M('讲清子系统怎么工作', '理解现状/新人上手'),
  why: M('从历史记录解释为什么', '追溯设计原因'),
  'principle-attack-the-premise': M('前提被证伪就停下，先验证前提再修', '同一前提的修复反复失败时'),
  'principle-redesign-from-first-principles': M('把需求当第一天就有的基础来重设计', '大改或重做既有设计时'),
  'principle-minimize-reader-load': M('少层级、少隐藏状态、少包装', '改接口或读代码费力时'),
  'principle-build-the-lever': M('做工具而不是手工搬运', '批量、迁移、重复检查时'),
  'principle-experience-first': M('用户体验优先，少而精', '功能取舍时'),
  'principle-model-the-domain': M('用结构表达领域，不靠散落条件', '逻辑开始堆 if 时'),
  'principle-separate-before-serializing-shared-state': M('先消除共享再谈串行化', '并发或共享状态设计时', { needsReview: true }),
  'principle-never-block-on-the-human': M('先做完再让人类纠偏；只有不可逆动作才确认', '任务可自行推进时'),
  'principle-encode-lessons-in-structure': M('把教训变成检查或脚本，而不是更多文字', '错误重复出现时'),
}

Object.assign(SKILL_META, {
  'automate-me': M('从工作记录提炼你自己的模式技能', '想固化个人工作流时', { notWhen: '不需要沉淀流程时', inputs: '近期工作记录', outputs: '模式技能草稿', taskTypes: ['feature'], triggers: ['automate-me', '自动化流程'] }),
  bro: M('用大白话重述复杂内容', '看不懂术语时', { notWhen: '技术细节必须精确引用时', inputs: '一段文字', outputs: '白话重述', taskTypes: ['documentation'], triggers: ['bro', '说人话'] }),
  correct: M('从重复错误中提炼纠正规则', '同一类错误反复出现时', { notWhen: '只出现一次的小失误', inputs: '错误历史', outputs: '分级纠正方案', taskTypes: ['review', 'refactoring'], triggers: ['correct', '反复出错'] }),
  'create-formal-verification-skill': M('为难以测试的性质建形式化验证', '并发/状态机/解析器难测场景', { notWhen: '普通单元测试能覆盖时', inputs: '待验证性质', outputs: '形式化验证技能', taskTypes: ['review', 'architecture'], triggers: ['formal verification', '形式化'] }),
  'create-verification-skill': M('为项目生成可复跑的验证技能', '项目缺验证入口时', { notWhen: '已有成熟测试流程', inputs: '功能图与运行方式', outputs: '验证技能', taskTypes: ['feature', 'review'], triggers: ['verification skill', '验证脚本'] }),
  'figure-it-out': M('没有现成 playbook 时设计可审计流程', '任务无现成打法时', { notWhen: '已有明确 playbook', inputs: '任务与约束', outputs: '按任务定制的 playbook', taskTypes: ['multi-phase', 'recovery'], triggers: ['figure it out', '自己想办法'] }),
  'in-your-own-words': M('动手前让代理复述目标', '目标容易被理解偏时', { notWhen: '任务很简单明确', inputs: '用户请求', outputs: '目标复述与问题', taskTypes: ['investigation'], triggers: ['in your own words', '复述'] }),
  ketchup: M('总结对话里发生的变化与待办', '回到长对话时', { notWhen: '只需单条回答', inputs: '对话历史', outputs: '变化清单与待办', taskTypes: ['recovery', 'investigation'], triggers: ['ketchup', '我错过了什么'] }),
  'ketchup-video': M('把变化总结做成字幕短片', '需要视频回顾时', { notWhen: '只需文字总结', inputs: '对话变化', outputs: '短片脚本与字幕', taskTypes: ['recovery'], triggers: ['ketchup video', '视频总结'] }),
  'maintain-formal-verification-skill': M('维护形式化验证模型', '代码变更后需校对验证', { notWhen: '未使用形式化验证', inputs: '变更与模型', outputs: '更新后的验证', taskTypes: ['review'], triggers: ['maintain formal', '维护形式化'] }),
  'maintain-verification-skill': M('同步验证技能与功能图', '功能图漂移时', { notWhen: '尚无验证技能', inputs: '现有验证与改动', outputs: '校正后的验证技能', taskTypes: ['review'], triggers: ['maintain verification', '维护验证'] }),
  'make-bot-ui': M('构建带按钮的 webhook 页面', '需要可点击仪表盘时', { notWhen: '不需要交互界面', inputs: 'webhook 与需求', outputs: '页面实现', taskTypes: ['feature'], triggers: ['bot ui', '仪表盘'] }),
  'no-comments': M('清理无价值注释并保留约束说明', '注释脏乱或要评审注释时', { notWhen: '注释已有明确规范', inputs: '待审查代码', outputs: '注释清理与保留清单', taskTypes: ['refactoring', 'review'], triggers: ['no comments', '清理注释'] }),
  'poteto-help': M('帮选合适的技能或 playbook', '不知道该用哪个技能时', { notWhen: '目标与技能已明确', inputs: '任务描述', outputs: '技能选择建议', taskTypes: ['investigation'], triggers: ['poteto help', '用哪个技能'] }),
  recall: M('从历史记录重建当前状态', '开始或恢复任务时', { notWhen: '上下文已完整', inputs: '历史会话与记录', outputs: '当前状态简报', taskTypes: ['recovery', 'investigation'], triggers: ['recall', '回忆进度'] }),
  reflect: M('把一轮任务的做法沉淀为技能改动', '长任务结束后', { notWhen: '一次性小任务', inputs: '任务过程', outputs: '技能改进建议', taskTypes: ['autonomous-run', 'multi-phase'], triggers: ['reflect', '复盘沉淀'] }),
  reframe: M('用领域术语重写模糊需求', '说不清要做什么时', { notWhen: '需求已明确', inputs: '模糊描述与文件', outputs: '重写后的需求描述', taskTypes: ['investigation', 'architecture'], triggers: ['reframe', '换个说法'] }),
  'setup-pstack': M('配置各角色使用的模型', '需要调整模型分配时', { notWhen: '使用默认模型即可', inputs: '可用模型列表', outputs: '模型配置规则', taskTypes: ['investigation'], triggers: ['setup pstack', '配置模型'] }),
  sharpen: M('在发送前把提示词变深', '提示词太泛时', { notWhen: '已有清晰提示词', inputs: '原始提示词', outputs: '加深后的提示词', taskTypes: ['investigation', 'architecture'], triggers: ['sharpen', '细化提示词'] }),
  'show-me-your-work': M('留下可复核的决策轨迹', '复杂/高风险任务需要留痕时', { notWhen: '简单任务', inputs: '决策与依据', outputs: '决策记录表', taskTypes: ['multi-phase', 'autonomous-run'], triggers: ['show me your work', '留痕'] }),
  statechart: M('把行为/证明画成状态图并核对', '需要可视化状态或形式化模型时', { notWhen: '无状态机相关需求', inputs: '规格或模型', outputs: '状态图与缺口', taskTypes: ['architecture', 'review'], triggers: ['statechart', '状态图'] }),
  swarm: M('多个子代理并行处理不同切片并汇总', '任务可切分且需要并行时', { notWhen: '任务小或不可切分', inputs: '切片与目标', outputs: '汇总报告', taskTypes: ['multi-phase', 'autonomous-run'], triggers: ['swarm', '并行分工'], needsAgent: true }),
  teach: M('讲清一个改动或子系统', '需要真正理解时', { notWhen: '只需要结论', inputs: '改动或系统', outputs: '图解讲解', taskTypes: ['investigation', 'documentation'], triggers: ['teach', '教我理解'] }),
  'typescript-best-practices': M('TypeScript 类型纪律与最佳实践', '读写 TS 时', { notWhen: '非 TS 代码', inputs: 'TS 代码', outputs: '类型改进建议', taskTypes: ['feature', 'review', 'refactoring'], triggers: ['typescript', '类型最佳实践'] }),
})
for (const [nm, m] of Object.entries(SKILL_META)) {
  if (!m.taskTypes.length) m.taskTypes = nm.startsWith('principle-') ? ['feature', 'refactoring'] : ['investigation']
  if (!m.triggers.length) m.triggers = [nm.replace(/^principle-/, '').split('-')[0]]
  if (!m.notWhen) m.notWhen = '任务不需要该技能时'
}


export function skillMeta(name) {
  const base = String(name || '').split('/')[0]
  const m = SKILL_META[base]
  return {
    name: String(name || ''),
    ...(m || M('', '')),
  }
}

// 技能去重：purpose 完全相同、或 triggers 集合完全相同的技能，视为功能重叠。
export function findDuplicateSkills(meta = SKILL_META) {
  const names = Object.keys(meta)
  const dups = []
  const byPurpose = new Map()
  const byTrig = new Map()
  for (const n of names) {
    const p = String(meta[n]?.purpose || '').trim().toLowerCase()
    if (p) { if (!byPurpose.has(p)) byPurpose.set(p, []); byPurpose.get(p).push(n) }
    const t = [...new Set((meta[n]?.triggers || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean))].sort().join('|')
    if (t) { if (!byTrig.has(t)) byTrig.set(t, []); byTrig.get(t).push(n) }
  }
  for (const [p, list] of byPurpose) if (list.length > 1) dups.push({ kind: 'purpose', value: p, names: list })
  for (const [t, list] of byTrig) if (list.length > 1) dups.push({ kind: 'triggers', value: t, names: list })
  return dups
}

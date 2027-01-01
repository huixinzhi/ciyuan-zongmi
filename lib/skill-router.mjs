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

export function skillMeta(name) {
  const base = String(name || '').split('/')[0]
  const m = SKILL_META[base]
  return {
    name: String(name || ''),
    ...(m || M('', '')),
  }
}

// 内嵌「提问引导」：需求模糊时先问清目标/交付物/范围/验收/注意，再开工。
const cleanText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const cut = (v, n) => { const t = cleanText(v); return t.length > n ? t.slice(0, n - 1) + '…' : t }

export function buildClarify(raw, opts = {}) {
  const text = cleanText(raw)
  const vague = opts.vague !== undefined
    ? Boolean(opts.vague)
    : (!text || text.length < 12 || /^(弄|改|做|看|帮|搞|继续|这个|那个|一下)/.test(text))
  const lower = text.toLowerCase()
  const has = (re) => re.test(text) || re.test(lower)
  const questions = []
  const DEF = {
    goal: 'full（一次做完，直接能用）',
    deliverable: 'code（能直接用的代码/文件）',
    constraints: 'local（只改当前项目，不动线上）',
    acceptance: 'test（测试通过并且能直接用）',
    notes: 'none（没有，按上面来）',
  }
  const SKIP = {
    goal: '按原话开工，可能做得过全或过少',
    deliverable: '默认交付代码/文件',
    constraints: '默认只改当前项目、不动线上',
    acceptance: '默认以测试通过为验收',
    notes: '没有额外注意事项',
  }
  const q = (id, question, options) => questions.push({ id, question, options, default: DEF[id] || '', skipEffect: SKIP[id] || '' })

  if (vague || !has(/(做|改|修|写|加|删|上传|发布|实现|完成|创建|生成|弄|整|配置|安装)/)) {
    q('goal', '目标是什么？要做到什么程度？', [
      { key: 'full', label: '一次做完，直接能用', desc: '按原话做完整版本' },
      { key: 'plan', label: '先给方案/思路再动手', desc: '先对齐方向' },
      { key: 'minimal', label: '先做最小可用版本', desc: '先能用再迭代' },
    ])
  }
  if (!has(/(文件|代码|脚本|文档|报告|目录|仓库|安装包|tgz|patch|补丁|页面|插件|按钮|接口|结果)/)) {
    q('deliverable', '最后要给你什么？', [
      { key: 'code', label: '能直接用的代码/文件' },
      { key: 'report', label: '说明/报告/方案' },
      { key: 'both', label: '代码 + 简短说明' },
    ])
  }
  if (!has(/(不要|别|只能|不能|不动|不改|保留|必须|限制|范围|只改|只做)/)) {
    q('constraints', '范围限制：哪些能动、哪些不能碰？', [
      { key: 'local', label: '只改当前项目，不动线上', desc: '本地可逆优先' },
      { key: 'all', label: '按需要改，但先备份' },
      { key: 'ask', label: '拿不准先问我' },
    ])
  }
  if (!has(/(测试|通过|验收|跑通|成功|回读|确认|能用|可用|效果)/)) {
    q('acceptance', '做到什么算完成？', [
      { key: 'test', label: '测试通过并且能直接用' },
      { key: 'demo', label: '跑通给我看一眼' },
      { key: 'confirm', label: '结果发我确认' },
    ])
  }
  q('notes', '还有什么特别要注意的？', [
    { key: 'none', label: '没有，按上面来' },
    { key: 'safe', label: '先备份，稳妥优先' },
    { key: 'other', label: '其他（我补充）' },
  ])

  const brief = {
    goal: cut(text || '（待补充）', 160),
    deliverable: '',
    constraints: '',
    acceptance: '',
    avoid: '',
    assumptions: '',
  }
  return {
    at: new Date().toISOString(), raw: cut(text, 400), vague,
    questions: questions.slice(0, 5), brief, confirmed: false, skipped: false,
  }
}

export function applyClarify(clarify, answers = {}) {
  if (!clarify || typeof clarify !== 'object') return clarify
  const brief = clarify.brief || { goal: '', deliverable: '', constraints: '', acceptance: '', avoid: '', assumptions: '' }
  const answerText = (v) => {
    if (v === null || v === undefined) return ''
    if (typeof v === 'string') return cleanText(v)
    if (typeof v === 'object') return cleanText(v.label || v.choice || v.text || v.value || '')
    return cleanText(v)
  }
  const map = answers && typeof answers === 'object' && !Array.isArray(answers) ? answers : {}
  const labelOf = (id) => {
    const q = (clarify.questions || []).find((x) => x.id === id)
    if (!q) return ''
    const v = map[id]
    if (typeof v === 'string') {
      const hit = (q.options || []).find((o) => o.key === v || o.label === v)
      return hit ? hit.label : v
    }
    return answerText(v)
  }
  const goalPick = labelOf('goal')
  if (goalPick) {
    brief.goal = brief.goal && brief.goal !== '（待补充）' ? `${brief.goal}（${goalPick}）` : goalPick
  }
  const deliverable = labelOf('deliverable'); if (deliverable) brief.deliverable = deliverable
  const constraints = labelOf('constraints'); if (constraints) brief.constraints = constraints
  const acceptance = labelOf('acceptance'); if (acceptance) brief.acceptance = acceptance
  const notes = labelOf('notes'); if (notes && notes !== '没有，按上面来') brief.assumptions = notes
  const free = answerText(map.free ?? map.other ?? '')
  if (free) brief.assumptions = [brief.assumptions, free].filter(Boolean).join('；')
  clarify.brief = brief
  clarify.confirmed = true
  clarify.answers = Object.fromEntries(Object.entries(map).map(([k, v]) => [k, answerText(v)]))
  return clarify
}

export function clarifySummary(clarify) {
  if (!clarify) return ''
  if (clarify.skipped) return '已跳过需求确认（按原话直接开工）'
  const b = clarify.brief || {}
  const parts = [clarify.confirmed ? '任务说明（已确认）' : '任务说明（草稿）']
  if (b.goal) parts.push('目标：' + cut(b.goal, 60))
  if (b.deliverable) parts.push('交付物：' + cut(b.deliverable, 40))
  if (b.constraints) parts.push('限制：' + cut(b.constraints, 40))
  if (b.acceptance) parts.push('验收：' + cut(b.acceptance, 40))
  if (b.avoid) parts.push('不碰：' + cut(b.avoid, 40))
  if (b.assumptions) parts.push('注意：' + cut(b.assumptions, 60))
  return parts.join('｜')
}

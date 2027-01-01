// 阶段摘要、复盘（Reflect/Correct）与决策记录（纯函数）。
const line = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()

export function buildStageSummary(s = {}, custom = '') {
  const goal = line(s.decision?.goal || s.lastUserText || '').slice(0, 80)
  const open = (s.tasks || []).filter((t) => t.state !== 'done')
  const done = (s.tasks || []).filter((t) => t.state === 'done')
  const next = open[0]
  const phases = [...new Set(open.map((t) => t.phase).filter(Boolean))]
  const parts = [
    `已完成：${done.length}/${(s.tasks || []).length}${done.length ? '（' + done.slice(-3).map((t) => line(t.title)).join('、') + '）' : ''}`,
    `当前状态：${phases.length ? phases.join('→') : (next ? next.title : '收尾')}；未完成 ${open.length} 件`,
    `重要决策：${line(s.decision?.text || '（无）').slice(0, 60)}`,
    `尚未解决：${open.slice(0, 3).map((t) => t.id + ' ' + line(t.title).slice(0, 30)).join('；') || '无'}`,
    `下一步：${next ? `${next.id} ${line(next.title).slice(0, 40)}（${next.phase || next.state}）` : '交付/复盘'}`,
    `关键文件/证据：${(s.tasks || []).filter((t) => t.evidence).slice(-3).map((t) => `${t.id}:${line(t.evidence).slice(0, 40)}`).join('；') || '（暂无）'}`,
  ]
  if (goal) parts.unshift(`目标：${goal}`)
  if (custom) parts.push(`补充：${custom}`)
  return { at: new Date().toISOString(), phase: next?.phase || '', text: parts.join('。') }
}

export function decisionRecord(s = {}) {
  const d = s.decision || {}
  const goal = line(d.goal || s.lastUserText || '').slice(0, 80)
  const text = line(d.text || '').slice(0, 100)
  const owners = [...new Set((s.tasks || []).map((t) => t.assignee).filter(Boolean))]
  const verified = (s.tasks || []).filter((t) => t.state === 'done' && t.evidence).length
  const openPred = (s.predictions || []).filter((p) => p.status === 'open').length
  const vetoes = (s.vetoes || []).filter((v) => v.status === 'active').length
  const openTasks = (s.tasks || []).filter((t) => t.state !== 'done').length
  return `为什么做：${goal || '（无）'}；当前方案：${text || '（无）'}；改判 ${s.amends || 0} 次；已记录决策 ${(s.decisions || []).length} 条；负责人：${owners.join('、') || '总秘'}；事实（带证据）${verified} 件；推断（待验证预测）${openPred} 条；已处理（生效否决）${vetoes} 条；未解决（未完成任务）${openTasks} 件；已验证 ${verified} 件带证据`
}

const LEVEL_LABEL = ['架构调整', '数据结构/接口调整', '程序级约束（lint/测试/检查）', '技能规则优化', '操作流程优化', '文档补充']

export function correctPlan(issues = []) {
  const list = (Array.isArray(issues) ? issues : []).filter(Boolean)
  const out = ['Correct（纠偏，按优先级从高到低，确认后才落长期规则）：']
  for (const it of list) out.push(`- ${line(it).slice(0, 80)} → 首选「${LEVEL_LABEL[0]}」，其次「${LEVEL_LABEL[2]}」`)
  if (!list.length) out.push('- 暂无重复问题需要纠偏；单次失误只记录不升级为规则')
  out.push('优先级：' + LEVEL_LABEL.join(' > '))
  return out.join('\n')
}

export function reflectReport(s = {}) {
  const tasks = s.tasks || []
  const done = tasks.filter((t) => t.state === 'done').length
  const reviews = s.reviews || []
  const preds = s.predictions || []
  const hit = preds.filter((p) => p.status === 'hit').length
  const miss = preds.filter((p) => p.status === 'miss').length
  const lines = [
    '复盘（待确认，确认后再转长期规则）：',
    `- 任务 ${done}/${tasks.length} 完成；复核 ${reviews.length} 次（${reviews.map((r) => r.verdict).join('/') || '无'}）；拦下 ${s.stats?.guardDenied || 0} 次；改判 ${s.amends || 0} 次；预测命中 ${hit}/证伪 ${miss}`,
  ]
  const fixes = []
  if ((s.stats?.guardDenied || 0) > 0) fixes.push('拦截重复出现→优先用程序约束/角色权限，不靠提示词')
  if ((s.amends || 0) > 1) fixes.push('改判多次→先补齐前置信息或明确验收标准')
  if (miss > 0) fixes.push('预测被证伪→把教训写进技能规则或测试')
  if (reviews.some((r) => r.verdict === 'reject')) fixes.push('复核被打回→先查根因（假设/边界），再补测试或程序约束')
  if (reviews.some((r) => r.verdict === 'conditional')) fixes.push('复核有条件通过→把整改项变成任务证据，确认后复验')
  if (tasks.some((t) => t.state === 'blocked')) fixes.push('任务被阻塞→补依赖或拆分任务，避免空转')
  if ((s.stats?.toolErrors || 0) > 2) fixes.push('工具错误偏多→检查参数/路径，把踩过的坑固化为检查或测试')
  if (!fixes.length) fixes.push('无明显重复问题；把有效做法固化为测试/脚本即可')
  for (const f of fixes) lines.push(`- 改进候选：${f}`)
  for (const l of correctPlan([]).split('\n')) lines.push(l)
  lines.push('- 原则：经验须用户确认后才写长期规则（zongmi_memory 确认后再 zongmi_profile）')
  return lines.join('\n')
}

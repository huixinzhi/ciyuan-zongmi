// 统一角色分类（从 lib/dispatch.mjs 原样迁出，dispatch 与 agents 共用同一 classifier）。
export const ROLE_PATTERNS = {
  architect: [/架构/, /设计/, /边界/, /接口设计/, /技术方案/, /architect/i, /design/i],
  reviewer: [/测试/, /验收/, /复核/, /审查/, /评审/, /检查/, /验证/, /review/i, /test/i],
  researcher: [/调研/, /研究/, /分析/, /对比/, /查证/, /收集/, /搜索/, /资料/, /research/i],
  writer: [/文档/, /说明/, /报告/, /文案/, /撰写/, /改写/, /readme/i, /指南/, /翻译/, /写作/],
  coder: [/代码/, /实现/, /开发/, /修复/, /重构/, /函数/, /模块/, /脚本/, /接口/, /bug/i, /fix/i, /程序/],
}
export const EXT_ROLE = {
  '.js': 'coder', '.mjs': 'coder', '.cjs': 'coder', '.ts': 'coder', '.tsx': 'coder', '.jsx': 'coder',
  '.py': 'coder', '.go': 'coder', '.rs': 'coder', '.java': 'coder', '.c': 'coder', '.cpp': 'coder', '.sh': 'coder',
  '.html': 'coder', '.css': 'coder', '.json': 'coder', '.yml': 'coder', '.yaml': 'coder', '.md': 'writer', '.txt': 'writer',
}
export const FALLBACK_ORDER = ['executor', 'coder', 'researcher', 'writer', 'architect', 'reviewer']
export const RISK_RE = /发布|上线|生产|支付|付款|删除|迁移|退款|对外|公开|不可逆/

export const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))
export const clip = (v, max) => {
  const t = str(v).replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, Math.max(0, max - 1)) + '…' : t
}
export const textOfTask = (t) => [t?.title, t?.detail, t?.acceptance, t?.input, t?.output].map(str).join(' ')

// 按任务内容（标题/详情/验收/输入输出/文件扩展名）给角色打分，取最高分。
export function classifyTask(task = {}) {
  const fields = [[str(task.title), 3], [str(task.detail), 2], [str(task.acceptance), 1], [str(task.input), 1], [str(task.output), 1]]
  const scores = {}
  for (const [role, patterns] of Object.entries(ROLE_PATTERNS)) {
    let n = 0
    for (const [text, weight] of fields) {
      if (!text) continue
      for (const re of patterns) if (re.test(text)) n += weight
    }
    scores[role] = n
  }
  for (const f of Array.isArray(task.files) ? task.files : []) {
    const ext = (String(f).toLowerCase().match(/\.[a-z0-9]+$/) || [''])[0]
    const role = EXT_ROLE[ext]
    if (role) scores[role] = (scores[role] || 0) + 1
  }
  let role = 'executor', best = 0
  for (const key of Object.keys(scores)) {
    if (scores[key] > best) { best = scores[key]; role = key }
  }
  return { role, scores, confidence: best }
}

export function roleForTask(task = {}) { return classifyTask(task).role }

export function assignRoles(tasks = [], { availableRoles = null } = {}) {
  const list = Array.isArray(tasks) ? tasks : []
  const available = Array.isArray(availableRoles) && availableRoles.length ? availableRoles : null
  const pick = (role) => {
    if (!available || available.includes(role)) return role
    for (const alt of FALLBACK_ORDER) if (available.includes(alt)) return alt
    return available[0]
  }
  return list.map((t, i) => ({
    index: i + 1,
    title: clip(t?.title || `任务 ${i + 1}`, 60),
    role: pick(roleForTask(t)),
  }))
}

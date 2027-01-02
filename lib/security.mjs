// 工具风险分类与 guard 异常兜底：高风险操作失败关闭，只读/低风险保留容错。

const LOW_TOOLS = new Set([
  'read', 'glob', 'grep', 'read_image',
  'list_mcp_resources', 'read_mcp_resource', 'list_mcp_resource_templates',
  'todo_write', 'web_search', 'x_search',
])
const EXEC_TOOLS = new Set(['bash', 'pwsh', 'terminal', 'terminal_job', 'terminal_send'])
const WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch', 'write_file', 'edit_file', 'copy_file', 'move_file', 'rename_file'])
const NETWORK_TOOLS = new Set(['web_fetch', 'fetch_url', 'download_file', 'read_page'])
const DELETE_TOOLS = new Set(['remove_file', 'delete_file', 'rm', 'rmdir'])
const PATTERNS = [
  [/(^|_)(db|sql|database)(_|$)|query|insert|upsert|delete_rows/i, 'db'],
  [/(deploy|publish|rollout|kubectl|helm|compose)/i, 'deploy'],
  [/(chmod|chown|user|role|permission|grant|policy|acl)/i, 'permission'],
]

export function classifyExec(exec) {
  const name = String(exec?.name || '')
  if (!name) return { name, level: 'unknown', high: true, categories: ['unknown'], known: false }
  if (name.startsWith('zongmi_') || name === 'zongmi') return { name, level: 'low', high: false, categories: ['read'], known: true }
  if (LOW_TOOLS.has(name)) return { name, level: 'low', high: false, categories: ['read'], known: true }
  const cats = []
  if (EXEC_TOOLS.has(name)) cats.push('exec')
  if (WRITE_TOOLS.has(name)) cats.push('write')
  if (NETWORK_TOOLS.has(name)) cats.push('network')
  if (DELETE_TOOLS.has(name)) cats.push('delete')
  for (const [re, cat] of PATTERNS) if (re.test(name) && !cats.includes(cat)) cats.push(cat)
  if (!cats.length) return { name, level: 'unknown', high: true, categories: ['unknown'], known: false }
  return { name, level: 'high', high: true, categories: cats, known: true }
}

export function guardErrorFallback(exec) {
  const risk = classifyExec(exec)
  if (!risk.high) return { allow: true }
  return {
    allow: false,
    reason: `【总秘·安全检查异常】guard 检查出错，已按失败关闭拒绝这次${risk.categories.join('/')}操作（工具 ${risk.name || '?'}）。请稍后重试；若持续失败请联系用户。`,
  }
}

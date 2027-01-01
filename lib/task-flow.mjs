// 总秘任务阶段模板与状态转移（P0-S4）。
export const TASK_STATES = ['todo', 'doing', 'review', 'done', 'blocked']

const ALLOWED = {
  todo: ['doing', 'review', 'done', 'blocked'],
  doing: ['todo', 'review', 'done', 'blocked'],
  review: ['doing', 'done', 'blocked'],
  blocked: ['todo', 'doing', 'review', 'done'],
  done: [],
}

export function canTaskTransition(from, to) {
  if (!TASK_STATES.includes(from) || !TASK_STATES.includes(to)) return false
  if (from === to) return true
  return (ALLOWED[from] || []).includes(to)
}

const SIMPLE = ['理解', '执行', '验证', '交付']
const COMPLEX = ['理解', '调查', '规划', '设计', '执行', '验证', '复核', '交付', '复盘']
const COMPLEX_TYPES = new Set(['multi-phase', 'autonomous-run', 'architecture', 'prototype', 'recovery'])

export function taskTemplateFor(taskType) {
  const phases = COMPLEX_TYPES.has(String(taskType || '')) ? COMPLEX : SIMPLE
  return phases.map((phase, i) => ({ phase, index: i + 1 }))
}

export function unmetDependencies(task, tasks = []) {
  if (!task || !Array.isArray(task.dependsOn) || !task.dependsOn.length) return []
  return task.dependsOn.filter((id) => {
    const dep = tasks.find((x) => x.id === id)
    return dep && dep.state !== 'done'
  })
}

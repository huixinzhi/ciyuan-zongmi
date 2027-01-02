// 总秘任务 DAG 调度纯函数（供 index.js 的 zongmi_task 接线）。
// 任务结构：{ id, state, dependsOn?, cancelled?, note?, ... }；dependsOn 缺省视为 []。
// 约定：
// - state 沿用任务状态机 todo / doing / review / done / blocked（兼容 failed）。
// - 取消 = state 置 blocked + cancelled: true，note 以「已取消：」开头。
// - 所有导出函数均为纯函数：不修改入参，返回独立副本。
// - 未知依赖一律视为「未完成」。

const clone = (value) => structuredClone(value)

function normalizeTasks(tasks) {
  return Array.isArray(tasks) ? tasks.filter((t) => t && typeof t === 'object' && !Array.isArray(t)) : []
}

function idOf(task) {
  return String(task?.id ?? '')
}

function depsOf(task) {
  const raw = task && Array.isArray(task.dependsOn) ? task.dependsOn : []
  return raw.filter((d) => d !== null && d !== undefined).map((d) => String(d))
}

function uniqueStrings(list) {
  const out = []
  const seen = new Set()
  for (const item of list) {
    const s = String(item)
    if (!seen.has(s)) {
      seen.add(s)
      out.push(s)
    }
  }
  return out
}

function firstById(tasks) {
  const map = new Map()
  for (const t of tasks) {
    const id = idOf(t)
    if (!map.has(id)) map.set(id, t)
  }
  return map
}

// 计算某任务尚未完成的依赖 id：依赖不存在（未知依赖）或状态不是 done 都算未完成；按 dependsOn 顺序去重。
function waitingFor(task, byId) {
  const waiting = []
  const seen = new Set()
  for (const dep of depsOf(task)) {
    if (seen.has(dep)) continue
    seen.add(dep)
    const depTask = byId.get(dep)
    if (!depTask || depTask.state !== 'done') waiting.push(dep)
  }
  return waiting
}

/**
 * 校验任务依赖图。
 * 返回 { ok, cycles, unknownDeps, selfDeps, duplicateIds }：
 * - ok：四个问题列表都为空时为 true。
 * - cycles：长度 ≥2 的互依赖环，每个环是闭合的 id 数组（如 ['T1','T2','T1']），已按首次出现顺序规范起点并去重；
 *   自依赖不算在这里，只进 selfDeps。
 * - unknownDeps / selfDeps：[{ taskId, depId }]。
 * - duplicateIds：重复出现的任务 id（按首次出现顺序去重）。
 */
export function validateDag(tasks) {
  const list = normalizeTasks(tasks)
  const ids = new Set()
  const counts = new Map()
  const order = new Map()
  for (const t of list) {
    const id = idOf(t)
    ids.add(id)
    if (!order.has(id)) order.set(id, order.size)
    counts.set(id, (counts.get(id) || 0) + 1)
  }
  const duplicateIds = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id)

  const unknownDeps = []
  const selfDeps = []
  for (const t of list) {
    const id = idOf(t)
    for (const dep of uniqueStrings(depsOf(t))) {
      if (dep === id) selfDeps.push({ taskId: id, depId: dep })
      else if (!ids.has(dep)) unknownDeps.push({ taskId: id, depId: dep })
    }
  }

  // 邻接表方向：任务 → 它依赖的任务；重复 id 的边合并。
  const graph = new Map()
  for (const id of ids) graph.set(id, [])
  for (const t of list) {
    const id = idOf(t)
    const adj = graph.get(id)
    for (const dep of uniqueStrings(depsOf(t))) {
      if (dep !== id && ids.has(dep) && !adj.includes(dep)) adj.push(dep)
    }
  }

  // DFS 三色找环：0 未访问 / 1 在栈上 / 2 已完成。
  const color = new Map()
  const stack = []
  const cycles = []
  const seenCycles = new Set()
  const visit = (id) => {
    color.set(id, 1)
    stack.push(id)
    for (const next of graph.get(id) || []) {
      const c = color.get(next) || 0
      if (c === 1) {
        const start = stack.indexOf(next)
        if (start < 0) continue
        const ring = stack.slice(start)
        // 以首次出现顺序最小的节点为环起点做规范化，避免同一环从不同入口重复报出。
        let best = 0
        for (let i = 1; i < ring.length; i++) {
          if ((order.get(ring[i]) ?? 0) < (order.get(ring[best]) ?? 0)) best = i
        }
        const rotated = [...ring.slice(best), ...ring.slice(0, best)]
        const closed = [...rotated, rotated[0]]
        const key = closed.join('→')
        if (!seenCycles.has(key)) {
          seenCycles.add(key)
          cycles.push(closed)
        }
      } else if (c === 0) {
        visit(next)
      }
    }
    stack.pop()
    color.set(id, 2)
  }
  for (const id of graph.keys()) {
    if (!color.get(id)) visit(id)
  }

  return {
    ok: !cycles.length && !unknownDeps.length && !selfDeps.length && !duplicateIds.length,
    cycles,
    unknownDeps,
    selfDeps,
    duplicateIds,
  }
}

/**
 * 按依赖分层给出并行波次（静态拓扑分层，与任务 state 无关）。
 * 返回 { waves, unscheduled }：
 * - waves：任务 id 的二维数组，同一波次可并行，层内顺序按输入顺序；第 0 层为无依赖任务。
 * - unscheduled：无法进入波次的任务 id（按输入顺序去重）：未知依赖、自依赖、重复 id 的任务，
 *   以及环上和依赖环（或依赖上述不可调度任务）的任务。
 */
export function taskWaves(tasks) {
  const list = normalizeTasks(tasks)
  const order = new Map()
  const counts = new Map()
  for (const t of list) {
    const id = idOf(t)
    if (!order.has(id)) order.set(id, order.size)
    counts.set(id, (counts.get(id) || 0) + 1)
  }
  const dupIds = new Set([...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id))
  const first = firstById(list)
  const allIds = new Set(first.keys())

  // 候选：唯一、非空 id，且没有自依赖、没有未知依赖。
  const candidate = new Map()
  for (const [id, t] of first) {
    if (!id || dupIds.has(id)) continue
    const deps = uniqueStrings(depsOf(t))
    if (deps.some((d) => d === id || !allIds.has(d))) continue
    candidate.set(id, deps)
  }

  // 迭代剔除：只要有一条依赖不在候选里，该任务也无法调度（向下游传播）。
  let changed = true
  while (changed) {
    changed = false
    for (const [id, deps] of [...candidate]) {
      if (deps.some((d) => !candidate.has(d))) {
        candidate.delete(id)
        changed = true
      }
    }
  }

  // Kahn 分层：剩余依赖数归零时进入下一波；环上任务永远归不了零。
  const remaining = new Map()
  const dependents = new Map()
  for (const id of candidate.keys()) {
    remaining.set(id, 0)
    dependents.set(id, [])
  }
  for (const [id, deps] of candidate) {
    remaining.set(id, deps.length)
    for (const d of deps) dependents.get(d).push(id)
  }

  let layer = []
  for (const id of first.keys()) {
    if (candidate.has(id) && remaining.get(id) === 0) layer.push(id)
  }
  const waves = []
  const scheduled = new Set()
  while (layer.length) {
    waves.push(layer)
    const next = []
    for (const id of layer) {
      scheduled.add(id)
      for (const dep of dependents.get(id) || []) {
        const left = remaining.get(dep) - 1
        remaining.set(dep, left)
        if (left === 0) next.push(dep)
      }
    }
    next.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
    layer = next
  }

  const unscheduled = []
  const seen = new Set()
  for (const t of list) {
    const id = idOf(t)
    if (seen.has(id) || scheduled.has(id)) continue
    seen.add(id)
    unscheduled.push(id)
  }
  return { waves, unscheduled }
}

/**
 * 可启动的 todo 任务（深拷贝数组，顺序按输入）：未取消，且无依赖或依赖全部 done。
 * 未知依赖视为未完成，不算 ready。
 */
export function readyTasks(tasks) {
  const list = normalizeTasks(tasks)
  const byId = firstById(list)
  return clone(list.filter((t) => t.state === 'todo' && t.cancelled !== true && waitingFor(t, byId).length === 0))
}

/**
 * 返回 { taskId: waitingIds[] } 映射：只列未完成（state !== 'done'）且存在未完成依赖的任务；
 * waitingIds 按 dependsOn 顺序去重，未知依赖也算未完成。
 */
export function blockedTasks(tasks) {
  const list = normalizeTasks(tasks)
  const byId = firstById(list)
  const out = {}
  for (const t of list) {
    if (t.state === 'done') continue
    const waiting = waitingFor(t, byId)
    if (!waiting.length) continue
    const id = idOf(t)
    if (!id) continue
    if (!out[id]) out[id] = []
    for (const w of waiting) {
      if (!out[id].includes(w)) out[id].push(w)
    }
  }
  return out
}

/**
 * 检查指定任务当前能否启动，返回 { ok, waiting, reason }。
 * 判定：任务必须存在、未完成、未取消，且所有依赖均为 done（未知依赖视为未完成）。
 * 未完成且未取消的任务（todo / doing / review / blocked）都按同一依赖条件检查，供「明确要求启动」时使用。
 * 成功时 reason 为 ''；任务不存在 / 已完成 / 已取消 / 依赖未完成时 ok=false 并给出原因。
 */
export function canStartTask(tasks, id) {
  const list = normalizeTasks(tasks)
  const byId = firstById(list)
  const key = String(id ?? '')
  const task = list.find((t) => idOf(t) === key)
  if (!task) return { ok: false, waiting: [], reason: `任务不存在：${id}` }
  if (task.state === 'done') return { ok: false, waiting: [], reason: `任务已完成：${task.id}` }
  const waiting = waitingFor(task, byId)
  if (task.cancelled === true) return { ok: false, waiting, reason: `任务已取消，需先重试：${task.id}` }
  if (waiting.length) return { ok: false, waiting, reason: `依赖未完成：${waiting.join('、')}` }
  return { ok: true, waiting: [], reason: '' }
}

/**
 * 重试后应处的状态：blocked / failed / cancelled 或 cancelled===true 的任务回到 'todo'；
 * 其它状态原样返回（state 缺省视为 'todo'）；task 非对象时返回 null。
 */
export function nextStateAfterRetry(task) {
  if (!task || typeof task !== 'object') return null
  const state = typeof task.state === 'string' && task.state ? task.state : 'todo'
  if (task.cancelled === true || state === 'blocked' || state === 'failed' || state === 'cancelled') return 'todo'
  return state
}

/**
 * 重试任务，返回 { ok, tasks, task, reason }。
 * 仅失败 / 阻塞 / 已取消（cancelled===true 或 state=cancelled）的任务可重试：state 回到 'todo' 并清除 cancelled 字段。
 * 成功：tasks 是深拷贝后的新数组，task 是其中对应对象，reason 为 ''。
 * 失败：ok=false，task=null，tasks 是原列表的深拷贝副本（与原数组隔离），reason 说明原因。
 */
export function retryTask(tasks, id) {
  const list = normalizeTasks(tasks)
  const key = String(id ?? '')
  const idx = list.findIndex((t) => idOf(t) === key)
  if (idx < 0) return { ok: false, tasks: clone(list), task: null, reason: `任务不存在：${id}` }
  const cur = list[idx]
  const retryable = cur.cancelled === true || cur.state === 'blocked' || cur.state === 'failed' || cur.state === 'cancelled'
  if (!retryable) {
    const why = cur.state === 'done'
      ? `已完成的任务不能重试：${cur.id}`
      : `当前状态 ${cur.state || '未知'} 不能重试（仅失败/阻塞/已取消任务可重试）：${cur.id}`
    return { ok: false, tasks: clone(list), task: null, reason: why }
  }
  const next = clone(list)
  const task = next[idx]
  task.state = nextStateAfterRetry(cur) || 'todo'
  delete task.cancelled
  return { ok: true, tasks: next, task, reason: '' }
}

/**
 * 取消任务，返回 { ok, tasks, task, reason }。
 * 已完成或已取消的任务不能取消。未完成任务取消后：state 置 'blocked'、cancelled=true、note 加前缀「已取消：」（保留原 note）。
 * 成功：tasks 是深拷贝后的新数组，task 是其中对应对象，reason 为 ''。
 * 失败：ok=false，task=null，tasks 是原列表的深拷贝副本，reason 说明原因。原 tasks 及其任务对象不会被修改。
 */
export function cancelTask(tasks, id) {
  const list = normalizeTasks(tasks)
  const key = String(id ?? '')
  const idx = list.findIndex((t) => idOf(t) === key)
  if (idx < 0) return { ok: false, tasks: clone(list), task: null, reason: `任务不存在：${id}` }
  const cur = list[idx]
  if (cur.state === 'done') return { ok: false, tasks: clone(list), task: null, reason: `已完成的任务不能取消：${cur.id}` }
  if (cur.cancelled === true) return { ok: false, tasks: clone(list), task: null, reason: `任务已取消：${cur.id}` }
  const next = clone(list)
  const task = next[idx]
  task.state = 'blocked'
  task.cancelled = true
  task.note = '已取消：' + (typeof task.note === 'string' ? task.note : '')
  return { ok: true, tasks: next, task, reason: '' }
}

/**
 * 生成检查点 { v: 1, at, tasks }：at 为 ISO 时间字符串，tasks 是入参任务数组的深拷贝（与入参完全隔离）。
 */
export function checkpoint(tasks) {
  return { v: 1, at: new Date().toISOString(), tasks: clone(Array.isArray(tasks) ? tasks : []) }
}

/**
 * 从检查点恢复，返回 { ok, tasks, reason }。
 * 结构校验：cp 为对象、v===1、tasks 为数组、每个任务是对象、id 为非空字符串、
 * state 若存在必须是字符串、dependsOn 若存在必须是字符串数组；缺 dependsOn 时补 []。
 * 成功返回深拷贝后的任务数组（与 cp 隔离）；失败时 tasks 为 [] 并给出 reason。
 */
export function restoreCheckpoint(cp) {
  const fail = (reason) => ({ ok: false, tasks: [], reason })
  if (!cp || typeof cp !== 'object' || Array.isArray(cp)) return fail('检查点格式无效：需要对象')
  if (cp.v !== 1) return fail(`不支持的检查点版本：${String(cp.v)}`)
  if (!Array.isArray(cp.tasks)) return fail('检查点缺少 tasks 数组')
  let list
  try {
    list = clone(cp.tasks)
  } catch {
    return fail('检查点数据无法复制')
  }
  for (const t of list) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return fail('检查点里的任务必须是对象')
    if (typeof t.id !== 'string' || !t.id.trim()) return fail('检查点里的任务缺少有效 id')
    if (t.state !== undefined && typeof t.state !== 'string') return fail(`任务 ${t.id} 的 state 必须是字符串`)
    if (t.dependsOn !== undefined) {
      if (!Array.isArray(t.dependsOn)) return fail(`任务 ${t.id} 的 dependsOn 必须是数组`)
      if (t.dependsOn.some((d) => typeof d !== 'string')) return fail(`任务 ${t.id} 的 dependsOn 只能包含字符串`)
    } else {
      t.dependsOn = []
    }
  }
  return { ok: true, tasks: list, reason: '' }
}

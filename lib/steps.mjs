// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·树形步骤：1 / 1.1 / 1.2 编号 + todo/doing/done/failed/verify 状态。
// 纯函数：返回新数组，不修改入参；持久化由 index.js 的会话状态负责。

export const STEP_STATES = ['todo', 'doing', 'done', 'failed', 'verify']
export const STEP_LABEL = { todo: '待执行', doing: '执行中', done: '已完成', failed: '失败', verify: '待验证' }
export const MAX_STEPS = 80

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const clip = (v, max) => {
  const t = str(v).replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, Math.max(0, max - 1)) + '…' : t
}
const now = () => new Date().toISOString()
const ID_RE = /^\d+(?:\.\d+)*$/

const segmentsOf = (id) => str(id).split('.').map((x) => parseInt(x, 10) || 0)
export function compareStepIds(a, b) {
  const sa = segmentsOf(a), sb = segmentsOf(b)
  for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
    const x = sa[i] ?? -1, y = sb[i] ?? -1
    if (x !== y) return x - y
  }
  return 0
}

function cloneStep(step) {
  return {
    id: step.id, parent: step.parent || '', title: clip(step.title, 80),
    status: STEP_STATES.includes(step.status) ? step.status : 'todo',
    note: clip(step.note || '', 200), evidence: clip(step.evidence || '', 400),
    attempt: Math.max(0, Math.floor(Number(step.attempt) || 0)),
    createdAt: typeof step.createdAt === 'string' ? step.createdAt : now(),
    updatedAt: typeof step.updatedAt === 'string' ? step.updatedAt : now(),
  }
}

export function sortSteps(steps) {
  return [...(Array.isArray(steps) ? steps : [])].sort((a, b) => compareStepIds(a.id, b.id))
}

export function validateSteps(steps) {
  const list = Array.isArray(steps) ? steps : []
  const errors = []
  const ids = new Set()
  for (const s of list) {
    if (!s || typeof s !== 'object') { errors.push('非法步骤项'); continue }
    if (!ID_RE.test(s.id || '')) errors.push(`非法编号：${s.id}`)
    if (ids.has(s.id)) errors.push(`编号重复：${s.id}`)
    ids.add(s.id)
    if (!STEP_STATES.includes(s.status)) errors.push(`非法状态：${s.id} ${s.status}`)
    if (s.parent && !ids.has(s.parent)) errors.push(`父步骤不存在：${s.parent}`)
  }
  return errors
}

export function normalizeSteps(raw) {
  const seen = new Set()
  const out = []
  for (const s of Array.isArray(raw) ? raw : []) {
    if (!s || typeof s !== 'object' || !ID_RE.test(str(s.id)) || seen.has(String(s.id))) continue
    const parent = str(s.parent)
    if (parent && !ID_RE.test(parent)) continue
    seen.add(String(s.id))
    out.push(cloneStep({ ...s, id: String(s.id), parent }))
    if (out.length >= MAX_STEPS) break
  }
  return sortSteps(out)
}

function replace(steps, id, patch) {
  return (Array.isArray(steps) ? steps : []).map((s) => (s.id === id ? { ...s, ...patch, updatedAt: now() } : s))
}
function mustGet(steps, id) {
  const s = (Array.isArray(steps) ? steps : []).find((x) => x.id === id)
  if (!s) throw new Error(`步骤 ${id} 不存在`)
  return s
}
export function findStep(steps, id) { return (Array.isArray(steps) ? steps : []).find((x) => x.id === id) || null }
function childrenOf(steps, id) { return (Array.isArray(steps) ? steps : []).filter((x) => x.parent === id) }

function nextIdFor(steps, parent) {
  const list = Array.isArray(steps) ? steps : []
  if (parent) {
    if (!list.some((x) => x.id === parent)) throw new Error(`父步骤 ${parent} 不存在`)
    const base = parent.split('.').length
    let max = 0
    for (const s of list) {
      if (s.parent !== parent) continue
      const seg = segmentsOf(s.id)
      if (seg.length === base + 1) max = Math.max(max, seg[seg.length - 1])
    }
    return `${parent}.${max + 1}`
  }
  let max = 0
  for (const s of list) {
    const seg = segmentsOf(s.id)
    if (seg.length === 1) max = Math.max(max, seg[0])
  }
  return String(max + 1)
}

export function addStep(steps, { title = '', parent = '', note = '' } = {}) {
  const list = Array.isArray(steps) ? steps : []
  const t = clip(title, 80)
  if (!t) throw new Error('缺步骤标题：title 必填')
  if (list.length >= MAX_STEPS) throw new Error(`步骤数已达上限 ${MAX_STEPS}`)
  const id = nextIdFor(list, parent || '')
  const step = cloneStep({ id, parent: parent || '', title: t, status: 'todo', note, attempt: 0, createdAt: now(), updatedAt: now() })
  return { steps: sortSteps([...list, step]), step }
}

export function startStep(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status === 'doing') throw new Error(`步骤 ${id} 已在执行中（不重复执行）`)
  if (s.status === 'done') throw new Error(`步骤 ${id} 已完成，不重复执行`)
  if (s.status === 'verify') throw new Error(`步骤 ${id} 待验证：先 zongmi_steps verify`)
  let out = replace(list, id, { status: 'doing', attempt: (s.attempt || 0) + 1 })
  // 父步骤还是 todo 时自动置为 doing，保持树状态自洽。
  let p = s.parent
  while (p) {
    const parentStep = out.find((x) => x.id === p)
    if (parentStep && parentStep.status === 'todo') out = replace(out, p, { status: 'doing', attempt: (parentStep.attempt || 0) + 1 })
    p = parentStep?.parent || ''
  }
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function doneStep(steps, id, { note = '', evidence = '' } = {}) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status === 'done') throw new Error(`步骤 ${id} 已完成（不重复交付）`)
  if (s.status !== 'doing' && s.status !== 'verify') throw new Error(`步骤 ${id} 当前是「${STEP_LABEL[s.status] || s.status}」，先 start 再 done`)
  const pending = childrenOf(list, id).filter((c) => c.status !== 'done')
  if (pending.length) throw new Error(`子步骤未完成，不能完成父步骤：${pending.map((c) => c.id).join('、')}`)
  const out = replace(list, id, { status: 'done', note: clip(note || s.note, 200), evidence: clip(evidence || s.evidence, 400) })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function requestVerify(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status === 'verify') return { steps: sortSteps(list), step: s }
  if (s.status !== 'doing') throw new Error(`步骤 ${id} 当前是「${STEP_LABEL[s.status] || s.status}」，只有执行中的步骤可送验`)
  const pending = childrenOf(list, id).filter((c) => c.status !== 'done')
  if (pending.length) throw new Error(`子步骤未完成，不能送验：${pending.map((c) => c.id).join('、')}`)
  const out = replace(list, id, { status: 'verify' })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function verifyStep(steps, id, { pass = true, evidence = '', note = '' } = {}) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status !== 'verify') throw new Error(`步骤 ${id} 当前是「${STEP_LABEL[s.status] || s.status}」，先把执行中的步骤送验`)
  if (pass) {
    if (!clip(evidence || s.evidence, 400)) throw new Error(`步骤 ${id} 通过验收必须有证据：传 evidence（命令输出/文件路径/diff）`)
    const out = replace(list, id, { status: 'done', evidence: clip(evidence || s.evidence, 400), note: clip(note || s.note, 200) })
    return { steps: sortSteps(out), step: findStep(out, id) }
  }
  const out = replace(list, id, { status: 'failed', note: clip(note || s.note, 200) })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function failStep(steps, id, { note = '' } = {}) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status !== 'doing' && s.status !== 'verify') throw new Error(`步骤 ${id} 当前是「${STEP_LABEL[s.status] || s.status}」，不能标失败`)
  const out = replace(list, id, { status: 'failed', note: clip(note || s.note, 200) })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function retryStep(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status !== 'failed') throw new Error(`步骤 ${id} 只有失败才能重试（当前：${STEP_LABEL[s.status] || s.status}）`)
  const out = replace(list, id, { status: 'doing', attempt: (s.attempt || 0) + 1 })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function removeStep(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (childrenOf(list, id).length) throw new Error(`步骤 ${id} 还有子步骤，先删子步骤`)
  if (s.status === 'done') throw new Error(`步骤 ${id} 已完成，不删除记录`)
  return { steps: sortSteps(list.filter((x) => x.id !== id)), step: s }
}

export function stepProgress(steps) {
  const list = Array.isArray(steps) ? steps : []
  const counts = { total: list.length, todo: 0, doing: 0, done: 0, failed: 0, verify: 0 }
  for (const s of list) counts[s.status] = (counts[s.status] || 0) + 1
  counts.percent = list.length ? Math.round((counts.done / list.length) * 100) : 0
  return counts
}

export function renderSteps(steps) {
  const list = sortSteps(normalizeSteps(steps))
  if (!list.length) return '（还没有步骤）'
  const lines = []
  for (const s of list) {
    const depth = s.id.split('.').length - 1
    const indent = '  '.repeat(depth)
    lines.push(`${indent}[${s.id}] ${s.title}（${STEP_LABEL[s.status] || s.status}${s.attempt > 1 ? `，第 ${s.attempt} 次尝试` : ''}）`)
  }
  const p = stepProgress(list)
  lines.push(`进度：${p.done}/${p.total} 完成（${p.percent}%）` + (p.failed ? ` · 失败 ${p.failed}` : '') + (p.verify ? ` · 待验证 ${p.verify}` : ''))
  return lines.join('\n')
}

export function checkpointSteps(steps) { return JSON.parse(JSON.stringify(normalizeSteps(steps))) }
export function restoreSteps(cp) { return normalizeSteps(Array.isArray(cp) ? cp : []) }

// 任务验收通过时联动步骤：todo/failed → start → 送验 → 凭证据通过；有未完成子步骤时返回 ok:false。
export function completeStepFromTask(steps, stepId, { evidence = '', note = '' } = {}) {
  let list = normalizeSteps(steps)
  const s = list.find((x) => x.id === stepId)
  if (!s) return { steps: list, ok: false, reason: `步骤 ${stepId} 不存在` }
  if (s.status === 'done') return { steps: list, ok: true, done: true }
  try {
    if (s.status === 'todo' || s.status === 'failed') list = startStep(list, stepId).steps
    const cur = findStep(list, stepId)
    if (cur.status === 'doing') list = requestVerify(list, stepId).steps
    list = verifyStep(list, stepId, { pass: true, evidence: clip(evidence, 400) || '任务验收通过', note }).steps
    return { steps: list, ok: true, done: true }
  } catch (e) {
    return { steps: list, ok: false, reason: e?.message ?? String(e) }
  }
}

// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·树形步骤（WBS：固定 12 个一级步骤 + 可选二级/三级）：
// 1 / 1.1 / 1.1.1 编号 + todo/doing/done/failed/verify 状态。
// 纯函数：返回新数组，不修改入参；持久化由 index.js 的会话状态负责。

export const STEP_STATES = ['todo', 'doing', 'done', 'failed', 'verify']
export const STEP_LABEL = { todo: '待执行', doing: '执行中', done: '已完成', failed: '失败', verify: '待验证' }
export const MAX_STEPS = 80
export const WBS_TOP_COUNT = 12
export const WBS_STEPS = Object.freeze([
  { id: '1', title: '理解需求' },
  { id: '2', title: '调研现状' },
  { id: '3', title: '方案设计' },
  { id: '4', title: '任务拆解' },
  { id: '5', title: '执行实施' },
  { id: '6', title: '自测验证' },
  { id: '7', title: '独立复核' },
  { id: '8', title: '修复整改' },
  { id: '9', title: '集成验证' },
  { id: '10', title: '文档交付' },
  { id: '11', title: '用户验收' },
  { id: '12', title: '复盘归档' },
])
const DECOMPS = ['', 'split', 'work-package']

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const clip = (v, max) => {
  const t = str(v).replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, Math.max(0, max - 1)) + '…' : t
}
const now = () => new Date().toISOString()
const ID_RE = /^\d+(?:\.\d+)*$/
const validTop = (id) => /^\d+$/.test(str(id)) && Number(id) >= 1 && Number(id) <= WBS_TOP_COUNT

const segmentsOf = (id) => str(id).split('.').map((x) => parseInt(x, 10) || 0)
const depthOf = (id) => str(id).split('.').length
export function compareStepIds(a, b) {
  const sa = segmentsOf(a), sb = segmentsOf(b)
  for (let i = 0; i < Math.max(sa.length, sb.length); i++) {
    const x = sa[i] ?? -1, y = sb[i] ?? -1
    if (x !== y) return x - y
  }
  return 0
}

function cloneStep(step) {
  const out = {
    id: step.id, parent: step.parent || '', title: clip(step.title, 80),
    status: STEP_STATES.includes(step.status) ? step.status : 'todo',
    note: clip(step.note || '', 200), evidence: clip(step.evidence || '', 400),
    attempt: Math.max(0, Math.floor(Number(step.attempt) || 0)),
    createdAt: typeof step.createdAt === 'string' ? step.createdAt : now(),
    updatedAt: typeof step.updatedAt === 'string' ? step.updatedAt : now(),
    description: clip(step.description || '', 1000),
    deliverable: clip(step.deliverable || '', 300),
    acceptance: clip(step.acceptance || '', 400),
    dependsOn: Array.isArray(step.dependsOn) ? step.dependsOn.map((x) => clip(String(x), 20)).filter(Boolean).slice(0, 8) : [],
    decomposition: DECOMPS.includes(step.decomposition) ? step.decomposition : '',
  }
  if (typeof step.verified === 'boolean') out.verified = step.verified
  if (str(step.legacyId)) out.legacyId = clip(step.legacyId, 20)
  return out
}

export function sortSteps(steps) {
  return [...(Array.isArray(steps) ? steps : [])].sort((a, b) => compareStepIds(a.id, b.id))
}

export function validateSteps(steps) {
  const list = Array.isArray(steps) ? steps : []
  const errors = []
  const byId = new Map()
  if (list.length > MAX_STEPS) errors.push(`步骤总数超过上限 ${MAX_STEPS}：${list.length}`)
  for (const s of list) {
    if (!s || typeof s !== 'object') { errors.push('非法步骤项'); continue }
    const id = str(s.id)
    if (!ID_RE.test(id)) errors.push(`非法编号：${s.id}`)
    if (byId.has(id)) errors.push(`编号重复：${id}`)
    else byId.set(id, s)
    if (!STEP_STATES.includes(s.status)) errors.push(`非法状态：${id} ${s.status}`)
    const depth = depthOf(id)
    if (depth > 3) errors.push(`层级过深（只允许三级）：${id}`)
    if (depth === 1) {
      if (!validTop(id)) errors.push(`一级编号越界（只允许 1..${WBS_TOP_COUNT}）：${id}`)
      if (str(s.parent)) errors.push(`一级步骤不应有父节点：${id}`)
    }
  }
  for (const s of list) {
    if (!s || typeof s !== 'object') continue
    const id = str(s.id)
    const depth = depthOf(id)
    if (depth > 1) {
      const parent = str(s.parent)
      if (!parent) { errors.push(`孤儿步骤（缺父节点）：${id}`); continue }
      if (!byId.has(parent)) errors.push(`父步骤不存在：${parent}（${id}）`)
      const expectParent = id.split('.').slice(0, -1).join('.')
      if (expectParent !== parent) errors.push(`父子前缀不一致：${id} 的父应为 ${expectParent || '(根)'}，实际 ${parent}`)
    }
    // 父子环检测：沿 parent 链走，回到自己即循环。
    let cur = str(s.parent)
    const seen = new Set([id])
    let guard = 0
    while (cur) {
      if (seen.has(cur)) { errors.push(`循环父子关系：${id}`); break }
      seen.add(cur)
      const p = byId.get(cur)
      if (!p) break
      cur = str(p.parent)
      if (++guard > MAX_STEPS) { errors.push(`父子链异常过长：${id}`); break }
    }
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

// 补齐缺失的固定 12 个一级步骤（只用于展示/进度，不自动写盘；已有步骤的标题/状态原样保留）。
export function ensureWbsSteps(steps) {
  const list = normalizeSteps(steps)
  const have = new Set(list.map((s) => String(s.id)))
  const out = [...list]
  for (const def of WBS_STEPS) {
    if (have.has(def.id)) continue
    out.push(cloneStep({ id: def.id, parent: '', title: def.title, status: 'todo', attempt: 0, createdAt: now(), updatedAt: now() }))
  }
  return sortSteps(out)
}

// 按真实 parent 链收集后代（不再用编号前缀假判层级）。
function collectDescendants(list, rootId) {
  const byParent = new Map()
  for (const s of list) {
    const p = str(s.parent)
    if (!p) continue
    const arr = byParent.get(p)
    if (arr) arr.push(s)
    else byParent.set(p, [s])
  }
  const out = []
  const seen = new Set([str(rootId)])
  const queue = [str(rootId)]
  while (queue.length) {
    const cur = queue.shift()
    for (const c of byParent.get(cur) || []) {
      const cid = str(c.id)
      if (seen.has(cid)) continue
      seen.add(cid)
      out.push(c)
      queue.push(cid)
    }
  }
  return out
}

// 结构强制（写入前/加载时统一走这里）：12 一级齐全并固定名称、子步骤 parent 与编号一致、
// 缺中间父补齐、旧 13+ 顶级迁移。能安全修就修并返回 repairs 报告，不静默忽略。
export function ensureWbsStructure(raw) {
  const repairs = []
  const input = Array.isArray(raw) ? raw : []
  const counts = new Map()
  for (const s of input) if (s && s.id != null) counts.set(String(s.id), (counts.get(String(s.id)) || 0) + 1)
  for (const [id, n] of counts) if (n > 1) repairs.push(`重复编号 ${id}（保留首个，丢弃 ${n - 1} 个重复项）`)
  let steps = normalizeSteps(input)
  const mig = migrateLegacySteps(steps)
  if (mig.changed) { repairs.push('旧 13+ 顶级已迁移为 1..12 下的层级'); steps = mig.steps }
  steps = ensureWbsSteps(steps)
  steps = steps.map((s) => {
    const def = WBS_STEPS.find((w) => w.id === str(s.id))
    if (!def || s.title === def.title) return s
    repairs.push(`一级标题固定：${s.id}（${s.title} → ${def.title}）`)
    return { ...s, title: def.title }
  })
  const have = new Set(steps.map((s) => str(s.id)))
  const extra = []
  for (const s of [...steps]) {
    const id = str(s.id)
    if (depthOf(id) <= 1) continue
    const expect = id.split('.').slice(0, -1).join('.')
    if (str(s.parent) !== expect) repairs.push(`修正 parent：${id}（${str(s.parent) || '空'} → ${expect}）`)
    if (!have.has(expect)) {
      if (steps.length + extra.length >= MAX_STEPS) { repairs.push(`无法补齐缺失父节点（已达 ${MAX_STEPS} 上限）：${expect}`); continue }
      const topDef = WBS_STEPS.find((w) => w.id === expect)
      const title = topDef ? topDef.title : `子步骤 ${expect}`
      extra.push(cloneStep({ id: expect, parent: expect.split('.').slice(0, -1).join('.'), title, status: 'todo', attempt: 0 }))
      have.add(expect)
      repairs.push(`补齐缺失父节点：${expect}`)
    }
  }
  const fixed = [...steps, ...extra].map((s) => {
    const id = str(s.id)
    if (depthOf(id) <= 1) return str(s.parent) ? { ...s, parent: '' } : s
    const expect = id.split('.').slice(0, -1).join('.')
    return str(s.parent) === expect ? s : { ...s, parent: expect }
  })
  const seen = new Set()
  const out = []
  for (const s of sortSteps(fixed)) {
    const id = str(s.id)
    if (seen.has(id)) continue
    seen.add(id)
    out.push(s)
  }
  return { steps: out, repairs }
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
    if (base >= 3) throw new Error(`层级过深：最多三级（${parent} 下不能再加子步骤）`)
    let max = 0
    for (const s of list) {
      if (s.parent !== parent) continue
      const seg = segmentsOf(s.id)
      if (seg.length === base + 1) max = Math.max(max, seg[seg.length - 1])
    }
    return `${parent}.${max + 1}`
  }
  for (let i = 1; i <= WBS_TOP_COUNT; i++) {
    if (!list.some((x) => String(x.id) === String(i))) return String(i)
  }
  throw new Error(`一级步骤已满 ${WBS_TOP_COUNT} 个（固定 12，不允许第 13 个）`)
}

export function addStep(steps, { title = '', parent = '', note = '', description = '', deliverable = '', acceptance = '', dependsOn = [], decomposition = '', allowMissingParent = false } = {}) {
  const list = Array.isArray(steps) ? steps : []
  const t = clip(title, 80)
  if (!t) throw new Error('缺步骤标题：title 必填')
  if (list.length >= MAX_STEPS) throw new Error(`步骤数已达上限 ${MAX_STEPS}`)
  let par = str(parent)
  if (!par) {
    // 12 个一级齐全后：无 parent 的新步骤不再占用一级编号，按标题自动归到所属一级（真实 parent）。
    const tops = new Set(list.filter((x) => depthOf(x.id) === 1).map((x) => String(x.id)))
    if (WBS_STEPS.every((w) => tops.has(w.id))) par = wbsParentFor(t, '')
  }
  if (par && !list.some((x) => x.id === par)) {
    if (allowMissingParent && validTop(par)) {
      // 挂在尚未落盘的固定一级（1..12）下：不创建父节点，只加子；后续顶层 add/ensure 会补齐该一级。
      let max = 0
      for (const s of list) {
        if (s.parent !== par) continue
        const seg = segmentsOf(s.id)
        if (seg.length === 2) max = Math.max(max, seg[1])
      }
      const id = `${par}.${max + 1}`
      const step = cloneStep({ id, parent: par, title: t, status: 'todo', note, description, deliverable, acceptance, dependsOn, decomposition, attempt: 0, createdAt: now(), updatedAt: now() })
      return { steps: sortSteps([...list, step]), step }
    }
    throw new Error(`父步骤 ${par} 不存在`)
  }
  const id = nextIdFor(list, par)
  const step = cloneStep({ id, parent: par, title: t, status: 'todo', note, description, deliverable, acceptance, dependsOn, decomposition, attempt: 0, createdAt: now(), updatedAt: now() })
  return { steps: sortSteps([...list, step]), step }
}

export function startStep(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status === 'done') throw new Error(`步骤 ${id} 已完成，不重复执行`)
  if (s.status === 'verify') throw new Error(`步骤 ${id} 待验证：先 zongmi_steps verify`)
  if (s.status === 'doing') {
    // 父节点会因子步骤 start 自动进入 doing；对有子节点的父再 start 视为幂等（不增尝试次数）。
    if (childrenOf(list, id).length) return { steps: sortSteps(list), step: s }
    throw new Error(`步骤 ${id} 已在执行中（不重复执行）`)
  }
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
  // done 而不走 verify 的步骤不计入一级「验收完成」（verified=false）；旧数据缺 verified 时按已验收兼容。
  const out = replace(list, id, { status: 'done', verified: false, note: clip(note || s.note, 200), evidence: clip(evidence || s.evidence, 400) })
  return { steps: sortSteps(out), step: findStep(out, id) }
}

export function requestVerify(steps, id) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  if (s.status === 'verify') return { steps: sortSteps(list), step: s }
  if (s.status === 'done') {
    if (s.verified !== false) throw new Error(`步骤 ${id} 已验收通过，无需再送验`)
    // 旧 done 动作结束的步骤 verified=false：允许补送验，让一级进度可达 12/12。
  } else if (s.status !== 'doing') {
    throw new Error(`步骤 ${id} 当前是「${STEP_LABEL[s.status] || s.status}」，只有执行中的步骤可送验`)
  }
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
    const out = replace(list, id, { status: 'done', verified: true, evidence: clip(evidence || s.evidence, 400), note: clip(note || s.note, 200) })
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

// 只更新内容字段（不改状态/编号）：title、note、description、deliverable、acceptance、dependsOn、decomposition。
export function updateStep(steps, id, patch = {}) {
  const list = Array.isArray(steps) ? steps : []
  const s = mustGet(list, id)
  const p = patch && typeof patch === 'object' ? patch : {}
  const next = { ...s }
  if (p.title !== undefined) {
    const t = clip(p.title, 80)
    if (!t) throw new Error('title 不能为空')
    next.title = t
  }
  if (p.note !== undefined) next.note = clip(p.note, 200)
  if (p.description !== undefined) next.description = clip(p.description, 1000)
  if (p.deliverable !== undefined) next.deliverable = clip(p.deliverable, 300)
  if (p.acceptance !== undefined) next.acceptance = clip(p.acceptance, 400)
  if (p.dependsOn !== undefined) next.dependsOn = Array.isArray(p.dependsOn) ? p.dependsOn.map((x) => String(x)) : []
  if (p.decomposition !== undefined) next.decomposition = p.decomposition
  const clean = cloneStep(next)
  const out = replace(list, id, clean)
  return { steps: sortSteps(out), step: findStep(out, id) }
}

// 关键词 → 所属一级步骤（旧数据迁移与新增任务默认归位）；匹配不到默认「5 执行实施」。
const WBS_PARENT_RULES = [
  [1, /需求|理解|目标|澄清/],
  [2, /调研|现状|盘点|查证|调查/],
  [3, /方案|设计/],
  [4, /拆解|拆分|计划/],
  [5, /执行|实施|实现|开发|编码/],
  [6, /自测|测试|验证/],
  [7, /复核|审查|审核/],
  [8, /整改|修复/],
  [9, /集成/],
  [10, /文档|交付/],
  [11, /验收/],
  [12, /复盘|归档/],
]
export function wbsParentFor(title, detail = '') {
  const text = `${str(title)} ${str(detail)}`
  for (const [id, re] of WBS_PARENT_RULES) if (re.test(text)) return String(id)
  return '5'
}

// 旧数据迁移：把编号 13+ 的顶级步骤（及其子树）挂到 1..12 的某个一级下，改成层级编号，
// 保留 legacyId 与原字段（状态/证据/备注/验收），并返回 idMap 供任务 stepId / dependsOn 重映射。
// 幂等：迁移后不再有 13+ 顶级 → changed=false；只重排编号与父指针，不丢任何节点。
export function migrateLegacySteps(raw) {
  const list = normalizeSteps(raw)
  const legacyRoots = list.filter((s) => depthOf(s.id) === 1 && Number(s.id) > WBS_TOP_COUNT)
  if (!legacyRoots.length) return { steps: list, changed: false, idMap: {} }
  const migrated = new Set()
  const rootsSorted = [...legacyRoots].sort((a, b) => compareStepIds(a.id, b.id))
  for (const root of rootsSorted) {
    for (const s of list) if (s.id === root.id || str(s.id).startsWith(root.id + '.')) migrated.add(s.id)
  }
  const idMap = {}
  const work = list.filter((s) => !migrated.has(s.id))
  const maxChildNo = (topId) => {
    let max = 0
    for (const s of work) {
      if (s.parent !== topId) continue
      const seg = segmentsOf(s.id)
      if (seg.length === 2) max = Math.max(max, seg[1])
    }
    return max
  }
  for (const root of rootsSorted) {
    const members = list.filter((s) => s.id === root.id || str(s.id).startsWith(root.id + '.')).sort((a, b) => compareStepIds(a.id, b.id))
    const top = wbsParentFor(root.title, root.detail)
    // 旧数据缺 1..12 顶级时补一个占位一级，避免迁移后的 parent 悬空。
    if (!work.some((x) => x.id === top)) {
      const def = WBS_STEPS.find((w) => w.id === top)
      work.push(cloneStep({ id: top, parent: '', title: def ? def.title : top, status: 'todo', attempt: 0 }))
    }
    let next = maxChildNo(top) + 1
    const rootNew = `${top}.${next}`
    idMap[root.id] = rootNew
    let directNo = 0
    for (const s of members) {
      if (s.id === root.id) continue
      if (depthOf(s.id) === 2) { directNo++; idMap[s.id] = `${rootNew}.${directNo}` }
    }
    for (const s of members) {
      if (s.id === root.id) continue
      if (depthOf(s.id) >= 3) { next++; idMap[s.id] = `${top}.${next}` }
    }
    for (const s of members) {
      const nid = idMap[s.id]
      const nparent = nid.split('.').slice(0, -1).join('.')
      work.push(cloneStep({ ...s, id: nid, parent: nparent, legacyId: s.legacyId || s.id }))
    }
  }
  const steps = work.map((s) => {
    if (!Array.isArray(s.dependsOn) || !s.dependsOn.length) return s
    return { ...s, dependsOn: [...new Set(s.dependsOn.map((d) => idMap[d] || d))] }
  })
  return { steps: sortSteps(steps), changed: true, idMap }
}

// 面板数据：固定 12 个一级步骤，各自带子步骤（供前端折叠/展开）；子进度不重复计入一级进度。
export function wbsPanelItems(steps) {
  const all = ensureWbsSteps(steps)
  return WBS_STEPS.map((def) => {
    const top = findStep(all, def.id) || { id: def.id, title: def.title, status: 'todo' }
    const kids = collectDescendants(all, def.id).sort((a, b) => compareStepIds(a.id, b.id))
      .map((s) => ({ id: s.id, title: s.title, status: s.status, depth: depthOf(s.id), verified: s.verified !== false }))
    const sp = subtreeProgress(all, def.id)
    return {
      id: def.id, title: top.title || def.title,
      status: STEP_STATES.includes(top.status) ? top.status : 'todo',
      verified: top.verified !== false,
      workPackage: kids.length === 0,
      children: kids,
      subProgress: { done: sp.done, total: sp.total, percent: sp.percent },
    }
  })
}

export function stepProgress(steps) {
  const list = Array.isArray(steps) ? steps : []
  const counts = { total: list.length, todo: 0, doing: 0, done: 0, failed: 0, verify: 0 }
  for (const s of list) counts[s.status] = (counts[s.status] || 0) + 1
  counts.percent = list.length ? Math.round((counts.done / list.length) * 100) : 0
  return counts
}

// 项目主进度：分母固定 12，只统计一级节点；一级必须 verify 通过（done && verified !== false）才计完成。
export function wbsProgress(steps) {
  const all = ensureWbsSteps(steps)
  const counts = { total: WBS_TOP_COUNT, todo: 0, doing: 0, done: 0, failed: 0, verify: 0 }
  for (const s of all) {
    if (depthOf(s.id) !== 1) continue
    if (s.status === 'done') {
      if (s.verified !== false) counts.done++
      else counts.todo++
    } else if (STEP_STATES.includes(s.status)) counts[s.status]++
    else counts.todo++
  }
  counts.percent = Math.round((counts.done / WBS_TOP_COUNT) * 100)
  return counts
}

// 子树进度：只统计 rootId 的后代（不含 root 自身）。
export function subtreeProgress(steps, rootId) {
  const list = Array.isArray(steps) ? steps : []
  const rid = str(rootId)
  const sub = collectDescendants(list, rid)
  const counts = { id: rid, total: sub.length, todo: 0, doing: 0, done: 0, failed: 0, verify: 0 }
  for (const s of sub) {
    if (STEP_STATES.includes(s.status)) counts[s.status]++
    else counts.todo++
  }
  counts.percent = sub.length ? Math.round((counts.done / sub.length) * 100) : 0
  return counts
}

export function renderSteps(steps) {
  const list = normalizeSteps(steps)
  const all = ensureWbsSteps(list)
  const w = wbsProgress(all)
  const lines = [`一级进度：${w.done}/${WBS_TOP_COUNT} 完成（${w.percent}%）` + (w.failed ? ` · 失败 ${w.failed}` : '') + (w.verify ? ` · 待验证 ${w.verify}` : '')]
  for (const s of all) {
    const depth = depthOf(s.id) - 1
    const indent = '  '.repeat(depth)
    let line = `${indent}[${s.id}] ${s.title}（${STEP_LABEL[s.status] || s.status}${s.attempt > 1 ? `，第 ${s.attempt} 次尝试` : ''}）`
    if (depth === 0) {
      const kids = childrenOf(all, s.id)
      if (kids.length) {
        const sp = subtreeProgress(all, s.id)
        line += `｜拆分（子进度 ${sp.done}/${sp.total}）`
      } else {
        line += '｜不拆分，作为工作包'
      }
    }
    lines.push(line)
  }
  const p = stepProgress(list)
  lines.push(`步骤明细进度：${p.done}/${p.total} 完成（${p.percent}%）` + (p.failed ? ` · 失败 ${p.failed}` : '') + (p.verify ? ` · 待验证 ${p.verify}` : ''))
  return lines.join('\n')
}

export function checkpointSteps(steps) { return JSON.parse(JSON.stringify(normalizeSteps(steps))) }
export function restoreSteps(cp) { return normalizeSteps(Array.isArray(cp) ? cp : []) }

// 任务验收通过时联动步骤：todo/failed → start → 送验 → 凭证据通过；有未完成子步骤时返回 ok:false。
export function completeStepFromTask(steps, stepId, { evidence = '', note = '' } = {}) {
  let list = normalizeSteps(steps)
  const s = list.find((x) => x.id === stepId)
  if (!s) return { steps: list, ok: false, reason: `步骤 ${stepId} 不存在` }
  if (s.status === 'done' && s.verified !== false) return { steps: list, ok: true, done: true }
  try {
    const from = findStep(list, stepId)
    if (from.status === 'todo' || from.status === 'failed') list = startStep(list, stepId).steps
    const cur = findStep(list, stepId)
    if (cur.status === 'doing' || (cur.status === 'done' && cur.verified === false)) list = requestVerify(list, stepId).steps
    list = verifyStep(list, stepId, { pass: true, evidence: clip(evidence, 400) || '任务验收通过', note }).steps
    return { steps: list, ok: true, done: true }
  } catch (e) {
    return { steps: list, ok: false, reason: e?.message ?? String(e) }
  }
}

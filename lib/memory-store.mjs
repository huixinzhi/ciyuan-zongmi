// 记忆存储（纯函数，零依赖）：增 / 纠正 / 过期 / 筛选 / 统计 / 项目隔离。
// 记忆结构：{ id, text, kind, tags, source, at, expiresAt, projectId, supersededBy }
// 约定：
// - projectId 为空 = 全局记忆，对所有项目可见；非空则只对该项目可见；
// - expiresAt 有值且 <= now 即视为过期；expireMemories 默认移除并计数；
// - 纠正不删旧条，而是旧条标 supersededBy 新 id，形成可追溯的纠正链；
// - 列表上限 200 条，超出时优先丢弃最旧的、未被纠正链引用的条目。

export const MEMORY_KINDS = Object.freeze(['preference', 'project', 'task', 'decision'])
export const MEMORY_LIMIT = 200

const MAX_TAGS = 8
const TAG_MAX = 40
const TEXT_MAX = 4000
const SOURCE_MAX = 40
export const MEMORY_STATUSES = Object.freeze(['active', 'superseded', 'expired'])
export const GLOBAL_MEMORY_SOURCES = Object.freeze(['user', 'user_confirmed', 'host', 'host_confirmed'])
const DAY_MS = 24 * 60 * 60 * 1000

const cleanStr = (v, max = 200) => {
  const s = typeof v === 'string' ? v.trim() : (v === null || v === undefined ? '' : String(v).trim())
  return s.slice(0, max)
}

function normalizeConfidence(v) {
  if (v === null || v === undefined || v === '') return 0.5
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.5
}

function normalizeStatus(v, m) {
  if (MEMORY_STATUSES.includes(v)) return v === 'active' && m?.supersededBy ? 'superseded' : v
  return cleanStr(m?.supersededBy, 120) ? 'superseded' : 'active'
}

const timeMs = (v) => {
  if (v === null || v === undefined || v === '') return null
  const t = typeof v === 'number' ? v : Date.parse(String(v))
  return Number.isFinite(t) ? t : null
}

const isoOrNull = (v) => {
  const t = timeMs(v)
  return t === null ? null : new Date(t).toISOString()
}

const nowMsOf = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '') {
    const t = Date.parse(v)
    if (Number.isFinite(t)) return t
  }
  return Date.now()
}

const normalizeTags = (tags) => {
  const out = []
  for (const raw of Array.isArray(tags) ? tags : []) {
    const s = cleanStr(raw, TAG_MAX)
    if (s && !out.includes(s)) out.push(s)
    if (out.length >= MAX_TAGS) break
  }
  return out
}

const idNum = (id) => parseInt(String(id ?? '').replace(/^\D+/, ''), 10) || 0

const nextId = (list) => 'M' + (list.reduce((n, m) => Math.max(n, idNum(m.id)), 0) + 1)

const isExpired = (item, nowMs) => {
  const t = timeMs(item.expiresAt)
  return t !== null && t <= nowMs
}

// 超过上限时从头部丢弃最旧的条目；纠正链上的旧条（带 supersededBy）与被指向的新条都跳过，尽量保持链完整。
function trimToLimit(list, limit = MEMORY_LIMIT) {
  if (list.length <= limit) return list
  const out = list.slice()
  while (out.length > limit) {
    const protectedIds = new Set()
    for (const m of out) {
      const next = cleanStr(m.supersededBy, 120).toUpperCase()
      if (!next) continue
      protectedIds.add(cleanStr(m.id, 120).toUpperCase())
      protectedIds.add(next)
    }
    const idx = out.findIndex((m) => !protectedIds.has(cleanStr(m.id, 120).toUpperCase()))
    out.splice(idx < 0 ? 0 : idx, 1)
  }
  return out
}

// 容错归一：丢弃无 text 的条目，补全字段，非法 kind 归 task，重复/缺失 id 重新分配，超 200 条保留最近的。
export function normalizeMemories(raw, now = Date.now()) {
  const fallbackAt = new Date(nowMsOf(now)).toISOString()
  const valid = []
  for (const m of Array.isArray(raw) ? raw : []) {
    if (!m || typeof m !== 'object') continue
    const text = cleanStr(m.text, TEXT_MAX)
    if (!text) continue
    valid.push({ m, text })
  }

  // 先登记显式 id（保留第一次出现的，重复的留待重新分配）
  const used = new Set()
  const assigned = new Array(valid.length).fill('')
  for (let i = 0; i < valid.length; i += 1) {
    const id = cleanStr(valid[i].m.id, 120)
    if (!id) continue
    const key = id.toUpperCase()
    if (used.has(key)) continue
    used.add(key)
    assigned[i] = id
  }

  // 再给缺失/重复 id 的条目按顺序分配 M1、M2…
  let auto = 0
  for (let i = 0; i < valid.length; i += 1) {
    if (assigned[i]) continue
    let id
    do {
      auto += 1
      id = 'M' + auto
    } while (used.has(id.toUpperCase()))
    used.add(id.toUpperCase())
    assigned[i] = id
  }

  const list = valid.map(({ m, text }, i) => ({
    id: assigned[i],
    text,
    kind: MEMORY_KINDS.includes(m.kind) ? m.kind : 'task',
    tags: normalizeTags(m.tags),
    source: cleanStr(m.source, SOURCE_MAX) || 'agent',
    at: isoOrNull(m.at) || fallbackAt,
    expiresAt: isoOrNull(m.expiresAt),
    projectId: cleanStr(m.projectId, 120) || null,
    provenance: cleanStr(m.provenance, 160) || cleanStr(m.source, SOURCE_MAX) || 'agent',
    confidence: normalizeConfidence(m.confidence),
    status: normalizeStatus(m.status, m),
    supersededBy: cleanStr(m.supersededBy, 120) || null,
  }))
  return trimToLimit(list, MEMORY_LIMIT)
}

function expiresAtFrom(ttlDays, atMs) {
  if (ttlDays === null || ttlDays === undefined || ttlDays === '') return null
  const d = Number(ttlDays)
  if (!Number.isFinite(d) || d <= 0) return null
  return new Date(atMs + d * DAY_MS).toISOString()
}

// 新增一条记忆：text 必填，kind 必须属于 MEMORY_KINDS；ttlDays 有值则写入 expiresAt。
export function addMemory(list, { text, kind = 'task', tags = [], source = 'agent', ttlDays = null, projectId = null, provenance = '', confidence = 0.5, status = 'active', now = Date.now() } = {}) {
  const t = cleanStr(text, TEXT_MAX)
  if (!t) throw new Error('记忆 text 不能为空')
  if (!MEMORY_KINDS.includes(kind)) {
    throw new Error(`记忆 kind 无效：${kind}（可选：${MEMORY_KINDS.join('/')}）`)
  }
  const atMs = nowMsOf(now)
  const cur = normalizeMemories(list, atMs)
  const src = cleanStr(source, SOURCE_MAX) || 'agent'
  const proj = cleanStr(projectId, 120) || null
  if (!proj && !GLOBAL_MEMORY_SOURCES.includes(src)) {
    throw new Error('全局记忆写入被限制：只有用户确认的来源（user / user_confirmed / host）可以写全局记忆；agent 写入请指定 projectId')
  }
  const item = {
    id: nextId(cur),
    text: t,
    kind,
    tags: normalizeTags(tags),
    source: src,
    at: new Date(atMs).toISOString(),
    expiresAt: expiresAtFrom(ttlDays, atMs),
    projectId: proj,
    provenance: cleanStr(provenance, 160) || src,
    confidence: normalizeConfidence(confidence),
    status: normalizeStatus(status, null),
    supersededBy: null,
  }
  return { list: trimToLimit([...cur, item], MEMORY_LIMIT), item }
}

// 过期处理：移除已过期条目（expiresAt <= now）并返回移除数量。
export function expireMemories(list, now = Date.now()) {
  const atMs = nowMsOf(now)
  const cur = normalizeMemories(list, atMs)
  const keep = []
  let expiredCount = 0
  for (const m of cur) {
    if (isExpired(m, atMs)) expiredCount += 1
    else keep.push(m)
  }
  return { list: keep, expiredCount }
}

// 纠正记忆：原条标 supersededBy 新 id；新条继承原条 kind / tags / expiresAt / projectId，
// tags 追加 'correction'、source 为 'correction'。若原条已在纠正链上，则纠正链尾的最新版本。
// 返回 { list, item, error?, correctedId?, reason? }；失败不抛错，用 error 说明。
export function correctMemory(list, { id, text, reason = '', now = Date.now() } = {}) {
  const atMs = nowMsOf(now)
  const cur = normalizeMemories(list, atMs)
  const key = cleanStr(id, 120).toUpperCase()
  const t = cleanStr(text, TEXT_MAX)
  if (!key) return { list: cur, item: null, error: '纠正缺少记忆 id' }
  if (!t) return { list: cur, item: null, error: '纠正 text 不能为空' }
  const start = cur.find((m) => m.id.toUpperCase() === key)
  if (!start) return { list: cur, item: null, error: `记忆不存在：${id}` }

  // 沿纠正链走到最新版本（防环、防悬空引用）
  const seen = new Set()
  let target = start
  while (target.supersededBy && !seen.has(target.id.toUpperCase())) {
    seen.add(target.id.toUpperCase())
    const next = cur.find((m) => m.id.toUpperCase() === target.supersededBy.toUpperCase())
    if (!next) break
    target = next
  }

  const fresh = {
    id: nextId(cur),
    text: t,
    kind: target.kind,
    tags: normalizeTags([...target.tags, 'correction']),
    source: 'correction',
    at: new Date(atMs).toISOString(),
    expiresAt: target.expiresAt,
    projectId: target.projectId,
    provenance: target.provenance || target.source || '',
    confidence: normalizeConfidence(target.confidence),
    status: 'active',
    supersededBy: null,
  }
  const prev = cur.map((m) => (m.id === target.id ? { ...m, supersededBy: fresh.id, status: 'superseded' } : m))
  return { list: trimToLimit([...prev, fresh], MEMORY_LIMIT), item: fresh, correctedId: target.id, reason: cleanStr(reason, 200) }
}

// 项目可见性：item.projectId 为空视为全局可见；非空须与查询的 projectId 相等。
export function scopeMatches(item, projectId) {
  if (!item || typeof item !== 'object') return false
  const own = cleanStr(item.projectId, 120)
  if (!own) return true
  return own === cleanStr(projectId, 120)
}

// 筛选：默认隐藏过期条目、保留被纠正的旧条（想看现行有效清单可传 includeSuperseded: false）。
// projectId 不传 = 不过滤；传 null/'' = 只看全局；传具体项目 = 该项目条目 + 全局条目。
export function filterMemories(list, { projectId, kind, includeExpired = false, includeSuperseded = true, now = Date.now() } = {}) {
  const atMs = nowMsOf(now)
  return normalizeMemories(list, atMs).filter((m) => {
    if (!includeExpired && isExpired(m, atMs)) return false
    if (!includeSuperseded && m.supersededBy) return false
    if (kind !== undefined && kind !== null && m.kind !== kind) return false
    if (projectId !== undefined && !scopeMatches(m, projectId)) return false
    return true
  })
}

// 统计：过期优先计数（过期且被取代的只算 expired）；lastAt 取最新一条的 at。
export function memoryStats(list, now = Date.now()) {
  const atMs = nowMsOf(now)
  const cur = normalizeMemories(list, atMs)
  const byKind = { preference: 0, project: 0, task: 0, decision: 0 }
  let active = 0
  let superseded = 0
  let expired = 0
  let lastAt = ''
  for (const m of cur) {
    byKind[m.kind] = (byKind[m.kind] || 0) + 1
    if (isExpired(m, atMs)) expired += 1
    else if (m.supersededBy) superseded += 1
    else active += 1
    if (m.at > lastAt) lastAt = m.at
  }
  return { total: cur.length, active, superseded, expired, byKind, lastAt: lastAt || null }
}

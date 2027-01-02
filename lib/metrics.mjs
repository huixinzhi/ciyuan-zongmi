// 运行指标（纯内存，零依赖）：工具调用 / 拦截 / 复核 / 子代理 / 任务，可序列化进会话状态。
// 设计要点：
// - 明细只保留最近 N 条（工具调用 200、拦截 100），累计计数另存，snapshot 不会因截断失真；
// - slowestTool / deniedTop 都基于保留的最近明细聚合，避免历史无限增长；
// - serialize 只输出聚合值 + 少量最近明细（工具调用 30、拦截 20），放会话状态不臃肿；
// - deserialize 对脏数据宽容：非对象 / 非法数字 / 坏数组一律归一，不抛错。

const MAX_CALLS = 200
const MAX_DENIED = 100
const SERIALIZED_CALLS = 30
const SERIALIZED_DENIED = 20
const MAX_REVIEW_ITEMS = 50
const MAX_DENIED_TOP = 5
const MAX_AGENT_NAMES = 20
const REVIEW_VERDICTS = ['pass', 'conditional', 'reject']

const nowIso = () => new Date().toISOString()

const cleanStr = (v, max = 200) => {
  const s = typeof v === 'string' ? v.trim() : (v === null || v === undefined ? '' : String(v).trim())
  return s.slice(0, max)
}

const cleanName = (v) => cleanStr(v, 80) || 'unknown'

const asBool = (v) => v === true || v === 1 || v === 'true' || v === '1'

const int = (v, d = 0) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : d
}

const num = (v, d = 0) => {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : d
}

const round1 = (v) => Math.round(v * 10) / 10

const clone = (v) => JSON.parse(JSON.stringify(v))

const cleanIso = (v) => {
  if (typeof v !== 'string' || !v) return ''
  const t = Date.parse(v)
  return Number.isFinite(t) ? new Date(t).toISOString() : ''
}

function emptyState() {
  return {
    v: 1,
    toolCalls: 0,
    toolErrors: 0,
    toolMs: 0,
    calls: [], // 最近 200 条 { name, durationMs, ok }
    deniedTotal: 0,
    denied: [], // 最近 100 条 { tool, reason, at }
    reviews: { total: 0, pass: 0, conditional: 0, reject: 0, items: [] },
    agents: { total: 0, ok: 0, fail: 0, byName: {} },
    tasks: { total: 0, ok: 0, fail: 0 },
    updatedAt: '',
  }
}

// 把任意输入（可能是 snapshot、serialize 结果或脏数据）归一成内部状态形状。
function normalizeState(raw) {
  const st = emptyState()
  if (!raw || typeof raw !== 'object') return st

  st.toolCalls = int(raw.toolCalls, 0)
  st.toolErrors = Math.min(int(raw.toolErrors, 0), st.toolCalls)
  const rawMs = raw.toolMs !== undefined ? num(raw.toolMs, 0) : num(raw.avgMs, 0) * st.toolCalls
  st.toolMs = num(rawMs, 0)

  st.calls = []
  for (const c of Array.isArray(raw.calls) ? raw.calls : []) {
    if (!c || typeof c !== 'object') continue
    st.calls.push({
      name: cleanName(c.name),
      durationMs: round1(num(c.durationMs !== undefined ? c.durationMs : c.ms, 0)),
      ok: asBool(c.ok),
    })
  }
  st.calls = st.calls.slice(-MAX_CALLS)

  st.deniedTotal = Math.max(int(raw.deniedTotal, 0), 0)
  st.denied = []
  for (const d of Array.isArray(raw.denied) ? raw.denied : []) {
    if (!d || typeof d !== 'object') continue
    st.denied.push({ tool: cleanName(d.tool), reason: cleanStr(d.reason, 200), at: cleanIso(d.at) })
  }
  st.denied = st.denied.slice(-MAX_DENIED)
  st.deniedTotal = Math.max(st.deniedTotal, st.denied.length)

  const rv = raw.reviews && typeof raw.reviews === 'object' ? raw.reviews : {}
  const rawPass = int(rv.pass, 0)
  const rawCond = int(rv.conditional, 0)
  const rawRej = int(rv.reject, 0)
  const rvTotal = Math.max(int(rv.total, 0), rawPass + rawCond + rawRej)
  const pass = Math.min(rawPass, rvTotal)
  const conditional = Math.min(rawCond, rvTotal - pass)
  const reject = Math.min(rawRej, rvTotal - pass - conditional)
  const items = []
  for (const it of Array.isArray(rv.items) ? rv.items : []) {
    const s = cleanStr(it, 200)
    if (s && !items.includes(s)) items.push(s)
    if (items.length >= MAX_REVIEW_ITEMS) break
  }
  st.reviews = { total: rvTotal, pass, conditional, reject, items }

  const ag = raw.agents && typeof raw.agents === 'object' ? raw.agents : {}
  const byName = {}
  let sumCalls = 0
  let sumOk = 0
  let sumFail = 0
  const src = ag.byName && typeof ag.byName === 'object' ? ag.byName : {}
  for (const [rawName, v] of Object.entries(src)) {
    if (!v || typeof v !== 'object') continue
    const name = cleanName(rawName)
    const calls = int(v.calls, 0)
    if (!calls) continue
    const ok = Math.min(int(v.ok, 0), calls)
    const fail = Math.min(int(v.fail, 0), calls - ok)
    const prev = byName[name]
    if (prev) {
      prev.calls += calls
      prev.ok += ok
      prev.fail += fail
    } else {
      byName[name] = { calls, ok, fail }
    }
    sumCalls += calls
    sumOk += ok
    sumFail += fail
  }
  const keptNames = Object.keys(byName)
    .sort((a, b) => byName[b].calls - byName[a].calls || a.localeCompare(b))
    .slice(0, MAX_AGENT_NAMES)
  const outByName = {}
  for (const n of keptNames) outByName[n] = byName[n]
  const agTotal = Math.max(sumCalls, int(ag.total, 0))
  const agOk = Math.min(Math.max(sumOk, int(ag.ok, 0)), agTotal)
  const agFail = Math.min(Math.max(sumFail, int(ag.fail, 0)), agTotal - agOk)
  st.agents = { total: agTotal, ok: agOk, fail: agFail, byName: outByName }

  const tk = raw.tasks && typeof raw.tasks === 'object' ? raw.tasks : {}
  const tkTotal = Math.max(int(tk.total, 0), int(tk.ok, 0) + int(tk.fail, 0))
  const tkOk = Math.min(int(tk.ok, 0), tkTotal)
  const tkFail = Math.min(int(tk.fail, 0), tkTotal - tkOk)
  st.tasks = { total: tkTotal, ok: tkOk, fail: tkFail }

  st.updatedAt = cleanIso(raw.updatedAt)
  return st
}

// 最近明细里按工具名聚合，取平均耗时最高者（并列时取调用次数多者）。
function slowestOf(calls) {
  const agg = new Map()
  for (const c of calls) {
    const cur = agg.get(c.name) || { name: c.name, calls: 0, sum: 0, maxMs: 0 }
    cur.calls += 1
    cur.sum += c.durationMs
    cur.maxMs = Math.max(cur.maxMs, c.durationMs)
    agg.set(c.name, cur)
  }
  let best = null
  for (const cur of agg.values()) {
    const avgMs = round1(cur.sum / cur.calls)
    if (!best || avgMs > best.avgMs || (avgMs === best.avgMs && cur.calls > best.calls)) {
      best = { name: cur.name, avgMs, calls: cur.calls, maxMs: cur.maxMs }
    }
  }
  return best
}

function makeMetrics(state) {
  const metrics = {
    recordTool({ name, durationMs, ok } = {}) {
      const ms = num(durationMs, 0)
      const success = Boolean(ok)
      state.toolCalls += 1
      state.toolMs += ms
      if (!success) state.toolErrors += 1
      state.calls.push({ name: cleanName(name), durationMs: round1(ms), ok: success })
      if (state.calls.length > MAX_CALLS) state.calls = state.calls.slice(-MAX_CALLS)
      state.updatedAt = nowIso()
    },

    recordDenied({ tool, reason } = {}) {
      state.deniedTotal += 1
      state.denied.push({ tool: cleanName(tool), reason: cleanStr(reason, 200), at: nowIso() })
      if (state.denied.length > MAX_DENIED) state.denied = state.denied.slice(-MAX_DENIED)
      state.updatedAt = nowIso()
    },

    // verdict 只认 pass / conditional / reject，非法值不计入并返回 false。
    recordReview({ verdict, items = [] } = {}) {
      if (!REVIEW_VERDICTS.includes(verdict)) return false
      state.reviews.total += 1
      state.reviews[verdict] += 1
      const merged = [...state.reviews.items]
      for (const it of Array.isArray(items) ? items : []) {
        const s = cleanStr(it, 200)
        if (s && !merged.includes(s)) merged.push(s)
      }
      state.reviews.items = merged.slice(-MAX_REVIEW_ITEMS)
      state.updatedAt = nowIso()
      return true
    },

    recordAgent({ name, ok } = {}) {
      const key = cleanName(name)
      const success = Boolean(ok)
      state.agents.total += 1
      if (success) state.agents.ok += 1
      else state.agents.fail += 1
      const cur = state.agents.byName[key] || { calls: 0, ok: 0, fail: 0 }
      cur.calls += 1
      if (success) cur.ok += 1
      else cur.fail += 1
      state.agents.byName[key] = cur
      const names = Object.keys(state.agents.byName)
      if (names.length > MAX_AGENT_NAMES) {
        names.sort((a, b) => state.agents.byName[b].calls - state.agents.byName[a].calls || a.localeCompare(b))
        const keep = {}
        for (const n of names.slice(0, MAX_AGENT_NAMES)) keep[n] = state.agents.byName[n]
        state.agents.byName = keep
      }
      state.updatedAt = nowIso()
    },

    recordTask({ ok } = {}) {
      const success = Boolean(ok)
      state.tasks.total += 1
      if (success) state.tasks.ok += 1
      else state.tasks.fail += 1
      state.updatedAt = nowIso()
    },

    snapshot() {
      const denied = state.denied.map((d) => ({ tool: d.tool, reason: d.reason, at: d.at }))
      const counts = new Map()
      for (const d of denied) counts.set(d.tool, (counts.get(d.tool) || 0) + 1)
      const deniedTop = [...counts.entries()]
        .map(([tool, count]) => ({ tool, count }))
        .sort((a, b) => b.count - a.count || a.tool.localeCompare(b.tool))
        .slice(0, MAX_DENIED_TOP)
      const okCalls = state.toolCalls - state.toolErrors
      return {
        toolCalls: state.toolCalls,
        toolErrors: state.toolErrors,
        toolSuccessRate: state.toolCalls ? Math.round((okCalls / state.toolCalls) * 1000) / 10 : null,
        avgMs: state.toolCalls ? round1(state.toolMs / state.toolCalls) : 0,
        slowestTool: slowestOf(state.calls),
        denied,
        deniedTop,
        deniedTotal: state.deniedTotal,
        reviews: {
          total: state.reviews.total,
          pass: state.reviews.pass,
          conditional: state.reviews.conditional,
          reject: state.reviews.reject,
          items: [...state.reviews.items],
        },
        agents: {
          total: state.agents.total,
          ok: state.agents.ok,
          fail: state.agents.fail,
          byName: clone(state.agents.byName),
        },
        tasks: { total: state.tasks.total, ok: state.tasks.ok, fail: state.tasks.fail },
        updatedAt: state.updatedAt,
      }
    },

    // 供 serialize 读取内部状态（含明细），返回深拷贝避免外部改动。
    toJSON() {
      return clone(state)
    },
  }
  return metrics
}

export function createMetrics() {
  return makeMetrics(emptyState())
}

// 序列化成可 JSON 存储的小对象：累计值 + 最近 30 条调用 + 最近 20 条拦截 + 聚合统计。
export function serialize(metrics) {
  const raw = metrics && typeof metrics.toJSON === 'function' ? metrics.toJSON() : metrics
  const st = normalizeState(raw)
  return {
    v: 1,
    toolCalls: st.toolCalls,
    toolErrors: st.toolErrors,
    toolMs: Math.round(st.toolMs * 100) / 100,
    calls: st.calls.slice(-SERIALIZED_CALLS).map((c) => ({ name: c.name, durationMs: c.durationMs, ok: c.ok })),
    deniedTotal: st.deniedTotal,
    denied: st.denied.slice(-SERIALIZED_DENIED).map((d) => ({ tool: d.tool, reason: d.reason, at: d.at })),
    reviews: { total: st.reviews.total, pass: st.reviews.pass, conditional: st.reviews.conditional, reject: st.reviews.reject, items: [...st.reviews.items] },
    agents: { total: st.agents.total, ok: st.agents.ok, fail: st.agents.fail, byName: clone(st.agents.byName) },
    tasks: { total: st.tasks.total, ok: st.tasks.ok, fail: st.tasks.fail },
    updatedAt: st.updatedAt,
  }
}

// 反序列化回带方法的 metrics 实例；字符串会先 JSON.parse，失败或脏数据都退回空实例，绝不抛错。
export function deserialize(raw) {
  let data = raw
  if (typeof data === 'string') {
    if (!data.trim()) return createMetrics()
    try {
      data = JSON.parse(data)
    } catch {
      return createMetrics()
    }
  }
  return makeMetrics(normalizeState(data))
}

// 总秘事件/任务聚合（由 index.js 的 zongmi_status 使用）：与运行指标 createMetrics 并存。
export function computeMetrics({ events = [], tasks = [], reviews = [], stats = {}, turns = 0 } = {}) {
  const list = Array.isArray(events) ? events : []
  const toolCalls = list.filter((e) => e && e.type === 'tool-call').length
  const denied = list.filter((e) => e && e.type === 'guard-denied').length
  const agents = new Set(list.filter((e) => e && e.type === 'agent' && e.agentId).map((e) => e.agentId)).size
  const tlist = Array.isArray(tasks) ? tasks : []
  const done = tlist.filter((t) => t && t.state === 'done').length
  const verdicts = { pass: 0, conditional: 0, reject: 0 }
  for (const r of Array.isArray(reviews) ? reviews : []) {
    if (r && verdicts[r.verdict] !== undefined) verdicts[r.verdict]++
  }
  const durs = (Array.isArray(reviews) ? reviews : []).map((r) => Number(r && r.durationMs)).filter((n) => Number.isFinite(n) && n > 0)
  const avgReviewMs = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null
  return {
    toolCalls,
    denied: denied || Number(stats.guardDenied) || 0,
    tasks: tlist.length,
    done,
    taskSuccessRate: tlist.length ? Math.round((done / tlist.length) * 100) : null,
    reviews: Array.isArray(reviews) ? reviews.length : 0,
    verdicts,
    avgReviewMs,
    agents,
    turns: Number(turns) || 0,
  }
}

export function formatMetrics(m = {}) {
  const parts = []
  if (m.toolCalls) parts.push(`受管工具调用 ${m.toolCalls}`)
  if (m.denied) parts.push(`拦截 ${m.denied}`)
  if (m.tasks) parts.push(`任务 ${m.done}/${m.tasks}（${m.taskSuccessRate ?? 0}%）`)
  if (m.reviews) parts.push(`复核 pass ${m.verdicts.pass} / conditional ${m.verdicts.conditional} / reject ${m.verdicts.reject}${m.avgReviewMs ? ` · 平均 ${(m.avgReviewMs / 1000).toFixed(1)}s` : ''}`)
  if (m.agents) parts.push(`Agent ${m.agents}`)
  if (m.turns) parts.push(`轮次 ${m.turns}`)
  return parts.length ? '【观测】' + parts.join(' · ') : ''
}

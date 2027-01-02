// 敛枢存取适配：经宿主既有存储接口读写（键 zongmi:shu）；无宿主存储时由 index.js 的既有文件兜底（~/.dsh/ciyuan-zongmi/）。
// 本文件不直接读写文件系统，只做判据校验、组装与存储适配。
import { createHash } from 'node:crypto'
import { xiaoShuSummary, detectIntentVeto } from './shu.mjs'

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const clipStr = (v, n) => { const t = clean(v); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const SHU_KEY = 'zongmi:shu'
const SHU_SESSION = 'zongmi-shu'

export function emptyShu() { return { v: 1, updatedAt: '', amends: [], accounts: [], closes: [] } }

export function homeId(seed) {
  return createHash('sha256').update(String(seed ?? '')).digest('hex').slice(0, 16)
}

export function normalizeShu(raw) {
  const out = emptyShu()
  if (!raw || typeof raw !== 'object') return out
  out.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  out.amends = Array.isArray(raw.amends) ? raw.amends.filter((x) => x && typeof x === 'object').slice(-200) : []
  out.accounts = Array.isArray(raw.accounts) ? raw.accounts.filter((x) => x && typeof x === 'object').slice(-200) : []
  out.closes = Array.isArray(raw.closes) ? raw.closes.filter((x) => x && typeof x === 'object').slice(-100) : []
  return out
}

export function judgmentVerdict(type, entry) {
  const e = entry && typeof entry === 'object' ? entry : {}
  if (type === 'amend') {
    if (!['initial', 'decision', 'intent-veto', 'pattern', 'preference', 'dispatch'].includes(e.kind)) return { ok: false, reason: '改判类只收 初始/改判/意图否决/模式/偏好/调度' }
    if (!clean(e.next || e.constraint || e.summary || '')) return { ok: false, reason: '不改变下次判断的信息禁止落盘' }
    return { ok: true }
  }
  if (type === 'account') {
    if (!clean(e.prediction || '') && !(e.kind === 'bias-import' && (Number(e.hit) || Number(e.miss)))) return { ok: false, reason: '对账类必须有预测或偏差统计' }
    return { ok: true }
  }
  if (type === 'close') {
    const line = typeof e.replay === 'string' ? e.replay : e.replay?.line
    if (!clean(line || '')) return { ok: false, reason: '结项回放必须带判断线' }
    if (!['可交付', '不可交付'].includes(e.verdict)) return { ok: false, reason: '结项必须给可交付/不可交付结论' }
    return { ok: true }
  }
  return { ok: false, reason: '未知类别' }
}

function nextId(list, prefix) {
  let max = 0
  for (const x of list || []) { const n = parseInt(String(x?.id || '').replace(/^\D+/, ''), 10) || 0; if (n > max) max = n }
  return prefix + (max + 1)
}

// 纯追加：校验 + 编号，返回新数据与条目，不触碰存储。
export function appendPure(shu, type, entry) {
  const v = judgmentVerdict(type, entry)
  if (!v.ok) throw new Error('敛枢拒收：' + v.reason)
  const key = type === 'amend' ? 'amends' : type === 'account' ? 'accounts' : 'closes'
  const prefix = type === 'amend' ? 'A' : type === 'account' ? 'C' : 'S'
  const data = normalizeShu(shu)
  const item = { id: nextId(data[key], prefix), at: new Date().toISOString(), ...entry }
  const next = { ...data, [key]: [...data[key], item] }
  if (next[key].length > 400) next[key] = next[key].slice(-400)
  next.updatedAt = new Date().toISOString()
  return { shu: next, item }
}

// 收敛包导出（纯函数）
export function exportSoul(shu = emptyShu(), opts = {}) {
  const amends = Array.isArray(shu.amends) ? shu.amends : []
  const vetoes = amends.filter((a) => a && a.kind === 'intent-veto')
  const changes = amends.filter((a) => a && a.kind === 'decision')
  const stats = xiaoShuSummary(shu)
  return {
    format: 'zongmi-soul', v: 1, exportedAt: new Date().toISOString(), home: opts.home || homeId(''),
    intentVeto: vetoes.map((v) => ({ object: v.object, constraint: v.constraint, alternative: v.alternative, signals: v.signals || [] })),
    acceptanceStrictness: opts.acceptanceStrictness || '挂证必查（缺证结项不通过）',
    predictionBias: { hit: stats.hit, miss: stats.miss, rate: stats.rate, deviation: stats.rate === null ? '暂无对账' : `命中率 ${stats.rate}%` },
    amendPatterns: { count: changes.length, recent: changes.slice(-5).map((c) => ({ original: c.original || '', next: c.next || '', reason: c.reason || '' })) },
    dispatchPatterns: amends.filter((a) => a && a.kind === 'dispatch').map((a) => a.next).filter(Boolean).slice(-5),
    sourceFingerprint: createHash('sha256').update(JSON.stringify({ vetoes: vetoes.length, changes: changes.length, closes: (shu.closes || []).length })).digest('hex').slice(0, 12),
  }
}

// 收敛包导入（纯函数）：返回并入后的新数据；他人导入为空壳（意图否决与改判偏好不生效，只留预测统计先验）。
export function importSoul(soul, shu = emptyShu(), opts = {}) {
  if (!soul || typeof soul !== 'object' || soul.format !== 'zongmi-soul') throw new Error('不是有效的 zongmi-soul 收敛包')
  const external = !!(soul.home && soul.home !== (opts.home || ''))
  const bias = soul.predictionBias && typeof soul.predictionBias === 'object' ? soul.predictionBias : null
  let next = normalizeShu(shu)
  let imported = 0
  if (bias && (Number(bias.hit) || Number(bias.miss))) {
    next = appendPure(next, 'account', { kind: 'bias-import', prediction: `历史预测偏差（命中 ${Number(bias.hit) || 0} / 证伪 ${Number(bias.miss) || 0}）`, hit: Number(bias.hit) || 0, miss: Number(bias.miss) || 0, rate: bias.rate ?? null, source: external ? 'soul-external' : 'soul', note: bias.deviation || '' }).shu
    imported++
  }
  if (external) return { ok: true, external: true, empty: true, imported, shu: next, note: '他人导入为空壳：意图否决与改判偏好不生效；只保留预测对账统计作校准先验。' }
  for (const v of Array.isArray(soul.intentVeto) ? soul.intentVeto.slice(0, 32) : []) {
    if (!v || !clean(v.constraint || '')) continue
    const signals = Array.isArray(v.signals) && v.signals.length ? v.signals : (detectIntentVeto(v.constraint)?.signals || [])
    next = appendPure(next, 'amend', { kind: 'intent-veto', object: ['方案', '操作', '风格'].includes(v.object) ? v.object : '方案', constraint: clipStr(v.constraint, 160), alternative: clipStr(v.alternative, 120) || '保持简单、最小改动', signals, raw: clipStr(v.constraint, 60), reason: '收敛包导入', source: 'zongmi-soul' }).shu
    imported++
  }
  for (const c of Array.isArray(soul.amendPatterns?.recent) ? soul.amendPatterns.recent.slice(0, 5) : []) {
    if (!c || (!c.next && !c.reason)) continue
    next = appendPure(next, 'amend', { kind: 'pattern', next: clipStr(c.next || c.reason, 160), original: clipStr(c.original, 160), reason: clipStr(c.reason, 160), source: 'zongmi-soul' }).shu
    imported++
  }
  if (soul.acceptanceStrictness) {
    next = appendPure(next, 'amend', { kind: 'preference', summary: clipStr(soul.acceptanceStrictness, 160), next: '验收严格度=' + clipStr(soul.acceptanceStrictness, 120), source: 'zongmi-soul' }).shu
    imported++
  }
  for (const d of Array.isArray(soul.dispatchPatterns) ? soul.dispatchPatterns.slice(0, 5) : []) {
    if (clean(d)) { next = appendPure(next, 'amend', { kind: 'dispatch', next: clipStr(d, 120), summary: '常用调度', source: 'zongmi-soul' }).shu; imported++ }
  }
  return { ok: true, external: false, empty: false, imported, shu: next, note: '同源收敛包已并入敛枢三类；校枢可直接引用预测偏差、改判模式与验收严格度。' }
}

// 存储适配：缓存 + 宿主存储异步读写；写操作同步更新缓存并排队落盘。
export function createShuAccess({ getStorage, homeSeed } = {}) {
  let data = emptyShu()
  let loaded = false
  let chain = Promise.resolve()
  const storage = () => { try { return typeof getStorage === 'function' ? getStorage() : null } catch { return null } }
  const hid = () => homeId(typeof homeSeed === 'function' ? homeSeed() : homeSeed)

  async function loadRaw() {
    const st = storage()
    if (!st) return null
    try {
      if (typeof st.get === 'function') {
        const v = await st.get(SHU_KEY)
        if (v !== undefined && v !== null) return v
      }
    } catch {}
    try {
      if (typeof st.session === 'function') {
        const v = await st.session(SHU_SESSION).get('shu')
        if (v !== undefined && v !== null) return v
      }
    } catch {}
    return null
  }

  async function init() {
    const raw = await loadRaw()
    data = normalizeShu(raw)
    loaded = true
    return data
  }

  function scheduleSave() {
    const snapshot = data
    chain = chain.then(async () => {
      const st = storage()
      if (!st) return false
      try {
        if (typeof st.set === 'function') { await st.set(SHU_KEY, snapshot); return true }
      } catch {}
      try {
        if (typeof st.session === 'function') { await st.session(SHU_SESSION).set('shu', snapshot); return true }
      } catch {}
      return false
    }).catch(() => false)
    return chain
  }

  function commit(next) { data = normalizeShu(next); scheduleSave() }

  return {
    get loaded() { return loaded },
    init,
    flush: () => chain,
    readShu: () => data,
    appendAmend: (entry) => { const r = appendPure(data, 'amend', entry); commit(r.shu); return r.item },
    appendAccount: (entry) => { const r = appendPure(data, 'account', entry); commit(r.shu); return r.item },
    appendClose: (entry) => { const r = appendPure(data, 'close', entry); commit(r.shu); return r.item },
    intentVetoList: () => data.amends.filter((a) => a && a.kind === 'intent-veto' && a.active !== false),
    exportSoul: (shu, opts = {}) => exportSoul(shu || data, { home: opts.home || hid() }),
    importSoul: (soul, _base, opts = {}) => {
      const r = importSoul(soul, data, { home: opts.home || hid() })
      commit(r.shu)
      return { ok: r.ok, external: r.external, empty: r.empty, imported: r.imported, note: r.note }
    },
    homeId: hid,
  }
}

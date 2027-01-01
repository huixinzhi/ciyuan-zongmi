// 枢：判断治理核心（守枢 / 判枢 / 校枢）。纯函数与常量，本文件不读写任何持久化存储。
import { readIntent, premortem, scoreTradeoff, reframeGoal, matchRedline, REDLINE_TOOLS } from './playbook.mjs'

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()
const cut = (v, n) => { const t = clean(v); return t.length > n ? t.slice(0, n - 1) + '…' : t }

// 守枢：本能层约束（不落盘、冷启动生效）
export const SHOU_SHU_ITEMS = [
  { id: 'default-grant', title: '默认授权', rule: '执行权与操作权默认全授；可逆操作直接执行，不可逆/对外生效（发布、删除、付款、公开）先请求用户确认。' },
  { id: 'hard-redline', title: '硬红线', rule: '根级删除、格式化、分区等破坏性操作执行前拦截，返回原因与替代；放行只认用户显式单次令牌，用后即消耗。' },
  { id: 'delivery-contract', title: '交付契约', rule: '每轮结束必须产出结构化「下一步 + 延伸」；延伸固定五条（前三条带动作/预计耗时/依赖，后两条为下一步推演），不依赖上下文留存。' },
]

export function shouShuText() {
  return '【守枢·本能约束】' + SHOU_SHU_ITEMS.map((x, i) => `${i + 1}.${x.title}：${x.rule}`).join(' ')
}

export function shouShuRedline(toolName, argsText) {
  try {
    if (!REDLINE_TOOLS.has(toolName)) return null
    return matchRedline(argsText) || null
  } catch { return null }
}

export function shouShuBlockLine({ object = '操作', constraint = '', alternative = '', entryIds = '', note = '' } = {}) {
  return `守枢拦截：对象=${object || '操作'}；约束=${constraint || '（未写）'}；替代=${alternative || '换合规做法'}；放行=单次令牌；引用条目 ${entryIds || '（无）'}${note ? '；' + note : ''}`
}

// 判枢：非关键词的意图否决识别（输入原话，输出结构化的 对象/约束/替代/信号；不写任何存储）
export const INTENT_OBJECTS = ['方案', '操作', '风格']

export function detectIntentVeto(text) {
  const raw = clean(text)
  if (!raw) return null
  if (/(?:别|不要|不用|不能|不想|别再)\s*(?:搞|弄|做|写|整)?\s*(?:得|的)?\s*(?:这么|那么|太|过于)?\s*(?:复杂|繁琐|啰嗦|绕)/.test(raw) || /(?:太|过于|这么|那么)复杂/.test(raw)) {
    return { object: '方案', constraint: '不要搞得复杂', alternative: '保持简单、最小改动、能少一步就少一步', signals: ['复杂', '繁琐', '多文件', '多模块', '多步', '重构', '过度设计'], raw: cut(raw, 40) }
  }
  if (/(?:太|很|这么|那么)慢|太拖|太耗时|别太慢|不要拖/.test(raw)) {
    return { object: '方案', constraint: '不要拖慢', alternative: '更快、更少步骤、一次到位', signals: ['慢', '拖', '耗时', '多步', '反复', '来回'], raw: cut(raw, 40) }
  }
  const m = /(?:别|不要|不用|不能)\s*(?:动|碰|改|删|换|重构)\s*(?:掉|了)?\s*([A-Za-z0-9_./\-\u4e00-\u9fff]{1,16})/.exec(raw)
  if (m) {
    const target = m[1].replace(/[。！？!?，,；;].*$/, '')
    if (target && !['这么', '那么', '太', '得', '的', '他', '她', '它'].includes(target)) {
      return { object: '操作', constraint: `不要动 ${target}`, alternative: '保持原样，只改必须改的', signals: [target], raw: cut(raw, 40) }
    }
  }
  return null
}

export function intentVetoHit(v, { object = '方案', text = '' } = {}) {
  if (!v || v.active === false) return false
  const obj = INTENT_OBJECTS.includes(v.object) ? v.object : '方案'
  if (obj === '操作' && object !== '操作') return false
  if ((obj === '方案' || obj === '风格') && object !== '方案' && object !== '风格') return false
  const sigs = (Array.isArray(v.signals) ? v.signals : []).map((x) => clean(x)).filter(Boolean)
  if (!sigs.length) return false
  const hay = clean(text)
  return sigs.some((s) => hay.includes(s))
}

export function reviewConvergence({ vetoes = [], tasks = [], planText = '' } = {}) {
  const items = []
  for (const v of vetoes) {
    if (!v || v.active === false) continue
    if (intentVetoHit(v, { object: '方案', text: planText })) items.push(`违反已登记意图否决 #${v.id || '?'}：${cut(v.constraint, 40)}`)
  }
  const hit = planText ? matchRedline(planText) : null
  if (hit) items.push(`违反硬红线 ${hit.id}：${hit.label}`)
  for (const t of tasks) {
    if (t && t.state === 'done' && !clean(t.evidence || '')) items.push(`验收项 ${t.id || '?'}「${cut(t.title, 20)}」缺挂证`)
  }
  return { verdict: items.length ? 'fail' : 'pass', items, skippable: false }
}

export function reviewLine({ model = '', durationMs = null, verdict = 'pass', items = [], skippable = false } = {}) {
  const v = verdict === 'timeout' ? 'timeout' : (verdict === 'pass' ? 'pass' : 'fail')
  const t = durationMs === null || durationMs === undefined ? '—' : (Math.max(0, Number(durationMs) || 0) / 1000).toFixed(1) + 's'
  return `校枢复核：模型=${model || '—'}；耗时=${t}；结论=${v}；不通过条目=${Array.isArray(items) && items.length ? items.join('；') : '无'}；可跳过=${skippable ? '是' : '否'}`
}

// 判枢：纯函数判断（当轮生灭、零写入）
export function panShu(kind, input = {}, opts = {}) {
  const k = String(kind || '')
  const text = clean(input.text ?? input.goal ?? input.plan ?? input.decision ?? '')
  let output = {}
  try {
    if (k === 'brief') {
      output = { goal: cut(text, 80), intent: cut(opts.intent || '', 80), acceptance: cut(opts.acceptance || '', 80), constraints: SHOU_SHU_ITEMS.map((x) => x.rule), risks: opts.risks || [], next: cut(opts.next || '', 60) }
    } else if (k === 'decide') {
      output = { object: input.object || '方案', next: cut(text, 80), reason: cut(opts.reason || input.reason || '', 80), original: cut(opts.original || '', 80), forbidden: opts.forbidden || [] }
    } else if (k === 'clarify') {
      const r = readIntent(text)
      output = { vague: !!r.vague, guess: r.guess, questions: opts.questions || [], brief: opts.brief || null }
    } else if (k === 'understand') {
      const r = readIntent(text)
      output = { guess: r.guess, vague: !!r.vague, missing: r.missing || '', choices: r.choices || [] }
    } else if (k === 'tradeoff') {
      const r = scoreTradeoff(input.options || [], input.criteria, input.weights)
      output = { best: r.best?.text || '', total: r.best?.total ?? null, scored: (r.scored || []).map((x) => ({ text: cut(x.text, 30), total: x.total })), flip: r.flip || '' }
    } else if (k === 'reframe') {
      const r = reframeGoal(text)
      output = { oneLine: r.oneLine, real: r.real, lever: r.lever, tenX: r.tenX, stop: r.stop }
    } else if (k === 'premortem') {
      output = { items: premortem(text, Number(opts.count) || 5).map((x) => ({ failure: x.failure, signal: x.signal, fix: x.fix })) }
    } else if (k === 'veto') {
      const d = detectIntentVeto(text) || {}
      output = { object: input.object || d.object || '方案', constraint: input.constraint || d.constraint || cut(text, 60), alternative: input.alternative || d.alternative || '保持简单、最小改动', signals: input.signals || d.signals || [] }
    } else if (k === 'review') {
      output = { model: opts.model || '', durationMs: opts.durationMs ?? null, verdict: opts.verdict || 'pass', items: opts.items || [], skippable: !!opts.skippable }
    }
  } catch { output = { note: '判枢输入不足，保留原工具结果' } }
  return { organ: '判枢', kind: k, input: cut(text, 50), output, write: 0 }
}

const KIND_LABEL = { brief: '开工', decide: '改判', clarify: '需求确认', understand: '读懂', tradeoff: '权衡', reframe: '升维', premortem: '验尸', veto: '否决', review: '复核' }

export function panShuText(kind, input = {}, opts = {}) {
  const r = panShu(kind, input, opts)
  const o = r.output || {}
  let detail = ''
  if (kind === 'brief') detail = `目标=${cut(o.goal, 36)}；硬约束=${SHOU_SHU_ITEMS.length} 条；下一步=${cut(o.next || '按方案动手', 30)}；风险=${(o.risks || []).length} 条`
  else if (kind === 'decide') detail = `原判断=${cut(o.original || '（无）', 24)}→新判断=${cut(o.next, 36)}；原因=${cut(o.reason || '（未写）', 24)}`
  else if (kind === 'understand' || kind === 'clarify') detail = `判断=${cut(o.guess || '需确认', 40)}；模糊=${o.vague ? '是' : '否'}`
  else if (kind === 'tradeoff') detail = `推荐=${cut(o.best || '—', 30)}；改选条件=${cut(o.flip || '—', 30)}`
  else if (kind === 'reframe') detail = `一句话=${cut(o.oneLine || '', 40)}`
  else if (kind === 'premortem') detail = `最可能失败 ${o.items?.length || 0} 条`
  else if (kind === 'veto') detail = `对象=${o.object}；约束=${cut(o.constraint, 30)}；替代=${cut(o.alternative, 30)}`
  else if (kind === 'review') detail = reviewLine(o)
  return `【判枢·${KIND_LABEL[kind] || kind}】${detail}（当轮生灭·零写入）`
}

// 结项回放：初始判断 → 改判(n 次) → 拍板
export function closeReplay({ amends = [], decisions = [], decision = null } = {}) {
  const init = (amends || []).find((a) => a && a.kind === 'initial')
  const changes = (amends || []).filter((a) => a && a.kind === 'decision')
  const initialText = clean(init?.next || '') || clean(decisions?.[0]?.text || '') || '（无初始判断）'
  const finalText = clean(decision?.text || '') || clean(changes.at(-1)?.next || '') || initialText
  const n = changes.length || (decisions || []).length
  const chain = changes.length
    ? changes.map((c) => `${c.original ? cut(c.original, 20) + '→' : ''}${cut(c.next, 20)}`).join('；')
    : (decisions || []).map((d) => cut(d.text, 20)).join('→')
  return { initial: initialText, changes: n, final: finalText, chain, line: `回放=初始判断「${cut(initialText, 28)}」→改判(${n}次)→拍板「${cut(finalText, 28)}」` }
}

// 校枢：只读校准（读敛枢数据，给偏差；不拍板、不拦截、不写入）
export function xiaoShuSummary(shu = {}) {
  const accounts = Array.isArray(shu.accounts) ? shu.accounts : []
  const results = new Set(accounts.filter((a) => a && a.result).map((a) => a.predictionId))
  let hit = 0, miss = 0, open = 0
  for (const a of accounts) {
    if (!a) continue
    if (a.result === 'hit') hit++
    else if (a.result === 'miss') miss++
    else if (a.kind === 'bias-import') { hit += Number(a.hit) || 0; miss += Number(a.miss) || 0 }
    else if (a.kind === 'prediction' && a.status === 'open' && !results.has(a.predictionId)) open++
  }
  const done = hit + miss
  const rate = done ? Math.round((hit / done) * 100) : null
  const amends = Array.isArray(shu.amends) ? shu.amends : []
  return {
    hit, miss, open, done, rate,
    amendCount: amends.filter((a) => a && a.kind === 'decision').length,
    vetoCount: amends.filter((a) => a && a.kind === 'intent-veto').length,
  }
}

export function xiaoShuText(shu = {}) {
  const s = xiaoShuSummary(shu)
  if (!s.done && !s.open && !s.amendCount && !s.vetoCount) return ''
  const parts = []
  if (s.done || s.open) parts.push(`预测对账 命中 ${s.hit} / 证伪 ${s.miss} / 待验证 ${s.open}` + (s.rate === null ? '' : `（命中率 ${s.rate}%，偏差：未命中 ${s.miss} 条）`))
  if (s.amendCount) parts.push(`改判 ${s.amendCount} 次`)
  if (s.vetoCount) parts.push(`已登记意图否决 ${s.vetoCount} 条`)
  return '校枢校准：' + parts.join('｜')
}

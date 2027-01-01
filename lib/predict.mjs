// 预测校准与 premortem 检查点：纯函数，便于单测。
export function predictStats(all = []) {
  const hit = all.filter((x) => x.status === 'hit').length
  const miss = all.filter((x) => x.status === 'miss').length
  const open = all.filter((x) => x.status === 'open').length
  const done = hit + miss
  const rate = done ? Math.round((hit / done) * 100) : null
  return { hit, miss, open, done, rate, text: `命中 ${hit} / 证伪 ${miss} / 待验证 ${open}，命中率 ${rate === null ? '—' : rate + '%'}` }
}

export function premortemStatus(preds = []) {
  const open = preds.filter((p) => p.status === 'open')
  const premortemOpen = open.filter((p) => p.from === 'premortem')
  return { open, premortemOpen }
}

export function preStepPredictHints(preds = []) {
  const { open, premortemOpen } = premortemStatus(preds)
  if (premortemOpen.length) return [`premortem 检查点：${premortemOpen.length} 条事前验尸预测还没验证（${premortemOpen.slice(-3).map((p) => p.id).join('、')}）——有结果就 zongmi_predict hit/miss，结项前清掉`]
  if (open.length) return [`还有 ${open.length} 条预测待验证（${open.slice(-3).map((p) => p.id).join('、')}）：有结果用 zongmi_predict hit/miss`]
  return []
}

export function closePredictGaps(preds = []) {
  const { premortemOpen } = premortemStatus(preds)
  return premortemOpen.length ? [`premortem 检查点：还有 ${premortemOpen.length} 条预测没验证（${premortemOpen.slice(0, 5).map((p) => p.id).join('、')}）：先 zongmi_predict hit/miss`] : []
}

export function closePredictLine(preds = []) {
  if (!preds.length) return ''
  const { open, premortemOpen } = premortemStatus(preds)
  const hit = preds.filter((p) => p.status === 'hit').length
  const miss = preds.filter((p) => p.status === 'miss').length
  const done = hit + miss
  return `预测：未验证 ${open.length} 条` + (done ? `｜已判定 ${done} 条，命中率 ${Math.round((hit / done) * 100)}%` : '') + (premortemOpen.length ? `｜premortem 未验证 ${premortemOpen.slice(0, 5).map((p) => p.id).join('、')}` : '')
}

export function canJudge(p) { return !!p && p.status === 'open' }

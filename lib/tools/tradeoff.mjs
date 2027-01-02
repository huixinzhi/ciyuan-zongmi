// M4-3 抽出的工具注册：zongmi_tradeoff（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { scoreTradeoff } from '../playbook.mjs'
import { panShuText } from '../shu.mjs'

export function makeTradeoffTool({ output }) {
  return {
    name: 'zongmi_tradeoff',
    description: '总秘·权衡台：把几个方案按标准打分（默认：见效快/成本低/风险小/可回退/长期值，可自定义 criteria 与 weights），给推荐与「什么情况下该改选」。options 必填。',
    parameters: {
      type: 'object',
      properties: {
        options: { type: 'array', items: { type: 'string' }, description: '候选方案（2-6 个）' },
        criteria: { type: 'array', items: { type: 'string' }, description: '评判标准（可选，默认五条）' },
        weights: { type: 'array', items: { type: 'number' }, description: '各标准权重（可选，默认 1）' },
      },
      required: ['options'],
      additionalProperties: false,
    },
    output,
    timeoutMs: 15000,
    execute: async (args = {}) => {
      const r = scoreTradeoff(args?.options, args?.criteria, args?.weights)
      if (!r.best) return '【总秘·权衡台】没有可打分的方案（请传 options）。'
      const out = ['【总秘·权衡台】标准：' + r.crit.map((c, i) => `${c}×${r.weights[i]}`).join(' · ')]
      r.scored.forEach((o, i) => out.push(`${i + 1}. ${clip(o.text, 40)} → ${o.total} 分（${o.scores.map((v, k) => `${r.crit[k]} ${v}`).join(' / ')}）`))
      out.push(`推荐：${r.best.text}（${r.best.total} 分）`)
      if (r.flip) out.push('改选条件：' + r.flip)
      out.push(panShuText('tradeoff', { options: args?.options, criteria: args?.criteria, weights: args?.weights }))
      return out.join('\n')
    },
  }
}

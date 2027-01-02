// M4-3 抽出的工具注册：zongmi_foresee（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { foreseeNext } from '../playbook.mjs'
import { xiaoShuText } from '../shu.mjs'

export function makeForeseeTool({ withSession, saveState, addPrediction, readShu, foreseeTopic, foreseeState, output }) {
  return {
    name: 'zongmi_foresee',
    description: '总秘·用户下一步推演：根据用户原话、当前方案与会话上下文，推演用户接下来最可能做的行为/操作、原因、苗头信号和可以提前做的准备。只是推测不是事实；adopt=true 可把前几条落成预测。text 缺省用用户最近原话。',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '用户原话/要推演的文本（可省：缺省用用户最近原话+当前方案）' },
        count: { type: 'number', description: '条数（默认 3，2-5）' },
        adopt: { type: 'boolean', description: '把前几条落成预测（默认 false）' },
      },
      additionalProperties: false,
    },
    output,
    timeoutMs: 15000,
    execute: async (args = {}, exec) => {
      const { sid, s } = await withSession(exec)
      const raw = clip(args?.text, 300) || foreseeTopic(s) || [s?.decision?.goal, s?.decision?.text].filter(Boolean).join(' ')
      const n = Number.isFinite(Number(args?.count)) ? Math.min(5, Math.max(2, Math.floor(Number(args.count)))) : 3
      const list = foreseeNext(raw, n, foreseeState(s))
      const out = ['【总秘·用户下一步推演】依据：' + clip(raw || '（通用）', 70)]
      list.forEach((x, i) => out.push(`${i + 1}. 可能会${x.action}\n   为什么：${x.why}｜苗头：${x.cue}｜提前准备：${x.prep}`))
      if (args?.adopt && s) {
        const made = []
        for (const x of list.slice(0, 3)) {
          const p = addPrediction(s, { text: `用户可能会${x.action}`, trigger: x.cue, countermeasure: x.prep, type: 'chance', from: 'foresee' })
          if (p) made.push(p)
        }
        if (made.length) { saveState(sid); out.push('已落成预测：' + made.map((p) => p.id).join('、') + '（到点用 zongmi_predict hit/miss 验证）') }
      }
      try { const xt = xiaoShuText(readShu()); if (xt) out.push(xt) } catch {}
      out.push('说明：以上是根据现有信息做的推测，不是事实；挑最像的 1-2 条提前准备即可。')
      return out.join('\n')
    },
  }
}

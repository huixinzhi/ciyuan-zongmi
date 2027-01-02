// M4-3 抽出的工具注册：zongmi_premortem（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { premortem } from '../playbook.mjs'
import { xiaoShuText } from '../shu.mjs'

export function makePremortemTool({ withSession, saveState, addPrediction, readShu, output }) {
  return {
    name: 'zongmi_premortem',
    description: '总秘·事前验尸：动手前先假设「这事最后黄了」，倒推最可能的失败原因、早期信号与对策；adopt=true 把前几条落成预测（到点验证）。plan 不传用当前方案。',
    parameters: {
      type: 'object',
      properties: {
        plan: { type: 'string', description: '要做的事（不传用当前方案/目标）' },
        adopt: { type: 'boolean', description: '是否把失败原因落成预测（默认 false）' },
        count: { type: 'number', description: '条数（默认 5，最多 8）' },
      },
      additionalProperties: false,
    },
    output,
    timeoutMs: 15000,
    execute: async (args = {}, exec) => {
      const { sid, s } = await withSession(exec)
      const plan = clip(args?.plan, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
      const n = Number.isFinite(Number(args?.count)) ? Math.min(8, Math.max(2, Math.floor(Number(args.count)))) : 5
      const list = premortem(plan, n)
      const out = ['【总秘·事前验尸】假设这事最后黄了——' + clip(plan || '（通用）', 60)]
      list.forEach((x, i) => out.push(`${i + 1}. 最可能：${x.failure}\n   早期信号：${x.signal}\n   对策：${x.fix}`))
      if (args?.adopt && s) {
        const made = []
        for (const x of list.slice(0, 3)) {
          const p = addPrediction(s, { text: x.failure, trigger: x.signal, countermeasure: x.fix, type: 'risk', from: 'premortem' })
          if (p) made.push(p)
        }
        if (made.length) { saveState(sid); out.push('已落成预测：' + made.map((p) => p.id).join('、') + '（到点用 zongmi_predict hit/miss 验证）') }
      }
      try { const xt = xiaoShuText(readShu()); if (xt) out.push(xt) } catch {}
      return out.join('\n')
    },
  }
}

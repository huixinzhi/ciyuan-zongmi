// M4-3 抽出的工具注册：zongmi_understand（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { nowIso } from '../format.mjs'
import { readIntent } from '../playbook.mjs'
import { panShuText } from '../shu.mjs'

export function makeUnderstandTool({ withSession, saveState, limits, output }) {
  return {
    name: 'zongmi_understand',
    description: '总秘·读懂用户：判断用户这句话是否模糊，给出「我这样理解你的话」复述 + 没说清的点 + 2-3 个可能意思让用户一句话挑。text 不传用用户最近原话。',
    parameters: { type: 'object', properties: { text: { type: 'string', description: '用户原话（不传用最近一条用户消息）' } }, additionalProperties: false },
    output,
    timeoutMs: 10000,
    execute: async (args = {}, exec) => {
      const { sid, s } = await withSession(exec)
      const raw = clip(args?.text, limits.userText) || clip(s?.lastUserText || '', limits.userText)
      if (!raw) return '【总秘·读懂用户】没有可分析的话（请传 text）。'
      const r = readIntent(raw)
      if (s) {
        s.reading = { at: nowIso(), raw: clip(raw, 80), guess: r.guess, vague: r.vague, choices: r.choices }
        if (sid) saveState(sid)
      }
      const out = ['【总秘·读懂用户】用户原话：' + clip(raw, 80), '我这样理解：' + r.guess]
      out.push(r.vague ? `⚠ 表达比较宽：${r.missing || '范围可大可小'}` : '意思还算清楚，可以直接干')
      if (r.vague) out.push('可能的几种意思（让用户一句话挑）：' + r.choices.map((c, i) => `${i + 1}. ${c}`).join('  ') + '｜回复开头先复述「你要的是…，对吗？」再动手')
      out.push(panShuText('understand', { text: raw }))
      return out.join('\n')
    },
  }
}

// M4-3 抽出的第一个工具注册：zongmi_reframe（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { reframeGoal } from '../playbook.mjs'
import { panShuText } from '../shu.mjs'

export function makeReframeTool({ withSession, output }) {
  return {
    name: 'zongmi_reframe',
    description: '总秘·升维：把用户这句话往上问一层——真正要达成的目标、杠杆点、十倍版、先停掉什么、一句话结论。用户盯着「怎么做」时先校正「为什么做」。',
    parameters: { type: 'object', properties: { goal: { type: 'string', description: '目标/用户原话（不传用当前方案）' } }, additionalProperties: false },
    output,
    timeoutMs: 12000,
    execute: async (args = {}, exec) => {
      const { s } = await withSession(exec)
      const goal = clip(args?.goal, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
      const r = reframeGoal(goal)
      return ['【总秘·升维】' + clip(goal || '（通用）', 70), '一句话：' + r.oneLine, '往上一层（真正要的）：' + r.real, '杠杆点：' + r.lever, '十倍版：' + r.tenX, '先停掉：' + r.stop, '用法：升维是想远一步，不是否定用户；说完把落点收回到下一步动作。', panShuText('reframe', { text: goal })].join('\n')
    },
  }
}

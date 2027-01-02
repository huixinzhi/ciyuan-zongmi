// M4-3 抽出的工具注册：zongmi_skill（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { formatRoute, routeTask } from '../skill-router.mjs'
import { pstackIndex, pstackSearch, pstackRead } from '../pstack.mjs'

export function makeSkillTool({ output }) {
  return {
    name: 'zongmi_skill',
    description: 'pstack 工程技能库（60 个技能，含 24 条原则，随总秘内置）：route=任务描述（先分类，只返回任务类型与建议技能名，不返回全文）；无参列技能索引；query 关键词搜索；name 取技能或 playbook 全文（如 poteto-mode、tdd、principle-laziness-protocol、poteto-mode/playbooks/bug-fix）。任务型开工前先 route 再按需读。',
    parameters: {
      type: 'object',
      properties: {
        route: { type: 'string', description: '任务描述：先分类，返回任务类型与建议先读的技能名（不返回全文）' },
        name: { type: 'string', description: '技能名或子文件，如 poteto-mode / principle-laziness-protocol / poteto-mode/playbooks/bug-fix' },
        query: { type: 'string', description: '关键词搜索技能名与描述' },
        max: { type: 'integer', description: '返回最大字符数（name 读取时有效，默认 12000，上限 40000）' },
      },
      additionalProperties: false,
    },
    output,
    timeoutMs: 15000,
    execute: async (args = {}) => {
      const routeText = clip(args?.route, 400)
      if (routeText) return formatRoute(routeTask(routeText))
      const name = clip(args?.name, 200)
      if (name) {
        const r = pstackRead(name, args?.max)
        if (!r) return `【总秘·pstack】没有找到技能「${name}」。先调 zongmi_skill() 看索引，或 zongmi_skill(query=…) 搜索。`
        return `【总秘·pstack】${r.name} · ${r.path} · ${r.lines} 行${r.truncated ? `（已截断到前 ${r.text.length} 字符，可用 max 调大）` : ''}\n${r.text}`
      }
      const query = clip(args?.query, 200)
      if (query) {
        const hits = pstackSearch(query, 10)
        if (!hits.length) return `【总秘·pstack】没有匹配「${query}」的技能。`
        return `【总秘·pstack】匹配「${query}」${hits.length} 个：\n` + hits.map((s) => `- ${s.name}：${s.description || '（无描述）'}`).join('\n')
      }
      const list = pstackIndex()
      return `【总秘·pstack】共 ${list.length} 个技能（原文在 pstack/skills/，用 zongmi_skill(name=…) 取全文；poteto-mode 是总入口）：\n` + list.map((s) => `- ${s.name}${s.hasPlaybooks ? '（含 playbooks）' : ''}`).join('\n')
    },
  }
}

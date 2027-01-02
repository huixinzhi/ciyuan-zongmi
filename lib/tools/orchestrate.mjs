// M4-3 抽出的工具注册：zongmi_orchestrate（行为保持，契约字段逐字照搬）。
import { clip } from '../config.mjs'
import { matchCatalog, formatOrchestration } from '../catalog.mjs'

export function makeOrchestrateTool({ withSession, probePackages, output }) {
  return {
    name: 'zongmi_orchestrate',
    description: '总秘插件调度：按任务关键词匹配已装插件与入口，给调度单（推荐插件、入口、顺序、冲突提醒）。不确定用什么时调用。',
    parameters: {
      type: 'object',
      properties: { task: { type: 'string', description: '任务描述（不传用当前方案与用户原话）' } },
      additionalProperties: false,
    },
    output,
    timeoutMs: 15000,
    execute: async (args = {}, exec) => {
      const { s } = await withSession(exec)
      const taskText = clip(args?.task, 300) || [s?.decision?.goal, s?.decision?.text, s?.lastUserText].filter(Boolean).join(' ')
      return formatOrchestration(taskText, matchCatalog(taskText), probePackages())
    },
  }
}

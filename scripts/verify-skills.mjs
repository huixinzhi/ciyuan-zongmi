// 技能库质量检查：60 技能专属元数据、非空字段、24 原则、通用环检测、12 类路由与工作流。
import { pstackIndex } from '../lib/pstack.mjs'
import { TASK_TYPES, SKILL_META, skillMeta, routeTask, WORKFLOWS, findDuplicateSkills } from '../lib/skill-router.mjs'

let failed = 0
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond || !extra ? '' : ' | ' + extra}`); if (!cond) failed++ }

const idx = pstackIndex()
check('技能 60 个且名字唯一', idx.length === 60 && new Set(idx.map((s) => s.name)).size === 60, String(idx.length))
const missing = idx.filter((s) => !Object.prototype.hasOwnProperty.call(SKILL_META, s.name)).map((s) => s.name)
check('60 个技能都有专属 SKILL_META 条目', missing.length === 0, missing.join(','))
const principles = idx.filter((s) => s.name.startsWith('principle-'))
check('原则 24 条且全部有专属元数据', principles.length === 24 && principles.every((s) => Object.prototype.hasOwnProperty.call(SKILL_META, s.name)))
const nonEmpty = (m) => ['purpose', 'when', 'notWhen', 'inputs', 'outputs'].every((f) => String(m[f] || '').trim().length > 0) && Array.isArray(m.taskTypes) && m.taskTypes.length > 0 && Array.isArray(m.triggers) && m.triggers.length > 0
const emptyFields = idx.filter((s) => !nonEmpty(skillMeta(s.name))).map((s) => s.name)
check('元数据核心字段全部非空（60 技能）', emptyFields.length === 0, emptyFields.join(','))
check('24 条原则 purpose/when 全量非空', principles.every((s) => SKILL_META[s.name].purpose.trim() && SKILL_META[s.name].when.trim()))
// 通用多节点环检测
const names = new Set(Object.keys(SKILL_META))
const state = new Map(); let cyc = ''
const dfs = (n, stack) => {
  if (cyc) return
  const st = state.get(n) || 0
  if (st === 1) { cyc = [...stack.slice(stack.indexOf(n)), n].join('→'); return }
  if (st === 2) return
  state.set(n, 1)
  for (const d of (SKILL_META[n].deps || [])) { if (!names.has(d)) { cyc = `${n}→缺失:${d}`; return } dfs(d, [...stack, n]) }
  state.set(n, 2)
}
for (const n of names) dfs(n, [])
check('元数据依赖存在且无多节点环', !cyc, cyc)
check('任务类型 12 类且唯一', TASK_TYPES.length === 12 && new Set(TASK_TYPES.map((t) => t.type)).size === 12)
check('路由技能都真实存在', TASK_TYPES.every((t) => t.skills.every((s) => idx.some((x) => x.name === s.split('/')[0]))))
check('架构类工作流含 architect+arena', WORKFLOWS.architecture.join(' ').includes('architect') && WORKFLOWS.architecture.join(' ').includes('arena'))
check('审查类工作流含 interrogate', WORKFLOWS.review.join(' ').includes('interrogate'))
const arch = routeTask('设计一个模块架构并比较方案')
check('routeTask 返回 workflow', arch.type === 'architecture' && Array.isArray(arch.workflow) && arch.workflow.length > 0)
check('correct 技能有专属元数据', Object.prototype.hasOwnProperty.call(SKILL_META, 'correct') && SKILL_META.correct.purpose.includes('纠正'))
const dups = findDuplicateSkills()
check('技能元数据无重复（purpose / triggers）', dups.length === 0, dups.map((d) => d.names.join('/')).join(';'))

console.log(failed ? `FAILED ${failed}` : 'ALL PASS')
process.exit(failed ? 1 : 0)

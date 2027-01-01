// 技能库质量检查：60 技能、24 条原则元数据、统一字段、依赖无环、12 类路由与工作流。
import { pstackIndex } from '../lib/pstack.mjs'
import { TASK_TYPES, SKILL_META, skillMeta, routeTask, WORKFLOWS } from '../lib/skill-router.mjs'

let failed = 0
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${cond || !extra ? '' : ' | ' + extra}`); if (!cond) failed++ }

const idx = pstackIndex()
check('技能 60 个且名字唯一', idx.length === 60 && new Set(idx.map((s) => s.name)).size === 60, String(idx.length))
const principles = idx.filter((s) => s.name.startsWith('principle-'))
const metaPrinciples = Object.keys(SKILL_META).filter((k) => k.startsWith('principle-'))
check('原则 24 条且元数据全覆盖', principles.length === 24 && principles.every((s) => SKILL_META[s.name]), `meta=${metaPrinciples.length}/${principles.length}`)
const FIELDS = ['name', 'purpose', 'when', 'notWhen', 'inputs', 'outputs', 'deps', 'needsAgent', 'needsApproval', 'needsReview', 'taskTypes', 'triggers']
check('元数据字段齐全（全部 60 技能）', idx.every((s) => { const m = skillMeta(s.name); return FIELDS.every((f) => f in m) }))
const deps = Object.entries(SKILL_META).flatMap(([k, m]) => (m.deps || []).map((d) => [k, d]))
const cycle = deps.some(([a, b]) => (SKILL_META[b]?.deps || []).includes(a))
check('元数据依赖无两两循环', !cycle, deps.map((x) => x.join('→')).join(','))
check('任务类型 12 类且唯一', TASK_TYPES.length === 12 && new Set(TASK_TYPES.map((t) => t.type)).size === 12)
check('架构类工作流含 architect+arena', WORKFLOWS.architecture.join(' ').includes('architect') && WORKFLOWS.architecture.join(' ').includes('arena'))
check('审查类工作流含 interrogate', WORKFLOWS.review.join(' ').includes('interrogate'))
const arch = routeTask('设计一个模块架构并比较方案')
check('routeTask 返回 workflow', arch.type === 'architecture' && Array.isArray(arch.workflow) && arch.workflow.length > 0)
check('原则字段非空（抽查 3 条）', ['principle-fix-root-causes', 'principle-prove-it-works', 'principle-encode-lessons-in-structure'].every((k) => (SKILL_META[k]?.purpose || '').length > 0))

console.log(failed ? `FAILED ${failed}` : 'ALL PASS')
process.exit(failed ? 1 : 0)

// 验证 pstack 已完整并入总秘：技能清单、库函数、接线、安装脚本。
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pstackIndex, pstackSearch, pstackRead, pstackHint } from '../lib/pstack.mjs'
import { TASK_TYPES, routeTask } from '../lib/skill-router.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
let failed = 0
const check = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${extra ? ' | ' + extra : ''}`); if (!cond) failed++ }

const idx = pstackIndex()
check('技能索引 60 个', idx.length === 60, String(idx.length))
const principles = idx.filter((s) => s.name.startsWith('principle-'))
check('原则 24 条', principles.length === 24, String(principles.length))
check('核心技能存在', ['poteto-mode', 'tdd', 'unslop', 'no-prose', 'technical-writing'].every((n) => idx.some((s) => s.name === n)))
const skillDirs = readdirSync(join(ROOT, 'pstack', 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
check('技能目录 60 个（独立枚举）', skillDirs.length === 60, String(skillDirs.length))
check('每个技能目录都有 SKILL.md', skillDirs.every((n) => existsSync(join(ROOT, 'pstack', 'skills', n, 'SKILL.md'))))
check('poteto-mode playbook 22 个', readdirSync(join(ROOT, 'pstack', 'skills', 'poteto-mode', 'playbooks')).filter((f) => f.endsWith('.md')).length === 22)
check('读取 SKILL.md', /Laziness/i.test(pstackRead('principle-laziness-protocol')?.text || ''))
check('读取 playbook', (pstackRead('poteto-mode/playbooks/bug-fix')?.lines || 0) > 5)
check('目录穿越被拒', pstackRead('poteto-mode/../../etc/passwd') === null && pstackRead('../package.json') === null)
check('搜索命中', pstackSearch('deletion refactoring').some((s) => s.name.includes('laziness')))
check('pstackHint 带常驻原则', pstackHint('修复 bug 加测试').includes('principle-laziness-protocol'))
const indexSrc = readFileSync(join(ROOT, 'index.js'), 'utf8')
check('zongmi_skill 已注册', indexSrc.includes("name: 'zongmi_skill'"))
check('pre-step 注入 pstackHint', /parts\.push\(pstackHint\(/.test(indexSrc))
check('技能路由 12 类', TASK_TYPES.length === 12 && routeTask('修复这个 bug').type === 'bug-fix')
check('zongmi_skill 支持 route', indexSrc.includes("route: { type: 'string'") && indexSrc.includes('formatRoute(routeTask('))
check('package files 含 pstack', (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).files || []).includes('pstack'))
for (const [f, needle] of [['install.sh', '"$HERE/pstack"'], ['install-dsh.sh', 'cp -R "$HERE/pstack"'], ['install-dsh.ps1', '(Join-Path $here "pstack")']]) check(`${f} 拷贝 pstack`, readFileSync(join(ROOT, f), 'utf8').includes(needle))
const leftovers = []
const walk = (dir) => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (!e.name.endsWith('.md') && e.name !== 'LICENSE') leftovers.push(p) } }
walk(join(ROOT, 'pstack'))
// 非文档附件只允许「被技能正文（SKILL.md / playbooks/*.md）引用的 references/ 或 scripts/」
const unreferenced = []
for (const p of leftovers) {
  const rel = p.slice(join(ROOT, 'pstack', 'skills').length + 1).split(/[\\/]/)
  const skill = rel[0]
  const bucket = rel.includes('references') ? 'references' : (rel.includes('scripts') ? 'scripts' : '')
  let text = ''
  try {
    const dir = join(ROOT, 'pstack', 'skills', skill)
    text = readFileSync(join(dir, 'SKILL.md'), 'utf8')
    try { for (const f of readdirSync(join(dir, 'playbooks'))) if (f.endsWith('.md')) text += '\n' + readFileSync(join(dir, 'playbooks', f), 'utf8') } catch {}
  } catch {}
  if (!bucket || !text.includes(bucket + '/')) unreferenced.push(p.slice(ROOT.length + 1))
}
check('pstack 非文档附件均被技能正文引用（references/scripts）', unreferenced.length === 0, unreferenced.slice(0, 3).join(','))
console.log(failed ? `FAILED ${failed}` : 'ALL PASS')
process.exit(failed ? 1 : 0)

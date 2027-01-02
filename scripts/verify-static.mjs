// 零依赖静态检查：语法、JSON、核心文件、模块引用与导入、工具注册、入口配置、占位扫描。
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`)
}

function walk(dir, out = []) {
  let entries = []
  try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'pstack' || e.name === '.github') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

const files = walk(ROOT)
const codeFiles = ['index.js', ...files.filter((f) => /\.(mjs|js)$/.test(f) && !f.endsWith('/index.js'))]
const jsonFiles = files.filter((f) => f.endsWith('.json'))

// 1) 核心文件齐全
const CORE = ['index.js', 'package.json', 'plugin-entry.json', 'cordis.patch.yml', 'lib/pstack.mjs', 'lib/security.mjs', 'lib/shu.mjs', 'lib/review-gates.mjs', 'pstack/skills/poteto-mode/SKILL.md', 'scripts/verify-pstack.mjs']
const missing = CORE.filter((p) => !existsSync(join(ROOT, p)))
check('核心文件齐全', missing.length === 0, missing.join(', '))

// 2) JS/MJS 语法
const badSyntax = []
for (const f of codeFiles) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'ignore' }) } catch { badSyntax.push(relative(ROOT, f)) }
}
check(`JS/MJS 语法检查（${codeFiles.length} 个文件）`, badSyntax.length === 0, badSyntax.join(', '))

// 3) JSON 合法性
const badJson = []
for (const f of jsonFiles) {
  try { JSON.parse(readFileSync(f, 'utf8')) } catch { badJson.push(relative(ROOT, f)) }
}
check(`JSON 配置合法（${jsonFiles.length} 个）`, badJson.length === 0, badJson.join(', '))

// 4) 相对模块引用存在
const refRe = /(?:from|import)\s+['"](\.{1,2}\/[^'"]+)['"]/g
const badRefs = []
for (const f of codeFiles) {
  const src = readFileSync(f, 'utf8')
  for (const m of src.matchAll(refRe)) {
    if (!existsSync(join(dirname(f), m[1]))) badRefs.push(`${relative(ROOT, f)} -> ${m[1]}`)
  }
}
check('相对模块引用存在', badRefs.length === 0, badRefs.slice(0, 5).join('；'))

// 5) 模块可正常导入
const importTargets = ['lib/pstack.mjs', 'lib/security.mjs', 'lib/shu.mjs', 'lib/review-gates.mjs', 'lib/agents.mjs', 'lib/playbook.mjs', 'lib/context.mjs', 'lib/clarify.mjs', 'lib/predict.mjs', 'lib/turn-steps.mjs', 'lib/catalog.mjs', 'index.js']
const badImport = []
let idxMod = null
for (const rel of importTargets) {
  try {
    const mod = await import(pathToFileURL(join(ROOT, rel)).href)
    if (rel === 'index.js') idxMod = mod
  } catch (e) { badImport.push(`${rel}: ${e?.message ?? e}`) }
}
check(`模块可导入（${importTargets.length} 个）`, badImport.length === 0, badImport.join('；').slice(0, 300))
check('index.js 插件导出完整', !!idxMod && typeof idxMod.apply === 'function' && typeof idxMod.name === 'string', idxMod ? `name=${idxMod.name}` : '未导入')

// 6) 工具注册名称：唯一且关键工具齐全（内联 registerTool + lib/tools/ 工厂两处都算）
const indexSrc = readFileSync(join(ROOT, 'lib', 'apply.mjs'), 'utf8')
let toolsSrc = ''
try { for (const f of readdirSync(join(ROOT, 'lib', 'tools')).filter((x) => x.endsWith('.mjs'))) toolsSrc += readFileSync(join(ROOT, 'lib', 'tools', f), 'utf8') + '\n' } catch {}
const names = [
  ...[...indexSrc.matchAll(/registerTool\(\{\s*name:\s*'([^']+)'/g)].map((m) => m[1]),
  ...[...toolsSrc.matchAll(/^\s*name:\s*'([^']+)'/gm)].map((m) => m[1]),
]
const dup = names.filter((n, i) => names.indexOf(n) !== i)
check(`工具注册名唯一（${names.length} 个）`, dup.length === 0 && names.length >= 20, dup.join(', '))
const mustHave = ['zongmi_status', 'zongmi_brief', 'zongmi_task', 'zongmi_review', 'zongmi_veto', 'zongmi_skill', 'zongmi_close']
const missTools = mustHave.filter((n) => !names.includes(n))
check('关键工具已注册', missTools.length === 0, missTools.join(', '))

// 7) 插件入口配置
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const pe = JSON.parse(readFileSync(join(ROOT, 'plugin-entry.json'), 'utf8'))
check('plugin-entry.json 字段完整', !!pe.name && !!pe.version && !!pe.schema && pe.publicConfig !== undefined && pe.active !== undefined)
check('版本一致（package.json <-> plugin-entry.json）', pkg.version === pe.version, `${pkg.version} / ${pe.version}`)
const filesField = pkg.files || []
check('package.json 入口与打包清单完整', pkg.main === 'index.js' && pkg.exports?.['.'] === './index.js' && ['index.js', 'lib', 'pstack', 'scripts', 'plugin-entry.json'].every((p) => filesField.includes(p)), 'files=' + filesField.length)

// 8) 核心配置明显错误
const configSrc = readFileSync(join(ROOT, 'lib/config.mjs'), 'utf8')
const defaultsOk = /TURN_STEP_CAP\s*=\s*12/.test(indexSrc) && /SUBSTEP_CAP\s*=\s*5/.test(indexSrc) && /warnTokens:\s*650000/.test(configSrc)
check('核心默认值一致（步数 12/5、warnTokens 650000）', defaultsOk)
const peWarnOk = (pe.publicConfig?.warnTokens === undefined || pe.publicConfig.warnTokens === 650000) && (pe.schema?.properties?.warnTokens?.default === undefined || pe.schema.properties.warnTokens.default === 650000)
check('plugin-entry.json 的 warnTokens 与默认一致', peWarnOk)

// 9) 占位内容扫描（核心代码）
const placeFiles = ['index.js', ...files.filter((f) => f.includes('/lib/') && !f.includes('/lib/dl/') && /\.(mjs|js)$/.test(f))]
const placeRe = /\b(TODO|FIXME|XXX|PLACEHOLDER)\b|待实现|未实现/
const badPlace = placeFiles.filter((f) => placeRe.test(readFileSync(f, 'utf8')))
check('无明显占位内容（TODO/FIXME/未实现）', badPlace.length === 0, badPlace.map((f) => relative(ROOT, f)).join(', '))

const failed = results.filter((r) => !r.ok)
console.log(`STATIC: ${results.length - failed.length} pass / ${failed.length} fail`)
process.exit(failed.length ? 1 : 0)

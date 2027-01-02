// 零依赖轻量 lint：全部 JS/MJS 通过 node --check 语法检查；核心代码（index.js 与 lib/）禁 debugger / var / TODO / FIXME。
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git' || e.name === 'pstack') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(mjs|js)$/.test(e.name)) out.push(p)
  }
  return out
}

const files = walk(ROOT)
let failed = 0
for (const f of files) {
  const rel = relative(ROOT, f)
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'ignore' })
  } catch {
    console.log('FAIL syntax ' + rel)
    failed++
  }
}

const core = files.filter((f) => /(^|[\\/])index\.js$/.test(f) || f.includes('/lib/'))
for (const f of core) {
  const rel = relative(ROOT, f)
  const src = readFileSync(f, 'utf8')
  if (/\bdebugger\b/.test(src)) { console.log('FAIL debugger ' + rel); failed++ }
  if (/\bvar\s+[A-Za-z_$]/.test(src)) { console.log('FAIL var ' + rel); failed++ }
  if (/\bTODO\b|\bFIXME\b/.test(src)) { console.log('FAIL todo ' + rel); failed++ }
}

console.log(`LINT: ${files.length} files syntax-checked, ${core.length} core files rule-checked, ${failed} fail`)
process.exit(failed ? 1 : 0)

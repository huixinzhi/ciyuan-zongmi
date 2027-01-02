// 零依赖统一测试报告：静态检查 + 全部默认离线测试。
// 真实 API 集成测试默认关闭，不计入通过，在报告中列为「未执行」。
import { spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

function runNode(args, env = {}) {
  const r = spawnSync(process.execPath, args, {
    cwd: ROOT, encoding: 'utf8', timeout: 180000, maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, ...env },
  })
  return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), error: r.error ? String(r.error.message || r.error) : '' }
}
const num = (out, re) => { const m = re.exec(out); return m ? Number(m[1]) : null }

// 1) 静态检查
const st = runNode(['scripts/verify-static.mjs'])
const sm = /STATIC:\s*(\d+)\s*pass\s*\/\s*(\d+)\s*fail/.exec(st.out)
const staticPass = sm ? Number(sm[1]) : 0
const staticFail = sm ? Number(sm[2]) : (st.status === 0 ? 0 : 1)
const staticOk = st.status === 0 && !!sm && staticFail === 0

// 2) 离线测试（排除真实 API 集成测试）
let allTestFiles = []
try { allTestFiles = readdirSync(join(ROOT, 'test')).filter((f) => f.endsWith('.test.mjs')).sort() } catch {}
const apiFile = allTestFiles.find((f) => f.includes('api-integration'))
const files = allTestFiles.filter((f) => !f.includes('api-integration')).map((f) => join('test', f))
const t = files.length ? runNode(['--test', '--test-reporter=tap', ...files]) : { status: 1, out: 'EMPTY_TEST_SET', error: '' }

const tests = num(t.out, /^# tests (\d+)/m) ?? 0
const pass = num(t.out, /^# pass (\d+)/m) ?? 0
const fail = num(t.out, /^# fail (\d+)/m) ?? 0
const skip = num(t.out, /^# skipped (\d+)/m) ?? 0
const cancelled = num(t.out, /^# cancelled (\d+)/m) ?? 0
const todo = num(t.out, /^# todo (\d+)/m) ?? 0

const notRun = (t.status === null ? files.length : 0) + (apiFile ? 1 : 0)
const failedNames = [...t.out.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1].trim())
const reasons = [...t.out.matchAll(/^\s*error:\s*(.+)$/gm)].map((m) => m[1].trim()).filter(Boolean)
const zeroTests = tests === 0
const ok = staticOk && t.status === 0 && fail === 0 && cancelled === 0 && !zeroTests

let logPath = ''
if (!ok) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-test-report-'))
  logPath = join(dir, 'full-output.txt')
  writeFileSync(logPath, `== static ==\n${st.out}\n== tests ==\n${t.out}\n`)
}

const suggestions = []
if (!staticOk) suggestions.push('按静态检查 FAIL 项逐条修复（语法 / JSON / 模块引用 / 配置 / 占位），再跑 npm run test:static')
if (t.status === null) suggestions.push('测试进程未正常结束（超时或启动失败），检查 Node 版本并重跑 npm run test:all')
if (zeroTests) suggestions.push('没有发现任何测试用例：确认 test/ 下有 *.test.mjs，不要出现零测试却显示成功')
if (fail > 0) suggestions.push('先跑 npm run test:core 定位核心模块失败，再按失败模块堆栈修复，最后重跑 npm run test:all')
if (!suggestions.length) suggestions.push('—')

console.log('== 总秘零依赖测试系统 · 报告 ==')
console.log(`静态检查   ${staticOk ? 'PASS' : 'FAIL'}（${staticPass} pass / ${staticFail} fail）`)
console.log(`测试总数   ${tests}`)
console.log(`通过       ${pass}`)
console.log(`失败       ${fail}`)
console.log(`跳过       ${skip}`)
console.log(`未执行     ${notRun}${apiFile ? '（真实 API 集成测试默认关闭，npm run test:api 单独跑）' : ''}`)
console.log(`取消/待办  ${cancelled}/${todo}`)
if (failedNames.length) console.log(`失败模块   ${[...new Set(failedNames)].join('；')}`)
console.log(`失败原因   ${failedNames.length ? (reasons.length ? reasons.slice(0, 6).join('；') : '见完整输出') : (staticOk ? '—' : '静态检查有 FAIL 项，见上方输出')}`)
console.log(`建议修复   ${suggestions.join('；')}`)
if (logPath) console.log(`完整输出   ${logPath}`)
console.log(`总体       ${ok ? 'PASS' : 'FAIL'}（退出码 ${ok ? 0 : 1}）`)
process.exit(ok ? 0 : 1)

// 总秘自检（M4-2 从 index.js 抽出，行为保持）：核心文件、静态检查、离线测试、入口版本与注册探测
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

export function runSelfcheck({ root, probe }) {
  const lines = []
  const problems = []
  const core = ['index.js', 'package.json', 'plugin-entry.json', 'lib', 'pstack', 'scripts']
  const missing = core.filter((p) => !existsSync(join(root, p)))
  lines.push(`核心文件：${missing.length ? '缺 ' + missing.join('、') : '齐全'}`)
  if (missing.length) problems.push('缺少核心文件：' + missing.join('、'))

  const staticScript = join(root, 'scripts', 'verify-static.mjs')
  if (existsSync(staticScript)) {
    let out = ''
    try {
      out = execFileSync(process.execPath, ['scripts/verify-static.mjs'], { cwd: root, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) { out = String(e?.stdout || '') + String(e?.stderr || '') }
    const m = /STATIC:\s*(\d+)\s*pass\s*\/\s*(\d+)\s*fail/.exec(out)
    lines.push(`静态检查：${m ? `${m[1]} 通过 / ${m[2]} 失败` : '未得到结果'}`)
    if (!m || Number(m[2]) > 0) problems.push('静态检查未全过（跑 npm run test:static 查看 FAIL 行）')
  } else {
    lines.push('静态检查：未提供 scripts/verify-static.mjs（未执行）')
    problems.push('缺少 scripts/verify-static.mjs')
  }

  let testFiles = []
  try {
    testFiles = readdirSync(join(root, 'test'))
      .filter((f) => f.endsWith('.test.mjs') && !f.includes('api-integration'))
      .sort().map((f) => 'test/' + f)
  } catch {}
  if (testFiles.length) {
    const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...testFiles], {
      cwd: root, encoding: 'utf8', timeout: 120000, maxBuffer: 16 * 1024 * 1024,
        env: (() => { const e = { ...process.env, ZONGMI_SELFCHECK: '1' }; delete e.NODE_TEST_CONTEXT; return e })(),
    })
    const out = String(r.stdout || '') + String(r.stderr || '')
    const n = (re) => { const m = re.exec(out); return m ? Number(m[1]) : null }
    const tests = n(/^# tests (\d+)/m), pass = n(/^# pass (\d+)/m), fail = n(/^# fail (\d+)/m), skipped = n(/^# skipped (\d+)/m)
    lines.push(`离线测试：总数 ${tests ?? '?'} · 通过 ${pass ?? '?'} · 失败 ${fail ?? '?'} · 跳过 ${skipped ?? '?'}`)
    if (r.status !== 0 || fail !== 0 || tests === 0) problems.push('离线测试未全过')
  } else {
    lines.push('离线测试：测试文件未随包提供（未执行）')
    problems.push('找不到 test/*.test.mjs，无法运行自检测试')
  }

  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const pe = JSON.parse(readFileSync(join(root, 'plugin-entry.json'), 'utf8'))
    lines.push(`工具注册：${probe.tools} 个 · guard ${probe.guardInstalled ? '✓' : '✗'} · pre-step ${probe.preStepRegistered ? '✓' : '✗'}`)
    lines.push(`版本：${pkg.version}（与 plugin-entry ${pe.version} ${pe.version === pkg.version ? '一致' : '不一致'}）`)
    if (pe.version !== pkg.version) problems.push('package.json 与 plugin-entry.json 版本不一致')
    if (!probe.guardInstalled) problems.push('guard 未注册')
  } catch (e) { problems.push('入口配置读取失败：' + (e?.message ?? e)) }

  const ok = problems.length === 0
  return {
    ok,
    text: `【总秘·自检】\n${lines.join('\n')}\n问题清单：${ok ? '无' : '\n- ' + problems.join('\n- ')}\n修复建议：${ok ? '无需修复。' : '先跑 npm run test:static / npm run test:core 定位；缺文件请重新完整安装；改完再 /总秘自检。'}`,
  }
}

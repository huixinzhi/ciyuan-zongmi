// 真实任务评测框架：把“任务”定义为一次真实命令执行 + 退出码/输出判定，
// 输出可复核报告。零依赖，用 node:child_process.spawnSync 直接跑。
import { spawnSync } from 'node:child_process'

function tail(text, max = 400) {
  const s = String(text || '')
  return s.length > max ? s.slice(-max) : s
}

// 评测任务样本：针对本仓库的真实任务（不是 mock），用真实命令与退出码判定。
export const EVAL_TASKS = [
  {
    id: 'static-verify', title: '静态检查 14 项', args: ['scripts/verify-static.mjs'], timeoutMs: 60000,
  },
  {
    id: 'exports-compat', title: '导出与工具注册兼容快照', args: ['--test', 'test/p2-exports-compat.test.mjs'], timeoutMs: 60000,
  },
  {
    id: 'p0-security-regression', title: 'P0 安全回归测试', args: ['--test', 'test/p0-security.test.mjs', 'test/security-p0.test.mjs'], timeoutMs: 120000,
  },
]

export function runEvalTask(task, opts = {}) {
  const started = Date.now()
  const timeoutMs = Math.max(100, Number(task.timeoutMs ?? opts.timeoutMs ?? 60000))
  const res = spawnSync(process.execPath, Array.isArray(task.args) ? task.args : [], {
    cwd: opts.cwd || process.cwd(),
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 4 * 1024 * 1024,
  })
  const timedOut = res.error?.code === 'ETIMEDOUT' || res.error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
  const exitCode = typeof res.status === 'number' ? res.status : null
  let passed
  if (typeof task.expect === 'function') {
    passed = !timedOut && task.expect({ exitCode, timedOut, stdout: res.stdout || '', stderr: res.stderr || '' })
  } else {
    passed = !timedOut && exitCode === 0
  }
  return {
    id: task.id || 'task',
    title: task.title || task.id || 'task',
    exitCode,
    timedOut,
    passed: !!passed,
    durationMs: Date.now() - started,
    stdoutTail: tail(res.stdout),
    stderrTail: tail(res.stderr),
    error: res.error ? String(res.error.message || res.error.code || res.error) : '',
  }
}

export function runEvalSuite(tasks = EVAL_TASKS, opts = {}) {
  const list = Array.isArray(tasks) ? tasks : []
  const results = []
  for (const task of list) results.push(runEvalTask(task, opts))
  const passed = results.filter((r) => r.passed).length
  return {
    at: new Date().toISOString(),
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  }
}

export function formatEvalReport(report) {
  const lines = [`评测时间 ${report.at} | 共 ${report.total} 项：${report.passed} 通过，${report.failed} 失败`]
  for (const r of report.results || []) {
    lines.push(`${r.passed ? 'PASS' : 'FAIL'} ${r.id}（${r.title}）exit=${r.exitCode ?? '-'}${r.timedOut ? ' 超时' : ''} ${r.durationMs}ms`)
    if (!r.passed) {
      if (r.error) lines.push(`  error: ${r.error}`)
      if (r.stderrTail) lines.push(`  stderr: ${r.stderrTail.replace(/\n/g, ' ')}`)
      if (r.stdoutTail) lines.push(`  stdout: ${r.stdoutTail.replace(/\n/g, ' ')}`)
    }
  }
  return lines.join('\n')
}

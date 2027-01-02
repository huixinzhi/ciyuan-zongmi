import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { EVAL_TASKS, runEvalTask, runEvalSuite, formatEvalReport } from '../lib/eval-runner.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

test('评测判定：退出码 0 通过、非 0 失败', () => {
  const ok = runEvalTask({ id: 'ok', args: ['-e', 'console.log("ok")'] })
  assert.equal(ok.passed, true)
  assert.equal(ok.exitCode, 0)
  assert.equal(ok.timedOut, false)
  const bad = runEvalTask({ id: 'bad', args: ['-e', 'process.exit(3)'] })
  assert.equal(bad.passed, false)
  assert.equal(bad.exitCode, 3)
})

test('评测判定：自定义 expect 生效；超时判失败', () => {
  const custom = runEvalTask({
    id: 'custom', args: ['-e', 'console.log("hello")'],
    expect: (r) => r.stdout.includes('hello'),
  })
  assert.equal(custom.passed, true)
  const slow = runEvalTask({ id: 'slow', args: ['-e', 'setTimeout(() => {}, 5000)'], timeoutMs: 200 })
  assert.equal(slow.passed, false)
})

test('报告：统计与失败详情可读', () => {
  const report = runEvalSuite([
    { id: 'a', title: '通过项', args: ['-e', 'process.exit(0)'] },
    { id: 'b', title: '失败项', args: ['-e', 'console.error("boom"); process.exit(2)'] },
  ])
  assert.equal(report.total, 2)
  assert.equal(report.passed, 1)
  assert.equal(report.failed, 1)
  const text = formatEvalReport(report)
  assert.match(text, /共 2 项：1 通过，1 失败/)
  assert.match(text, /FAIL b/)
  assert.match(text, /boom/)
})

test('真实任务评测：exports-compat 用真实命令跑通并生成报告', () => {
  const task = EVAL_TASKS.find((t) => t.id === 'exports-compat')
  assert.ok(task, 'exports-compat 任务样本应存在')
  const report = runEvalSuite([task], { cwd: ROOT })
  assert.equal(report.total, 1)
  assert.equal(report.passed, 1)
  assert.equal(report.failed, 0)
  assert.match(formatEvalReport(report), /共 1 项：1 通过，0 失败/)
})

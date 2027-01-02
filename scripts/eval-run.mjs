#!/usr/bin/env node
// 真实任务评测入口：在仓库根目录依次执行 EVAL_TASKS 并打印报告。
import { fileURLToPath } from 'node:url'
import { EVAL_TASKS, runEvalSuite, formatEvalReport } from '../lib/eval-runner.mjs'

const cwd = fileURLToPath(new URL('..', import.meta.url))
const report = runEvalSuite(EVAL_TASKS, { cwd })
console.log(formatEvalReport(report))
process.exitCode = report.failed > 0 ? 1 : 0

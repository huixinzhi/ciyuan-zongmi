#!/usr/bin/env node
// 证据采集器：真实执行命令并落盘结构化证据记录（退出码/耗时/cwd/git SHA/输出哈希/文件哈希）。
// 用法：node scripts/collect-evidence.mjs --cmd "node --test test/*.test.mjs" [--cwd dir] [--files a,b] [--out path]
import { resolve } from 'node:path'
import { collectEvidence, writeEvidence } from '../lib/evidence.mjs'

const args = process.argv.slice(2)
let cmd = ''
let cwd = process.cwd()
let files = []
let out = ''
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--cmd') cmd = args[++i] || ''
  else if (args[i] === '--cwd') cwd = args[++i] || cwd
  else if (args[i] === '--files') files = String(args[++i] || '').split(',').map((s) => s.trim()).filter(Boolean)
  else if (args[i] === '--out') out = args[++i] || ''
  else if (args[i] === '--') { cmd = args.slice(i + 1).join(' '); break }
}
if (!cmd) {
  console.error('用法：node scripts/collect-evidence.mjs --cmd "<命令>" [--cwd dir] [--files a,b] [--out path]')
  process.exit(2)
}
const cwdAbs = resolve(cwd)
const record = collectEvidence({ cmd, cwd: cwdAbs, files })
const path = out ? resolve(out) : writeEvidence(record)
console.log(JSON.stringify({
  ok: record.exitCode === 0,
  id: record.id,
  evidence: 'evidence:' + record.id,
  path,
  exitCode: record.exitCode,
  durationMs: record.durationMs,
  gitSha: record.gitSha,
  stdoutTail: record.stdoutTail,
}, null, 2))
process.exit(record.exitCode === 0 ? 0 : 1)

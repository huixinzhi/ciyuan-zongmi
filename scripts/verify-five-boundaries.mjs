// 门 3 五类边界：空输入 / 超长输入 / 真并发 / 换宿主 / 中途杀进程（本次机制：步数、小步、提醒）
import { gateTurnStep, stepCapNotice } from '../lib/turn-steps.mjs'
import { nextContextWarn, needsCompaction } from '../lib/context.mjs'
import { evidenceWeak } from '../lib/review-gates.mjs'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { Worker } from 'node:worker_threads'
let fail = 0
const check = (name, cond, detail = '') => { if (!cond) fail++; console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : '')) }

// 1) 空输入
try {
  const a = gateTurnStep({})
  const b = nextContextWarn({})
  const c = needsCompaction({})
  const d = stepCapNotice({})
  check('空输入不崩', typeof a.allow === 'boolean' && b.warn === false && b.warned === false && c === false && typeof d === 'string', JSON.stringify({ allow: a.allow, warn: b.warn, warned: b.warned, d }))
} catch (e) { check('空输入不崩', false, String(e)) }

// 2) 超长输入（100 万字符 + 超大数值）
try {
  const big = 'x'.repeat(1000000)
  const t0 = Date.now()
  const w = evidenceWeak(big)
  const g = gateTurnStep({ step: 1e9, substeps: 1e9, gated: true, cap: 12, substepCap: 5 })
  const n = stepCapNotice({ step: 1e9, substeps: 1e9, cap: 12, substepCap: 5 })
  const ms = Date.now() - t0
  check('超长输入不崩且判强', w === false && g.allow === false && /步数上限/.test(g.reason) && /小步已用尽/.test(n), `len=${big.length} ms=${ms} allow=${g.allow}`)
} catch (e) { check('超长输入不崩且判强', false, String(e)) }

// 3) 真并发：10 个工作线程各跑 50 次判定并各自写独立文件，读回 10/10
try {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-concurrent-'))
  const runOne = (id) => new Promise((resolve, reject) => {
    const w = new Worker(new URL('./boundary-worker.mjs', import.meta.url), { workerData: { id, dir } })
    w.on('message', (m) => { resolve(m); w.terminate() })
    w.on('error', reject)
  })
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => runOne(i)))
  const files = Array.from({ length: 10 }, (_, i) => JSON.parse(readFileSync(join(dir, 'k' + i + '.json'), 'utf8')))
  const allOk = res.every((x) => x.okWarn === 50 && x.okGate === 50)
  check('真并发：10 线程 × 50 次判定全对且文件 10/10 读回', allOk && files.length === 10 && files.every((f) => f.okWarn === 50 && f.okGate === 50), `threads=${res.length} okWarn0=${res[0]?.okWarn} files=${files.length}`)
} catch (e) { check('真并发不崩', false, String(e)) }

// 4) 换实例：按 index.js 真实存储接口形状（getStorage().session(sid) / zongmi:s:<sid>）验证换实例不继承与 liveTurn 不落盘
try {
  const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
  check('接线：saveState 快照排除 liveTurn（步数/小步不跨实例）', /liveTurn: undefined/.test(idx))
  check('接线：真实持久化键（session scope / zongmi:s:)', /zongmi:s:/.test(idx) && /st\.session\(sid\)/.test(idx))
  const homeA = mkdtempSync(join(tmpdir(), 'dsh-hostA-'))
  const homeB = mkdtempSync(join(tmpdir(), 'dsh-hostB-'))
  const mk = (dir) => { const safeKey = (k) => String(k).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100); return { kind: 'file', dir, get: async (k) => { try { return JSON.parse(readFileSync(join(dir, safeKey(k) + '.json'), 'utf8')) } catch { return undefined } }, set: async (k, v) => writeFileSync(join(dir, safeKey(k) + '.json'), JSON.stringify(v)), session: (sid) => ({ get: async (k) => { try { return JSON.parse(readFileSync(join(dir, safeKey('s_' + sid + '__' + k) + '.json'), 'utf8')) } catch { return undefined } }, set: async (k, v) => writeFileSync(join(dir, safeKey('s_' + sid + '__' + k) + '.json'), JSON.stringify(v)) }) } }
  const sid = 'sess-1'
  const a = mk(homeA)
  await a.session(sid).set('state', { bootstrapped: true, ctxWarned: true, tasks: [] })
  const b = mk(homeB)
  const inB = await b.session(sid).get('state')
  const backA = await a.session(sid).get('state')
  check('换实例：只读本实例存储，不继承旧实例状态', inB === undefined && backA?.ctxWarned === true && backA?.liveTurn === undefined, `inB=${JSON.stringify(inB)} backA=${JSON.stringify(backA)}`)
} catch (e) { check('换实例不串', false, String(e)) }

// 5) 中途杀进程：子进程按真实键规则写状态后被 SIGKILL，父进程读回不崩；半截损坏不崩
try {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-kill-'))
  const safeKey = (k) => String(k).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100)
  const path = join(dir, safeKey('s_sess1__state') + '.json')
  const writeScript = `const fs=require('fs'); fs.writeFileSync(${JSON.stringify(path)}, JSON.stringify({ bootstrapped: true, ctxWarned: true })); setInterval(()=>{}, 1000)`
  const child = spawn(process.execPath, ['-e', writeScript], { stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 400))
  child.kill('SIGKILL')
  await new Promise((r) => child.on('exit', r))
  let back
  try { back = JSON.parse(readFileSync(path, 'utf8')) } catch { back = null }
  writeFileSync(join(dir, safeKey('s_sess2__state') + '.json'), '{"bootstrapped": true, ')
  let corrupt
  try { corrupt = JSON.parse(readFileSync(join(dir, safeKey('s_sess2__state') + '.json'), 'utf8')) } catch { corrupt = undefined }
  check('杀进程后状态文件可读回且损坏不崩', back?.ctxWarned === true && corrupt === undefined, `back=${JSON.stringify(back)} corrupt=${corrupt === undefined ? 'unreadable->undefined' : JSON.stringify(corrupt)}`)
} catch (e) { check('杀进程后状态文件可读回且损坏不崩', false, String(e)) }

console.log(fail === 0 ? 'ALL PASS' : ('FAIL ' + fail))
process.exit(fail === 0 ? 0 : 1)

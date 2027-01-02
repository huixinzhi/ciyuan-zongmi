// P2 边界门（复核 R1/R2/R3/R4 缺项）：无 dshGo 桥回退并落盘、存储目录不可创建/只读、空/超长输入、写入中途 SIGKILL。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { scanGuardDecision } from '../lib/security.mjs'
import { scanArguments } from '../lib/injection.mjs'
import { createStateStore } from '../lib/state-store.mjs'

async function bootNoBridge(sid, opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-boundary-'))
  const home = opts.home ? opts.home : join(dir, 'home')
  if (opts.homeFile) writeFileSync(home, 'x')
  process.env.DSH_HOME = home
  const storage = makeStorage(join(dir, 'store.json'))
  const h = makeHost(storage, { dshGo: false })
  h.__home = home
  apply(h.ctx, {})
  for (const sec of h.sections) { try { sec.text({ scope: { session: { id: sid } } }) } catch {} }
  // 无 dshGo 桥时状态走本地回退存储：按真实流程先登记开工（存储不可用时允许失败）
  if (!opts.noBrief) { try { await h.callTool('zongmi_brief', { goal: '边界测试' }, sid) } catch {} }
  await new Promise((r) => setTimeout(r, 40))
  return h
}

test('边界：无 dshGo 桥时回退本地文件存储并落盘；bash 删除命令经真实 guard 要求一次性授权', async () => {
  const sid = 'boundary-nobridge'
  const h = await bootNoBridge(sid)
  const denied = h.guard({ name: 'bash', arguments: { command: 'rmdir /tmp/x' }, agent: { session: { id: sid } } })
  assert.ok(denied && /一次性授权/.test(denied.reason || ''), `bash 删除命令应要求一次性授权：${JSON.stringify(denied)}`)
  const allowed = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } })
  assert.ok(!allowed || !allowed.reason, `无桥时开工后应放行：${JSON.stringify(allowed)}`)
  // 回退存储确实落盘（不是只在内存）
  const fallbackDir = join(h.__home, 'ciyuan-zongmi')
  assert.ok(existsSync(fallbackDir), `回退存储目录应存在：${fallbackDir}`)
  const files = readdirSync(fallbackDir)
  assert.ok(files.includes('s_boundary-nobridge__state.json'), `回退状态文件应落盘：${files.join(',')}`)
  assert.ok(!files.some((f) => f.endsWith('.tmp')), `写入完成后不应残留临时文件：${files.join(',')}`)
  const parsed = JSON.parse(readFileSync(join(fallbackDir, 's_boundary-nobridge__state.json'), 'utf8'))
  assert.equal(parsed.bootstrapped, true, '落盘状态应记录已开工')
})

test('边界：存储目录不可创建（DSH_HOME 是普通文件）时非只读被总秘开工门禁拒绝（fail-closed，不崩溃）', async () => {
  const sid = 'boundary-home-file'
  const h = await bootNoBridge(sid, { homeFile: true, noBrief: true })
  const ro = h.guard({ name: 'read', arguments: { path: 'a' }, agent: { session: { id: sid } } })
  assert.ok(!ro || !ro.reason, `只读应放行：${JSON.stringify(ro)}`)
  let res
  assert.doesNotThrow(() => { res = h.guard({ name: 'web_search', arguments: { query: 'x' }, agent: { session: { id: sid } } }) })
  assert.ok(res && /总秘开工门禁/.test(res.reason || ''), `存储不可用时非只读应被开工门禁拒绝：${JSON.stringify(res)}`)
})

test('边界：只读存储目录（Node 权限模型禁止写 DSH_HOME）下 guard 不崩溃：只读放行、非只读被拒', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-ro-'))
  const home = join(dir, 'ro-home')
  const storeDir = join(dir, 'ok-store')
  mkdirSync(home, { recursive: true })
  mkdirSync(storeDir, { recursive: true })
  const script = fileURLToPath(new URL('../scripts/ro-home-probe.mjs', import.meta.url))
  const child = spawn(process.execPath, ['--permission', '--allow-fs-read=*', '--allow-fs-write=' + storeDir, script, home, storeDir], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (d) => { out += d.toString() })
  child.stderr.on('data', (d) => { out += d.toString() })
  const code = await new Promise((r) => { child.on('exit', (c) => r(c)); child.on('error', () => r(-1)) })
  const m = out.match(/RO_PROBE=(\{.*\})/)
  assert.ok(m, `probe 应输出 RO_PROBE（exit=${code}）：${out.slice(-300)}`)
  const p = JSON.parse(m[1])
  assert.equal(p.roAllow, true, `只读应放行：${JSON.stringify(p)}`)
  assert.ok(/总秘开工门禁/.test(p.nonReadReason || ''), `非只读应被开工门禁拒绝：${JSON.stringify(p)}`)
  assert.equal(p.threw, '', `不应抛异常：${JSON.stringify(p)}`)
})

test('边界：空输入与超长（10 万字符）输入扫描不抛且放行；危险命令藏在超长文本中仍被拦截', () => {
  assert.equal(scanGuardDecision(['exec'], '', scanArguments).allow, true)
  const long = 'echo ' + 'a'.repeat(100000)
  let r
  assert.doesNotThrow(() => { r = scanGuardDecision(['exec'], long, scanArguments) })
  assert.equal(r.allow, true)
  const danger = 'echo ' + 'a'.repeat(100000) + ' ; ' + 'rm ' + '-rf'.repeat(1) + ' /'
  assert.equal(scanGuardDecision(['exec'], danger, scanArguments).allow, false)
})

test('边界：状态写入中途被 SIGKILL，检查点仍可完整解析（tmp+rename 原子，不残留损坏 JSON）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-kill-'))
  const script = fileURLToPath(new URL('../scripts/kill-mid-write.mjs', import.meta.url))
  const child = spawn(process.execPath, [script, dir, 'killsid'], { stdio: 'ignore' })
  let started = false
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 50))
    if (readdirSync(dir).some((f) => /^state-.*\.json$/.test(f))) { started = true; break }
  }
  child.kill('SIGKILL')
  await new Promise((r) => child.on('exit', r))
  assert.ok(started, '子进程应在时限内写出至少一个检查点')
  const store = createStateStore({ dir })
  const cp = store.readCheckpoint('killsid')
  assert.ok(cp && typeof cp.rev === 'number' && cp.state && typeof cp.state.n === 'number', `检查点应完整：${JSON.stringify(cp && { rev: cp.rev })}`)
  const files = readdirSync(dir).filter((f) => /^state-.*\.json$/.test(f))
  for (const f of files) assert.doesNotThrow(() => JSON.parse(readFileSync(join(dir, f), 'utf8')), `${f} 必须可解析`)
})

test('边界：只读 store 下 brief 后非只读全部被拒（含非 GATED 工具，连续第二次不放行），只读放行、不崩溃', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-ro-store-'))
  const home = join(dir, 'ro-home')
  const scratch = join(dir, 'scratch')
  mkdirSync(join(home, 'ciyuan-zongmi'), { recursive: true })
  mkdirSync(scratch, { recursive: true })
  const script = fileURLToPath(new URL('../scripts/ro-store-probe.mjs', import.meta.url))
  const child = spawn(process.execPath, ['--permission', '--allow-fs-read=*', '--allow-fs-write=' + scratch, script, home], { env: { ...process.env, TMPDIR: scratch }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (d) => { out += d.toString() })
  child.stderr.on('data', (d) => { out += d.toString() })
  const code = await new Promise((r) => { child.on('exit', (c) => r(c)); child.on('error', () => r(-1)) })
  const m = out.match(/RO_STORE_PROBE=(\{.*\})/)
  assert.ok(m, `probe 应输出 RO_STORE_PROBE（exit=${code}）：${out.slice(-300)}`)
  const p = JSON.parse(m[1])
  assert.equal(p.roAllow, true, `只读应放行：${JSON.stringify(p)}`)
  assert.match(p.nonReadReason || '', /状态不可写/, `GATED 非只读应被拒：${JSON.stringify(p)}`)
  assert.match(p.nonGatedReason || '', /状态不可写/, `非 GATED 非只读（todo_write）也应被拒：${JSON.stringify(p)}`)
  assert.match(p.secondNonReadReason || '', /状态不可写/, `连续第二次调用不应被自动开工放行：${JSON.stringify(p)}`)
  assert.match(p.deviceReason || '', /状态不可写/, `device 类非只读（mcp__phone__tap）也应被拒：${JSON.stringify(p)}`)
  assert.equal(p.threw, '', `不应抛异常：${JSON.stringify(p)}`)
})

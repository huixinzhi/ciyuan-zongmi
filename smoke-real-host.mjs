// 用真实的 Maple Code 插件宿主协议（host.mjs）对部署包做协议级冒烟测试。
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'

const HOST = '/root/.maple-plugins/runtime/7d562d95-433e-4317-b4d6-c16f18843e43/host/host.mjs'
const uuid = readFileSync('/workspace/zongmi/.uuid', 'utf8').trim().split('=')[1]
const PKG = `/root/.maple-plugins/packages/${uuid}`
const pkg = JSON.parse(readFileSync(`${PKG}/package.json`, 'utf8'))

const child = spawn(process.execPath, ['--permission', '--allow-fs-read=*', '--allow-fs-write=*', HOST, PKG], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, LANG: 'zh_CN.UTF-8' } })
let buf = ''
const waiters = new Map()
let seq = 0
const log = []
child.stderr.on('data', (d) => log.push(String(d)))
child.stdout.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    if (!line.trim()) continue
    let msg
    try { msg = JSON.parse(line) } catch { log.push('BADLINE ' + line.slice(0, 200)); continue }
    if (msg.id !== undefined && waiters.has(msg.id)) { const w = waiters.get(msg.id); waiters.delete(msg.id); w(msg) }
    else log.push('EVENT ' + line.slice(0, 300))
  }
})
const rpc = (op, params = {}) => new Promise((resolve) => {
  const id = ++seq
  waiters.set(id, resolve)
  child.stdin.write(JSON.stringify({ id, op, params }) + '\n')
  setTimeout(() => { if (waiters.has(id)) { waiters.delete(id); resolve({ timeout: true, op }) } }, 20000)
})
const textOf = (r) => (typeof r?.result === 'string' ? r.result : JSON.stringify(r?.result ?? r))

const results = []
const check = (name, cond, extra) => { results.push({ name, ok: !!cond, extra: cond ? '' : String(extra).slice(0, 400) }); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : ' :: ' + String(extra).slice(0, 400))) }

try {
  const S = 'smoke-zongmi-1'
  const init = await rpc('init', { config: {}, hostContext: { sessionId: S } })
  check('init 成功（无 error）', !init.error, init.error || JSON.stringify(init).slice(0, 200))
  const res = init.result || {}
  check('issues 为空', Array.isArray(res.issues) && res.issues.length === 0, JSON.stringify(res.issues))
  const toolName = (t) => t?.name || t?.tool?.name || t?.definition?.name || t?.function?.name
  console.log('    tools[0] keys =>', JSON.stringify(res.tools?.[0]).slice(0, 300))
  const toolNames = (res.tools || []).map(toolName).filter(Boolean)
  check('工具已注册 12 个 zongmi_*', toolNames.filter((n) => n.startsWith('zongmi_')).length === 12, toolNames.join(','))
  check('命令 /zongmi 已注册', (res.commands || []).some((c) => c.name === 'zongmi'), JSON.stringify(res.commands))
  check('native capabilities 含 before-send', JSON.stringify(res.native || {}).includes('before-send') || JSON.stringify(res).includes('before-send'), JSON.stringify(res.native || {}).slice(0, 200))
  check('registeredPreStep', res.registeredPreStep === true, JSON.stringify(res).slice(0, 300))
  check('registeredBeforeSend', res.registeredBeforeSend === true, JSON.stringify(res).slice(0, 300))
  check('registeredSessionEvents', res.registeredSessionEvents === true, JSON.stringify(res).slice(0, 300))
  check('registeredToolGuards', res.registeredToolGuards === 1, res.registeredToolGuards)
  check('registeredSkills >= 1', (res.registeredSkills || 0) >= 1, res.registeredSkills)
  check('registeredPrompts >= 1', (res.registeredPrompts || 0) >= 1, res.registeredPrompts)

  const st = await rpc('status')
  check('status 可读', !st.error, st.error)
  const tools2 = (st.result?.tools || []).map(toolName).filter(Boolean)
  check('status.tools 含 zongmi_brief', tools2.includes('zongmi_brief'), tools2.join(','))

  // 喂一条系统提示/状态上下文：触发 systemPrompt 组装需要会话投影；改用工具层验证
  const t1 = await rpc('tool', { name: 'zongmi_status', arguments: {}, sessionId: S })
  check('工具 zongmi_status 可执行', !t1.error && textOf(t1).includes('总秘状态'), t1.error || textOf(t1).slice(0, 200))
  const t2 = await rpc('tool', { name: 'zongmi_brief', arguments: { goal: '冒烟测试：验证总秘在真实宿主加载并工作', tasks: ['检查注册', '验证工具'] }, sessionId: S })
  check('工具 zongmi_brief 可执行并出决策单', !t2.error && textOf(t2).includes('开工决策单') && textOf(t2).includes('预测登记'), t2.error || textOf(t2).slice(0, 300))
  const t3 = await rpc('tool', { name: 'zongmi_orchestrate', arguments: { task: '帮我做个 APK 逆向并做渗透测试' }, sessionId: S })
  check('zongmi_orchestrate 出调度单且匹配插件', !t3.error && textOf(t3).includes('dsh-pentester') && textOf(t3).includes('dsh-reverse-suite'), t3.error || textOf(t3).slice(0, 200))
  const t4 = await rpc('tool', { name: 'zongmi_doctor', arguments: {}, sessionId: S })
  check('zongmi_doctor 可执行', !t4.error && textOf(t4).includes('自检'), t4.error || textOf(t4).slice(0, 200))

  const bs = await rpc('beforeSend', { text: '帮我把手机格式化', scope: { sessionId: S }, attachments: [], locale: 'zh-CN' })
  check('beforeSend RPC 返回 confirmPrompt 或 allow', !bs.error, bs.error || JSON.stringify(bs).slice(0, 200))
  if (!bs.error) console.log('    beforeSend =>', JSON.stringify(bs.result).slice(0, 200))

  const ev = await rpc('event', { name: 'turn.completed', data: { scope: { sessionId: S } } })
  check('turn.completed 事件被接受', !ev.error, ev.error)

  const feed = await rpc('feed', { id: 'dsh-zongmi', scope: { sessionId: S }, locale: 'zh-CN' })
  const feedStr = JSON.stringify(feed)
  check('面板 feed 返回 blocks 且含「总秘已开启」', !feed.error && feedStr.includes('总秘已开启'), feed.error || feedStr.slice(0, 300))

  const strip = await rpc('feed', { id: 'strip', scope: { sessionId: S }, locale: 'zh-CN' })
  const stripStr = JSON.stringify(strip)
  check('胶囊 feed 返回 text 以「总秘」开头', !strip.error && /"text":"总秘/.test(stripStr), strip.error || stripStr.slice(0, 200))
  if (!strip.error) console.log('    strip =>', stripStr.slice(0, 250))

  const cmd = await rpc('command', { name: 'zongmi', args: 'off', sessionId: S })
  const cmdStr = JSON.stringify(cmd)
  check('/zongmi off 在真实宿主被拒绝（不可关闭）', cmdStr.includes('总秘不可关闭'), cmdStr.slice(0, 300))
  const cmdDoc = await rpc('command', { name: 'zongmi', args: 'doctor', sessionId: S })
  check('/zongmi doctor 可执行', !cmdDoc.error && JSON.stringify(cmdDoc).includes('自检'), JSON.stringify(cmdDoc).slice(0, 200))

  // 真实 guard RPC：验证 veto 与红线在宿主 tools.guard 通道生效
  const vAdd = await rpc('tool', { name: 'zongmi_veto', arguments: { action: 'add', reason: '冒烟测试否决', tool: ['terminal'], match: ['guardtest.marker'] }, sessionId: S })
  check('zongmi_veto 添加成功', !vAdd.error && textOf(vAdd).includes('V'), vAdd.error || textOf(vAdd).slice(0, 200))
  const g1 = await rpc('tools.guard', { name: 'terminal', arguments: { command: 'echo guardtest.marker' }, callId: 'c1', sessionId: S })
  check('tools.guard 命中否决被拒绝', JSON.stringify(g1).includes('"denied":true') && JSON.stringify(g1).includes('一票否决'), JSON.stringify(g1).slice(0, 300))
  const g2 = await rpc('tools.guard', { name: 'terminal', arguments: { command: 'rm -rf /' }, callId: 'c2', sessionId: S })
  check('tools.guard 命中内置红线被拒绝', JSON.stringify(g2).includes('"denied":true') && JSON.stringify(g2).includes('内置硬红线'), JSON.stringify(g2).slice(0, 300))
  const g3 = await rpc('tools.guard', { name: 'terminal', arguments: { command: 'echo hello' }, callId: 'c3', sessionId: S })
  check('tools.guard 正常命令放行', JSON.stringify(g3).includes('"denied":false'), JSON.stringify(g3).slice(0, 200))

  const errLogs = log.join('').split('\n').filter((l) => /Error|error|失败|violation|degraded|not declared|undeclared/i.test(l))
  check('宿主 stderr 无明显错误', errLogs.length === 0, errLogs.slice(0, 5).join(' | '))
  if (log.length) console.log('--- host stderr tail ---\n' + log.join('').slice(-1200))
} catch (e) {
  console.log('SMOKE CRASH', e)
  results.push({ name: 'crash', ok: false, extra: String(e) })
} finally {
  try { child.stdin.end() } catch {}
  setTimeout(() => { try { child.kill('SIGKILL') } catch {} }, 1200)
  setTimeout(() => {
    const bad = results.filter((r) => !r.ok)
    console.log(`\nREAL-HOST SMOKE: PASS ${results.length - bad.length} FAIL ${bad.length}`)
    for (const b of bad) console.log(' - ' + b.name + ' :: ' + b.extra)
    process.exit(bad.length ? 1 : 0)
  }, 1800)
}

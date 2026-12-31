// dsh-zongmi mock 宿主测试：不依赖真实 Maple Code，模拟 dsh-go 插件宿主接口。
import { apply } from './index.js'

let pass = 0, fail = 0
const failures = []
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name) }
  else { fail++; failures.push(name + (extra ? ' :: ' + String(extra).slice(0, 300) : '')); console.log('  ✗ ' + name + (extra ? ' :: ' + String(extra).slice(0, 300) : '')) }
}
function has(text, sub, name) { ok(typeof text === 'string' && text.includes(sub), name || ('包含「' + sub + '」'), text) }
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const flush = (ms = 25) => new Promise((r) => setTimeout(r, ms))

function createHost(initialConfig = {}) {
  const host = {
    config: { reviewEverySteps: 4, reviewer: 'team-reviewer', instructions: '', autoExtend: true, redline: true, ...initialConfig },
    sections: [], tools: new Map(), guards: [], commands: new Map(), events: new Map(),
    panels: new Map(), strips: new Map(), skills: [], beforeSends: [], onEvents: [], logs: [], disposers: [],
    storage: { global: new Map(), sessions: new Map() }, writes: 0,
  }
  const cloneData = (v) => (v === undefined ? undefined : clone(v))
  const sessionScope = (sid) => {
    if (!host.storage.sessions.has(sid)) host.storage.sessions.set(sid, new Map())
    return {
      get: async (k) => { const m = host.storage.sessions.get(sid); return m.has(k) ? cloneData(m.get(k)) : undefined },
      set: async (k, v) => {
        const s = JSON.stringify(v)
        if (Buffer.byteLength(s, 'utf8') > 65536) throw new Error('value-too-large')
        host.storage.sessions.get(sid).set(k, JSON.parse(s)); host.writes++
      },
      list: async () => [...host.storage.sessions.get(sid).keys()],
    }
  }
  host.ctx = {
    logger: { warn: (m) => host.logs.push(String(m)) },
    effect(fn) { try { const d = fn(); if (typeof d === 'function') host.disposers.push(d) } catch (e) { host.logs.push('effect:' + e.message) } },
    settings: { get: (_ns) => host.config },
    systemPrompt: { section(def) { host.sections.push(def); return () => {} } },
    tools: {
      register(def) { if (host.tools.has(def.name)) throw new Error('dup tool ' + def.name); host.tools.set(def.name, def); return () => {} },
      guard(cb) { host.guards.push(cb); return () => {} },
    },
    commands: { register(def) { host.commands.set(def.name, def); return () => {} } },
    on(name, handler) { const arr = host.events.get(name) || []; arr.push(handler); host.events.set(name, arr); return () => {} },
    get(name) {
      if (name === 'skills') return { register: (def) => { host.skills.push(def); return () => {} } }
      if (name === 'dshGo') return host.ctx.dshGo
      return undefined
    },
    dshGo: {
      storage: {
        get: async (k) => (host.storage.global.has(k) ? cloneData(host.storage.global.get(k)) : undefined),
        set: async (k, v) => {
          const s = JSON.stringify(v)
          if (Buffer.byteLength(s, 'utf8') > 65536) throw new Error('value-too-large')
          host.storage.global.set(k, JSON.parse(s)); host.writes++
        },
        session: sessionScope,
      },
      panel(id, def) { host.panels.set(id, def); return () => {} },
      strip(id, fn) { host.strips.set(id, fn); return () => {} },
      onBeforeSend(fn) { host.beforeSends.push(fn); return () => {} },
      onEvent(name, fn) { host.onEvents.push({ name, fn }); return () => {} },
      refresh() {},
    },
  }
  return host
}

const execFor = (over = {}) => ({ name: 'x', arguments: {}, sessionId: 'S1', ...over })
const guardOf = (host, name, args, over = {}) => {
  const ex = execFor({ name, arguments: args, ...over })
  for (const g of host.guards) { const r = g(ex); if (r && (r.reason || r.deny || r.info)) return r }
  return undefined
}
const callTool = async (host, name, args = {}, over = {}) => {
  const def = host.tools.get(name)
  if (!def) throw new Error('no tool ' + name)
  return await def.execute(args, execFor(over))
}
const getPrompt = async (host, sid) => {
  const sec = host.sections.find((s) => s.name === 'dsh_zongmi_role')
  if (!sec) throw new Error('no zongmi section')
  return await sec.text({ scope: { sessionId: sid } })
}
const runPreStep = async (host, sid, step = 1) => {
  const handlers = host.events.get('agent/pre-step') || []
  const last = async () => ({ kind: 'enter', messages: [] })
  const run = (i) => (i >= handlers.length ? last() : handlers[i]({ step, agent: { session: { id: sid } } }, () => run(i + 1)))
  return await run(0)
}
const command = async (host, rawInput, sid = 'S1') => {
  const def = host.commands.get('zongmi')
  return await def.handler({ rawInput, session: { id: sid } })
}
const beforeSend = async (host, text, sid = 'S1') => {
  let out
  for (const fn of host.beforeSends) {
    const r = await fn({ text, scope: { sessionId: sid } })
    if (r && (r.allow === false || r.confirmPrompt || r.warning || r.modifiedText)) out = r
  }
  return out
}
const fireUserMessage = async (host, sid, text) => {
  const handlers = host.events.get('session/event') || []
  const session = { id: sid }
  const event = { type: 'user/message', data: { content: [{ type: 'text', text }], source: { kind: 'user' } } }
  for (const fn of handlers) await fn(session, event)
}
const stripEmit = (host, sid) => { let out = null; const d = host.strips.get('strip')({ sessionId: sid }, (v) => { out = v }); try { if (typeof d === 'function') d() } catch {} return out }
const panelEmit = (host, sid) => { let out = null; const d = host.panels.get('dsh-zongmi').data({ sessionId: sid }, (v) => { out = v }); try { if (typeof d === 'function') d() } catch {} return out }

async function main() {
  console.log('\n== 1. 加载与注册 ==')
  const host = createHost()
  apply(host.ctx, host.config)
  await flush(40)
  ok(host.tools.size === 12, '注册 12 个 zongmi_* 工具', host.tools.size)
  ok([...host.tools.keys()].every((n) => n.startsWith('zongmi_')), '工具全部 zongmi_ 前缀')
  ok(host.commands.has('zongmi'), '注册 /zongmi 命令')
  ok(host.sections.some((s) => s.name === 'dsh_zongmi_role'), '注册系统提示节 dsh_zongmi_role')
  ok(host.panels.has('dsh-zongmi'), '注册面板 dsh-zongmi')
  ok(host.strips.has('strip'), '注册胶囊 strip')
  ok(host.guards.length === 1, '安装 1 个 tools.guard')
  ok(host.skills.length === 1 && host.skills[0].name === 'dsh-zongmi-skill', '注册速查技能')
  ok(host.onEvents.length === 0, '不占用 onEvent listener 配额')
  ok(host.beforeSends.length === 1, '注册 before-send 钩子')
  ok((host.events.get('agent/pre-step') || []).length === 1, '注册 agent/pre-step')
  ok((host.events.get('session/event') || []).length === 1, '注册 session/event')
  ok((host.events.get('tools/result') || []).length === 1, '注册 tools/result 观测')
  const cfgSchema = host.tools.get('zongmi_brief').parameters
  ok(cfgSchema.required.includes('goal'), 'zongmi_brief 要求 goal')

  console.log('\n== 2. 系统提示与开工门禁 ==')
  const p1 = await getPrompt(host, 'S1')
  has(p1, '总秘（dsh-zongmi）', '提示含总秘身份')
  has(p1, '本会话总秘状态', '提示含实时状态段')
  has(p1, '硬门禁', '提示含硬门禁说明')
  const deny1 = guardOf(host, 'terminal', { command: 'ls' }, { sessionId: 'S1' })
  ok(!!deny1 && deny1.reason.includes('总秘开工门禁'), '未开工时 terminal 被门禁拒绝', deny1?.reason)
  ok(!guardOf(host, 'read_file', { path: 'a' }, { sessionId: 'S1' }), '只读工具 read_file 不被拦')
  ok(!guardOf(host, 'zongmi_status', {}, { sessionId: 'S1' }), 'zongmi_* 不被拦')
  ok(!guardOf(host, 'terminal', { command: 'ls' }, { sessionId: 'S1', parent: { callId: 'p' } }), '子调用(parent)放行')
  ok(!guardOf(host, 'terminal', { command: 'ls' }, { sessionId: 'S_UNKNOWN' }), '未登记会话放行(fail-open)')
  const ps1 = await runPreStep(host, 'S1')
  ok(ps1.messages.some((m) => String(m.content?.[0]?.text || '').includes('总秘开工门禁')), 'pre-step 注入开工门禁消息', JSON.stringify(ps1).slice(0, 150))

  console.log('\n== 3. zongmi_brief 开工决策单 ==')
  const brief = await callTool(host, 'zongmi_brief', {
    goal: '开发并部署一个牛逼插件，让效率提升',
    intent: '用户要一个能自动拍板并衔接插件的总秘插件',
    options: ['A: 合体插件（推荐）', 'B: 三个插件各干各的'],
    decision: '采用方案A：做一个六权合一的总秘插件',
    tasks: [{ title: '设计架构', detail: '写 DESIGN.md' }, { title: '实现代码', detail: 'index.js + lib', assignee: 'seat-chief' }],
    forbidden: ['foo_forbidden'],
    acceptance: 'mock 测试全过并部署生效',
    plugins: ['dsh-pentester'],
  }, { sessionId: 'S1' })
  has(brief, '开工决策单', 'brief 返回决策单')
  has(brief, '拍板决定（生效）', 'brief 含拍板决定')
  has(brief, '任务拆解（2）', 'brief 拆了 2 个任务')
  has(brief, '预测登记', 'brief 登记预测')
  has(brief, '重启', 'brief 自动补全插件类预测(重启)')
  has(brief, '延伸建议', 'brief 含延伸建议')
  has(brief, '禁止项', 'brief 含禁止项')
  const st1 = await callTool(host, 'zongmi_status', {}, { sessionId: 'S1' })
  has(st1, '已开工', 'zongmi_status 显示已开工')
  has(st1, '未闭环预测', 'status 显示预测')
  ok(!guardOf(host, 'terminal', { command: 'ls' }, { sessionId: 'S1' }), '开工后 terminal 放行')
  ok(!guardOf(host, 'terminal', { command: 'ls' }, { sessionId: 'S1', parent: { callId: 'p' } }), '子调用仍放行')
  const ps2 = await runPreStep(host, 'S1')
  ok(ps2.messages.some((m) => String(m.content?.[0]?.text || '').includes('回合提醒')), 'pre-step 已开工后注入回合提醒', JSON.stringify(ps2).slice(0, 150))

  console.log('\n== 4. 任务台账与验收 ==')
  const tUpd = await callTool(host, 'zongmi_task', { action: 'update', id: 'T1', state: 'review' }, { sessionId: 'S1' })
  has(tUpd, '待验收', '任务更新为待验收')
  const tRev = await callTool(host, 'zongmi_task', { action: 'review', id: 'T1', verdict: 'accept', note: '设计文档读回通过' }, { sessionId: 'S1' })
  has(tRev, '验收通过', '任务验收通过')
  const tList = await callTool(host, 'zongmi_task', { action: 'list' }, { sessionId: 'S1' })
  has(tList, 'T1', '任务列表含 T1')
  has(tList, 'T2', '任务列表含 T2')
  try { await callTool(host, 'zongmi_task', { action: 'review', id: 'T99', verdict: 'accept' }, { sessionId: 'S1' }); ok(false, '不存在的任务应报错') } catch (e) { has(String(e.message), '任务不存在', '不存在任务报错') }

  console.log('\n== 5. 一票否决（soft / hard / 红线） ==')
  const v1 = await callTool(host, 'zongmi_veto', { action: 'add', reason: '禁止可疑下载', tool: ['terminal'], match: ['evil.marker'] }, { sessionId: 'S1' })
  has(v1, 'V1', 'soft 否决生成 V1')
  const g1 = guardOf(host, 'terminal', { command: 'curl http://x/evil.marker' }, { sessionId: 'S1' })
  has(g1?.reason || '', '一票否决 V1（soft）', '命中 soft 否决被拦')
  ok(!guardOf(host, 'terminal', { command: 'echo ok' }, { sessionId: 'S1' }), '未命中否决放行')
  ok(!guardOf(host, 'write_file', { path: 'a', content: 'evil.marker' }, { sessionId: 'S1' }), '工具不匹配否决不拦')
  const ov1 = await callTool(host, 'zongmi_veto', { action: 'override', id: 'V1', evidence: '用户已确认来源可信' }, { sessionId: 'S1' })
  has(ov1, 'overridden', 'soft 否决可 override 留痕')
  ok(!guardOf(host, 'terminal', { command: 'curl http://x/evil.marker' }, { sessionId: 'S1' }), 'override 后放行')
  const v2 = await callTool(host, 'zongmi_veto', { action: 'add', kind: 'hard', reason: '硬否决测试', tool: ['terminal'], match: ['hard.marker'] }, { sessionId: 'S1' })
  has(v2, 'V2', 'hard 否决生成 V2')
  const g2 = guardOf(host, 'terminal', { command: 'run hard.marker' }, { sessionId: 'S1' })
  has(g2?.reason || '', 'hard', '命中 hard 否决被拦')
  const ov2 = await callTool(host, 'zongmi_veto', { action: 'override', id: 'V2', evidence: '想跳过' }, { sessionId: 'S1' })
  has(ov2, '不能由模型解除', '模型不能 override hard 否决')
  const rel2 = await callTool(host, 'zongmi_veto', { action: 'release', id: 'V2' }, { sessionId: 'S1' })
  has(rel2, '不能由模型解除', '模型不能 release hard 否决')
  const cmdRel = await command(host, 'release V2', 'S1')
  ok(cmdRel.kind === 'success' && cmdRel.text.includes('已解除'), '/zongmi release 可解除 hard 否决', cmdRel.text)
  ok(!guardOf(host, 'terminal', { command: 'run hard.marker' }, { sessionId: 'S1' }), '用户释放后放行')
  const red = guardOf(host, 'terminal', { command: 'rm -rf /' }, { sessionId: 'S1' })
  has(red?.reason || '', '内置硬红线', '根级删除被内置红线拦')
  const cmdRed = await command(host, 'release redline:rm-root', 'S1')
  has(cmdRed.text, '单次放行', '/zongmi release redline 放行')
  ok(!guardOf(host, 'terminal', { command: 'rm -rf /' }, { sessionId: 'S1' }), '红线放行后通过')
  ok(!!guardOf(host, 'terminal', { command: 'dd if=/dev/zero of=/dev/block/sda' }, { sessionId: 'S1' }), 'dd 写块设备被红线拦')
  ok(!guardOf(host, 'terminal', { command: 'ls -la /workspace' }, { sessionId: 'S1' }), '红线不误伤普通 ls')

  console.log('\n== 6. 决定约束与改判 ==')
  const g3 = guardOf(host, 'terminal', { command: 'echo foo_forbidden' }, { sessionId: 'S1' })
  has(g3?.reason || '', '决定约束', '命中决定禁止项被拦')
  const dec = await callTool(host, 'zongmi_decide', { decision: '改判：只做方案A的插件部分', forbidden: ['bar_forbidden'], reason: '范围收窄' }, { sessionId: 'S1' })
  has(dec, '改判已生效', 'zongmi_decide 生效')
  ok(!guardOf(host, 'terminal', { command: 'echo foo_forbidden' }, { sessionId: 'S1' }), '旧禁止项随改判失效')
  has(guardOf(host, 'terminal', { command: 'echo bar_forbidden' }, { sessionId: 'S1' })?.reason || '', '决定约束', '新禁止项生效')

  console.log('\n== 7. 预测台账 ==')
  const pAdd = await callTool(host, 'zongmi_predict', { action: 'add', text: '自定义预测XYZ会被验证', trigger: '部署后', countermeasure: '读回' }, { sessionId: 'S1' })
  const pid = /P\d+/.exec(pAdd)?.[0]
  ok(!!pid, 'zongmi_predict 新增并返回编号', pAdd)
  const pHit = await callTool(host, 'zongmi_predict', { action: 'hit', id: pid }, { sessionId: 'S1' })
  has(pHit, '命中', '预测标记命中')
  const pMiss = await callTool(host, 'zongmi_predict', { action: 'add', text: '另一条预测ABC' }, { sessionId: 'S1' })
  const pid2 = /P\d+/.exec(pMiss)?.[0]
  const pMiss2 = await callTool(host, 'zongmi_predict', { action: 'miss', id: pid2 }, { sessionId: 'S1' })
  has(pMiss2, '证伪', '预测标记证伪')
  const pList = await callTool(host, 'zongmi_predict', { action: 'list' }, { sessionId: 'S1' })
  has(pList, '自定义预测XYZ', '预测列表可见')

  console.log('\n== 8. 顾问审阅与结项 ==')
  const revBrief = await callTool(host, 'zongmi_review', {}, { sessionId: 'S1' })
  has(revBrief, '顾问审阅任务单', 'review 返回任务单')
  has(revBrief, 'team-reviewer', 'review 指定 subagent 类型')
  const revRej = await callTool(host, 'zongmi_review', { action: 'record', verdict: 'reject', summary: '缺少 mock 测试与部署验证' }, { sessionId: 'S1' })
  has(revRej, 'R1', '审阅记录 R1')
  await callTool(host, 'zongmi_task', { action: 'update', id: 'T2', state: 'review' }, { sessionId: 'S1' })
  const close1 = await callTool(host, 'zongmi_close', { note: '第一次结项' }, { sessionId: 'S1' })
  has(close1, '还不能算完成', '审阅 reject 时结项判不可交付')
  await callTool(host, 'zongmi_task', { action: 'review', id: 'T2', verdict: 'accept', note: '测试全过' }, { sessionId: 'S1' })
  const revPass = await callTool(host, 'zongmi_review', { action: 'record', verdict: 'pass', summary: '无异议' }, { sessionId: 'S1' })
  has(revPass, 'R2', '审阅记录 R2 pass')
  const close2 = await callTool(host, 'zongmi_close', {}, { sessionId: 'S1' })
  has(close2, '可交付', '无缺口时结项判可交付')
  has(close2, '命中率', '结项含预测命中率')

  console.log('\n== 9. 插件协同调度 ==')
  const orch = await callTool(host, 'zongmi_orchestrate', { task: '帮我渗透这个网站并逆向 apk' }, { sessionId: 'S1' })
  has(orch, '插件协同调度单', 'orchestrate 返回调度单')
  has(orch, 'dsh-pentester', '匹配 dsh-pentester')
  has(orch, 'dsh-reverse-suite', '匹配 dsh-reverse-suite')
  has(orch, '冲突/兼容提醒', '含冲突提醒')
  const orch2 = await callTool(host, 'zongmi_orchestrate', { task: '识别图片文字 ocr' }, { sessionId: 'S1' })
  has(orch2, 'ocr-tools', '匹配 ocr-tools')

  console.log('\n== 10. 用户偏好档案（跨会话） ==')
  const prefA = await callTool(host, 'zongmi_profile', { action: 'add', text: '用户偏好：中文、结论先行、直接干' }, { sessionId: 'S1' })
  has(prefA, 'U1', '偏好 U1 写入')
  const p2 = await getPrompt(host, 'S2')
  has(p2, '用户偏好：中文、结论先行、直接干', '新会话系统提示自动带偏好')
  const prefL = await callTool(host, 'zongmi_profile', { action: 'list' }, { sessionId: 'S1' })
  has(prefL, 'U1', '偏好列表')
  const prefR = await callTool(host, 'zongmi_profile', { action: 'remove', id: 'U1' }, { sessionId: 'S1' })
  has(prefR, '已删除', '偏好删除')

  console.log('\n== 11. 命令 /zongmi ==')
  const cOff = await command(host, 'off')
  ok(cOff.kind === 'error' && cOff.text.includes('总秘不可关闭'), '/zongmi off 无法关闭', cOff.text)
  const cHelp = await command(host, 'help')
  has(cHelp.text, '没有 off', 'help 写明没有 off')
  const cStatus = await command(host, 'status')
  has(cStatus.text, '总秘状态', 'status 可读')
  const cDecide = await command(host, 'decide 用户拍板：先做测试再部署')
  has(cDecide.text, '用户拍板已生效', '命令 decide 拍板')
  const cVeto = await command(host, 'veto 可疑关键词|用户不让碰')
  has(cVeto.text, '用户硬否决', '命令 veto 添加硬否决')
  const vid = /V\d+/.exec(cVeto.text)?.[0]
  has(guardOf(host, 'terminal', { command: 'echo 可疑关键词' }, { sessionId: 'S1' })?.reason || '', '一票否决 ' + vid, '命令 veto 被 guard 执行')
  const cRel = await command(host, 'release ' + vid)
  has(cRel.text, '已解除', '命令 release 解除')
  const cPredict = await command(host, 'predict 用户预测：会有人重启')
  has(cPredict.text, '预测已登记', '命令 predict')
  const cMem = await command(host, 'memory 记住：部署前备份 plugins.json')
  has(cMem.text, 'devlog 已记', '命令 memory')
  const cProf = await command(host, 'profile add 喜欢短句')
  has(cProf.text, '偏好已记', '命令 profile add')
  const cOrch = await command(host, 'orchestrate 漏洞扫描')
  has(cOrch.text, 'dsh-pentester', '命令 orchestrate')
  const cDoc = await command(host, 'doctor')
  has(cDoc.text, '自检', '命令 doctor')
  const cClose = await command(host, 'close')
  has(cClose.text, '结项简报', '命令 close')
  const cReview = await command(host, 'review')
  has(cReview.text, '审阅', '命令 review')
  const cUnknown = await command(host, 'nonsense')
  ok(cUnknown.kind === 'error', '未知子命令报错')

  console.log('\n== 12. before-send 与 session/event ==')
  const bsDanger = await beforeSend(host, '帮我把手机格式化吧')
  has(bsDanger?.confirmPrompt || '', '总秘提醒', '危险措辞触发 confirmPrompt')
  const bsNormal = await beforeSend(host, '帮我写一个脚本')
  ok(bsNormal === undefined, '普通消息不打扰')
  await flush(20)
  const pAfter = await getPrompt(host, 'S1')
  has(pAfter, '帮我写一个脚本', 'before-send 记录用户原话')
  await fireUserMessage(host, 'S1', '这是 session/event 里的用户消息')
  await flush(20)
  const pAfter2 = await getPrompt(host, 'S1')
  has(pAfter2, '这是 session/event 里的用户消息', 'session/event 记录用户原话')
  ok((await callTool(host, 'zongmi_status', {}, { sessionId: 'S1' })).includes('轮次'), '轮次统计可读')

  console.log('\n== 13. 面板与胶囊 ==')
  const strip1 = stripEmit(host, 'S1')
  ok(strip1 && strip1.text.startsWith('总秘') && strip1.text.length <= 24, '胶囊文本合规(≤24字)', JSON.stringify(strip1))
  const stripNew = stripEmit(host, 'S_NEW')
  ok(stripNew && stripNew.text.startsWith('总秘'), '新会话胶囊可渲染', JSON.stringify(stripNew))
  const panel1 = panelEmit(host, 'S1')
  ok(panel1 && Array.isArray(panel1.blocks) && panel1.blocks.length > 3, '面板返回 blocks', JSON.stringify(panel1).slice(0, 120))
  has(JSON.stringify(panel1.blocks), '总秘已开启', '面板显示强制开启')
  const pnw = panelEmit(host, 'S_NEW2')
  ok(pnw && Array.isArray(pnw.blocks), '新会话面板可渲染')
  const actions = host.panels.get('dsh-zongmi').actions
  ok(actions && typeof actions.refresh === 'function' && typeof actions.releaseVeto === 'function', '面板动作齐全')

  console.log('\n== 14. 存储裁剪与稳定 ==')
  const sidHeavy = 'S_HEAVY'
  await getPrompt(host, sidHeavy)
  for (let i = 0; i < 40; i++) {
    await callTool(host, 'zongmi_memory', { action: 'add', text: '记忆条目 ' + i + ' ' + 'x'.repeat(120) }, { sessionId: sidHeavy })
    await callTool(host, 'zongmi_task', { action: 'add', title: '任务' + i, detail: '细节' + 'y'.repeat(120) }, { sessionId: sidHeavy })
  }
  for (let i = 0; i < 20; i++) await callTool(host, 'zongmi_predict', { action: 'add', text: '预测' + i + 'zzz' + 'z'.repeat(80) }, { sessionId: sidHeavy })
  await flush(60)
  const stored = host.storage.sessions.get(sidHeavy).get('state')
  const storedBytes = Buffer.byteLength(JSON.stringify(stored), 'utf8')
  ok(stored && storedBytes <= 65536, '超大状态被裁剪到 64KB 以内', storedBytes + ' bytes')
  ok(!host.logs.some((l) => l.includes('value-too-large')), '无存储超限错误日志', host.logs.filter((l) => l.includes('value-too-large')).join(' | '))
  const statusHeavy = await callTool(host, 'zongmi_status', {}, { sessionId: sidHeavy })
  has(statusHeavy, '总秘状态', '裁剪后状态仍可读')

  console.log('\n== 15. doctor 与最终检查 ==')
  const doc = await callTool(host, 'zongmi_doctor', {}, { sessionId: 'S1' })
  has(doc, '自检', 'doctor 输出自检')
  has(doc, 'guard：已安装', 'doctor 确认 guard 已安装')
  has(doc, '不可关闭', 'doctor 重申不可关闭')
  const errLogs = host.logs.filter((l) => l.includes('失败') || l.includes('Error'))
  ok(errLogs.length === 0, '加载与运行期间无错误日志', errLogs.slice(0, 3).join(' | '))

  console.log('\n========================================')
  console.log(`PASS ${pass}  FAIL ${fail}`)
  if (fail) { console.log('FAILURES:'); for (const f of failures) console.log(' - ' + f) }
  process.exit(fail ? 1 : 0)
}

main().catch((e) => { console.error('TEST CRASH:', e); process.exit(2) })

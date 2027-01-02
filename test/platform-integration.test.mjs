import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { makeEvidence } from './evidence-helper.mjs'

const CASES = [
  ['dsh-go', 'DSH-Go 手机 App', true],
  ['maple-code', 'Maple Code', true],
  ['dsh-desktop', 'DSH 桌面 / CLI', false],
]

function bootPlatform(platform, sid, { dshGo = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-platform-'))
  process.env.DSH_HOME = dir
  process.env.ZONGMI_PLATFORM = platform
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], steps: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage, dshGo ? {} : { dshGo: false })
  apply(h.ctx, {})
  return h
}

async function withEnv(fn) {
  const oldPlatform = process.env.ZONGMI_PLATFORM
  const oldHome = process.env.DSH_HOME
  try { return await fn() } finally {
    if (oldPlatform === undefined) delete process.env.ZONGMI_PLATFORM
    else process.env.ZONGMI_PLATFORM = oldPlatform
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
  }
}

test('三平台都能加载插件：注册 zongmi_steps、pre-step 与足够工具', async () => withEnv(async () => {
  for (const [platform, , dshGo] of CASES) {
    const h = bootPlatform(platform, `plat-${platform}`, { dshGo })
    assert.ok(h.tools.has('zongmi_steps'), `${platform} 缺 zongmi_steps`)
    assert.ok(h.tools.size >= 20, `${platform} 工具注册过少：${h.tools.size}`)
    assert.ok(h.handlers.has('agent/pre-step'), `${platform} 缺 pre-step`)
    assert.equal(h.warns.some((w) => /Unsupported injected/.test(w)), false, `${platform} 出现注入告警：${h.warns.join('；')}`)
  }
}))

test('三平台自检输出各自的平台适配信息', async () => withEnv(async () => {
  for (const [platform, label, dshGo] of CASES) {
    const sid = `plat-check-${platform}`
    const h = bootPlatform(platform, sid, { dshGo })
    const out = await h.callTool('zongmi', {}, sid)
    assert.match(out, new RegExp(`平台适配：${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  }
}))

test('zongmi_steps 工具：建树、执行、送验、凭证据通过', async () => withEnv(async () => {
  const sid = 'plat-steps'
  const h = bootPlatform('dsh-go', sid)
  let out = await h.callTool('zongmi_steps', { action: 'add', title: '理解任务' }, sid)
  assert.match(out, /\[1\.1\] 理解任务/)
  out = await h.callTool('zongmi_steps', { action: 'add', title: '分析需求', parent: '1' }, sid)
  assert.match(out, /\[1\.2\] 分析需求/)
  out = await h.callTool('zongmi_steps', { action: 'start', id: '1.1' }, sid)
  assert.match(out, /执行中/)
  out = await h.callTool('zongmi_steps', { action: 'submit', id: '1.1' }, sid)
  assert.match(out, /待验证/)
  await assert.rejects(() => h.callTool('zongmi_steps', { action: 'verify', id: '1.1' }, sid), /必须有证据/)
  out = await h.callTool('zongmi_steps', { action: 'verify', id: '1.1', evidence: '测试输出：3 pass' }, sid)
  assert.match(out, /已完成/)
  await h.callTool('zongmi_steps', { action: 'start', id: '1.2' }, sid)
  await h.callTool('zongmi_steps', { action: 'submit', id: '1.2' }, sid)
  await h.callTool('zongmi_steps', { action: 'verify', id: '1.2', evidence: '证据2' }, sid)
  out = await h.callTool('zongmi_steps', { action: 'done', id: '1' }, sid)
  assert.match(out, /理解需求（已完成）/)
  const list = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(list, /步骤明细进度：3\/14 完成/)
}))

test('pre-step 注入步骤进度，结项把未完成步骤列为缺口', async () => withEnv(async () => {
  const sid = 'plat-gate'
  const h = bootPlatform('dsh-go', sid)
  await h.callTool('zongmi_steps', { action: 'add', title: '第一步' }, sid)
  const res = await h.preStep({ agent: { session: { id: sid } }, step: 1 }, { kind: 'enter', messages: [] })
  const text = (res.messages || []).map((m) => m.content?.[0]?.text || '').join('\n')
  assert.match(text, /步骤进度：0\/13 完成/)
  const close = await h.callTool('zongmi_close', {}, sid)
  assert.match(close, /步骤没完成/)
}))

test('zongmi_task 验收通过/打回联动步骤状态', async () => withEnv(async () => {
  const sid = 'plat-link'
  const h = bootPlatform('dsh-go', sid)
  await h.callTool('zongmi_steps', { action: 'add', title: '理解任务' }, sid)
  await h.callTool('zongmi_steps', { action: 'add', title: '分析需求', parent: '1' }, sid)
  const add = await h.callTool('zongmi_task', { action: 'add', title: '分析需求任务', stepId: '1.1' }, sid)
  const id = /T\d+/.exec(add)[0]
  await h.callTool('zongmi_steps', { action: 'start', id: '1.1' }, sid)
  const ok = await h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() }, sid)
  assert.match(ok, /步骤 1\.1 已联动完成/)
  const list = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(list, /\[1\.1\] 理解任务（已完成）/)
  await h.callTool('zongmi_steps', { action: 'add', title: '第二步' }, sid)
  const add2 = await h.callTool('zongmi_task', { action: 'add', title: '第二步任务', stepId: '2' }, sid)
  const id2 = /T\d+/.exec(add2)[0]
  await h.callTool('zongmi_steps', { action: 'start', id: '2' }, sid)
  const rej = await h.callTool('zongmi_task', { action: 'review', id: id2, verdict: 'reject', note: '缺测试' }, sid)
  assert.match(rej, /步骤 2 已标失败/)
  const list2 = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(list2, /\[2\] 调研现状（失败）/)
}))

test('zongmi_agents plan 把计划登记成总秘任务与步骤', async () => withEnv(async () => {
  const sid = 'plat-plan'
  const h = bootPlatform('dsh-go', sid)
  const out = await h.callTool('zongmi_agents', { action: 'plan', goal: '整理三篇文档', tasks: ['调研', '写索引', '复核'] }, sid)
  assert.match(out, /已登记计划/)
  assert.match(out, /新建 3 个任务、3 个步骤/)
  const tasks = await h.callTool('zongmi_task', { action: 'list' }, sid)
  assert.match(tasks, /调研/)
  assert.match(tasks, /写索引/)
  const steps = await h.callTool('zongmi_steps', { action: 'list' }, sid)
  assert.match(steps, /\[2\.1\] 调研/)
  assert.match(steps, /\[7\.1\] 复核/)
  assert.match(steps, /\[1\] 理解需求/)
  assert.match(steps, /\[12\] 复盘归档/)
}))

test('复核任务单的 subagent 调用提示随平台变化', async () => withEnv(async () => {
  const maple = bootPlatform('maple-code', 'plat-brief-maple')
  const m = await maple.callTool('zongmi_review', { action: 'brief' }, 'plat-brief-maple')
  assert.match(m, /subagent_type=team-reviewer/)
  const go = bootPlatform('dsh-go', 'plat-brief-go')
  const g = await go.callTool('zongmi_review', { action: 'brief' }, 'plat-brief-go')
  assert.match(g, /DSH 主机：description \+ prompt/)
  assert.doesNotMatch(g, /subagent_type/)
}))

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeStorage, makeHost } from '../scripts/mock-host.mjs'
import { makeEvidence } from './evidence-helper.mjs'

const SKIP_SELF = !!process.env.ZONGMI_SELFCHECK
const STRONG = '证据：/root/workspace/evidence-test.txt；命令输出 57 pass / 0 fail'

function boot(sid) {
  const dir = mkdtempSync(join(tmpdir(), 'zongmi-mock-'))
  process.env.DSH_HOME = dir
  const file = join(dir, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${sid}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  return { ...h, dir, file }
}

test('模拟运行：正常工具调用、参数错误与未知技能异常处理', async () => {
  const h = boot('mock-1')
  const st = await h.callTool('zongmi_status', {}, 'mock-1')
  assert.match(st, /总秘/)
  const nf = await h.callTool('zongmi_skill', { name: 'no-such-skill' }, 'mock-1')
  assert.match(nf, /没有找到/)
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'update', id: 'T999', state: 'weird' }, 'mock-1'))
})

test('模拟运行：执行者不能自判成功——弱证据验收被拒，强证据通过', async () => {
  const h = boot('mock-2')
  const add = await h.callTool('zongmi_task', { action: 'add', title: '接口测试' }, 'mock-2')
  assert.match(add, /任务已建/)
  const id = /T\d+/.exec(add)[0]
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: '已修复' }, 'mock-2'))
  // 纯文本证据（即使带路径与数字）不再是可信证据，一律被拒
  await assert.rejects(() => h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: STRONG }, 'mock-2'), /纯文本证据|可信证据/)
  const ok = await h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() }, 'mock-2')
  assert.match(ok, /验收通过/)
  const list = await h.callTool('zongmi_task', { action: 'list' }, 'mock-2')
  assert.match(list, /已完成/)
})

test('模拟运行：复核通过/拒绝与结项缺口提示', async () => {
  const h = boot('mock-3')
  const add = await h.callTool('zongmi_task', { action: 'add', title: '复核测试' }, 'mock-3')
  const id = /T\d+/.exec(add)[0]
  await h.callTool('zongmi_task', { action: 'review', id, verdict: 'accept', evidence: makeEvidence() }, 'mock-3')
  const c1 = await h.callTool('zongmi_close', {}, 'mock-3')
  assert.match(c1, /复核|不能交付|缺口/)
  const rej = await h.callTool('zongmi_review', { action: 'record', verdict: 'reject', summary: '测试打回', reviewer: 'test-reviewer' }, 'mock-3')
  assert.match(rej, /reject|打回|不通过/)
  const c2 = await h.callTool('zongmi_close', {}, 'mock-3')
  assert.match(c2, /打回|不能交付|缺口/)
})

test('模拟运行：任务中断后新实例读回同一存储（恢复）', async () => {
  const h1 = boot('mock-4')
  const add = await h1.callTool('zongmi_task', { action: 'add', title: '中断恢复测试' }, 'mock-4')
  assert.match(add, /任务已建/)
  const h2 = makeHost(h1.storage)
  apply(h2.ctx, {})
  const list = await h2.callTool('zongmi_task', { action: 'list' }, 'mock-4')
  assert.match(list, /中断恢复测试/)
})

test('模拟运行：Agent 调度与插件调度返回可用文本', async () => {
  const h = boot('mock-5')
  const r = await h.callTool('zongmi_agents', { action: 'plan', tasks: ['整理文档A', '整理文档B', '整理文档C'] }, 'mock-5')
  assert.equal(typeof r, 'string')
  assert.ok(r.length > 0)
  const o = await h.callTool('zongmi_orchestrate', {}, 'mock-5')
  assert.equal(typeof o, 'string')
  assert.ok(o.length > 0)
})

test('/总秘自检 命令：已注册并输出报告（自检内部运行跳过本用例防递归）', { skip: SKIP_SELF ? '自检内部运行，跳过递归' : false }, async () => {
  const h = boot('mock-6')
  assert.ok(h.commands.has('总秘自检'), '未注册 /总秘自检 命令')
  const r = await h.commands.get('总秘自检').handler({}, {})
  assert.equal(typeof r.text, 'string')
  assert.match(r.text, /自检/)
  assert.match(r.text, /核心文件|离线测试|问题清单|通过/)
})

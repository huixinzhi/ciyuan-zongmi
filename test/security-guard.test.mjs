import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { classifyExec, guardErrorFallback } from '../lib/security.mjs'
import { matchRedline } from '../lib/playbook.mjs'

const SID = 'sec-session'
const DIR = mkdtempSync(join(tmpdir(), 'zongmi-security-'))
process.env.DSH_HOME = DIR
const CMD = ['rm', '-rf', '/'].join(' ')

function makeStorage(file) {
  let data = {}
  const flush = () => writeFileSync(file, JSON.stringify(data))
  return {
    get: async (k) => data[k],
    set: async (k, v) => { data[k] = v; flush() },
    session: (sid) => ({
      get: async (k) => data[`s_${sid}__${k}`],
      set: async (k, v) => { data[`s_${sid}__${k}`] = v; flush() },
    }),
    raw: () => data,
  }
}

function makeHost(storage) {
  const handlers = new Map()
  const guards = []
  const base = {
    get: (k) => (k === 'dshGo' ? { storage } : undefined),
    on: (ev, fn) => { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {} },
    inject: () => {},
    effect: (fn) => { try { return fn() } catch {} },
    tools: new Proxy({}, { get: (_t, k) => (k === 'guard' ? (fn) => guards.push(fn) : () => ({})) }),
    systemPrompt: { section: () => () => {} },
    commands: new Proxy({}, { get: () => () => ({}) }),
    logger: { warn: () => {} },
  }
  const ctx = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) })
  return { ctx, handlers, guards }
}

async function bootHost() {
  const file = join(DIR, 'store.json')
  const storage = makeStorage(file)
  storage.raw()[`s_${SID}__state`] = { bootstrapped: true, tasks: [], vetoes: [], predictions: [], reviews: [], memory: [], grant: { exec: true, operate: true } }
  writeFileSync(file, JSON.stringify(storage.raw()))
  const h = makeHost(storage)
  apply(h.ctx, {})
  const fn = h.handlers.get('agent/pre-step')?.[0]
  if (fn) await fn({ step: 1, agent: { session: { id: SID, header: {} } } }, async () => ({ kind: 'enter', messages: [] }))
  return h
}

test('风险分类：执行/写入/网络/未知工具默认高风险，只读与总秘工具低风险', () => {
  assert.equal(classifyExec({ name: 'bash' }).high, true)
  assert.equal(classifyExec({ name: 'write' }).high, true)
  assert.equal(classifyExec({ name: 'web_fetch' }).high, true)
  assert.equal(classifyExec({ name: 'never_seen_tool' }).high, true)
  assert.equal(classifyExec({ name: 'read' }).high, false)
  assert.equal(classifyExec({ name: 'zongmi_status' }).high, false)
  assert.equal(classifyExec({ name: 'web_search' }).high, false)
})

test('guard 异常兜底：高风险拒绝、只读放行', () => {
  const hi = guardErrorFallback({ name: 'bash' })
  assert.equal(hi.allow, false)
  assert.match(hi.reason, /失败关闭/)
  assert.equal(guardErrorFallback({ name: 'read' }).allow, true)
  assert.equal(guardErrorFallback({ name: 'unknown_new_tool' }).allow, false)
})

test('危险命令编码变体仍命中红线', () => {
  assert.ok(matchRedline(CMD))
  assert.ok(matchRedline(CMD.replace('/', '\\' + 'u002f')))
  assert.ok(matchRedline(CMD.replace(/ /g, '%20')))
})

test('guard：超长参数尾部的危险命令不被截断漏过', async () => {
  const h = await bootHost()
  assert.equal(h.guards.length, 1)
  const exec = { name: 'bash', arguments: { command: 'echo ' + 'a'.repeat(9000) + ' ; ' + CMD }, agent: { session: { id: SID, header: {} } } }
  const r = h.guards[0](exec)
  assert.ok(r && r.reason && /硬红线/.test(r.reason), JSON.stringify(r))
})

test('guard：只读与总秘工具不被红线误拦', async () => {
  const h = await bootHost()
  assert.equal(h.guards[0]({ name: 'zongmi_status', arguments: {}, agent: { session: { id: SID, header: {} } } }), undefined)
  assert.equal(h.guards[0]({ name: 'read', arguments: { path: 'README.md' }, agent: { session: { id: SID, header: {} } } }), undefined)
})

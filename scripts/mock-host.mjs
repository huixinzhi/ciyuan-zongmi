// 零依赖假宿主：捕获工具 / 命令 / guard / pre-step 注册，真实跑 index.js 的 apply()。
import { readFileSync, writeFileSync } from 'node:fs'

export function makeStorage(file) {
  let data = {}
  try { data = JSON.parse(readFileSync(file, 'utf8')) || {} } catch {}
  const flush = () => writeFileSync(file, JSON.stringify(data))
  return {
    kind: 'file',
    dir: file.replace(/[\\/][^\\/]+$/, ''),
    get: async (k) => data[k],
    set: async (k, v) => { data[k] = v; flush() },
    session: (sid) => ({
      get: async (k) => data[`s_${sid}__${k}`],
      set: async (k, v) => { data[`s_${sid}__${k}`] = v; flush() },
    }),
    raw: () => data,
  }
}

export function makeHost(storage, extra = {}) {
  const handlers = new Map()
  const guards = []
  const tools = new Map()
  const commands = new Map()
  const warns = []
  const sections = []
  const base = {
    get: (k) => (k === 'dshGo' ? (extra.dshGo === false ? undefined : { storage }) : extra[k]),
    on: (ev, fn) => { if (!handlers.has(ev)) handlers.set(ev, []); handlers.get(ev).push(fn); return () => {} },
    inject: (deps, fn) => {
      if (Array.isArray(deps) && deps.includes('commands') && typeof fn === 'function') {
        try { fn(baseCtx) } catch {}
      }
    },
    effect: (fn) => { try { return fn() } catch {} },
    tools: {
      register: (def) => { if (def?.name) tools.set(def.name, def); return def },
      guard: (fn) => { guards.push(fn); return () => {} },
    },
    systemPrompt: { section: (def) => { if (def) sections.push(def); return () => {} } },
    commands: { register: (def) => { if (def?.name) commands.set(def.name, def); return def } },
    logger: { warn: (msg) => warns.push(String(msg)) },
  }
  const baseCtx = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) })
  return {
    ctx: baseCtx, handlers, guards, tools, commands, warns, sections, storage,
    preStep: (payload, decision = { kind: 'enter', messages: [] }) => {
      const fn = handlers.get('agent/pre-step')?.[0]
      if (!fn) throw new Error('agent/pre-step 未注册')
      return fn(payload, async () => decision)
    },
    callTool: async (name, args = {}, sid = 'test-session') => {
      const def = tools.get(name)
      if (!def) throw new Error(`工具未注册：${name}`)
      return def.execute(args, { agent: { session: { id: sid } } })
    },
    guard: (exec) => guards[0](exec),
    callCommand: async (name, rawInput, sid = 'test-session') => {
      const def = commands.get(name)
      if (!def) throw new Error(`命令未注册：${name}`)
      return def.handler({ rawInput, agent: { session: { id: sid } } }, {})
    },
  }
}

// M4-3 快照回归 harness：注册契约（工具名/描述/参数 schema/timeoutMs、命令名/描述/input、guard 数、事件键、section 数）不变。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'
import { makeHost, makeStorage } from '../scripts/mock-host.mjs'

function snapshot() {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-reg-'))
  process.env.DSH_HOME = dir
  const h = makeHost(makeStorage(join(dir, 'store.json')))
  apply(h.ctx, {})
  const tools = [...h.tools.entries()].map(([name, d]) => ({
    name,
    description: d.description ?? '',
    parameters: d.parameters ?? null,
    timeoutMs: d.timeoutMs ?? null,
  })).sort((a, b) => a.name.localeCompare(b.name))
  const commands = [...h.commands.entries()].map(([name, d]) => ({ name, description: d.description ?? '', input: d.input ?? null })).sort((a, b) => a.name.localeCompare(b.name))
  return { tools, commands, guards: h.guards.length, events: [...h.handlers.keys()].sort(), sections: h.sections.length }
}

test('M4-3 注册契约快照：工具/命令/guard/事件/section 与 fixture 一致', () => {
  const expected = JSON.parse(readFileSync(new URL('./fixtures/tool-registry-snapshot.json', import.meta.url), 'utf8'))
  const cur = snapshot()
  assert.equal(cur.tools.length, 23)
  assert.equal(cur.commands.length, 2)
  assert.equal(cur.guards, 1)
  assert.deepEqual(cur, expected)
})

test('M4-3 注册契约快照：每个工具都有 execute 函数与 object 参数 schema', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zmi-reg2-'))
  process.env.DSH_HOME = dir
  const h = makeHost(makeStorage(join(dir, 'store.json')))
  apply(h.ctx, {})
  assert.equal(h.tools.size, 23)
  for (const [name, def] of h.tools) {
    assert.equal(typeof def.execute, 'function', name)
    assert.equal(def.parameters?.type, 'object', name)
    assert.equal(typeof def.description, 'string', name)
  }
})

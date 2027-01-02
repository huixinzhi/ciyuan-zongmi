// 冷启动验证：新进程导入 index.js、注册到 mock 宿主、确认导出与注册数量与 /zongmi 命令可用，exit 0。
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply, name, inject, Config, isReviewerExec } from '../index.js'
import { makeStorage, makeHost } from './mock-host.mjs'

const dir = mkdtempSync(join(tmpdir(), 'zmi-cold-'))
process.env.DSH_HOME = dir
const h = makeHost(makeStorage(join(dir, 'store.json')))
apply(h.ctx, {})
const tools = [...h.tools.keys()]
const cmds = [...h.commands.keys()]
const cfg = Config['~standard'].validate({})
const ok =
  typeof apply === 'function' &&
  typeof name === 'string' && name === 'ciyuan-zongmi' &&
  Array.isArray(inject) && inject.includes('tools') && inject.includes('systemPrompt') &&
  typeof isReviewerExec === 'function' &&
  tools.length >= 20 && cmds.includes('zongmi') && h.guards.length >= 1 &&
  cfg && cfg.value && cfg.value.mode === 'standard'
console.log(`cold-start ${ok ? 'PASS' : 'FAIL'} | name=${name} | tools=${tools.length} | commands=${cmds.join(',')} | guards=${h.guards.length} | mode=${cfg && cfg.value && cfg.value.mode}`)
process.exit(ok ? 0 : 1)

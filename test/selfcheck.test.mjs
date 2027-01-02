// M4-2 自检逻辑抽离：runSelfcheck 的输入/输出契约保持与 index.js 原实现一致。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSelfcheck } from '../lib/selfcheck.mjs'

const probe = { tools: 23, guardInstalled: true, preStepRegistered: true }

function makeRoot({ incomplete = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'zongmi-selfcheck-'))
  for (const dir of ['lib', 'pstack', 'scripts', 'test']) mkdirSync(join(root, dir), { recursive: true })
  const write = (rel, body) => writeFileSync(join(root, rel), body)
  write('package.json', JSON.stringify({ version: '9.9.9' }))
  write('plugin-entry.json', JSON.stringify({ version: '9.9.9' }))
  write('test/sample.test.mjs', "import test from 'node:test'\nimport assert from 'node:assert/strict'\ntest('ok', () => assert.equal(1, 1))\n")
  if (!incomplete) {
    write('index.js', 'export default {}\n')
    write('scripts/verify-static.mjs', "console.log('STATIC: 2 pass / 0 fail')\n")
  }
  return root
}

test('selfcheck：核心文件/静态检查/离线测试/版本齐全 → ok=true', () => {
  const root = makeRoot()
  const r = runSelfcheck({ root, probe })
  assert.equal(r.ok, true, r.text)
  assert.match(r.text, /核心文件：齐全/)
  assert.match(r.text, /静态检查：2 通过 \/ 0 失败/)
  assert.match(r.text, /离线测试：总数 1 · 通过 1/)
  assert.match(r.text, /版本：9\.9\.9（与 plugin-entry 9\.9\.9 一致）/)
  assert.match(r.text, /问题清单：无/)
})

test('selfcheck：缺核心文件与静态脚本 → ok=false 且清单列出', () => {
  const root = makeRoot({ incomplete: true })
  const r = runSelfcheck({ root, probe })
  assert.equal(r.ok, false)
  assert.match(r.text, /缺少核心文件：index\.js/)
  assert.match(r.text, /缺少 scripts\/verify-static\.mjs/)
})

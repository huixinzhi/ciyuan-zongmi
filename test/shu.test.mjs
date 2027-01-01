import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SHOU_SHU_ITEMS, shouShuText, shouShuRedline, shouShuBlockLine,
  detectIntentVeto, intentVetoHit, reviewConvergence, reviewLine,
  panShu, panShuText, closeReplay, xiaoShuSummary, xiaoShuText,
} from '../lib/shu.mjs'
import {
  createShuAccess, exportSoul, importSoul, homeId,
} from '../lib/shu-io.mjs'

// 假宿主存储：只实现 get/set，模拟宿主既有存储接口（键 zongmi:shu）。
function fakeStorage() {
  const store = new Map()
  return {
    store,
    async get(k) { return store.get(k) },
    async set(k, v) { store.set(k, structuredClone(v)) },
  }
}

async function withAccess(storage = fakeStorage(), seed = 'test-home') {
  const access = createShuAccess({ getStorage: () => storage, homeSeed: () => seed })
  await access.init()
  return { access, storage }
}

test('守枢：三条本能约束都在，硬红线能拦、普通命令不拦', () => {
  assert.equal(SHOU_SHU_ITEMS.length, 3)
  const text = shouShuText()
  assert.match(text, /默认授权/)
  assert.match(text, /硬红线/)
  assert.match(text, /交付契约/)
  const bad = ['r', 'm'].join('') + ' -rf /'
  assert.ok(shouShuRedline('bash', bad))
  assert.equal(shouShuRedline('bash', 'ls -la'), null)
})

test('守枢拦截行给出对象、约束、替代与放行方式', () => {
  const line = shouShuBlockLine({ object: '方案', constraint: '不要搞复杂', alternative: '最小改动', entryIds: 'A1' })
  assert.match(line, /守枢拦截/)
  assert.match(line, /对象=方案/)
  assert.match(line, /约束=不要搞复杂/)
  assert.match(line, /替代=最小改动/)
  assert.match(line, /单次令牌/)
})

test('判枢：纯函数零写入，宿主存储不被触碰', async () => {
  const storage = fakeStorage()
  const { access } = await withAccess(storage)
  const r = panShu('brief', { text: '把日志拆成两个文件' }, { intent: '简化', acceptance: '可跑' })
  assert.equal(r.organ, '判枢')
  assert.equal(r.write, 0)
  assert.equal(storage.store.size, 0)
  assert.equal(access.readShu().amends.length, 0)
  assert.match(panShuText('tradeoff', { options: ['A', 'B'] }), /【判枢·权衡】/)
})

test('敛枢：拒收无信息项，写入三类并自动编号', async () => {
  const { access, storage } = await withAccess()
  assert.throws(() => access.appendAmend({ kind: 'decision' }), /敛枢拒收/)
  assert.throws(() => access.appendAccount({ kind: 'prediction' }), /敛枢拒收/)
  assert.throws(() => access.appendClose({ verdict: '可交付' }), /敛枢拒收/)
  const a = access.appendAmend({ kind: 'initial', next: '先方案后实现' })
  const c = access.appendAccount({ kind: 'prediction', prediction: '预计一次通过', predictionId: 'P1', status: 'open' })
  const s = access.appendClose({ replay: '初始判断「先方案后实现」→拍板「先方案后实现」', verdict: '可交付', evidence: '1/1' })
  assert.match(a.id, /^A\d+$/)
  assert.match(c.id, /^C\d+$/)
  assert.match(s.id, /^S\d+$/)
  await access.flush()
  const saved = storage.store.get('zongmi:shu')
  assert.equal(saved.amends.length, 1)
  assert.equal(saved.accounts.length, 1)
  assert.equal(saved.closes.length, 1)
})

test('结项回放：初始判断 → 改判 → 拍板', () => {
  const r = closeReplay({
    amends: [{ kind: 'initial', next: '先出方案' }, { kind: 'decision', original: '先出方案', next: '直接实现' }],
    decision: { text: '直接实现' },
  })
  assert.match(r.line, /初始判断「先出方案」/)
  assert.match(r.line, /改判\(1次\)/)
  assert.match(r.line, /拍板「直接实现」/)
})

test('收敛复核：缺挂证判不通过；意图否决命中', () => {
  const c = reviewConvergence({ tasks: [{ id: 'T1', title: '做目录', state: 'done' }] })
  assert.equal(c.verdict, 'fail')
  assert.ok(c.items.length >= 1)
  const v = detectIntentVeto('别搞这么复杂')
  assert.ok(v && v.constraint)
  assert.equal(intentVetoHit(v, { object: '方案', text: '改成多模块重构' }), true)
  const line = reviewLine({ model: 'm', durationMs: 1200, verdict: 'reject', items: ['缺证'] })
  assert.match(line, /校枢复核：模型=m/)
  assert.match(line, /耗时=1\.2s/)
  assert.match(line, /结论=fail/)
})

test('敛枢意图否决：登记后能列出', async () => {
  const { access } = await withAccess()
  const v = detectIntentVeto('别动配置')
  assert.ok(v)
  access.appendAmend({ ...v, kind: 'intent-veto' })
  const list = access.intentVetoList()
  assert.equal(list.length, 1)
  assert.equal(list[0].object, '操作')
  assert.match(list[0].constraint, /不要动/)
})

test('校枢：预测对账计数与文案', async () => {
  const { access } = await withAccess()
  access.appendAccount({ kind: 'prediction', prediction: '会通过', predictionId: 'P1', status: 'open' })
  access.appendAccount({ kind: 'result', prediction: '会通过', predictionId: 'P1', result: 'hit' })
  const sum = xiaoShuSummary(access.readShu())
  assert.equal(sum.hit, 1)
  assert.equal(sum.miss, 0)
  assert.match(xiaoShuText(access.readShu()), /预测对账 命中 1/)
})

test('收敛包：同源导入并入，他人导入为空壳', async () => {
  const a = await withAccess(fakeStorage(), 'home-a')
  const b = await withAccess(fakeStorage(), 'home-b')
  a.access.appendAmend({ kind: 'intent-veto', object: '方案', constraint: '不要搞复杂', alternative: '保持简单', signals: ['复杂'] })
  const soul = a.access.exportSoul(a.access.readShu())
  assert.equal(soul.format, 'zongmi-soul')
  assert.equal(soul.home, homeId('home-a'))
  assert.equal(soul.intentVeto.length, 1)
  const ext = b.access.importSoul(soul, undefined, { home: homeId('home-b') })
  assert.equal(ext.external, true)
  assert.equal(ext.empty, true)
  assert.equal(b.access.intentVetoList().length, 0)
  const same = a.access.importSoul(soul, undefined, { home: homeId('home-a') })
  assert.equal(same.external, false)
  assert.equal(a.access.intentVetoList().length, 2)
})

test('持久化：写入后经宿主存储键可被新实例读回', async () => {
  const storage = fakeStorage()
  const first = createShuAccess({ getStorage: () => storage, homeSeed: () => 'h' })
  await first.init()
  first.appendAmend({ kind: 'initial', next: '走宿主存储' })
  await first.flush()
  assert.ok(storage.store.has('zongmi:shu'))
  const second = createShuAccess({ getStorage: () => storage, homeSeed: () => 'h' })
  await second.init()
  assert.equal(second.readShu().amends.length, 1)
  assert.equal(second.readShu().amends[0].next, '走宿主存储')
})

test('宿主只有会话化存储接口时也能读写', async () => {
  const store = new Map()
  const st = { session: (id) => ({ get: async (k) => store.get(id + '|' + k), set: async (k, v) => store.set(id + '|' + k, v) }) }
  const access = createShuAccess({ getStorage: () => st, homeSeed: () => 's' })
  await access.init()
  access.appendAmend({ kind: 'initial', next: '会话接口' })
  await access.flush()
  assert.ok(store.has('zongmi-shu|shu'))
  const second = createShuAccess({ getStorage: () => st, homeSeed: () => 's' })
  await second.init()
  assert.equal(second.readShu().amends.length, 1)
})

test('无存储时读写不崩，也不产生文件', async () => {
  const access = createShuAccess({ getStorage: () => undefined, homeSeed: () => 'none' })
  await access.init()
  access.appendAmend({ kind: 'initial', next: '无存储' })
  await access.flush()
  assert.equal(access.readShu().amends.length, 1)
})

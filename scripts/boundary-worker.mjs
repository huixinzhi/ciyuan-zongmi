// 门 3 并发边界用工作线程：真并行计算并各自写独立文件
import { parentPort, workerData } from 'node:worker_threads'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nextContextWarn } from '../lib/context.mjs'
import { gateTurnStep } from '../lib/turn-steps.mjs'
const { id, dir } = workerData
let okWarn = 0, okGate = 0
for (let i = 0; i < 50; i++) {
  const w = nextContextWarn({ tokens: 650000 + i, warnTokens: 650000, warned: i % 2 === 0 })
  if (w.warn === (i % 2 === 1)) okWarn++
  const g = gateTurnStep({ step: 12, substeps: i % 6, gated: true, cap: 12, substepCap: 5 })
  if (g.allow === (i % 6 < 5)) okGate++
}
writeFileSync(join(dir, 'k' + id + '.json'), JSON.stringify({ id, okWarn, okGate }))
parentPort.postMessage({ id, okWarn, okGate })

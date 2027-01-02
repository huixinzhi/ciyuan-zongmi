// 门 2 运行期反例：故意喂错，确认被拦截/判否（运行原始输出存证；脚本在仓库内）
import { gateTurnStep, stepCapNotice } from '../lib/turn-steps.mjs'
import { shouldWarnContext, nextContextWarn, needsCompaction } from '../lib/context.mjs'
import { evidenceWeak, gateAcceptEvidence } from '../lib/review-gates.mjs'
import { readFileSync } from 'node:fs'
let fail = 0
const check = (name, cond, detail = '') => { if (!cond) fail++; console.log((cond ? 'PASS' : 'FAIL') + ' | ' + name + (detail ? ' | ' + detail : '')) }

// 1) 真实接线：index.js 调用 stepCapNotice / nextContextWarn，且不再每步重置小步
const idx = readFileSync(new URL('../lib/apply.mjs', import.meta.url), 'utf8')
check('接线：index.js 含 stepCapNotice 调用', /stepCapNotice\(/.test(idx))
check('接线：index.js 含 nextContextWarn 调用', /nextContextWarn\(/.test(idx))
check('接线：index.js 不再每步重置小步', !/st0\.liveTurn\.substeps\s*=\s*0/.test(idx))
check('接线：上限提示不再写「这是最后一步」', !/这是最后一步/.test(idx))

// 2) 到上限 12 步：放行 5 小步、第 13 步拦截（跨步累计模拟）
let substeps = 0
let allAllowed = true
for (let i = 0; i < 5; i++) { const r = gateTurnStep({ step: 12, substeps, gated: true, cap: 12, substepCap: 5 }); allAllowed &&= r.allow; substeps = r.substep }
check('第12步放行5小步', allAllowed === true && substeps === 5)
const r13 = gateTurnStep({ step: 13, substeps, gated: true, cap: 12, substepCap: 5 })
check('第13步拦截', r13.allow === false && /累计小步已用 5\/5/.test(r13.reason), r13.reason)
const n12 = stepCapNotice({ step: 12, substeps: 0, cap: 12, substepCap: 5 })
check('上限提示说明可加小步', /共可加 5 个小步/.test(n12) && /还可加最多 5 个/.test(n12) && !/这是最后一步/.test(n12), n12)
const n13 = stepCapNotice({ step: 13, substeps: 5, cap: 12, substepCap: 5 })
check('小步用尽提示停止调用工具', /小步已用尽/.test(n13) && /停止调用工具/.test(n13), n13)

// 3) 650k 提醒状态机（index.js 真实调用的 nextContextWarn）：首次提醒→再次不提醒→回落→再次提醒
let w = nextContextWarn({ tokens: 649999, warnTokens: 650000, warned: false })
check('649999 不提醒且未标记', w.warn === false && w.warned === false)
w = nextContextWarn({ tokens: 650000, warnTokens: 650000, warned: w.warned })
check('650000 首次提醒', w.warn === true && w.warned === true)
w = nextContextWarn({ tokens: 650000, warnTokens: 650000, warned: w.warned })
check('已提醒后再次调用不提醒', w.warn === false && w.warned === true)
w = nextContextWarn({ tokens: 699999, warnTokens: 650000, warned: w.warned })
check('699999 已提醒后仍不提醒', w.warn === false && w.warned === true)
w = nextContextWarn({ tokens: 649999, warnTokens: 650000, warned: w.warned })
check('回落低于阈值后重置', w.warn === false && w.warned === false)
w = nextContextWarn({ tokens: 650001, warnTokens: 650000, warned: w.warned })
check('回落重置后再越线再次提醒', w.warn === true && w.warned === true)

// 4) 结项弱证据反例 / 验收挂证门槛
check('空证据判弱', evidenceWeak('') === true)
check('只写结论判弱', evidenceWeak('都做完了，已验证') === true)
check('带路径/原始输出判强', evidenceWeak('diff: index.js:1073 改为 nextContextWarn；node --test test/*.mjs exit=0') === false)
check('验收空证被拒', gateAcceptEvidence('').ok === false)
check('验收只写结论被拒', gateAcceptEvidence('都做完了').ok === false)
check('验收带路径通过', gateAcceptEvidence('/root/workspace/evidence-review-gates-r3.txt').ok === true)

// 5) 128k 自动压缩边界
check('127999 不压缩', needsCompaction({ ctxStats: { tokens: 127999 } }) === false)
check('128000 压缩', needsCompaction({ ctxStats: { tokens: 128000 } }) === true)

console.log(fail === 0 ? 'ALL PASS' : ('FAIL ' + fail))
process.exit(fail === 0 ? 0 : 1)

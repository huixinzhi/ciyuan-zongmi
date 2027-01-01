import test from 'node:test'
import assert from 'node:assert/strict'
import { pstackIndex, pstackSearch, pstackRead } from '../lib/pstack.mjs'
import { classifyExec, guardErrorFallback } from '../lib/security.mjs'
import { evidenceWeak, gateAcceptEvidence, REVIEW_GATES } from '../lib/review-gates.mjs'
import { shouldDispatch, decideAgentCount, buildAgentPlan } from '../lib/agents.mjs'
import { shouShuRedline, reviewConvergence } from '../lib/shu.mjs'
import { buildClarify, clarifySummary } from '../lib/clarify.mjs'
import { nextContextWarn } from '../lib/context.mjs'
import { canJudge } from '../lib/predict.mjs'

const STRONG = '证据：/root/workspace/evidence.txt；命令输出 57 pass / 0 fail'

test('安全分级：执行/写入/未知默认高风险，只读与总秘工具低风险', () => {
  assert.equal(classifyExec({ name: 'bash' }).high, true)
  assert.equal(classifyExec({ name: 'write' }).high, true)
  assert.equal(classifyExec({ name: 'read' }).high, false)
  assert.equal(classifyExec({ name: 'zongmi_status' }).high, false)
  assert.equal(classifyExec({ name: 'no_such_tool' }).high, true)
})

test('guard 异常兜底：高风险拒绝、只读放行', () => {
  assert.equal(guardErrorFallback({ name: 'bash' }).allow, false)
  assert.equal(guardErrorFallback({ name: 'read' }).allow, true)
})

test('危险操作拦截：红线识别破坏性命令，普通命令不命中', () => {
  assert.ok(shouShuRedline('bash', ['rm', '-rf', '/'].join(' ')))
  assert.ok(!shouShuRedline('bash', 'echo hello'))
})

test('pstack 技能检索：索引、搜索、读取与目录穿越拒绝', () => {
  assert.equal(pstackIndex().length, 60)
  assert.ok(pstackSearch('deletion refactoring').some((s) => s.name.includes('laziness')))
  assert.ok((pstackRead('tdd')?.text || '').length > 0)
  assert.equal(pstackRead('poteto-mode/../../etc/passwd'), null)
})

test('Agent 角色调度：小任务不派、按任务量定人数', () => {
  assert.equal(shouldDispatch({ goal: '改个错别字', taskCount: 1 }).use, false)
  assert.equal(shouldDispatch({ goal: '并行整理三份文档', taskCount: 3 }).use, true)
  assert.equal(decideAgentCount({ taskCount: 3 }), 2)
  assert.equal(typeof buildAgentPlan, 'function')
})

test('复核门禁：空证据/只写结论判弱，带路径与原始输出判强', () => {
  assert.equal(evidenceWeak(''), true)
  assert.equal(evidenceWeak('已修复并通过'), true)
  assert.equal(evidenceWeak(STRONG), false)
  assert.equal(gateAcceptEvidence('').ok, false)
  assert.equal(gateAcceptEvidence('已修复并通过').ok, false)
  assert.equal(gateAcceptEvidence(STRONG).ok, true)
  assert.ok(REVIEW_GATES.length >= 4)
})

test('任务状态与复核收敛：缺挂证不通过，带证据通过', () => {
  const bad = reviewConvergence({ tasks: [{ id: 'T1', title: '任务', state: 'done' }] })
  assert.equal(bad.verdict, 'fail')
  assert.ok(bad.items.some((x) => x.includes('缺挂证')))
  const ok = reviewConvergence({ tasks: [{ id: 'T1', title: '任务', state: 'done', evidence: STRONG }] })
  assert.equal(ok.verdict, 'pass')
})

test('参数与异常处理：非法输入不崩溃', () => {
  assert.equal(pstackRead(''), null)
  assert.equal(pstackRead(null), null)
  assert.deepEqual(pstackSearch(''), [])
  assert.equal(canJudge(null), false)
  assert.equal(canJudge({ status: 'open' }), true)
})

test('上下文提醒阈值与澄清生成', () => {
  assert.equal(nextContextWarn({ tokens: 650000, warnTokens: 650000, warned: false }).warn, true)
  assert.equal(nextContextWarn({ tokens: 649999, warnTokens: 650000, warned: false }).warn, false)
  const c = buildClarify('把界面英文换成中文')
  assert.ok(c && typeof clarifySummary(c) === 'string')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { buildAgentPlan } from '../lib/agents.mjs'

test('S3 补充：共享文件冲突被检测并写进 plan.conflicts', () => {
  const plan = buildAgentPlan({
    goal: '改多个文件', complex: true, count: 3,
    tasks: [
      { title: '改 A 模块', detail: 'x', files: ['src/a.js'] },
      { title: '改 B 模块', detail: 'y', files: ['src/a.js', 'src/b.js'] },
    ],
  })
  assert.ok(Array.isArray(plan.conflicts), 'conflicts 应为数组')
  assert.ok(plan.conflicts.some((c) => c.includes('src/a.js') && c.includes('t1') && c.includes('t2')), JSON.stringify(plan.conflicts))
})

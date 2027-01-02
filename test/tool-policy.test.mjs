import test from 'node:test'
import assert from 'node:assert/strict'
import {
  TOOL_CATEGORIES,
  DEFAULT_TOOL_POLICIES,
  getPolicy,
  registerPolicies,
  evaluateTool,
} from '../lib/tool-policy.mjs'

// 与 index.js 现有 GATED / OPERATE_TOOLS 保持一致的原始名单（迁移前快照）
const ORIGINAL_GATED = [
  'terminal', 'terminal_job', 'write_file', 'edit_file', 'subagent',
  'fetch_url', 'web_search', 'browser_use', 'generate_image',
  'bash', 'pwsh', 'write', 'edit', 'apply_patch', 'web_fetch',
  'subagent_fork', 'run_code', 'workflow', 'ralph', 'terminal_send',
  'terminal_read', 'terminal_signal', 'download_file',
]
const ORIGINAL_OPERATE = [
  'terminal', 'terminal_job', 'write_file', 'edit_file', 'bash', 'pwsh',
  'write', 'edit', 'apply_patch', 'terminal_send', 'download_file',
]

const DSH_TOOLS = [
  'read', 'glob', 'grep', 'read_image', 'read_mcp_resource', 'list_mcp_resources',
  'list_mcp_resource_templates', 'web_search', 'x_search', 'web_fetch', 'fetch_url',
  'read_page', 'download_file', 'bash', 'pwsh', 'terminal', 'terminal_job',
  'terminal_send', 'terminal_read', 'terminal_signal', 'write', 'edit', 'apply_patch',
  'write_file', 'edit_file', 'copy_file', 'move_file', 'rename_file', 'remove_file',
  'delete_file', 'rm', 'rmdir', 'subagent', 'subagent_fork', 'send_message', 'workflow',
  'run_code', 'ralph', 'ask_user_question', 'todo_write', 'create_goal', 'update_goal',
  'get_goal', 'list_agents', 'list_subagent_models', 'wait_agent', 'present',
  'job_list', 'job_output', 'job_kill', 'schedule_create', 'schedule_edit',
  'schedule_list', 'schedule_view', 'plugin_manager', 'cordis_inspect',
]
const AGENT_TEAMS_TOOLS = [
  'agent_teams_add_member', 'agent_teams_amend_task', 'agent_teams_approve',
  'agent_teams_claim_task', 'agent_teams_create', 'agent_teams_create_task',
  'agent_teams_delete', 'agent_teams_edit_plan', 'agent_teams_remove_member',
  'agent_teams_reassign_task', 'agent_teams_resume', 'agent_teams_send_message',
  'agent_teams_status', 'agent_teams_update_task',
]
const PHONE_TOOLS = [
  'mcp__phone__android_shell', 'mcp__phone__apps', 'mcp__phone__calendar_list',
  'mcp__phone__clipboard', 'mcp__phone__collect', 'mcp__phone__diagnostics',
  'mcp__phone__handoff', 'mcp__phone__intent', 'mcp__phone__key', 'mcp__phone__notify',
  'mcp__phone__open', 'mcp__phone__run', 'mcp__phone__screen', 'mcp__phone__scroll',
  'mcp__phone__tap', 'mcp__phone__tap_xy', 'mcp__phone__type',
]
const ANYSEARCH_TOOLS = ['anysearch_search', 'anysearch_batch_search', 'anysearch_capabilities']
const ZONGMI_TOOLS = [
  'zongmi', 'zongmi_status', 'zongmi_skill', 'zongmi_export', 'zongmi_understand',
  'zongmi_reframe', 'zongmi_tradeoff', 'zongmi_brief', 'zongmi_decide', 'zongmi_veto',
  'zongmi_task', 'zongmi_review', 'zongmi_predict', 'zongmi_orchestrate', 'zongmi_memory',
  'zongmi_profile', 'zongmi_close', 'zongmi_premortem', 'zongmi_clarify', 'zongmi_agents',
  'zongmi_foresee', 'zongmi_context',
]

test('TOOL_CATEGORIES 覆盖九类必需类别', () => {
  for (const c of ['read', 'file-write', 'exec', 'network', 'db', 'delete', 'prod', 'control', 'device']) {
    assert.ok(TOOL_CATEGORIES.includes(c), `缺少类别 ${c}`)
  }
})

test('默认表覆盖已知工具，策略字段齐全且已冻结', () => {
  const all = [...DSH_TOOLS, ...AGENT_TEAMS_TOOLS, ...PHONE_TOOLS, ...ANYSEARCH_TOOLS, ...ZONGMI_TOOLS]
  for (const name of all) {
    const p = DEFAULT_TOOL_POLICIES[name]
    assert.ok(p, `默认表缺少工具 ${name}`)
    assert.equal(p.name, name)
    assert.ok(Array.isArray(p.categories) && p.categories.length > 0, `${name} 缺 categories`)
    for (const c of p.categories) assert.ok(TOOL_CATEGORIES.includes(c), `${name} 含未知类别 ${c}`)
    assert.ok(Array.isArray(p.auth), `${name} 缺 auth`)
    for (const a of p.auth) assert.ok(a === 'exec' || a === 'operate', `${name} 含未知权限 ${a}`)
    assert.equal(typeof p.gated, 'boolean', `${name} gated 应为布尔`)
    assert.equal(typeof p.note, 'string', `${name} note 应为字符串`)
  }
  // 按前缀规则的额外已知工具
  assert.ok(DEFAULT_TOOL_POLICIES.browser_use)
  assert.ok(DEFAULT_TOOL_POLICIES.generate_image)
  // 冻结防篡改
  assert.ok(Object.isFrozen(DEFAULT_TOOL_POLICIES))
  const bash = getPolicy('bash')
  assert.ok(Object.isFrozen(bash))
  assert.ok(Object.isFrozen(bash.categories))
  assert.ok(Object.isFrozen(bash.auth))
})

test('gated 名单与原 GATED 完全一致', () => {
  const gatedInTable = Object.values(DEFAULT_TOOL_POLICIES)
    .filter((p) => p.gated)
    .map((p) => p.name)
    .sort()
  assert.deepEqual(gatedInTable, [...ORIGINAL_GATED].sort())
})

test('原 GATED / OPERATE_TOOLS 的 auth 行为保持一致', () => {
  for (const name of ORIGINAL_GATED) {
    assert.ok(getPolicy(name).auth.includes('exec'), `${name} 应需要执行权`)
    const r = evaluateTool({ name, auth: { exec: false, operate: true } })
    assert.equal(r.allow, false, `${name} 在 exec 撤回后应被拒`)
    assert.match(r.reason, /执行权已收回/)
  }
  for (const name of ORIGINAL_OPERATE) {
    assert.ok(getPolicy(name).auth.includes('operate'), `${name} 应需要操作权`)
    const r = evaluateTool({ name, auth: { exec: true, operate: false } })
    assert.equal(r.allow, false, `${name} 在 operate 撤回后应被拒`)
    assert.match(r.reason, /操作权已收回/)
  }
  // 不在 OPERATE_TOOLS 的 GATED 工具撤回 operate 仍放行
  assert.equal(evaluateTool({ name: 'web_fetch', auth: { exec: true, operate: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'terminal_read', auth: { exec: true, operate: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'subagent', auth: { exec: true, operate: false } }).allow, true)
  // schedule_create/edit、plugin_manager 按任务要求同时需要 exec 与 operate
  for (const name of ['schedule_create', 'schedule_edit', 'plugin_manager']) {
    assert.deepEqual([...getPolicy(name).auth].sort(), ['exec', 'operate'])
    assert.equal(evaluateTool({ name, auth: { exec: false, operate: true } }).allow, false)
    assert.equal(evaluateTool({ name, auth: { exec: true, operate: false } }).allow, false)
    assert.equal(evaluateTool({ name }).allow, true)
    assert.equal(evaluateTool({ name, bootstrapped: false }).allow, true, `${name} 不在原 GATED 中，不应受开工门禁`)
  }
})

test('未登记工具 / 换名工具（含 exec、delete 高风险词）一律拒绝', () => {
  for (const name of ['exec_shell', 'delete_all_rows', 'bash_v2', 'database_drop', 'prod_deploy', 'unknown_tool', 'mcp__other__tap', '']) {
    const r = evaluateTool({ name })
    assert.equal(r.allow, false, `${name} 未登记应拒绝`)
    assert.equal(r.known, false)
    assert.equal(r.policy, null)
    assert.match(r.reason, /未登记工具/)
  }
  // 无参数调用也不能误放行
  const empty = evaluateTool()
  assert.equal(empty.allow, false)
  assert.match(empty.reason, /未登记工具/)
})

test('只读工具始终放行：不看 auth、孤儿会话、开工门禁', () => {
  for (const name of ['read', 'glob', 'grep', 'read_image', 'x_search', 'ask_user_question', 'zongmi_status', 'zongmi_skill', 'anysearch_capabilities']) {
    assert.ok(getPolicy(name).categories.every((c) => c === 'read'), `${name} 应是纯 read 类`)
    const r = evaluateTool({ name, auth: { exec: false, operate: false }, bootstrapped: false, mainKnown: false })
    assert.equal(r.allow, true, `${name} 纯只读应始终放行`)
    assert.equal(r.known, true)
    assert.equal(r.reason, '')
    assert.ok(r.policy)
  }
})

test('auth.exec 撤回后 exec / network 类拒绝', () => {
  const names = [
    'bash', 'pwsh', 'terminal', 'terminal_job', 'terminal_send', 'terminal_read', 'terminal_signal',
    'run_code', 'workflow', 'ralph', 'subagent', 'subagent_fork',
    'web_search', 'web_fetch', 'fetch_url', 'download_file', 'browser_use', 'generate_image',
    'read_page', 'anysearch_search', 'anysearch_batch_search',
  ]
  for (const name of names) {
    const r = evaluateTool({ name, auth: { exec: false, operate: true } })
    assert.equal(r.allow, false, `${name} 在 exec 撤回后应拒绝`)
    assert.match(r.reason, /执行权已收回/)
    assert.equal(r.known, true)
  }
  // 只读与总秘工具不受 exec 撤回影响
  assert.equal(evaluateTool({ name: 'read', auth: { exec: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'zongmi_brief', auth: { exec: false, operate: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'zongmi_status', auth: { exec: false } }).allow, true)
})

test('auth.operate 撤回后写 / 删 / 终端 / 管理与设备类拒绝', () => {
  const names = [
    'write', 'edit', 'apply_patch', 'write_file', 'edit_file', 'copy_file', 'move_file', 'rename_file',
    'remove_file', 'delete_file', 'rm', 'rmdir',
    'bash', 'pwsh', 'terminal', 'terminal_job', 'terminal_send', 'download_file',
    'schedule_create', 'schedule_edit', 'plugin_manager',
  ]
  for (const name of names) {
    const r = evaluateTool({ name, auth: { exec: true, operate: false } })
    assert.equal(r.allow, false, `${name} 在 operate 撤回后应拒绝`)
    assert.match(r.reason, /操作权已收回/)
  }
  // 网络类只需执行权，operate 撤回后仍放行
  assert.equal(evaluateTool({ name: 'web_fetch', auth: { exec: true, operate: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'web_search', auth: { exec: true, operate: false } }).allow, true)
  assert.equal(evaluateTool({ name: 'read_page', auth: { exec: true, operate: false } }).allow, true)
})

test('孤儿会话（mainKnown=false）：非只读拒绝，只读放行', () => {
  for (const name of ['write', 'bash', 'web_search', 'schedule_create', 'plugin_manager', 'zongmi_brief', 'agent_teams_status', 'mcp__phone__tap', 'anysearch_search']) {
    const r = evaluateTool({ name, mainKnown: false })
    assert.equal(r.allow, false, `${name} 非只读，孤儿会话应拒绝`)
    assert.match(r.reason, /孤儿会话/)
  }
  for (const name of ['read', 'glob', 'read_image', 'zongmi_status', 'zongmi_skill']) {
    const r = evaluateTool({ name, mainKnown: false })
    assert.equal(r.allow, true, `${name} 只读，孤儿会话应放行`)
  }
})

test('未开工（bootstrapped=false）：gated 拒绝并提示先 zongmi_brief，非 gated 放行', () => {
  for (const name of ORIGINAL_GATED) {
    const r = evaluateTool({ name, bootstrapped: false })
    assert.equal(r.allow, false, `${name} 受开工门禁约束`)
    assert.match(r.reason, /zongmi_brief/)
  }
  for (const name of ['read', 'copy_file', 'remove_file', 'schedule_create', 'plugin_manager', 'read_page', 'agent_teams_status', 'mcp__phone__tap', 'zongmi_brief', 'anysearch_search']) {
    const r = evaluateTool({ name, bootstrapped: false })
    assert.equal(r.allow, true, `${name} 不在原 GATED 中，未开工也应放行`)
  }
})

test('默认值与返回结构：auth 缺省/undefined 视为 true，categories 为副本', () => {
  assert.equal(evaluateTool({ name: 'bash' }).allow, true)
  assert.equal(evaluateTool({ name: 'bash', auth: {} }).allow, true)
  assert.equal(evaluateTool({ name: 'bash', auth: { exec: undefined, operate: undefined } }).allow, true)
  assert.equal(evaluateTool({ name: 'write', auth: { operate: undefined } }).allow, true)
  assert.equal(evaluateTool({ name: 'web_fetch', auth: { exec: undefined } }).allow, true)

  const ok = evaluateTool({ name: 'write' })
  assert.deepEqual(Object.keys(ok).sort(), ['allow', 'categories', 'known', 'policy', 'reason'])
  assert.equal(ok.allow, true)
  assert.equal(ok.reason, '')
  assert.equal(ok.known, true)
  assert.equal(ok.policy, getPolicy('write'))
  ok.categories.push('injected')
  assert.ok(!getPolicy('write').categories.includes('injected'), '返回的 categories 必须是副本')

  const denied = evaluateTool({ name: 'bash', auth: { exec: false } })
  // R2 整改：拒绝结果新增 code（供审计），其余结构不变
  assert.deepEqual(Object.keys(denied).sort(), ['allow', 'categories', 'code', 'known', 'policy', 'reason'])
  assert.equal(denied.code, 'exec-revoked')
  assert.ok(Array.isArray(denied.categories) && denied.categories.includes('exec'))
  assert.ok(denied.policy && denied.policy.name === 'bash')
})

test('registerPolicies 数组形式：自定义工具注册后可用，且不改默认表', () => {
  const count = registerPolicies([
    { name: 'custom_deploy', categories: ['prod', 'exec'], auth: ['exec', 'operate'], gated: true, note: '自定义部署工具' },
  ])
  assert.equal(count, 1)
  assert.ok(getPolicy('custom_deploy'))
  assert.equal(getPolicy('custom_deploy').note, '自定义部署工具')
  assert.equal(DEFAULT_TOOL_POLICIES.custom_deploy, undefined, '默认表不应被修改')

  assert.equal(evaluateTool({ name: 'custom_deploy' }).allow, true)
  assert.equal(evaluateTool({ name: 'custom_deploy', auth: { exec: false, operate: true } }).allow, false)
  assert.equal(evaluateTool({ name: 'custom_deploy', auth: { exec: true, operate: false } }).allow, false)
  assert.equal(evaluateTool({ name: 'custom_deploy', bootstrapped: false }).allow, false)
  assert.equal(evaluateTool({ name: 'custom_deploy', mainKnown: false }).allow, false)
})

test('registerPolicies 对象映射形式：db / delete 类自定义策略生效', () => {
  const count = registerPolicies({
    custom_db_query: { categories: ['db'], auth: ['exec'], gated: false, note: '数据库查询' },
    custom_fs_clean: { categories: ['delete'], auth: ['operate'], gated: false, note: '清理临时目录' },
  })
  assert.equal(count, 2)
  assert.equal(getPolicy('custom_db_query').name, 'custom_db_query')
  assert.equal(getPolicy('custom_fs_clean').name, 'custom_fs_clean')

  const dbDenied = evaluateTool({ name: 'custom_db_query', auth: { exec: false } })
  assert.equal(dbDenied.allow, false)
  assert.match(dbDenied.reason, /执行权/)

  const delDenied = evaluateTool({ name: 'custom_fs_clean', auth: { operate: false } })
  assert.equal(delDenied.allow, false)
  assert.match(delDenied.reason, /操作权/)
  assert.equal(evaluateTool({ name: 'custom_fs_clean', mainKnown: false }).allow, false)
  assert.equal(evaluateTool({ name: 'custom_fs_clean' }).allow, true)
})

test('registerPolicies 未知字段与非法值校验：整批拒绝且不污染注册表', () => {
  assert.throws(
    () => registerPolicies([{ name: 'bad_field', categories: ['read'], auth: [], gated: false, note: '', evil: 1 }]),
    /未知字段/
  )
  assert.throws(
    () => registerPolicies({ bad_cat: { categories: ['hack'], auth: [], gated: false, note: '' } }),
    /未知类别/
  )
  assert.throws(
    () => registerPolicies([{ name: 'bad_auth', categories: ['read'], auth: ['root'], gated: false, note: '' }]),
    /未知权限/
  )
  assert.throws(
    () => registerPolicies([{ categories: ['read'], auth: [], gated: false, note: '' }]),
    /name/
  )
  assert.throws(
    () => registerPolicies([{ name: 'bad_gated', categories: ['read'], auth: [], gated: 'yes', note: '' }]),
    /gated/
  )
  assert.throws(
    () => registerPolicies([{ name: 'bad_note', categories: ['read'], auth: [], gated: false, note: 1 }]),
    /note/
  )
  assert.throws(() => registerPolicies([{ name: 'bad_empty_cats', categories: [], auth: [], gated: false, note: '' }]), /categories/)
  assert.throws(() => registerPolicies('not-array-or-object'), /数组或对象/)
  assert.equal(getPolicy('bad_field'), null)
  assert.equal(getPolicy('bad_cat'), null)
  assert.equal(getPolicy('bad_auth'), null)
  assert.equal(getPolicy('bad_gated'), null)

  // 原子性：同批第一条合法、第二条非法时，第一条也不写入
  assert.throws(
    () => registerPolicies([
      { name: 'atomic_good', categories: ['read'], auth: [], gated: false, note: 'ok' },
      { name: 'atomic_bad', categories: ['nope'], auth: [], gated: false, note: 'bad' },
    ]),
    /未知类别/
  )
  assert.equal(getPolicy('atomic_good'), null)

  // 空输入安全
  assert.equal(registerPolicies(null), 0)
  assert.equal(registerPolicies(undefined), 0)
})

test('前缀工具：agent_teams_*（14 个）与 mcp__phone__*（17 个）已登记，前缀兜底生效', () => {
  assert.equal(AGENT_TEAMS_TOOLS.length, 14)
  assert.equal(PHONE_TOOLS.length, 17)
  for (const name of AGENT_TEAMS_TOOLS) {
    const p = getPolicy(name)
    assert.ok(p, `${name} 应已登记`)
    assert.ok(p.categories.includes('control'), `${name} 应为 control 类`)
    assert.deepEqual([...p.auth], ['exec'], `${name} 应需要执行权`)
    assert.equal(p.gated, false, `${name} 不应受开工门禁`)
    assert.equal(evaluateTool({ name, auth: { exec: false } }).allow, false)
  }
  const PHONE_READONLY = new Set(['mcp__phone__apps', 'mcp__phone__calendar_list', 'mcp__phone__diagnostics', 'mcp__phone__screen'])
  for (const name of PHONE_TOOLS) {
    const p = getPolicy(name)
    assert.ok(p, `${name} 应已登记`)
    if (PHONE_READONLY.has(name)) {
      assert.ok(p.categories.includes('read'), `${name} 应为只读设备工具`)
      assert.equal(p.auth.length, 0)
      assert.equal(evaluateTool({ name, auth: { exec: false } }).allow, true)
    } else {
      assert.ok(p.categories.includes('device'), `${name} 应为 device 类`)
      assert.deepEqual([...p.auth], ['exec'], `${name} 应需要执行权`)
      assert.equal(p.gated, false)
      assert.equal(evaluateTool({ name, auth: { exec: false } }).allow, false)
      assert.equal(evaluateTool({ name }).allow, true)
    }
  }
  // 前缀规则兜底：未逐一列出的同前缀工具
  const at = getPolicy('agent_teams_future_tool')
  assert.ok(at, 'agent_teams_* 前缀应命中')
  assert.ok(at.categories.includes('control'))
  assert.deepEqual([...at.auth], ['exec'])
  assert.equal(evaluateTool({ name: 'agent_teams_future_tool', auth: { exec: false } }).allow, false)

  const ph = getPolicy('mcp__phone__future_tool')
  assert.ok(ph, 'mcp__phone__* 前缀应命中')
  assert.ok(ph.categories.includes('device'))
  assert.deepEqual([...ph.auth], ['exec'])

  const z = getPolicy('zongmi_future_tool')
  assert.ok(z, 'zongmi_* 前缀应命中')
  assert.deepEqual([...z.auth], [])
  assert.equal(evaluateTool({ name: 'zongmi_future_tool', mainKnown: false }).allow, false, 'zongmi_* 控制类非只读')

  const an = getPolicy('anysearch_future_tool')
  assert.ok(an, 'anysearch_* 前缀应命中')
  assert.ok(an.categories.includes('network'))
  assert.deepEqual([...an.auth], ['exec'])

  // 非白名单前缀不放过
  assert.equal(getPolicy('mcp__other__tap'), null)
  assert.equal(evaluateTool({ name: 'mcp__other__tap' }).allow, false)
})

test('zongmi_* 与 anysearch_* 已知工具已登记', () => {
  assert.equal(ZONGMI_TOOLS.length, 22)
  for (const name of ZONGMI_TOOLS) {
    assert.ok(getPolicy(name), `${name} 应已登记`)
    assert.ok(['control', 'read'].includes(getPolicy(name).categories[0]), `${name} 应为 control/read 类`)
    assert.deepEqual([...getPolicy(name).auth], [], `${name} 不应需要 exec/operate`)
    assert.equal(getPolicy(name).gated, false, `${name} 不应受开工门禁`)
  }
  for (const name of ANYSEARCH_TOOLS) {
    assert.ok(getPolicy(name), `${name} 应已登记`)
  }
  assert.ok(getPolicy('anysearch_search').categories.includes('network'))
  assert.ok(getPolicy('anysearch_capabilities').categories.includes('read'))
})

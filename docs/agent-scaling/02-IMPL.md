# Agent 语义化动态扩缩容 · 实现报告

- 前置：a9e0469（00-ROOT-CAUSE.md、01-DESIGN.md、test/agent-scaling.test.mjs 先红 + red-before-fix.log）。
- 实现：
  - 新增 `lib/roles.mjs`：统一角色分类（ROLE_PATTERNS/EXT_ROLE/FALLBACK_ORDER/RISK_RE/classifyTask/roleForTask/assignRoles/textOfTask），从 dispatch.mjs 原样迁出；dispatch / agents / scaling 共用同一 classifier。
  - 新增 `lib/scaling.mjs`：`MAX_AGENT_SCALE=7`、`parseUserScalingPreference`（不要 Agent / 禁止并行 / 最多 N / 至少 N / 减少 / 点名团队，支持中文数字）、`evaluateAgentScaling`（复杂度、领域、并行收益、依赖、文件冲突、风险、用户偏好；返回 use/mode/recommendedCount/includesLead/tier/reason/reasons/whyNotMore/costBenefit/dimensions）。
  - `lib/dispatch.mjs`：assessTask 改走 evaluateAgentScaling 并返回 `scaling`；rolePlan 来自 roles.assignRoles；formatAssessment 增语义化行；re-export 保持旧 import。
  - `lib/agents.mjs`：decideAgentCount / shouldDispatch 走 evaluateAgentScaling；roleKeyOf 改 roleForTask；buildAgentPlan 成员数=推荐人数（含 lead），不足补角色时把多任务角色的任务改派给补位角色（不造空成员），同文件冲突任务串行依赖；formatAgentPlan 透明化（推荐/实际/含 lead/复杂度/可并行/领域/理由/未增加理由/收益成本）；formatAgentList 纪律文案更新。
  - `lib/prompts.mjs`：ROLE_PROMPT 的 AgentTeams 旧人数表 → 语义化口径。
  - `index.js`：zongmi_agents plan 的 decision 带 scaling。
  - `docs/WORKFLOW.md`：人数口径同步为语义化。
  - `docs/agent-scaling/01-DESIGN.md`：补充「角色保留在成员里时 assignee 与评估角色一致、被截断角色落保留成员」「推荐人数 ≤ 任务数+1」两条口子。
- 修掉的问题：
  1. `domains` 默认 `null` 被 `Number(null) === 0` 误当数字分支，导致自动领域识别失效（多领域只剩 2 人）→ 加 `domains != null` 判断。
  2. 补位改派被原角色优先逻辑覆盖，executor 成空成员 → `assignees[i]` 优先于 `rawKey`。
  3. 任务数不足以支撑成员时推荐人数超编 → 显式 tasks 列表下 `count = min(count, 任务数+1)`；仅传 taskCount 的旧接口保持兼容值。
- 测试：`test/agent-scaling.test.mjs` 13 项全过；相关 5 文件 42/42；全量 `node --test test/*.test.mjs`：353 tests / 350 pass / 3 skipped / 0 fail；verify-all PASS；static 14/14；lint 128 files 0 fail；cold-start PASS（23 工具/2 命令/1 guard/mode=standard）；eval-run 3/3；bench 144/144。
- 兼容：旧默认值保留（decideAgentCount taskCount 3→2、4→2、5→3、9→4、24→7，complex 1→3；assessTask 旧行为与格式保留）；`approval:"required"` 与 JSON 输出保留；未改工具名/参数/权限。
- 回滚：`git revert <本提交>`。

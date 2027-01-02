# Agent 语义化动态扩缩容 · 根因报告（先检查代码，未改实现）

日期：2027-01-02；仓库 HEAD：3e9c9f6（WBS 实现后）。

## 真实调用链（zongmi_agents action=plan）

1. `index.js` → `zongmi_agents` 工具注册（约 2886 行起）。
2. 取任务：`Array.isArray(args?.tasks) && args.tasks.length ? args.tasks : openTasks(s).map(...)` —— 未传 tasks 时只用 `openTasks(s)`（只含未完成任务，非全部）；`goal` 来自 args 或 s.decision/s.lastUserText。
3. `index.js:2933` → `assessTask({ goal, tasks: list, complex: args?.complex === true })`。
4. `lib/dispatch.mjs:72-110 assessTask`：
   - 计算 `factors`（任务数 / 专业领域 / 文件范围 / 并行与依赖 / 详细程度）→ `score`（85-92）。
   - `mode`：asked || complex===true || taskCount>=3 → agent-team；taskCount<=1 → direct；否则 score>=3 ? skill : direct。
   - `count = use ? decideAgentCount({ taskCount, complex: complex === true, userAsked: asked }) : 0`（101 行）。
   - `score` 只出现在返回对象（109 行），**不参与 count**。
5. `lib/agents.mjs:95-101 decideAgentCount`：
   ```js
   if (n < 3 && !complex && !userAsked) return 0
   let count = n >= 3 ? 1 + Math.ceil(n / 4) : 2
   if (complex) count = Math.max(count, 3)
   return Math.min(MAX_AGENTS, Math.max(2, count))
   ```
   → 3-4 件固定 2 人；5-8 件 3 人；9-12 件 4 人……人数只依赖 taskCount（+ complex 下限 3）。
6. `index.js` → `buildAgentPlan({ goal, tasks: list, name, description, count: decision.count })`。
7. `lib/agents.mjs:153-231 buildAgentPlan`：
   - 角色识别用 `roleKeyOf`（120-128，按关键词顺序命中）；
   - `used = new Set(['lead'])` + 每个任务 roleKey；
   - `countNum > 0` 时 `memberKeys = used.slice(0, countNum)`；不足 count 时按 `AGENT_ROLES` 顺序补齐（178-181）；
   - `assignee`：rawKey 不在 keep 时回退 fallbackRole（184-187）。
8. `index.js` → `formatAgentPlan` + `formatAssessment`。

## 根因（逐条）

| # | 根因 | 证据 |
|---|---|---|
| R1 | 人数公式只按 taskCount：`1+ceil(n/4)`，3-4 件 = 2 人、4 件 = 2 人 | `agents.mjs:98` |
| R2 | `assessTask` 的 `score`/`factors` 完全不进人数（只进展示/门槛） | `dispatch.mjs:85-101` |
| R3 | `complex` 只来自模型手动传 `args.complex===true`（或 TEAM_ASK_RE 仅在 shouldDispatch 里算 asked）；goal/tasks 的复杂语义不触发 | `index.js:2933`、`agents.mjs:104-118` |
| R4 | 用户约束（少派、禁止并行、限定人数、不用 Agent）无解析，只有 `userAsked` 粗粒度判断 | `agents.mjs:104-118`、`dispatch.mjs:75` |
| R5 | 两套角色识别：`dispatch.classifyTask`（加权重叠打分）与 `agents.roleKeyOf`（顺序关键词）；可能评估多领域、计划只生成少量角色 | `dispatch.mjs:32-53` vs `agents.mjs:120-128` |
| R6 | 成员分配用 `used` 截断 + 按 AGENT_ROLES 补齐：补齐的角色可能没有任何任务（空成员）；丢弃任务的原角色回退到 fallbackRole | `agents.mjs:167-187` |
| R7 | 推荐人数与实际成员数不一定一致（成员数来自 used/补齐；`count=0` 时仍生成 used 全员；成员数可能大于评估 count） | `agents.mjs:173-182` |
| R8 | 派遣单无透明度：无推荐人数/实际人数/含 lead 口径/复杂度/可并行数/领域数/未增加理由/成本收益 | `agents.mjs:233-262` |
| R9 | 纪律文案与 ROLE_PROMPT 写死旧人数规则（3-4 件 2 人、5-12 件 3-4 人、≥13 件 5-7 人），并把 single-turn 12 步与团队人数混在提示中 | `agents.mjs:260`、`lib/prompts.mjs`（ROLE_PROMPT） |
| R10 | 未传 tasks 时取 `openTasks(s)`（仅未完成）——已完成的未完成上下文不参与人数评估；需按需求确认是否包含全部相关任务 | `index.js zongmi_agents` 分支 |

## 旧契约（必须保持）

- `decideAgentCount({taskCount})` 默认值保持：0/2→0、3/4→2、5/8→3、9/12→4、13→5、20→6、24/50→7；complex→3、userAsked→2。
- `shouldDispatch` 旧门槛：<3 且非 complex/未点名 → 不派；≥3 → 派；点名 → 派。
- `assessTask` 旧测试：3 件→agent-team 2 人；2 件 rich→skill；`complex:true` / 点名 → agent-team。
- `buildAgentPlan` 无 count 时旧行为（全部 used 角色，如旧测试 4 人）；count>0 时裁剪保留成员；`approval:'required'` 不变。
- 透明化只能增加信息，不能删除旧输出中的 `建议派`、`含 lead`、````json````、`approval`、`下一轮批准` 等子串。

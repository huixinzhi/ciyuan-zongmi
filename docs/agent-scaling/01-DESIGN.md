# Agent 语义化动态扩缩容 · 设计（evaluateAgentScaling）

## 1. 统一入口（lib/scaling.mjs，新增）

```js
evaluateAgentScaling({
  goal = '', tasks = [],
  complexity = null,      // 可显式传 'low'|'medium'|'high' 或 0..N 或 null（自动推断）
  domains = null,         // 可显式传字符串数组或数量；null 自动
  parallelism = null,     // 可显式传 bool / { independent, ratio } / null
  dependencies = null,    // 可显式传 bool / { count, free, strong } / null
  fileConflicts = null,   // 可显式传字符串数组 / null
  risk = null,            // 可显式传 bool / null
  userPreference = null,  // 可显式传字符串或 { text, noAgents, noParallel, maxCount, minCount, reduce, asked }
  complex = false, userAsked = false, maxAgents = 7,
} = {})
```

返回：
```js
{
  use, mode, recommendedCount, includesLead: true, maxAgents: 7, tier,
  dimensions: {
    taskCount, complexity: { score, level, signals },
    domains: { count, list }, parallelism: { independent, ratio, signals },
    dependencies: { count, free, strong }, fileConflicts: { count, list },
    risk, userPreference: { noAgents, noParallel, maxCount, minCount, reduce, asked, text }
  },
  reasons: [...], whyNotMore: '...', costBenefit: { benefit, cost }, preview
}
```

口径：**所有人数含 lead**；上限 MAX_AGENTS=7（用户显式上限也不得超过 7）；用户上限优先于自动推荐。

## 2. 语义识别（关键词只作辅助，不直接定人数）

- 复杂度信号：复杂系统/复杂/多模块/深度分析/全面审计/架构设计/系统重构/大规模/跨领域/综合研究/端到端/全链路/系统性/重构/审计 → 提升 complexity；另外 detail/input/output/acceptance 总长度（≥300/≥800）与 files 数辅助。
- 并行收益信号：独立分析/分头研究/并行调查/交叉验证/多路线/分别检查/同时处理/分模块实施/独立复核/并行/同时 → 提升 parallelism；结构化：无 dependsOn 且无文件冲突的任务数（independent）。
- 专业领域：任务角色分类（统一使用 `lib/roles.mjs` 的 classifyTask：加权打分 + 扩展名）去重，去掉 executor 与 lead；语义词：架构师/研究员/开发者/测试员/安全审计员/代码审查员/文档工程师/数据分析师/集成负责人 → 映射到角色。
- 依赖：有 dependsOn 的任务数 / free 数 / 是否强依赖（free/总 < 0.5 或链式）。强依赖 → 减少推荐。
- 文件冲突：同 files 被多个任务引用 → 冲突列表；有冲突不增加并行写入成员，并在计划里串行化（后任务依赖前任务）。
- 风险：发布/上线/生产/支付/付款/删除/迁移/退款/对外/公开/不可逆 → risk；风险不自动加人，只提示需交叉验证（用户上限优先、不得放宽权限）。
- 用户偏好解析（parseUserScalingPreference(text)）：
  - 禁止用 Agent：不要/不用/别派/不需要 agent|子代理|团队|多代理，自己来/自己做/单人 → noAgents → use=false, count=0。
  - 禁止并行：不要并行/禁止并行/不并行/串行/顺序执行/一个一个 → noParallel → use=false（并行收益为 0），除非用户另外明确要求团队。
  - 上限：最多/至多/不超过/限/上限/只派/只用/只要 N 个|人|名|位；N 人以内；支持中文数字（一~七）、N>7 时截到 7。
  - 下限：至少/最少 N。
  - 减少：少派/精简/减少成员/两人就够/一个人就够 → reduce（推荐偏小）。
  - 明确要团队：AgentTeams/多代理/团队/分工/派遣/子代理（沿用 TEAM_ASK_RE）。

## 3. 人数算法（可解释，不固定映射）

1. 基础人数 `base`（沿用旧公式以兼容）：taskCount<3 → 0（除非 complex/asked）；≥3 → min(7, 1+ceil(n/4))。
2. 复杂度 level：low → +0；medium → +1；high → +2（仅当 use）。
3. 领域数：domains.count ≥3 → +1；≥5 → +2（与维度加成合计上限 +2）。
4. 并行收益：independent ≥3 且有并行信号 → +1（高并行收益；与上一步合计上限 +3）。
5. 依赖与冲突：strong deps → −1；fileConflicts>0 → 不再 +（并行写入不增员，计划串行）。
6. 用户约束：maxCount → min(count, maxCount)；minCount → max(count, minCount)（仅当 use 且不违反 noAgents/noParallel）；maxCount=1 → use=false（单人=不派）；无约束时 count 上限 7。
7. `use=false` 时 recommendedCount=0（简单任务不滥用；旧门槛保持：<3 且无 complex/asked → use=false）。
8. 成员可支撑上限：显式传入 tasks 列表时，推荐人数 ≤ 任务数 + 1（lead 不占任务、非 lead 每个至少 1 个任务，不造空成员）；仅传 taskCount 的旧接口保持旧兼容值。
9. tier 标签：0=direct/simple；2=light；3=medium；4-5=multi-domain；6-7=large（仅供参考展示）。

透明化 `formatAgentPlan` 追加（保留旧子串）：
- `推荐人数 N（含 lead；上限 7）`；`实际人数 M（含 lead）`；
- `复杂度：level（分数/信号）`；`可并行任务 k/n`；`专业领域 d 个（列表）`；
- `选择当前人数的理由：…`；`未增加更多成员的理由：…`；`预计并行收益/成本：…`。

## 4. 统一角色分类（lib/roles.mjs，新增；dispatch 与 agents 共用）

- 把 dispatch.mjs 的 ROLE_PATTERNS / EXT_ROLE / FALLBACK_ORDER / classifyTask / roleForTask / assignRoles 原样迁到 `lib/roles.mjs`；
- `dispatch.mjs` re-export（classifyTask/roleForTask/assignRoles 等），保证旧 import 不变；
- `agents.mjs` 的 `roleKeyOf` 删除，改用 `roleForTask`（同一 classifier）；
- `evaluateAgentScaling` 的 domains 与 `buildAgentPlan` 的 assignee 使用同一结果；旧测试“调研/复核/设计”的角色结果保持（classifyTask 对旧样例给同样角色：调研竞品写法→researcher、复核验收稿件→reviewer、设计架构边界→architect、写索引文件→executor）。

## 5. 成员生成（无空成员、人数一致）

- `count>0` 时：成员恰好 = count（含 lead）。先取「有任务且角色已识别」的角色；不足 count 时按任务体量把最繁重角色的部分任务分给补位角色（该角色因此有实际工作），**不允许无任务空成员**。
- `count=0`（旧默认/未传）→ 保持旧行为：used 角色全员（旧测试 buildAgentPlan 默认 4 人）。
- assignee 必须 ∈ 成员；lead 负责统筹/集成/最终验收，可作为 fallback 接部分任务，但**非 lead 成员必须有至少一个任务**（count>0 时）。
- 文件冲突：同文件任务串行化（后任务 dependencies 追加对前任务的依赖），并保留 `plan.conflicts` 提示。

## 6. index.js 接线

- `zongmi_agents` plan：`assessTask` 扩展返回 `scaling`（evaluateAgentScaling 结果）；`decision = { use, count: scaling.recommendedCount, reason, ... }`；`buildAgentPlan({..., count: decision.count, scaling})`。
- 未传 tasks 时用 `openTasks(s)`；明确「只取未完成」是否足够（用户点名问题，确认后按语义补全 open+依赖）。
- `formatAgentPlan` + `formatAssessment` 输出透明化；提示词（ROLE_PROMPT）与纪律文案改为语义化口径（不再写死 3-4 件 2 人）。

## 7. 安全与兼容

- 保留 `approval:'required'`（先审后跑）；不放宽任何权限/安全门；不改工具名/参数结构/验收/证据链。
- 保留旧导出 `decideAgentCount`/`shouldDispatch`/`buildAgentPlan`/`formatAgentPlan`/`assessTask`/`classifyTask` 的签名与默认行为（旧测试断言逐条保留）。
- 新增仅：`evaluateAgentScaling`、`parseUserScalingPreference`（lib/scaling.mjs）、`lib/roles.mjs`（内部复用），`assessTask` 返回值新增 `scaling` 字段。

## 8. 先红测试清单（test/agent-scaling.test.mjs）

1. 同任务数、不同复杂度 → 不同人数。
2. 同任务数、不同专业领域 → 不同人数。
3. 高并行收益 → 增加人数。
4. 强依赖 → 减少人数。
5. 共享文件冲突 → 计划串行、不增加并行写入。
6. 简单任务不滥用（use=false, count=0）。
7. 用户人数上限优先（最多 N）；禁止用 Agent / 禁止并行 → 不派。
8. 上限始终生效（≤7，即使给 9）。
9. 推荐人数 = 实际成员数（count>0 时）。
10. 评估角色 = 计划角色（统一 classifyTask）：角色保留在成员里时 assignee 与评估角色一致；被人数截断的角色落到保留成员（assignee 必在成员内）；非 lead 成员都有任务（无空成员）。
11. approval="required" 不变、旧输出关键子串保留。
12. 旧行为回归：decideAgentCount 旧默认、assessTask 旧测试、buildAgentPlan 旧默认 4 人、zongmi_agents 旧集成测试。
13. 透明化字段存在：推荐/实际/含 lead/复杂度/可并行/领域/理由/未增加理由/收益成本。

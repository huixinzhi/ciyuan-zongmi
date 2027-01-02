# 总秘全面优化：审计与实施方案

依据 `https://github.com/backnotprop/pstack`（architect / arena / principle-* / poteto-mode）与用户《总秘插件全面优化最终方案》。
审计基线：提交 `8564c5d` 的可读源码（8.1.0-ciyuan.19）。当前 main（`5e5e964`）的 `index.js`、`lib/`、`scripts/` 已被 terser 去空白压成单行，逻辑相同，无法直接审计与维护。

## 一、审计结论

总秘的能力大多存在，但有四类断层：

1. **调度停在“清单”，没有进入执行。** `lib/agents.mjs` 只生成 `agent_teams_create` 派遣单文本（`formatAgentPlan` 甚至让模型“照抄下面的参数调用”）；审批后谁跟踪成员、谁把成员结果回写总秘任务、失败后谁重派，都没有实现。
2. **没有树形步骤状态。** 任务只有扁平的 `todo/doing/review/done/blocked`。`lib/turn-steps.mjs` 只管“每轮 12 步 + 5 个小步”的步数上限，不管“2.1 调用工具、2.2 分配代理”这类层级步骤，也没有步骤执行状态、重复执行保护与状态恢复。
3. **三平台没有独立适配层。** `adapters/` 只有提示词落点 README，不是代码。DSH-Go、Maple Code、DSH 桌面/CLI 共用同一份 `index.js`（3939 行），用 `isMapleHost()` 和 `MAPLE_ABSENT_SERVICES` 现场探测分支；工具名（`terminal/bash`、`write_file/write`）、事件、存储、界面件差异全部内联在业务代码里。哪个平台可用哪些能力，没有统一契约。
4. **验收与修复靠模型自觉。** `zongmi_review` 返回任务单让模型自己调 `subagent` 再 `record`；`zongmi_task` 的证据门禁存在，但失败后自动生成修复任务、自动重试、重派、状态回写没有闭环。角色分配只看任务标题/描述关键词（`roleKeyOf`）。

## 二、现状实测

| 项 | 数值 / 证据 |
|---|---|
| 可读源码规模 | `index.js` 3939 行；`lib/*.mjs` 27 个模块（最大 `playbook.mjs` 544 行、`evidence.mjs` 482 行）；`scripts/` 11 个校验脚本；合计 9169 行 |
| 当前 main | `index.js` 头注释后为单行压缩源码；版本 8.1.0-ciyuan.21 |
| 工具注册 | `registerTool()` 调用 22 处 + `download_file` 独立注册，共 23 个工具 |
| 钩子 | `tools/result`、`agent/pre-step`、`before-send`、`session/event`、`agent/created`、`tools.guard` |
| 代理 | `lib/agents.mjs`：6 种角色 + lead；`shouldDispatch` 只看任务数/关键词；`buildAgentPlan` 输出 JSON 文本 |
| 任务图 | `lib/task-graph.mjs`：`validateDag`、`taskWaves`、`readyTasks`、`retryTask`、`checkpoint/restore` 已有，但未与代理执行衔接 |
| 测试 | `node --test test/*.test.mjs` 241 项 / 238 通过 / 3 跳过；`bench` 154/154；`verify-static` 14/14；`verify-pstack` 20/20；`verify-skills` 13/13 |
| 真机 | DSH-Go、Maple Code、DSH 桌面/CLI 端到端均未实测，验证靠 `scripts/mock-host.mjs` 与单测 |
| 性能 | 无耗时、内存、每轮注入 token 数基线；pre-step 每轮拼接长提醒 |

## 三、问题清单（按优先级）

**P0**

1. 平台适配无独立层，Maple/DSH-Go/桌面差异内联在业务逻辑里，无法分别测试与演进。
2. AgentTeams 调度只出派遣单文本，未接入执行、跟踪、验收、重派。
3. 无树形步骤（`1 → 1.1 → 1.2`）与步骤状态，失败/重试/恢复不可见；任务可能提前结束。
4. 执行闭环缺代码级强制：理解 → 方案 → 能力选择 → 分配 → 执行 → 检查 → 修复 → 验收 → 交付，目前只靠提示词约束。

**P1**

5. 角色分配只看关键词，不看任务内容、依赖、复杂度与代理实际能力。
6. 复核、验收、失败修复依赖模型手动串联，无超时、无重试上限、无自动重派。
7. 无性能基线；每轮注入提醒与状态读写可能有无效开销。
8. 当前仓库源码压缩成单行，维护与审计成本高（本轮审计被迫另建可读 worktree）。

**P2**

9. 本地 pstack 技能副本与上游仓库可能有版本差，未核对同步状态。
10. 三平台真实宿主端到端测试缺失（只有 mock 宿主）。

## 四、实施方案

### 阶段 0：可读基线与适配层

- 以 `8564c5d` 可读源码为开发基线（恢复 `index.js`、`lib/`、`scripts/`），版本升到 `8.2.0-ciyuan.1`。发布包可选择 terser 去空白，但仓库保留可读源码。
- 新建 `lib/platform/`，定义统一宿主契约：
  - `detect(ctx)` → `kind: 'dsh-go' | 'maple-code' | 'dsh-desktop'`
  - 能力表：`tools` 注册方式、`systemPrompt`、事件名、存储（dshGo storage / 本地文件）、界面件（panel/strip）、代理入口（AgentTeams / subagent / subagent_type）、工具名别名。
  - 业务模块只依赖契约，不写 `isMapleHost()` 分支。
- 为三种宿主分别写适配测试（mock 宿主），证明注册、钩子、存储、UI 各自工作。

### 阶段 1：树形步骤、自动调度与执行闭环

- 新增 `lib/steps.mjs`：步骤模型 `{ id: "2.1", parent, title, state: todo|doing|done|failed|verifying, evidence, attempt }`；支持动态加子步骤、层级校验、重复执行保护、持久化与恢复、状态回写。
- 新增 `lib/dispatch.mjs`：按任务内容、文件范围、依赖数、风险、可并行性综合评估复杂度，输出 `direct | skill | agent-team`；读取当前宿主实际可用代理工具，不可用时不生成“照抄调用”的单子。
- 把调度与执行接起来：批准后的计划写入总秘任务图；成员进展、结果、失败回写步骤状态；失败自动重试/重派（有上限），通过验收才标 done。
- 任务状态机加门禁：`doing → done` 必须有证据；`review → doing` 自动生成修复子任务；`blocked` 记录原因与恢复条件。

### 阶段 2：三平台深度适配

- DSH-Go（重点）：用 dshGo 服务的 storage/panel/strip、事件与钩子名；不注入宿主缺失的 jobs/compaction/agents；验证面板、胶囊、状态存储。
- Maple Code：工具名映射（`write_file`/`edit_file`/`terminal`/`fetch_url`/`browser_use`/`generate_image`），`plugin-entry.json` 注册路径，无 dshGo 服务时的保护与降级。
- DSH 桌面/CLI：DSH 0.3 接口（`ctx.tools.register`、`agent/pre-step`、`before-send`），无界面件时的降级，本地文件存储。
- 输出各平台能力矩阵文档；在可用的真实宿主上执行端到端任务（用户只表达目标）。

### 阶段 3：精简与性能

- 先测基线：启动耗时、pre-step 每轮耗时、每轮注入 token 数、状态读写次数与耗时、注册工具数。
- 去重与删冗余：重复的规则文本、无调用路径的模块/分支、无效工具调用。
- 用基准数据验证改进，不写无依据的提升倍数。

### 阶段 4：验证与发布

- 新增测试：适配器契约、复杂度评估、树形步骤状态机、失败重试/重派、验收门禁、三平台 mock 端到端；更新 bench。
- `node --test test/*.test.mjs`、`bench/run.mjs`、`verify-static/pstack/skills` 全过。
- 三平台真实任务验证，记录证据；无法实测的明确标注未证实。
- 提交、打 tag、发 Release、更新本机插件；README/DESIGN/TESTING 同步。

## 五、验收标准

1. 用户只给目标时，总秘能自行完成：理解 → 方案 → 选技能/工具/代理 → 执行 → 检查 → 修复 → 验收 → 交付。
2. 简单任务不派代理；复杂任务自动拆解、分配、按依赖调度，成员结果能回写并验收。
3. 步骤编号与状态可见、可恢复；失败能自动重试/重派并最终收敛。
4. 三平台适配层独立，各自测试通过；可实机的平台做端到端验证。
5. 性能有基线、有对比；没有无依据的调用与重复提示。
6. 测试、bench、verify 全过；文档与代码一致。

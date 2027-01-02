# 12 一级编号体系重构 · 记录

## 1. 13+ 来源（已核实）

- 旧版 `lib/steps.mjs` 的 `nextIdFor`：没有 parent 时取已有的顶层最大号 +1，于是出现 13、14、15……（3e9c9f6 已改成 1..12 空位分配、第 13 个报错）。
- `index.js` 的 `zongmi_agents` 计划登记有两处 `addStep(s.steps, { title: subject })` 不带 parent：旧版会把计划子任务追加成 13+ 一级（新版会报「一级步骤已满」）。本次改为按任务标题归位到 1..12 的子步骤。
- 旧数据里的 13+ 顶级步骤：`normalizeSteps` 原样保留，渲染时仍当作一级。本次新增 `migrateLegacySteps`，在状态加载时一次性迁到 1..12 下：按标题关键词归位（匹配不到归 5 执行实施）；原 13.x 变为 `<top>.k.1`，保留 `legacyId` 便于追溯；状态、证据、备注、验收全部保留；`dependsOn` 与 `tasks.stepId` 通过 `idMap` 重映射；再次执行 `changed=false`（幂等）。
- 面板：原 `panelStages` 只有 6 个阶段，没有 12 一级与子步骤。本次新增 `wbsCardBlocks`：一级进度 x/12 + 12 个 `collapsible`（默认折叠，展开看子步骤；不拆分的标「工作包」）。
- 说明（R1 复核更正）：实测 /root/.dsh/dsh-go/plugins/dsh-zongmi/lib/steps.mjs 与 /root/.dsh/profiles/web/node_modules/ciyuan-zongmi/lib/steps.mjs 均含 WBS_TOP_COUNT（各 9 处），版本 8.3.0；未重启生效，交互冒烟未做。

## 2. 改动文件

- `lib/steps.mjs`：`cloneStep` 保留 `legacyId`；新增 `wbsParentFor`、`migrateLegacySteps`、`wbsPanelItems`。
- `index.js`：导入新增函数；`normalizeState` 先迁移步骤并重映射任务 `stepId`；`zongmi_agents` 两处登记加 `parent` + `allowMissingParent`；面板新增 `wbsCardBlocks`（`renderPanel` 调用）。
- `test/wbs-numbering.test.mjs`：新增 6 项（旧 13+ 迁移不丢数据、状态/证据/stepId 重映射、任意多子步骤一级恒 12、面板 12 项含子步骤、agent 登记不产生 13+、面板折叠静态断言）。
- `test/platform-integration.test.mjs`：计划登记断言由 `[1]`/`[3]` 顶级改为 `[2.1] 调研`、`[7.1] 复核`，并断言 12 个一级标题仍在。

## 3. 验证

- 相关 4 文件 35/35；全量 `node --test test/*.test.mjs`：359 tests / 356 pass / 3 skipped / 0 fail。
- static 14/14；lint 129 文件 0 fail；cold-start PASS（23 工具 / 2 命令 / 1 guard / mode=standard）。

## 4. 回滚

`git revert <本提交>`。

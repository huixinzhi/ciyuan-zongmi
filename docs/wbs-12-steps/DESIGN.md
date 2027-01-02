# WBS 12 一级步骤 · 设计（feat/wbs-12-steps 分支）

用户确认：12 步名称由我方拟定（见下）；层级最多三级；总节点上限 80（沿用 MAX_STEPS）；分支全绿后直接合并 main。

## 1. 固定的 12 个一级步骤（WBS_STEPS）

| # | 名称 | # | 名称 |
|---|---|---|---|
| 1 | 理解需求 | 7 | 独立复核 |
| 2 | 调研现状 | 8 | 修复整改 |
| 3 | 方案设计 | 9 | 集成验证 |
| 4 | 任务拆解 | 10 | 文档交付 |
| 5 | 执行实施 | 11 | 用户验收 |
| 6 | 自测验证 | 12 | 复盘归档 |

- 一级编号固定为 `"1"`…`"12"`，数量固定 12（`WBS_TOP_COUNT=12`）。
- `addStep` 顶层：只分配 1..12 中尚不存在的空位；已有 12 个一级后再 add 顶层 → 抛错（拒绝第 13 个）。
- 已存在的步骤 title 一律保留（兼容旧数据与旧自定义名）；缺失的一级由 `ensureWbsSteps(steps)` 以默认名补齐（todo），只用于展示/进度，不强制写盘。
- 与单轮 `TURN_STEP_CAP=12`／`SUBSTEP_CAP=5` 完全无关（`lib/turn-steps.mjs` 不动）。

## 2. 层级、编号与上限

- 二级 `1.1`；三级 `1.1.1`；**最多三级**（`id.split('.').length <= 3`）。对三级步骤再 add 子步骤 → 抛错。
- 总节点（含一级）沿用 `MAX_STEPS=80`；`validateSteps` 增加：层级>3、一级编号不在 1..12、总节点超限、父子前缀不一致等错误。
- `normalizeSteps` 保持「宽进」语义（旧数据可读、不被删字段）。

## 3. 新增步骤字段（clone/normalize/checkpoint/restore 均保留）

| 字段 | 限制 | 说明 |
|---|---|---|
| description | clip 1000 | 具体工作内容 |
| deliverable | clip 300 | 预期交付物 |
| acceptance | clip 400 | 验收标准 |
| dependsOn | 字符串数组，最多 8 项，每项 clip 20 | 前置依赖（编号） |
| decomposition | `''` / `'split'` / `'work-package'` | 是否拆分；`work-package`=不拆分，作为工作包 |
| verified | boolean | 验收通过标记：`verifyStep(pass=true)` 置 true；`doneStep` 置 false；旧数据无该字段时按「已验收」兼容 |

## 4. 双层进度（新增独立函数，保留旧 `stepProgress`）

- `wbsProgress(steps)` → `{ total: 12, done, doing, todo, failed, verify, percent }`：分母固定 12，只统计 id 为一级（1..12）的节点；`done` 只计 `status==='done' && verified !== false`（验收通过）；缺失的一级按 todo 计（内部 `ensureWbsSteps`）。
- `subtreeProgress(steps, rootId)` → `{ id, total, done, doing, todo, failed, verify, percent }`：只统计 `rootId` 的直接/间接后代（**不含 root 本身**）；无后代时 total 0、percent 0。
- `stepProgress(steps)` **原样保留**（全节点统计，旧调用方/旧测试不受影响）；项目主进度改用 `wbsProgress`。
- `renderSteps` 输出：首行 `一级进度：x/12 完成（n%）`；12 个一级行（缺省补默认名），无子显示 `｜不拆分，作为工作包`，有子显示 `｜拆分（子进度 a/b）`；末行保留 `步骤明细进度：x/y 完成（n%）`（含旧子串 `进度：x/y 完成`，兼容旧断言）。pre-step 注入保留旧 `步骤进度：x/y 完成` 并新增 `一级进度：x/12 完成`。

## 5. 工作包验收规则

- 无子任务的一级节点：`start → submit → verify(pass=true, evidence=…)` 直接验收；也可 `done`（但 `doneStep` 不计入一级「已验收完成」，需 verify 才计）。
- 有子任务（直接子）的父节点：任一直接子未 done → `doneStep`/`requestVerify` 抛 `子步骤未完成`；三级到一级逐层完成、逐层验收，不得跳级。
- `verifyStep(pass=true)` 必须有 evidence（已有规则）；失败 `pass=false` → failed，可 `retryStep`。
- 完成规则对工作包与分解型一致（同一套 done/submit/verify 函数）。

## 6. 兼容与迁移

- 旧数据（无新字段、仅 1/1.1、顶部编号旧数据）→ `normalizeSteps` 保留；新字段取默认（`''`/`[]`）；`ensureWbsSteps` 补齐缺失一级默认名（保留已有 title/status）。
- `zongmi_steps` 现有 action（list/add/start/done/submit/verify/fail/retry/remove）与参数保持；新增可选参数：description、deliverable、acceptance、dependsOn、decomposition（add/update 用）与 **新 action `update`**（按 id 更新这些字段与 title/note，不改状态）。
- `zongmi_steps` 工具内：`list`/`add`/… 展示使用 `renderSteps` 新版；`list` 不落盘补齐的 12 个默认一级（`ensureWbsSteps` 仅用于展示与进度）。

## 7. 验收测试清单（test/wbs-steps.test.mjs，先红）

1. 12 个一级名字/编号/顺序 = WBS_STEPS。
2. 第 13 个一级拒绝（add 抛错 + validate 报 1..12 外编号）。
3. 二级/三级自动编号（1.1、1.2、1.1.1），四级被拒。
4. 不拆分工作包：无子一级可直接 start→verify（需证据），render 显示「不拆分，作为工作包」。
5. 一级进度分母 12，只算一级（子任务 done 不加）；`stepProgress` 旧全节点函数保留。
6. 子树进度只统计父下后代。
7. 父步骤有未完成子任务拒绝 done/submit（逐层，不得跳级）。
8. 验收缺证据拒绝（verify pass 无 evidence 抛错）。
9. 新字段经 normalize/checkpoint/restore 不丢。
10. 旧数据兼容（无新字段、1/1.1）读取 + ensureWbsSteps。
11. zongmi_steps 工具集成（add 新参数、update、list 显示 12 一级进度/工作包标记、落盘）。
12. 单轮 12 步回归：TURN_STEP_CAP=12 / SUBSTEP_CAP=5 仍在 index.js，且与 WBS 12 无关。

## 8. 回滚

分支未合并前：`git checkout main`；合并后：`git revert <merge commit>`（或 reset 到合并前 main 17fbac6）。

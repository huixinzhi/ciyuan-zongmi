# R1 复核整改记录（conditional → 已处理项）

- 复核：R1 / 任务单 B2 / 复核者 team-reviewer-r9 / 模型 deepseek-flash（与执行者同模型，不构成异模型独立复核）；结论 **conditional**，列 8 项待补。
- 整改提交：e03a151（全量 365 tests / 362 pass / 3 skipped / 0 fail；static 14/14；lint 131 文件 0 fail；cold-start PASS）。
- 当前 HEAD 证据（node scripts/collect-evidence.mjs 生成，gitSha=e03a151）：
  - 20270102123727-baph31.json
  - 20270102123737-shot56.json
  - 20270102123747-3513zi.json
  - 20270102123747-rdv2nw.json

## 已修

1. lib/steps.mjs：requestVerify 允许 done 且 verified===false 的步骤补送验（已验收的 done 拒绝重复送验）；completeStepFromTask 对 done 未验收步骤改走补验。测试新增 4 条：done 后补送验、任务联动补验、MAX_STEPS=80 边界（80 可/81 拒）、verified 经 checkpoint/restore 不丢。
2. 10-REPORT.md：交付提交与测试数更新为 e03a151 / 365 / 362 / 3 / 0，index.js 3,864 行，部署描述标注 M4-2 之后未部署。
3. 本轮 collect-evidence 四份证据覆盖 HEAD（全量/静态/lint/冷启动）。

## 复核后已补（2027-01-02）

- 门 3 存证：docs/refactor/logs/r1-gate3.txt（ro-home-probe 只读存储目录 + 无 dshGo 桥：RO_PROBE roAllow=true、非只读被拒、exit 0；kill-mid-write 写中途 SIGKILL：files=1 bad=0，JSON 完整）。「存储目录不存在」与只读 store 场景未单独跑，留待。
- 迁移口径：migrateLegacySteps 对旧三级成员压平为一级直接子级（现有口径，测试固定）；缺 1..12 顶级时补占位一级，parent 不悬空（lib/steps.mjs + test/wbs-numbering.test.mjs 2 条新测试）。
- 文档：NUMBERING.md 第 9 行已按实测更正（两处部署均含 WBS_TOP_COUNT，各 9 处）。
- red-before.log：.gitignore 加 !docs/wbs-12-steps/red-before.log 例外并入库。

## 仍待处理（2027-01-02 更新）

- agent-scaling 批准来源：未找到用户批准原句，待用户裁决。
- 已补 · 双链隔离第 3 手法：执行者链 A 自检记录见 [14-CHAIN-A-SELFCHECK.md](14-CHAIN-A-SELFCHECK.md)（三问 + diff + 原始输出）。
- 已补 · 门 3 剩余：存储目录不存在、只读 store 两个场景见 [r1-gate3-extra.txt](logs/r1-gate3-extra.txt)。
  - 存储目录不存在（DSH_HOME 尚不存在）：首次写入自动建目录并落盘（dirCreated=true，4 个文件），brief 无抛错，开工后放行。
  - 只读 store 首跑发现缺口：brief 写盘失败但内存算已开工，非只读仍被放行（不符合 fail-closed）。已修 lib/apply.mjs 三处：fileStoreOf 写失败抛错、saveState 记 `_persistFailed`、guard 对 `_persistFailed` 同样走开工门禁。重跑后 nonReadReason=【总秘开工门禁】…，只读放行、不崩溃。复核 B3 指出该门禁只对 GATED 类工具生效、`gateHits>=2` 自动开工分支不看该标记——同日补齐：独立「状态不可写」门禁覆盖全部非只读工具（含 device 类非只读工具，纯读判定对齐 isPureReadCategories）、不再走自动开工放行、brief 的 saveState 改 await；p2-boundary 新增测试 1 条（6/6 通过）。

## 补充整改提交后的 HEAD 证据（5258fc4）

- 20270102130405-ndp20r.json / 20270102130415-3xg8a2.json / 20270102130425-cx3wzu.json / 20270102130425-y4meak.json（node scripts/collect-evidence.mjs；gitSha 5258fc42d8c23fed241ac54cebdcf9fb907b99e2）。
- 全量 367 tests / 364 pass / 3 skipped / 0 fail；static 14/14；lint 0 fail；cold-start PASS。
- 本提交内容：migrateLegacySteps 缺 1..12 顶级时补占位一级；wbs-numbering 新增 2 测试（压平口径、缺顶级补全）；NUMBERING 部署描述更正；.gitignore 加 red-before.log 例外并入库；docs/refactor/logs/r1-gate3.txt。

# WBS 12 一级步骤 · 实现报告

- 前置：bfce735（DESIGN + 先红测试 test/wbs-steps.test.mjs）。
- 实现：lib/steps.mjs（WBS_STEPS/WBS_TOP_COUNT=12、ensureWbsSteps、wbsProgress、subtreeProgress、updateStep；addStep 顶层空位分配 + 第 13 个拒绝；三级上限；新字段 description/deliverable/acceptance/dependsOn/decomposition/verified 经 clone/checkpoint/restore 保留；doneStep/verifyStep 维护 verified；startStep 对有子父节点幂等；renderSteps 首行一级进度 x/12 + 每级「不拆分，作为工作包」/「拆分（子进度）」+ 末尾步骤明细进度含旧格式「进度：x/y 完成」）；index.js zongmi_steps（新参数 description/deliverable/acceptance/dependsOn/decomposition 与 action=update；add 对尚未落盘的固定一级（1..12）作父步骤的兼容允许）。
- 兼容：stepProgress 旧全节点统计保留；旧 steps.test 全过；TURN_STEP_CAP/SUBSTEP_CAP 未动；旧数据无新字段可读（normalize 保留原数据，ensureWbsSteps 仅展示/进度用、不自动落盘）。
- 验证：test/wbs-steps.test.mjs 12 项全过（与 steps/turn-steps/platform-integration 合跑 35/35）；全量 node --test test/*.test.mjs 全过（fail 0）；verify-static 14/14；lint 0 fail；cold-start PASS（23 工具/2 命令/1 guard/mode=standard）。
- 回滚：git revert <本提交>。

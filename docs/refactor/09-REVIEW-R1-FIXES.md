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

## 尚未处理（按复核意见待补）

- 门 3 存证：只读存储目录、无 dshGo 桥、存储目录不存在、写中途杀进程未在交付期留原始输出路径（ro-home-probe.mjs / kill-mid-write.mjs 需驱动参数）。
- 迁移口径：migrateLegacySteps 对 13.1.1 这类三级成员压平为一级直接子级；缺 1..12 顶级时 parent 悬空。需确认口径并补测试。
- 文档：docs/wbs-12-steps/NUMBERING.md 第 9 行称部署为旧版，与实测两处部署含 WBS_TOP_COUNT 矛盾。
- 任务记录：T5 仍 doing 无 evidence；T8 note 称 red-before.log 已提交但被 .gitignore（*.log）忽略未入库。
- agent-scaling 批准来源：T1–T10 无对应验收项，需作者说明。
- 双链隔离第 3 手法：执行者链 A 自检记录未单独成文。

# 模块 4（部分）：index.js 瘦身第一刀（M4-1）

- 基线：bfce735（含 WBS 设计 + 先红测试）；此前全量 328/325/3/0。
- 现状：index.js 4026 行；提示词常量与格式化纯函数内联；apply 一个函数约 3700 行（本步未动 apply）。
- 改动：
  - 新增 lib/prompts.mjs：LANGUAGE_RULE / LANGUAGE_TAIL / ROLE_PROMPT / PORTABLE_PROMPT / SKILL_TEXT（逐字照搬，改 export）。
  - 新增 lib/format.mjs：nowIso / fmtTime / toList / clipList / fmtTokens（实现逐字照搬；clip 来自 lib/config.mjs）。
  - index.js 删除对应内联块并 import（LANGUAGE_RULE… 与 nowIso…）；行数 4026 → 3884（-142）。
  - test/thresholds.test.mjs：`步数上限 12 步`、`小步上限 5 个` 文本断言改读 lib/prompts.mjs（标准不变）；TURN_STEP_CAP/SUBSTEP_CAP 仍查 index.js，warnTokens 仍查 lib/config.mjs。
- 行为对比：提示词文本逐字一致；格式化函数逐字一致；绑定名/导出不变；cold-start 仍 PASS（23 工具/2 命令/1 guard/mode=standard）。
- 验证：verify-static 14/14；lint 125 文件 0 fail；全量仅剩 bfce735 的 WBS 先红测试（预期，待 T5 实现）。
- 回滚：git revert <M4-1 commit>。
- 待办：M4 后续（工具注册 / 命令 handler / guard 中间件抽取，风险高需分步）、M5 死代码、最终报告；WBS 实现（T5）。

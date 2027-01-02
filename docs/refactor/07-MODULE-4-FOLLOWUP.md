# 模块 4（后续）：自检逻辑抽离（M4-2）

- 起点：8d8a695（main，全量 359/356/3/0）。
- 改动：把 index.js 的 runSelfcheck（约 60 行，零依赖自检）整体搬到 lib/selfcheck.mjs，导出 runSelfcheck({ root, probe })；index.js 改 import 并传 root/probe；删掉 node:child_process 的 execFileSync/spawnSync import（仅原函数使用）。
- 行为保持：核心文件/静态检查/离线测试/版本/注册/问题清单/修复建议文本逐字一致；唯一差异是子进程环境清掉 NODE_TEST_CONTEXT（防嵌套 node --test 时丢失 TAP 汇总；正常调用环境本就没有该变量）。
- 新增测试：test/selfcheck.test.mjs 2 例（齐全→ok；缺文件→ok=false 且清单列出）。
- 验证：全量 361 tests / 358 pass / 3 skipped / 0 fail；verify-static 14/14；lint 131 文件 0 fail。提交 f0ba753。
- 回滚：git revert f0ba753。
- 仍未做：apply 内工具注册（23 个 registerTool 约 1100 行）、/zongmi 命令 handler、guard 中间件未抽离；M5 死代码清理未做。

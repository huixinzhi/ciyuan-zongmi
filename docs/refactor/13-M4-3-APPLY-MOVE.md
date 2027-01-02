# M4-3 收尾：apply 整块搬到 lib/apply.mjs，index.js 变薄入口

- 起点：main 9d660cf（已抽 7 个工具 + probePackages）；全量 369/366/3/0。
- 动机：用户要求一次性收尾 T5；逐个工具抽剩余 16 个成本高、风险分散；整块搬移一次让 index.js 不再内联（工具注册/命令 handler/guard 中间件/面板等全部进 lib/apply.mjs）。
- 改动：
  - index.js → 3 行薄入口：re-export name/inject/apply/isReviewerExec/Config（实现迁到 lib/apply.mjs）。
  - lib/apply.mjs（3661 行）：原 index.js 全文 + 相对路径修正（import/export 的 ./lib/ 路径改 ./；package.json 与 selfcheck root 的 import.meta.url 相对路径改上级目录）。
  - 文本断言目标同步：test 10 个文件 + scripts 3 个文件的 new URL('../index.js') → new URL('../lib/apply.mjs')；scripts/verify-static.mjs 的工具名统计改读 lib/apply.mjs。
- 行为保持：纯搬移 + 路径修正；契约快照 + 导出兼容 5/5、全量 369/366/3/0、static 14/14、lint 141 文件 0 fail、cold-start PASS（23 工具/2 命令/1 guard/mode=standard）。
- 效果：index.js 3664 → 3 行；lib/apply.mjs 3661 行（apply 仍为单函数，未再按工具/命令/guard 细分——留作后续可选项）。
- 回滚：git revert 本次提交。

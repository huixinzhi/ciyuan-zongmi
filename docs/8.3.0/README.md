# 8.3.0 交付物索引

| 文件 | 内容 |
|---|---|
| [01-SAFETY-AUDIT.md](01-SAFETY-AUDIT.md) | 安全审计报告（P0/P1/P2、未覆盖风险） |
| [02-FILE-LIST.md](02-FILE-LIST.md) | 修改文件清单（32 个文件 + 后续整改与文档） |
| `03-FULL-DIFF.diff` | 完整 git diff（`7aa178b` 到 8.3.0 整改完成提交；不含 `docs/8.3.0` 目录，避免日志与旧 diff 嵌套） |
| [04-TEST-REPORT.md](04-TEST-REPORT.md) | 测试报告（命令、退出码、结果） |
| [05-ROLLBACK.md](05-ROLLBACK.md) | 回滚方案 |
| [06-CHANGELOG.md](06-CHANGELOG.md) | 8.3.0 变更记录 |

基线提交：`7aa178b`（8.2.0-ciyuan.5）。整改提交：`b850930` → `518a417`（13 个整改提交，含测试）、版本提交 `a060a0a`、R1 整改 `e5de87d`、R2 整改 `367d0a0`；文档提交 `07d4d52`、`74f0a0c`、`8b53225`、`6bdcbab`、`de8ed06`、`6d963e4`、`7f6c672`、`da0f983`；R3 整改 `1b29935`、R4 测试/脚本 `2ca8d88`、R5 原子写 `762d4c9`；文档/日志提交 `8e4fae6`、`c5fbf49`、`c2fa56d`、`493d165`、`abdadd2`、`dc75ce7`、`6bd734e`、`09172ff`、`e0cd64d` 及后续复验文档提交。原始日志见 `docs/8.3.0/logs/`（含命令、HEAD、退出码）。
未推送、未发布；`plugin-entry.json` 已从 `.gitignore` 移除并纳入版本库（8.3.0）。

# 8.3.0 测试报告

测试日期：2027-01-02（Asia/Shanghai）。环境：本机 Node（仓库 `package.json` 要求 >=20），零依赖测试。

## 汇总

| 命令 | 退出码 | 结果 |
|---|---|---|
| `node scripts/verify-static.mjs` | 0 | **14 pass / 0 fail** |
| `node --test test/*.test.mjs` | 0 | **tests 310 / pass 307 / fail 0 / skipped 3 / cancelled 0**（约 6.4s） |
| `node bench/run.mjs` | 0 | **144/144**（security 44/44、tool-policy 20/20、evidence 20/20、review-independence 15/15、dag 15/15、injection 20/20、efficiency 10/10） |
| `node scripts/verify-pstack.mjs` | 0 | ALL PASS |
| `node scripts/verify-skills.mjs` | 0 | ALL PASS |
| `node scripts/eval-run.mjs` | 0 | 3 项任务 3 通过 / 0 失败（static-verify、exports-compat、p0-security-regression） |

3 个 skipped 为真实 API 集成测试（需要外部 API key，按设计跳过）。

## 各阶段新增回归测试

- P0：`test/p0-security.test.mjs`、`test/security-p0.test.mjs`
- P1：`test/p1-evidence.test.mjs`（含 4 进程 × 5 次并发）、`test/evidence-concurrency.test.mjs`（6 进程 × 20 条）、`test/p1-memory.test.mjs`、`test/p1-state.test.mjs`（8 worker × 40 次写入，最终 rev=320）、`test/p1-reviewer.test.mjs`
- P2：`test/p2-mode.test.mjs`、`test/p2-once-auth.test.mjs`、`test/p2-authority.test.mjs`、`test/p2-exports-compat.test.mjs`（导出 + 23 工具 / 2 命令 / 1 guard 注册快照）、`test/p2-eval.test.mjs`

## 结论

P0 安全测试全部通过（R1 整改后复测：`310 tests / 307 pass / 3 skipped / 0 fail`，静态 14/14，eval 3/3；R1 前后两个时点的原始日志见 `docs/8.3.0/logs/`，含 HEAD、命令与退出码）；全量测试、静态检查、bench、pstack/skills 校验全部通过。**真实宿主（Maple Code / DSH）未实测**，以上结果均来自 mock 宿主与离线测试，不构成真机验证。

# 重构前基线（6d4c18d，8.3.0）

## 状态与验证

- 仓库：`/root/workspace/ciyuan-main-770.5ZZFmI`；分支 `main`；HEAD `6d4c18d`；工作区干净；本地领先 `origin/main` 43 个提交（未推送、未发布）。
- 全量：`node --test test/*.test.mjs` → 318 tests / 315 pass / 3 skipped / 0 fail（`docs/8.3.0/logs/verify-r7.log`；证据 `evidence:20270102085050-triid6`，gitSha 6d4c18d）。
- 静态 14/14；lint 116 文件 0 fail；typecheck 如实 N/A（纯 ESM JS 无类型系统）；cold-start PASS（23 工具/2 命令/1 guard/mode=standard）；eval 3/3；bench 144/144；verify-pstack / verify-skills ALL PASS。
- 性能基线：全量测试 `duration_ms` 约 7–10 秒（见 verify 日志；每模块后对照，明显退化即停）。

## 代码规模

- JS/MJS 文件 116 个，总行数 17,392（不含 `pstack/`、`node_modules/`、`.git/`）。
- Top 文件：`index.js` 4068、`lib/dl/downloader.js` 740、`lib/playbook.mjs` 544、`lib/evidence.mjs` 523、`lib/tool-policy.mjs` 398、`lib/task-graph.mjs` 379、`lib/metrics.mjs` 357、`lib/agents.mjs` 284、`lib/memory-store.mjs` 276、`lib/injection.mjs` 192、`lib/shu-io.mjs` 185、`lib/dl/transfer.js` 185。
- `index.js` 中最大函数：`apply` 约 3710 行（第 359 行起）；其余顶层函数 ≤ 21 行。
- 重复顶层函数（跨 lib）：`acquireFileLock`（evidence、state-store）、`sleepSync`（event-log、evidence、state-store）、`canonicalJson`/`sha256`（audit-log、evidence）、`append`/`load`/`verify`（audit-log、event-log）、`tail`（audit-log、eval-runner）。
- lib 间 2 节点循环依赖：未发现（本次勘查；模块间更深循环待 M2 时用全图确认）。

## 功能清单（对外契约，冻结）

- 导出（`index.js`）：`name`、`inject`、`Config`、`apply`、`isReviewerExec`（`test/p2-exports-compat.test.mjs` 锁定）。
- 工具 23 个：zongmi、zongmi_agents、zongmi_brief、zongmi_clarify、zongmi_close、zongmi_context、zongmi_decide、zongmi_export、zongmi_foresee、zongmi_memory、zongmi_orchestrate、zongmi_predict、zongmi_premortem、zongmi_profile、zongmi_reframe、zongmi_review、zongmi_skill、zongmi_status、zongmi_steps、zongmi_task、zongmi_tradeoff、zongmi_understand、zongmi_veto。
- 命令：`总秘自检`、`zongmi`；`/zongmi` 子命令：authority、authorize、brief、close、close-plugin、context、decide、disable、doctor、export、foresee、grant、help、memory、off、orchestrate、predict、premortem、profile、reframe、release、review、revoke、selfcheck、status、stop、tradeoff、understand、veto（共 29 个分支标识）。
- 事件入口：`agent/created`、`agent/pre-step`、`session/event`、`tools/result`。
- 配置键（`DEFAULTS` / `CONFIG_KEYS` / `plugin-entry.json`）：reviewEverySteps、reviewer、instructions、autoExtend、redline、autonomy、authority（默认 tiered）、mode（默认 standard）、warnTokens。
- 安全默认：authority=tiered、mode=standard、warnTokens=650000、reviewer=team-reviewer、autoExtend=true、redline=true。
- 数据存储：`$DSH_HOME/ciyuan-zongmi/`（state 检查点、evidence JSONL、audit JSONL、events.jsonl、security.log）；无 dshGo 桥时回退 `$DSH_HOME/ciyuan-zongmi/s_<sid>__state.json`（tmp+rename 原子写）；浏览器/宿主存储路径保留；锁文件 `*.lock`（8s 超时、15s 陈旧清理，证据侧与状态侧超时文案不同）。
- 宿主兼容：Node >= 20；package.json `engines.dsh` 0.2.1-rc.2 < 0.3.0-0 或 0.3.0-alpha.1 < 0.4.0-0；Maple Code / DSH 0.3 双宿主（`dshGo.storage` 或本地文件回退）；插件包入口 `plugin-entry.json`（8.3.0，含 mode/authority schema）。

## 回归测试清单（固定 pin）

既有：`test/guard.test.mjs`、`test/tool-policy.test.mjs`、`test/security-guard.test.mjs`、`test/security-p0.test.mjs`、`test/p0-security.test.mjs`、`test/p1-evidence.test.mjs`、`test/evidence-concurrency.test.mjs`、`test/p1-memory.test.mjs`、`test/p1-state.test.mjs`、`test/p1-reviewer.test.mjs`、`test/p2-mode.test.mjs`、`test/p2-once-auth.test.mjs`、`test/p2-authority.test.mjs`、`test/p2-boundary.test.mjs`、`test/p2-eval.test.mjs`、`test/p2-exports-compat.test.mjs`、`test/task-graph.test.mjs`、`test/metrics-memory.test.mjs`、`test/injection.test.mjs`、`test/audit-state.test.mjs`、`test/eval.test.mjs` 等（全量 `test/*.test.mjs` 即 pin）。

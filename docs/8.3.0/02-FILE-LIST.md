# 8.3.0 修改文件清单

基线：`7aa178b`（8.2.0-ciyuan.5）→ 版本提交 `a060a0a`。`git diff --shortstat 7aa178b..a060a0a`：**32 files changed, 1172 insertions(+), 203 deletions(-)**。

## 修改（14）

- `README.md`（版本 8.3.0、安装链接、工具数更正为 23）
- `README-电脑端.md`（本地导入包名 `ciyuan-zongmi-8.3.0.tgz`）
- `package.json`（version 8.3.0）
- `index.js`（P0 guard/扫描，P1 reviewer 身份，P2 模式/一次性授权，分级授权接线见 e5de87d，文件头版本注释）
- `lib/evidence.mjs`（锁、回读校验、三级 tier）
- `lib/memory-store.mjs`（provenance/confidence/status、全局来源限制、纠正链）
- `lib/review-gates.mjs`（`reviewerIdentity` + `reviewerSource`）
- `lib/security.mjs`（复用 tool-policy、`scanGuardDecision`、`evaluateScanResult`、`stateLoadFallback`）
- `lib/state-store.mjs`（跨进程锁、锁内 rev、原子写）
- `lib/tool-policy.mjs`（`todo_write`/`send_message`/`job_kill`、手机读写分类、`isPureReadCategories`、`isReviewerExecution`）
- `test/guard.test.mjs`（boot 改 async，等待触发加载）
- `test/metrics-memory.test.mjs`（全局记忆来源、normalize 字段断言）
- `test/security-guard.test.mjs`（`web_search` high 分类）
- `test/tool-policy.test.mjs`（移除 `todo_write` 纯只读断言，手机只读分支）

## 新增（18）

- `lib/authority.mjs`
- `lib/eval-runner.mjs`
- `lib/guard-helpers.mjs`
- `lib/once-auth.mjs`
- `lib/work-mode.mjs`
- `scripts/eval-run.mjs`
- `test/evidence-concurrency.test.mjs`
- `test/p0-security.test.mjs`
- `test/p1-evidence.test.mjs`
- `test/p1-memory.test.mjs`
- `test/p1-reviewer.test.mjs`
- `test/p1-state.test.mjs`
- `test/p2-authority.test.mjs`
- `test/p2-eval.test.mjs`
- `test/p2-exports-compat.test.mjs`
- `test/p2-mode.test.mjs`
- `test/p2-once-auth.test.mjs`
- `test/security-p0.test.mjs`

## 已入库：plugin-entry.json

- `plugin-entry.json`：`version` 升到 `8.3.0`，`publicConfig.mode`/`authority` 与 schema 同步。已在 367d0a0 从 `.gitignore` 移除并纳入版本库（此前未入 git 的历史已结束）。
- `docs/8.3.0/*`：本次六件套文档（单独提交，不计入上面的 32 个文件）。

## R1 整改（e5de87d）涉及文件

- `lib/tool-policy.mjs`（tiered 分级判权）
- `lib/once-auth.mjs`（严格目标绑定）
- `index.js`（`evaluateTool` 传 `authority`、帮助文本补 authorize）
- `test/p2-authority.test.mjs`、`test/p2-once-auth.test.mjs`
- 文档提交另含：`TESTING.md`、`docs/8.3.0/*`、`docs/8.3.0/logs/*`、重新生成的 `03-FULL-DIFF.diff`
- `a060a0a` 时点：32 files changed, 1172 insertions(+), 203 deletions(-)；e5de87d 在 5 个文件上改动，未新增文件

## R2 整改（367d0a0）涉及文件

- 修改：`lib/once-auth.mjs`（DELETE_RE 命令位置删除识别）、`lib/tool-policy.mjs`（evaluateTool 拒绝带 code）、`.gitignore`（移除 plugin-entry.json 忽略）、`test/p2-once-auth.test.mjs`、`test/p2-authority.test.mjs`、`test/tool-policy.test.mjs`
- 新增入库：`plugin-entry.json`（此前被 .gitignore 忽略；含 version 8.3.0、publicConfig.mode/authority 与 schema）
- 新增：`test/p2-boundary.test.mjs`
- 文档与日志：`docs/8.3.0/01-SAFETY-AUDIT.md`、`04-TEST-REPORT.md`、`06-CHANGELOG.md`、`README.md`、`logs/verify-r2fix.log`、`03-FULL-DIFF.diff`（排除 `docs/8.3.0`）
- 真实宿主验证：`docs/8.3.0/logs/real-dsh-web-830-verify.log`、`docs/8.3.0/logs/real-dsh-web-830.log`（token 已打码）

## R3 整改（1b29935）涉及文件

- 修改：`index.js`（`argCommandText` + once-auth 真实命令文本）、`test/p2-once-auth.test.mjs`（端到端）、`test/p2-authority.test.mjs`（not-bootstrapped）、`test/p2-boundary.test.mjs`（真断言）
- 日志：`docs/8.3.0/logs/red-r3-before-fix.log`、`docs/8.3.0/logs/real-dsh-web-830-verify.log`（v2，含命令/版本快照/退出码；由 da0f983 提交）、`docs/8.3.0/logs/verify-final.log`（由 c5fbf49 提交）
- 文档：本目录 01/04/02/06/README 与 `TESTING.md` 更新；`p0-red-on-base.log` 补完整 HEAD
- 清理过时表述：`plugin-entry.json` 已在 367d0a0 纳入版本库（README/02 的“未入 git”描述已更正）

## R4 整改（2ca8d88）涉及文件

- 修改：`test/p2-boundary.test.mjs`（落盘断言、只读权限模型、SIGKILL 原子写、存储不可创建精确断言）、`package.json`（lint/typecheck/cold-start 脚本）
- 新增：`scripts/kill-mid-write.mjs`、`scripts/ro-home-probe.mjs`、`scripts/cold-start.mjs`、`scripts/lint.mjs`、`scripts/typecheck.mjs`
- 日志：`docs/8.3.0/logs/red-r3-meta.log`、`docs/8.3.0/logs/verify-r4.log`
- 归属更正：`verify-final.log` 由 `c5fbf49` 提交；`real-dsh-web-830*.log` 由 `da0f983` 提交（非 `1b29935`）

## R5 整改（762d4c9）涉及文件

- 修改：`index.js`（fileStoreOf 原子写 renameSync/unlinkSync）、`test/p2-boundary.test.mjs`（落盘解析/无 .tmp/只读断言精确化）
- 文档与日志：`docs/8.3.0/01-SAFETY-AUDIT.md`、`04-TEST-REPORT.md`、`06-CHANGELOG.md`、`README.md`、`02-FILE-LIST.md`、`logs/verify-r5.log`、`03-FULL-DIFF.diff`；根 `README.md`、`TESTING.md`

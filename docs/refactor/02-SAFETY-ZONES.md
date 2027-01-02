# 安全保护区（重构时不得删除/弱化/绕过）

## 保护区文件/组件

| 区域 | 职责 | 禁止 |
|---|---|---|
| `lib/tool-policy.mjs` | 工具策略表、类别/授权判定（exec/operate/tiered）、`isReviewerExecution`（只信宿主 preset） | 不得放宽未登记工具默认拒绝、不得改授权语义、不得用名字/角色字符串判 reviewer |
| `lib/security.mjs` | 扫描判定（异常/无效结果失败关闭）、`stateLoadFallback` | 不得 fail-open、不得对异常吞错放行 |
| `lib/injection.mjs` | 注入检测（命令/路径/提示词） | 不得减少检测规则或长文本/边界处理 |
| `lib/evidence.mjs` | 证据链（id/prevHash/hash/sig、三级 tier、锁、写入后回读校验） | 不得去掉锁/回读校验/签名；不得在写失败时返回成功 |
| `lib/audit-log.mjs`、`lib/event-log.mjs` | 审计/事件哈希链与锁 | 不得改哈希链、删锁、吞写失败 |
| `lib/review-gates.mjs` | 复核门、`reviewerIdentity`、`reviewerSource`（宿主身份优先） | 不得把自报身份当宿主身份 |
| `lib/once-auth.mjs`、`lib/authority.mjs` | 一次性授权（delete/publish/生产操作，严格目标匹配、用后消耗）、分级授权 | 不得恢复 `*`/空目标通配；不得让 tiered 比 full 更松 |
| `lib/state-store.mjs`、`lib/memory-store.mjs`、`lib/file-lock.mjs` | 原子写（tmp+rename）、跨进程锁、`expectedRev`、记忆状态/来源限制 | 不得去掉锁/原子写/回读；不得允许 agent 写全局记忆 |
| `index.js` 的 guard（`agent/pre-step`、`agent/created`、`tools/result`、`session/event`）、`loadSession`、`isReviewerExec`、`onceAuth` 检查点、`auditSecurity`/`auditEvent` 调用 | 拒绝时机、状态未加载拒绝、失败关闭、审计 code | 不得移动/删除任何拒绝分支或审计写入；不得改变检查顺序导致绕过 |

## 关键安全不变量（每模块后必测）

1. 未登记工具默认拒绝；未知工具一律不放行。
2. 扫描器异常或无效结果 → 非只读工具拒绝（fail-closed）。
3. 状态未加载 → 非只读工具拒绝并触发加载；加载失败不被标记已加载。
4. 复核角色只读（`reviewer-readonly`），且 reviewer 身份只信宿主 preset 字段。
5. `tiered` 分级在 `policy.auth` 之后追加等级检查（只加严不放松）；`full` 保持旧行为。
6. 一次性授权：delete/publish/生产操作必须目标精确匹配、用一次即消耗；`*`/空目标不匹配。
7. 审计 code 非空且可追溯；证据写入失败不返回成功；证据 id/hash 并发唯一且链完整。
8. 状态原子写；SIGKILL 不留损坏 JSON；锁互斥、陈旧锁按 15s 清理、超时 8s。
9. 全局记忆仅允许全局来源（user/user_confirmed/host/host_confirmed）；纠正链保留 supersededBy/status。
10. 公开导出/工具注册/命令/事件/配置默认值不变：`test/p2-exports-compat.test.mjs` 快照 + `23 工具 / 2 命令 / 1 guard`。

## 每模块后必跑的安全回归集

`test/p0-security.test.mjs`、`test/security-p0.test.mjs`、`test/security-guard.test.mjs`、`test/guard.test.mjs`、`test/tool-policy.test.mjs`、`test/injection.test.mjs`、`test/p1-reviewer.test.mjs`、`test/p2-once-auth.test.mjs`、`test/p2-authority.test.mjs`、`test/p1-evidence.test.mjs`、`test/evidence-concurrency.test.mjs`、`test/p1-memory.test.mjs`、`test/p1-state.test.mjs`、`test/p2-boundary.test.mjs`、`test/p2-exports-compat.test.mjs`，加全量 `test/*.test.mjs` 与 `node scripts/verify-static.mjs`、`node scripts/lint.mjs`、`node bench/run.mjs`、`node scripts/eval-run.mjs`。

# 模块 1：文件锁与 sleepSync 去重（M1）

- 基线：6d4c18d（8.3.0 收尾，318/315/3/0）；工作区干净。
- 涉及文件：lib/evidence.mjs、lib/state-store.mjs、lib/event-log.mjs；新增 lib/file-lock.mjs、test/file-lock.test.mjs。

## 现状分析
- evidence.mjs 25-44 行与 state-store.mjs 6-24 行各有一份相同的 acquireFileLock（默认 timeoutMs=8000、staleMs=15000；仅超时错误文案不同：证据侧「证据存储锁等待超时：」、状态侧「状态存储锁等待超时：」）与 sleepSync。
- event-log.mjs 9-11 行有同款 sleepSync（withLock 内重试等待用，锁协议不同，不改）。
- acquireFileLock 仅被 evidence.record（~144 行）与 state-store.writeCheckpoint（~62 行）使用；sleepSync 仅被锁内重试使用；均未 export，无外部调用方/动态引用。

## 改动
- 新增 lib/file-lock.mjs：导出 sleepSync 与 acquireFileLock（timeoutMs=8000、staleMs=15000 默认值不变；timeoutPrefix 默认「文件锁等待超时：」）。
- evidence.mjs、state-store.mjs：删本地实现，改为 import，调用处显式传入各自原超时文案（对外错误字符串不变）。
- event-log.mjs：删本地 sleepSync，改 import。
- 新增 test/file-lock.test.mjs：3 个用例——互斥/释放/自定义超时文案、陈旧锁按 mtime 清理后可获取、默认超时文案与 sleepSync 安全。

## 行为对比
默认参数、锁文件写入内容（pid+时间戳）、EEXIST 重试、陈旧锁清理（mtime>15s）、超时 8s、2-10ms 随机等待、释放 unlink 全部与原实现一致；对外错误文案由调用方参数保持原样。

## 验证
- 专项：node --test test/file-lock.test.mjs test/p1-evidence.test.mjs test/evidence-concurrency.test.mjs test/p1-state.test.mjs test/audit-state.test.mjs test/guard.test.mjs → 31 tests / 31 pass / 0 fail。
- 全量：node --test test/*.test.mjs → 321 tests / 318 pass / 3 skipped / 0 fail（基线 318/315 + 新 3 用例）。
- verify-static 14/14；lint 118 文件 0 fail。
- 安全不变量：锁定语义、原子写、证据/状态保护不变；安全回归用例全部通过。

## 回滚
git revert <M1 提交>；或 git checkout <base> -- lib/evidence.mjs lib/state-store.mjs lib/event-log.mjs，并删除 lib/file-lock.mjs、test/file-lock.test.mjs。

## 状态
完成。

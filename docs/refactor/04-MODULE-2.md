# 模块 2：sha256 纯函数去重（M2）

- 基线：c2cbb97（M1 后，321/318/3/0）。
- 涉及文件：lib/audit-log.mjs、lib/evidence.mjs、lib/event-log.mjs；新增 lib/hash.mjs、test/hash.test.mjs。

## 现状分析
- audit-log.mjs：`function sha256(text) { return createHash('sha256').update(text, 'utf8').digest('hex') }`（仅内部用）。
- evidence.mjs：`export function sha256(data) { return createHash('sha256').update(data).digest('hex') }`（对外导出，文件/输出哈希用，接受 Buffer 与字符串）。
- event-log.mjs：`const sha = (s) => createHash('sha256').update(String(s)).digest('hex')`（内部用）。
- shu-io.mjs 也有 createHash（截取前 16/12 位的指纹），用途与语义不同，未纳入本模块。

## 不合并项（有据保留）
- audit-log.mjs 的 canonicalJson（返回字符串，递归排序键）与 evidence.mjs 的 canonicalize（规范化结构）形态不同，保留。
- audit-log 与 event-log 的 append/load/verify：哈希链算法不同（字段 prevHash/hash、分隔符换行、GENESIS 'genesis'；对端 prev/hash、分隔符竖线、GENESIS 64 个 0、verify 返回结构不同），不能合并，保留。
- tail（audit-log 与 eval-runner）：语义不同，保留。

## 改动
- 新增 lib/hash.mjs：导出 sha256(data)（update(data).digest('hex')；字符串默认 UTF-8、Buffer 原样）。
- audit-log.mjs：删本地函数，改为 import sha256。
- evidence.mjs：删本地函数，改为 import 并 `export { sha256 }`（保持原导出不变）。
- event-log.mjs：删 createHash 与本地实现，改为 import + `const sha = (s) => sha256(String(s))`（保持 String 化语义）。
- 新增 test/hash.test.mjs：3 用例——已知向量 abc；UTF-8 字符串与 Buffer 一致；Buffer 不 String 化、数字字符串一致。

## 行为对比
相同输入结果不变：字符串 UTF-8 哈希等价；Buffer 原样；event-log 仍 String 化后哈希；audit-log 原使用 utf8 显式编码，字符串默认即 UTF-8，等价；evidence.sha256 导出保留。

## 验证
- 专项：hash + audit-state + evidence + evidence-concurrency + p1-evidence → 35 tests / 35 pass / 0 fail。
- 全量：node --test test/*.test.mjs → 324 tests / 321 pass / 3 skipped / 0 fail。
- verify-static 14/14；lint 120 文件 0 fail。

## 回滚
git revert <M2 提交>。

## 状态
完成。

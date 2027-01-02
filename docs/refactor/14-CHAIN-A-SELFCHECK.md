# 双链隔离 · 链 A 执行者自检（R1 整改 → M4-3 收尾）

- 口径来源：lib/review-gates.mjs 手法 3「双链隔离只比差异」——链 A 执行者自检（三问 + diff + 原始输出）；链 B 复核者盲审（任务单原文 + diff + 测试输出，无 A 解释）；作者只裁决差异处。
- 自检者：执行者（lead）；对端任务单：R1 / B2（复核者 team-reviewer-r9）。
- 范围：7aa178b..HEAD（截至 2dc93ab）之间 R1 相关整改与 M4-3 拆分，另加门 3 两场景补跑、只读 store 修复、device 门禁修复与证据提示按会话族过滤修复；763b548..80b7bf8 代码树未变，72f7048 改 lib/apply.mjs 与 test/progress-evidence.test.mjs（可用 git diff --stat 763b548..HEAD -- lib test scripts 复核）。
- 原始输出存证：[r1-chain-a-raw.txt](logs/r1-chain-a-raw.txt)、[r1-gate3-extra.txt](logs/r1-gate3-extra.txt)、[r1-red-green.txt](logs/r1-red-green.txt)、[sync-verify2.txt](logs/sync-verify2.txt)、[sync-verify3.txt](logs/sync-verify3.txt)、[sync-verify4.txt](logs/sync-verify4.txt)、[r3-verify-763b548.txt](logs/r3-verify-763b548.txt)、[task-acceptance.txt](logs/task-acceptance.txt)、[r4-verify-4325a87.txt](logs/r4-verify-4325a87.txt)、[r5-verify-fda79f2.txt](logs/r5-verify-fda79f2.txt)、[commit-list-7aa178b-fda79f2.txt](logs/commit-list-7aa178b-fda79f2.txt)、[r6-verify-2dc93ab.txt](logs/r6-verify-2dc93ab.txt)、[r6-fulltest-2dc93ab.txt](logs/r6-fulltest-2dc93ab.txt)。

## 三问（执行者自答）

1. 改了什么、对应哪条要求？
   - e03a151：done 未验收可补送验；补 80 节点上限与 verified 持久化测试（对应 R1「送验/验收」）。
   - 5258fc4：migrateLegacySteps 缺 1..12 顶级补占位、旧三级成员压平口径测试、NUMBERING 更正、red-before.log 入库、门 3 存证（对应 R1「迁移口径 / 编号文档 / 证据入库」）。
   - 44227f2 / f82618c：R1 补充整改证据文档与报告数字更新。
   - 3479695、59acbd3、1d14c5d、9d660cf：7 个工具抽到 lib/tools/（M4-3 拆分，契约不变）。
   - 5e4c2a4：注册契约快照 harness + fixture（23 工具 / 2 命令 / 1 guard / 4 事件 / 2 section）。
   - 989fbdf：apply 整块搬到 lib/apply.mjs，index.js 变 3 行薄入口；同步 10 个测试 + 3 个脚本 + verify-static 的文本目标。
   - 本轮：新增 scripts/missing-store-probe.mjs、scripts/ro-store-probe.mjs；lib/apply.mjs 三处修复（fileStoreOf 写失败抛错、saveState 记 `_persistFailed`、guard 对该标记同样走开工门禁）；存证日志两份。

2. 有没有越界、影响面？
   - 代码改动面：lib/apply.mjs、lib/steps.mjs、测试与文档；工具注册契约（23 工具 / 2 命令 / 1 guard / 4 事件 / 2 section）不变，快照 harness 通过。
   - 未改审批、红线、veto、authority 策略。
   - 修复语义：可写环境下 `_persistFailed=false`，行为同旧；存储写失败时只读放行、全部非只读工具被「状态不可写」门禁拒（含非 GATED 工具与 device 类非只读工具如 mcp__phone__tap，纯读判定对齐 tool-policy 的 isPureReadCategories；不再走 `gateHits>=2` 自动开工放行）；brief 的 `saveState` 改 `await`，状态失败标记在 brief 返回时已生效。复核 B3/B4 指出的缺口已于 2027-01-02 补齐。
   - `_persistFailed` 字段随 saveState 快照落盘（状态文件多一个布尔字段，测试断言未依赖其缺失）。

3. 怎么证明没改坏？
   - 全量：`node --test test/*.test.mjs` → tests 371 / pass 368 / skipped 3 / fail 0，exit=0（2dc93ab 时点，原始输出见 logs/r6-fulltest-2dc93ab.txt；此前 370/367/3/0 为 763b548 旧时点，/tmp/zmi-fulltest3.log）。
   - 边界：`node --test test/p2-boundary.test.mjs` → 6/6 pass（含只读存储目录、SIGKILL、空 / 超长输入、只读 store 下非 GATED、device 类与连续第二次调用被拒）。
   - `node scripts/verify-static.mjs` → STATIC: 14 pass / 0 fail。
   - `node scripts/lint.mjs` → LINT: 143 files syntax-checked, 57 core files rule-checked, 0 fail。
   - `node scripts/cold-start.mjs` → PASS | tools=23 | commands=总秘自检,zongmi | guards=1 | mode=standard。
   - 门 3 探针：missing-store-probe → dirCreated=true、落盘 4 文件、无抛错；ro-store-probe 修复后 → roAllow=true、nonReadReason=【总秘·状态不可写】…、threw 空。

## diff 摘要

- `git diff --stat 7aa178b..fda79f2` 尾部（fda79f2 时点）：146 files changed, 16361 insertions(+), 4374 deletions(-)。
- `git diff --stat 7aa178b..2dc93ab` 尾部（2dc93ab 时点，含证据提示修复与文档更新）：150 files changed, 16899 insertions(+), 4374 deletions(-)。
- 提交清单（7aa178b..989fbdf，时点存证）见 logs/r1-chain-a-raw.txt；完整提交清单（7aa178b..fda79f2）见 logs/commit-list-7aa178b-fda79f2.txt；763b548..80b7bf8 代码树未变（git diff --stat 763b548..80b7bf8 -- lib test scripts 为空）；72f7048 为证据提示按会话族过滤的修复（lib/apply.mjs、test/progress-evidence.test.mjs）。
- 上述改动已随提交 ffdfaaf、bc1e394、17efd98、7b77a41、0b4a32b、cdca76c、763b548、d38933c、7c3ba5d、4325a87、a05cb4f、fda79f2、80b7bf8、72f7048、2dc93ab 入库（工作区干净）；此后为文档/日志提交；代码树在 763b548..80b7bf8 未变，72f7048 改 lib/apply.mjs 与 test/progress-evidence.test.mjs。

## 结论

链 A（执行者自检）完成；差异交链 B 复核者盲审后再由作者裁决；一致通过不等于无问题。

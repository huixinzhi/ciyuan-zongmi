# M4-3 第二步：zongmi_tradeoff 抽到 lib/tools/tradeoff.mjs

- 起点：main 3479695（reframe 已抽）；全量 369/366/3/0。
- 依赖评估：zongmi_tradeoff 只依赖 scoreTradeoff、clip、panShuText 与 output 注入；无会话状态读写、无 withSession，与 reframe 同属最低耦合。
- 改动：新增 lib/tools/tradeoff.mjs（makeTradeoffTool({ output })）；index.js 替换为 registerTool(makeTradeoffTool({ output: TOOL_OUTPUT })) 并加 import；description/parameters/timeoutMs 逐字照搬。
- 护栏：test/tool-registry-snapshot.test.mjs 契约快照必须仍通过；全量必须仍 369/366/3/0。
- 验证：见提交记录。
- 回滚：git revert 本次提交。

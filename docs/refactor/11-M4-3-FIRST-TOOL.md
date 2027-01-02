# M4-3 第一步：zongmi_reframe 抽到 lib/tools/reframe.mjs

- 起点：main 5e4c2a4（快照 harness 已就位）；全量 369/366/3/0。
- 依赖评估：zongmi_reframe 只依赖 withSession、TOOL_OUTPUT、clip、reframeGoal、panShuText；无会话状态读写，是 23 个工具里最小的一类。
- 改动：新增 lib/tools/reframe.mjs（makeReframeTool({ withSession, output })）；index.js 替换为 registerTool(makeReframeTool({ withSession, output: TOOL_OUTPUT })) 并加 import；description/parameters/timeoutMs 逐字照搬。
- 护栏：test/tool-registry-snapshot.test.mjs 契约快照必须仍通过；全量必须仍 369/366/3/0。
- 验证：见提交记录（待跑）。
- 回滚：git revert 本次提交。

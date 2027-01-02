# M4-3 快照回归 harness（拆分 registerTool 前的地基）

- 起点：main 44227f2；当时全量 367/364/3/0。
- 新增：test/fixtures/tool-registry-snapshot.json（35KB）+ test/tool-registry-snapshot.test.mjs（2 例）。
- 快照内容：23 个工具的 name / description / parameters / timeoutMs（按 name 排序）；2 个命令的 name / description / input；guard 数 1；事件键（agent/created、agent/pre-step、session/event、tools/result）；systemPrompt section 数 2。
- 断言：当前注册契约与 fixture deepEqual；每个工具 execute 为函数、parameters.type=object、description 为字符串。
- 验证：新测试 2/2；全量 369/366/3/0；static 14/14；lint 132 文件 0 fail。
- 用法：后续拆分 registerTool 注册表时，每步改完跑全量；快照失败即说明注册契约（描述/参数/超时/命令/section）被改动。
- 回滚：git revert 本次提交。
- 下一步（未做）：按工具分组抽 registerTool（先评估依赖闭包，选低耦合组），每步独立提交。

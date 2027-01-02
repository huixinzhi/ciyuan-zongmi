# 8.3.0 变更记录

## 安全（P0）

- guard 状态未加载时，非只读工具拒绝并触发会话加载；加载失败不再被标记为已加载。
- 注入扫描器异常或返回无效结果时失败关闭（拒绝），扫描范围限定 `exec` 类工具。
- `security` 分类统一复用 `tool-policy`；`todo_write` 改为非只读；`send_message`、`job_kill` 补充执行/操作授权；手机工具区分只读四项与写入类。
- 新增回归测试：`test/p0-security.test.mjs`、`test/security-p0.test.mjs`。

## 证据与记忆（P1）

- 证据：跨进程文件锁、写入后回读校验 `id`/`hash`、写入失败抛错不返回成功、`execution`/`artifact`/`acceptance` 三级 `tier`。
- 记忆：`provenance`、`confidence`、`status` 字段；全局记忆仅允许全局来源写入；纠正链保留被替代条目与 `supersededBy`。
- 状态存储：`writeCheckpoint` 锁内读 rev、`expectedRev` 校验、tmp + rename 原子写。
- reviewer 身份只信宿主 preset 字段；`reviewerSource` 标记宿主身份优先于参数自报。

## 架构升级（P2）

- 新增 `light` / `standard` / `strict` 工作模式（`reviewEverySteps` 8/4/2，默认 `standard`），不改变高风险操作安全门槛。
- 新增目标绑定一次性授权：删除、发布、生产操作须匹配 `/zongmi authorize <kind> <target>` 发放的授权，使用一次即消耗。
- 新增分级授权配置（`tiered` / `full` / `ask`，默认 `tiered`）及类别分级函数；按档位逐操作拦截尚未闭环（见审计报告）。
- `index.js` 分模块：抽出 `lib/guard-helpers.mjs`，`isReviewerExec` 复用 `lib/tool-policy.mjs`。
- 新增真实任务评测框架：`lib/eval-runner.mjs`、`scripts/eval-run.mjs`、`test/p2-eval.test.mjs`。

## 版本与文档

- 版本号从 `8.2.0-ciyuan.5` 升到 `8.3.0`（`package.json`、`plugin-entry.json`、README、`index.js` 注释）。
- README 安装链接改为 `v8.3.0`；工具数按实际注册数更正为 23。
- 新增 8.3.0 六件套文档（本目录）。

## 测试

- 全量：308 tests / 305 pass / 0 fail / 3 skipped；静态检查 14/14；bench 144/144；pstack 与 skills 校验全通过。
- 真实宿主（Maple Code / DSH）尚未实测。

## 不受影响 / 兼容性

- 所有原工具参数与外部 API 未改；原有导出 `name`、`inject`、`Config`、`apply`、`isReviewerExec` 保持；23 个工具、2 个命令、1 个 guard 的注册快照与 8.2.0 一致。
- 未推送、未发布正式版本。

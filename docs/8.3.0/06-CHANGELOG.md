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
- 新增目标绑定一次性授权：删除、发布、生产操作须匹配 `/zongmi authorize <kind> <target>` 发放的授权，使用一次即消耗；e5de87d 起严格绑定目标（`*` 与空目标不再匹配任意目标）。
- 新增分级授权配置（`tiered` / `full` / `ask`，默认 `tiered`）及类别分级函数；按档位逐操作拦截已在 e5de87d 落地（tool-policy 追加等级检查，full 保持旧行为），并补纯函数与端到端测试。
- `index.js` 分模块：抽出 `lib/guard-helpers.mjs`，`isReviewerExec` 复用 `lib/tool-policy.mjs`。
- 新增真实任务评测框架：`lib/eval-runner.mjs`、`scripts/eval-run.mjs`、`test/p2-eval.test.mjs`。

## 版本与文档

- 版本号从 `8.2.0-ciyuan.5` 升到 `8.3.0`（`package.json`、`plugin-entry.json`、README、`index.js` 注释）。
- README 安装链接改为 `v8.3.0`；工具数按实际注册数更正为 23。
- 新增 8.3.0 六件套文档（本目录）。

## 测试

- 全量：318 tests / 315 pass / 0 fail / 3 skipped（R4 整改后）；静态检查 14/14；bench 144/144；pstack 与 skills 校验全通过。
- 真实宿主：DSH web profile 已做启动加载验证（详见 04）；Maple Code 未测。

## 不受影响 / 兼容性

- 所有原工具参数与外部 API 未改；原有导出 `name`、`inject`、`Config`、`apply`、`isReviewerExec` 保持；23 个工具、2 个命令、1 个 guard 的注册快照与 8.2.0 一致。
- 未推送、未发布正式版本。

## 复核（R1）整改

- e5de87d：分级授权按档判权落地；一次性授权严格绑定目标（`*`/空不再匹配）；帮助文本补 `authorize <kind> <target>`；新增/扩展测试。
- R1 为同模型盲审（deepseek-flash），按 reject 记录；已整改，独立模型复核仍受模型可用性限制。
- 六件套中不实陈述（判定行、文件清单、测试数值）随本次整改更新。

## 复核（R2）整改

- 367d0a0：bash 文本里的删除命令（rm/rmdir/unlink/git rm/Remove-Item/del，命令位置识别）纳入一次性授权；`evaluateTool` 拒绝带稳定 code；新增边界测试（无 dshGo 桥、目录不可创建、空/超长输入）；`plugin-entry.json` 从 `.gitignore` 移除并纳入版本库；帮助与文档修正。

## 复核（R3）整改

- 1b29935：once-auth 改用真实命令文本（`argCommandText`），修复 `JSON.stringify(args)` 导致 guard 真接线不生效；边界测试改真断言；补 `not-bootstrapped` 断言与一次性授权端到端测试；真机验证日志补命令/版本快照/退出码；文档同步修正。

## 复核（R4）整改

- 2ca8d88：边界测试补强（无桥落盘断言、Node 权限模型只读存储目录、SIGKILL 原子写、存储不可创建精确断言）；新增 lint / cold-start / typecheck（N/A）脚本与 npm scripts；文档同步修订。

## 复核（R5）与（R6）整改

- 762d4c9：fileStoreOf 无桥回退主存储改 tmp+rename 原子写；无桥落盘断言（可解析、无 .tmp 残留、bootstrapped）；只读探针断言精确化 `/总秘开工门禁/`。
- 6bd734e / 09172ff / e0cd64d：R5 文档（数字统一、归属、提交清单、证据绑定约定、备份易失说明）、verify-r5.log、diff。
- R6 复验：多数项证实；剩余为 fileStore 原子写的可证伪实验缺失、fileStore 并发/重启边界、Maple Code 与 DSH 交互冒烟（环境限制）、文档小项（本段补齐）。

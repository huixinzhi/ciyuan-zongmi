# ciyuan-zongmi 行为保持型代码精简专项 · 计划

基线：`6d4c18d`（8.3.0 文档收尾；工作区干净）。全量基线：318 tests / 315 pass / 3 skipped / 0 fail（`docs/8.3.0/logs/verify-r7.log`、`evidence:20270102085050-triid6`）。

## 原则（pstack）

- `poteto-mode/playbooks/refactoring`：先钉行为契约（特征化测试/等价 harness）→ 命名目标结构 → 减法优先 → 小步移动、每步 pin 绿 → 同波迁调用方并删旧 API → 真产物等价证明 → 看可读性收益 → 有序小提交。
- `principle-laziness-protocol`：最小改动、单一决策点、把结果当简单标志传递。
- `principle-subtract-before-you-add`：先删重复/死代码再建。
- `principle-migrate-callers-then-delete-legacy-apis`：迁全部调用方同波删旧，不留兼容垫片。
- `principle-prove-it-works`：以真实产物验证（跑测试、读值、看 diff），不用代理指标。
- 最高优先级：功能不减少、安全不退化、兼容不破坏。

## 硬规则

- 不改：公开 API、工具名、参数结构与返回格式、配置项与默认行为、命令/别名/事件入口、权限要求与安全策略、记忆/证据/状态数据格式与迁移能力、宿主兼容性。确需变更须先给迁移方案并获确认。
- 安全保护区（见 `02-SAFETY-ZONES.md`）不得删除/弱化/绕过；合并安全逻辑须证明新逻辑覆盖原逻辑全部安全场景。
- 每次只重构一个明确模块：现状分析 → 功能与依赖清单 → 重构前测试 → 实施 → 新旧行为对比 → 完整回归 → 独立提交 → 回滚方案。
- 不一次性重写 `index.js` 或整个项目；不按文件名/长度/静态搜索结果判死代码；无法确认用途的保留。
- 不得删测试、跳测、降断言、改预期制造通过；关键测试失败立即停、修或回滚。

## 模块路线

| 模块 | 内容 | 风险 | 状态 |
|---|---|---|---|
| M1 | 文件锁与 sleep 去重：`lib/file-lock.mjs` 替换 `evidence.mjs`/`state-store.mjs`/`event-log.mjs` 重复实现（超时文案参数化保留原字符串） | 低 | 进行中 |
| M2 | 审计/证据链公共逻辑去重：`canonicalJson`/`sha256`/`tail`/`append`/`load`/`verify`（audit-log、event-log、evidence、eval-runner 间重复，需等价 harness） | 中 | 待办 |
| M3 | 配置集中：`DEFAULTS`/`CONFIG_KEYS`/`Config` 校验/`normCfg`（index.js）与 `plugin-entry.json` schema 同步 | 低-中 | 待办 |
| M4 | `index.js` 拆分（4068 行；`apply` 约 3710 行）：常量/纯函数 → 工具注册 → `/zongmi` 命令 handler → guard 中间件，分阶段；锁死 exports/注册快照（23 工具/2 命令/1 guard） | 高 | 待办 |
| M5 | 低风险死代码删除：仅在有调用关系/动态引用/宿主回调/配置/迁移/安全兜底证据时删 | 低 | 待办 |

每模块独立提交 + 回滚点（`git revert <sha>` 或 `git reset --hard <base>`）。

## 验收（每阶段）

原测试全通过、新增测试全通过、安全测试全通过、宿主集成测试全通过、无未经批准的接口变化、无未经证明的功能删除、无明显性能退化、独立提交与回滚方案齐备；完整报告见 `10-REPORT.md`（最终）。

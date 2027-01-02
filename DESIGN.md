# 总秘（ciyuan-zongmi）· 设计

## 一句话

总秘是能力（判断 · 拍板 · 否决 · 预判 · 延伸 · 调度），不是文员。小事直接干，不为了填表而填表。

## 结构

- `index.js`：插件入口（工具、门禁、面板、命令、提示词）
- `lib/playbook.mjs`：判断 / 拍板 / 预测 / 延伸 / 事前验尸 / 权衡打分 / 升维 / 读懂用户 / 适配
- `lib/catalog.mjs`：插件调度目录
- `PORTABLE.md` + `adapters/`：跨 Agent 软件接入

## 核心不变量与适配层（fork 前先看）

核心不变量（改之前想清楚后果）：

1. 总秘模式强制生效：不提供会话级关闭；停用只能禁用或卸载插件。
2. 工具调用拦截统一走 guard，检查顺序：内置红线 → 步数上限 → 权限（执行权/操作权）→ 开工门禁 → veto → 决策禁词。不要随意调换。
3. 验收只凭实际产物；复核结论由 `zongmi_review(record)` 记录，没记录不算复核。
4. 每轮输出：结论先行 + 5 条延伸（前 3 条下一步 / 还能加什么 / 可能踩的坑，后 2 条用户下一步推演）。
5. 文档不夸大：每项功能都能在代码里找到对应工具或规则。

适配层（可替换 / 可改）：

- 提示词：`ROLE_PROMPT`（index.js）、`PORTABLE.md`、`adapters/`
- 配置：`plugin-entry.json` 的 `settings`（`authority` / `autoExtend` / `redline` / `reviewEverySteps` / `reviewer` / `warnTokens` / `instructions`）
- 插件目录与调度：`lib/catalog.mjs`
- 宿主存储：有 dshGo 桥时走 `go.storage`；没有时落 `~/.dsh/ciyuan-zongmi/`

测试：`node --test test/*.test.mjs`；`test/` 下是行为测试。改了提示词话术后要人工回读 `ROLE_PROMPT` 与实现是否一致，测试断言不一定覆盖话术。

## 工具（22 个 zongmi_* + download_file，共 23 个；download_file 需宿主 jobs 服务）

- 开工：`zongmi_brief`（自动补全理解/判断/拍板/任务/做完的标准/可能踩的坑/延伸）、`zongmi_status`、`zongmi`（自检）
- 决策：`zongmi_decide`、`zongmi_veto`（soft/hard + 内置红线 + guard）
- 执行：`zongmi_task`（验收只凭实际产物）、`zongmi_review`（独立第二模型复核）
- 预判：`zongmi_predict`、`zongmi_premortem`（事前验尸）
- 能力件：`zongmi_tradeoff`（权衡打分）、`zongmi_reframe`（升维）、`zongmi_understand`（读懂用户）、`zongmi_foresee`（用户下一步推演）、`zongmi_context`（上下文压缩/检索）
- 提问：`zongmi_clarify`（内嵌提问引导；确认的任务说明会被 `zongmi_brief` 采用）
- 其他：`zongmi_orchestrate`（插件调度）、`zongmi_memory`、`zongmi_profile`、`zongmi_export`、`zongmi_close`
- 工程技能：`zongmi_skill`（pstack 60 个技能索引/搜索/读取，含 24 条原则）
- 下载：`download_file`（后台并行分段/断点续传/SHA-256；依赖宿主 jobs 服务，没有就不注册）

## 版本记录

### 8.0.0-ciyuan.14：原文清单全量收口

- 技能：SKILL_META 覆盖全部 60 技能（含 24 条原则）；统一字段全部非空（含 taskTypes/triggers）；WORKFLOWS（architecture: architect→arena→执行→interrogate→验证；prototype；review）经 routeTask/formatRoute 输出建议流程。
- 任务：output 交付物字段；阶段摘要 zongmi_context(action="stage"|"stages")（已完成/状态/决策/未解决/下一步/证据，落 s.stageSummaries 供恢复）。
- 复核：record 增 executor、originalTask；Agent：buildAgentPlan 任务 files 共享文件冲突检测（plan.conflicts + 派遣单警告）。
- 结项：输出决策记录与复盘（Correct 纠偏优先级阶梯；经验待确认，不自动写长期规则）；新增 lib/reflect.mjs、scripts/verify-skills.mjs。
- 验证：node --test 120 tests / 117 pass / 0 fail；verify-skills 12 项 ALL PASS。

### 8.0.0-ciyuan.13：P0 工程体系（S1–S5）

- S1 技能路由：lib/skill-router.mjs（12 类任务 + 技能元数据）；zongmi_skill(route=) 只返回任务类型与建议技能名；zongmi_brief 输出技能路由与阶段模板；pstackHint 走路由。
- S2 复核追踪：zongmi_review brief 生成任务单编号 B#；record 记录 briefId/subject/materials/fixNote/finalAccept；收敛复核按任务单范围（历史缺证任务不再拦新复核）。
- S3 Agent 规范：8 角色（新增 architect）+ input/output/scope/acceptance；派遣单描述带输入/输出/验收；依赖环检测。
- S4 任务阶段：phase/dependsOn/acceptance；状态转移校验；brief 带阶段模板；close 检查依赖未完成。
- S5 顾问/总管：zongmi_brief(mode="advisor") 只给建议不建任务不改方案；默认执行模式不变。

### 8.0.0-ciyuan.12：并入 pstack

- pstack/skills 60 个技能（含 24 条 principle-*）原文、LICENSE、UPSTREAM 入仓（脚本与 references 附件自 8.0.0-ciyuan.15 起删除）；lib/pstack.mjs 索引/搜索/读取/原则提示；zongmi_skill 工具；pre-step 每轮注入 pstackHint。
- 移除 pstack 自带测试脚本（Node 会误跑 TS 测试）；新增 scripts/verify-pstack.mjs 与 test/pstack.test.mjs 覆盖同一保障。

### 8.0.0-ciyuan.11：枢四器官与收敛复核

- 并入守枢 / 判枢 / 敛枢 / 校枢；`zongmi_review` 缺证或违规时自动把 pass 降为 reject；意图否决与 `/zongmi release <An>`；校准输出。
- 阈值调整：步数上限 12、自动压缩 128000 tokens、上下文提醒 650000 tokens；详见 README 版本记录。

### 8.0.0-ciyuan.10：预测校准加固与单测

- 新模块 lib/predict.mjs：预测统计、premortem 检查点提醒/缺口/结项行纯函数，index.js 接入。
- 终态预测禁止重复 hit/miss（不重复累加 predictCalib）；读跨会话校准前先等保存队列。
- 新增 test/predict-check.test.mjs 3 项。
### 8.0.0-ciyuan.9：premortem 活检查点

- 每轮 pre-step 提醒未验证的 premortem 预测，提示用 zongmi_predict hit/miss 验证。
- zongmi_close 输出预测未验证数、已判定命中率；存在未验证的 premortem 预测时计入交付缺口。

更早版本记录见 git 历史。

## 设计原则

1. **少而精**：从 32 个工具砍到 23 个，去掉多余的（契约/回测/质询/欠账/经验库/健康分/能力分/战报/盯梢/复盘等）与重复入口。
2. **说人话**：提示词、面板、胶囊、返回文案全部大白话，不出现内部词。
3. **能力优先**：先读懂（复述 + 可能意思）、先想坑（验尸）、多方案打分（权衡）、往上问一层（升维）。
4. **权限可收可放**：默认执行权 + 操作权全授；用户随时可 `/zongmi revoke` 收回，收回后 guard 真拦；不依赖旧总管/旧顾问，它们开着也不冲突。
5. **默认强制开启**：无会话级关闭命令（`/zongmi off` 无效）；停用只能在设置→插件里禁用/卸载本体。

## 面板

只展示不切换：定下的方案、做完的标准、任务进度、阶段条（听需求 → 定方案 → 动手 → 自查 → 复核 → 交付）、我这样理解你的话、拦下的操作、最近复核、最近动态。

## 存储

按会话 state（≤64KB 自动裁剪）+ 全局 profile；全 try/catch。


### 7.7.0-ciyuan.2 · cap-c7：/compact 指令入口与 100k 延伸提醒

- 压缩按钮统一返回 `/compact` 指令；压缩开始/结束事件驱动忙状态，防止重复点击。
- `/compact` 完成后按「第 N 次」记录并重新测量占用；事件后 250ms 再测一次，覆盖 surface 尚未替换完的时序。
- `warnTokens`（默认 100000）达到时，pre-step 要求在结尾延伸中额外提醒 `/compact`。


### 7.7.0-ciyuan.4 · cap-c8：内嵌提问引导与 AgentTeams 衔接

- `lib/clarify.mjs`：需求确认问题生成与回答归并；`zongmi_clarify` 维护会话状态并落盘。
- `zongmi_brief` 自动采用已确认任务说明的 goal / acceptance / avoid；pre-step 对模糊需求提示走内嵌确认流程。
- 目录新增 `dsh-help-me-to-ask` 与 `@nanmicoder/dsh-agent-teams`；复杂任务提示 `agent_teams_create(approval="required")` 先审后跑，任务验收仍走总秘。

## pstack 集成

- 上游 https://github.com/backnotprop/pstack（MIT，见 pstack/UPSTREAM.md）：pstack/skills 60 个技能说明与 playbook 原文（脚本与 references 附件已删；pstack/agents 已移除）。
- lib/pstack.mjs：索引/搜索/读取（防目录穿越）/原则提示；zongmi_skill 工具（无参索引、query 搜索、name 取全文）；pre-step 每轮提醒注入 pstackHint。


---

## 8.1.0-ciyuan.18 — 安全与可信 + 效率机制

新模块（lib/）：
- tool-policy：统一工具权限引擎（未登记默认拒绝；exec/operate 撤权；孤儿子代理非只读拒绝；复核角色只读；gated 开工门禁）。
- evidence：可信证据（运行时 `tools/result` 自动采集：命令/退出码/耗时/cwd/git SHA/文件哈希/输出哈希，HMAC + 哈希链；另保留 `scripts/collect-evidence.mjs` 命令采集与 `evidence:<id>` 引用）。
- review-gates：复核独立性（同名/同模型/未声明模型均不能记 pass）。
- task-graph：任务 DAG（环/自依赖/未知依赖检测、就绪任务、canStartTask、重试/取消/checkpoint）。
- audit-log / event-log / state-store：哈希链审计、文件锁事件日志、原子状态检查点（宿主状态丢失时回退）。
- metrics / memory-store：可观测聚合；记忆分类、有效期、纠错、项目隔离。
- injection：提示词注入 / 路径穿越 / 命令注入扫描（接入 guard 的 exec 类工具参数）。
- efficiency（学自 dsh-flash-presets）：工作水印 workSeq、复核 stamp；已独立复核且无改动 → 不重复校验；复核后有改动 → 提示复验；多项验证合并提醒。
- lean-output（学自 dsh-ops）：工具输出有界摘要（首尾截断、错误行 ≤5）、同工具同参数同结果重复检测；tools/result 记录摘要，pre-step 按需提示。
- bench/：154 条样本（security/tool-policy/evidence/review-independence/dag/injection/efficiency/lean-output），`node bench/run.mjs`。

已修复：`test/progress.test.mjs` 的「发送前草稿…」「三字指令…」两用例曾因面板进度条读到旧批次而 test.skip；根因是多个测试 host 共用 DSH_HOME 与同 sid，`loadSession` 在宿主无状态时回退读检查点造成跨用例污染；现每个 host 使用独立 DSH_HOME，两用例已迁到 `test/progress-batch.test.mjs` 并通过。测试基线 238 项 / 235 通过 / 3 跳过（3 真实 API）。

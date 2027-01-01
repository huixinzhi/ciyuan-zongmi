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

测试：`node --test test/*.mjs`；目前 `test/` 下是行为测试（agents 与 progress）。改了提示词话术后要人工回读 `ROLE_PROMPT` 与实现是否一致，测试断言不一定覆盖话术。

## 工具（20 个 zongmi_* + download_file；download_file 需宿主 jobs 服务）

- 开工：`zongmi_brief`（自动补全理解/判断/拍板/任务/做完的标准/可能踩的坑/延伸）、`zongmi_status`、`zongmi`（自检）
- 决策：`zongmi_decide`、`zongmi_veto`（soft/hard + 内置红线 + guard）
- 执行：`zongmi_task`（验收只凭实际产物）、`zongmi_review`（独立第二模型复核）
- 预判：`zongmi_predict`、`zongmi_premortem`（事前验尸）
- 能力件：`zongmi_tradeoff`（权衡打分）、`zongmi_reframe`（升维）、`zongmi_understand`（读懂用户）、`zongmi_foresee`（用户下一步推演）、`zongmi_context`（上下文压缩/检索）
- 提问：`zongmi_clarify`（内嵌提问引导；确认的任务说明会被 `zongmi_brief` 采用）
- 其他：`zongmi_orchestrate`（插件调度）、`zongmi_memory`、`zongmi_profile`、`zongmi_export`、`zongmi_close`
- 下载：`download_file`（后台并行分段/断点续传/SHA-256；依赖宿主 jobs 服务，没有就不注册）

## 版本记录

### 8.0.0-ciyuan.10：预测校准加固与单测

- 新模块 lib/predict.mjs：预测统计、premortem 检查点提醒/缺口/结项行纯函数，index.js 接入。
- 终态预测禁止重复 hit/miss（不重复累加 predictCalib）；读跨会话校准前先等保存队列。
- 新增 test/predict-check.test.mjs 3 项。

### 8.0.0-ciyuan.9：premortem 活检查点

- 每轮 pre-step 提醒未验证的 premortem 预测，提示用 zongmi_predict hit/miss 验证。
- zongmi_close 输出预测未验证数、已判定命中率；存在未验证的 premortem 预测时计入交付缺口。

### 8.0.0-ciyuan.8：预测校准

- zongmi_predict 的 list / hit / miss 输出本会话命中率与待验证数。
- 每次判定写入全局 predictCalib 计数器，跨会话显示累计校准（已判定条数 + 命中率）。

### 8.0.0-ciyuan.7：摘要文案修复与版本同步

- 本地摘要返回首行改为「已保存 N 字，未压缩历史」，对齐全量测试断言。

### 8.0.0-ciyuan.6：Maple 宿主不再 inject / 探测缺失服务（jobs / compaction / agents）

- Maple 宿主（有 dshGo 服务）上跳过对 jobs、compaction、agents 的 inject 与 get，消除插件列表「Unsupported injected services」告警；DSH 宿主照常。
- 其余同 8.0.0-ciyuan.5。

### 8.0.0-ciyuan.5：人数上限改 7 + 依赖编号修复 + 提问引导原生

- `decideAgentCount` 上限 4 → 7：3-4 件 2 人，之后每 4 件 +1 人（`1 + ceil(n/4)`），≥21 件 7 人；复杂至少 3 人；用户明确要团队也按任务量派；`MAX_AGENTS = 7`。
- `buildAgentPlan` 接收 `count` 裁剪成员（lead 必留，其余按任务出现顺序，角色不足按 `AGENT_ROLES` 补齐到 7），被裁角色任务改派到保留角色；`AGENT_ROLES` 增 `writer` / `coder` / `helper`，`roleKeyOf` 增写作与编码关键词。
- `idOfRef` 增 `t${i+1}` 键，`dependsOn` 支持 `t1/t2` 字符串编号；`TEAM_ASK_RE` 去掉「并行」。
- 提问引导改插件原生：`index.js` 的 pre-step 与 `zongmi_brief` 不再检测外部 `dsh-help-me-to-ask`，直接提示内嵌 `zongmi_clarify`。
- `formatAgentPlan` 兜底不再硬编码 `complex: true`；`node --test test/*.mjs` 21/21 通过。

### 8.0.0-ciyuan.4：步数节奏 + 人数判定 + 常驻协作条款

- `ROLE_PROMPT` 新增「步数与节奏」（每步合并小动作，8 步上限）与「协作与提问」（AgentTeams 派遣纪律与提问引导常驻，不靠会话记忆）；首轮 pre-step 提醒同样提示合并小动作。
- `lib/agents.mjs` 新增 `decideAgentCount`：3-4 件 2 人、5-8 件或复杂 3 人、≥9 件或明确要团队 4 人（含 lead，封顶 4）；`shouldDispatch` 带 `count`，`formatAgentPlan` 输出建议人数。
- `buildAgentPlan` 的 `dependsOn` 按标题/编号匹配并排除自身（原按下标映射会错配）。
- 偏好 U3/U4 精简到 140 字内重新写入（原文字超 `LIMITS.pref=140` 被截断；改为精简文本，未取消截断机制）；测试补人数边界与依赖错序用例，19/19 通过。

### 8.0.0-ciyuan.3：自动压缩阈值改 70k

- `needsCompaction` 从「40k tokens 或 60 条消息」改为「70k tokens」（去掉 60 条消息条件）；压缩后仍以本次实际保留量为基准，避免重复调用。
- 上下文提醒阈值保持 300k（`warnTokens`）：达到 300k 才额外提醒 `/compact`。

### 8.0.0-ciyuan.2：压缩提醒阈值改 300k

- `warnTokens` 默认值 `100000` → `300000`：上下文达到 300k 才在「延伸」外额外提醒 `/compact`，300k 以下不催压缩，阈值仍可用插件配置调整。
- 测试补 300k 边界、自定义阈值、100k 不提前触发回归；`node --test test/*.mjs` 16/16 通过。

### 8.0.0-ciyuan.1：总秘派遣 AgentTeams + 学习沉淀

- 新增 `zongmi_agents`（`list` / `plan` / `learn`）与 `lib/agents.mjs`：`plan` 生成 `agent_teams_create(approval="required")` 派遣单，任务 ≤2 件劝退、≥3 件或复杂任务才建议派；`learn` 把 agent 产出写进总秘记忆，`zongmi_brief` 带出已学能力。
- `zongmi_brief` / pre-step / `zongmi_orchestrate` 的 AgentTeams 衔接统一走 `zongmi_agents(action="plan")`。

### 7.7.0-ciyuan.4：测试隔离 + 文档补漏（不改功能）

- 回归测试不再依赖机器上真实的 `~/.dsh`：测试启动时把 `DSH_HOME` 指到临时目录并登记 AgentTeams / 提问引导，干净环境 7/7 全过（之前没有 ~/.dsh 时「内嵌提问引导与 AgentTeams 衔接」会挂）
- README 工具表补上漏掉的 `zongmi_clarify`；工具数口径改为「21 个：20 个 zongmi_* + download_file（需 jobs 服务才注册）」；DESIGN 工具清单同样补齐
- index.js 头注释版本号与 package.json 对齐

### 7.7.0-ciyuan.1 · cap-c6：当前任务与历史分开计数

- 以宿主本步接收的用户消息为准；会话事件补录，按消息 ID 去重。仅旧版无消息列表的宿主使用发送前缓存，不再拿上轮原话建任务。
- 已全部完成后开启新批次，任务编号继续递增；任务明细仍可查询，面板、状态、结项只统计当前批次，旧复核不能用于新交付。
- 明确追加要求会增加分母；本轮自动登记的占位项可由开工单细化。工具失败不再计作最近完成。8 步为执行预算，不是任务完成率。
- 短指令、直接建单与跨轮追加沿用同一批次边界；未经编辑的自动任务可在重载后按原名匹配。新批次不继承旧复核。
- 手动压缩显示忙碌、无可压缩历史、仅本地摘要、实际替换、取消或失败。原生结果按当前有效消息重测；没有可读数据则显示待重测，绝不把被替换的 token 数当作净节省。窗口未知不显示虚构百分比。UI、命令、工具反馈共用同一份记录。
- 回归测试：`node --test test/progress.test.mjs`；另用同一脚本传入 `CIYUAN_ROOT` 测试解压目录。

### 7.5.2-ciyuan.1 · 历史构建（更改已由后续版本替代）

- **手动压缩胶囊**：总秘胶囊 6 秒轮播「原视图 ↔ 上下文占用%（或 ≈tokens）· 点按压缩」；manifest 的 `composer.strip` 去掉 `panel`，点按走 `dshGo.on('strip')`（pending→result）：优先 `compaction.compactNow(...,{force:true})` 原生压缩，失败/无 compaction 服务则写 450 字摘要并记「手动压缩上下文摘要」事件；成功/失败用 toast 报告
- **任务完成后刷新**：`liveJobsOf` 动态回退 `ctx.get('jobs')`（jobs 服务重载后不再拿旧引用）；pre-step step>1 若缺 liveTurn 就补建，任务完成后的下一轮执行进度卡/胶囊能重新出现；面板/胶囊每秒重算 jobs 与 liveTurn
- **多色彩高亮**：上下文管理卡新增摘要行，用 v2 `text` 的 `spans` 按「｜」分段着蓝/绿/橙/紫/青/灰 6 色（“语法高亮”只在面板 spans 层实现；聊天里代码块的真正语法高亮由 App/Web 客户端 Markdown 渲染器负责，插件改不了宿主渲染器）
- **面板可见的手动压缩按钮**：上下文管理卡加 v2 actions「压缩上下文」→ panelActions.compactContext（同步返回 toast，后台 force 原生 compaction；失败写 450 字摘要并保存）；自检/`zongmi` 输出加 \`构建 cap-b3\` 与实时任务/原生压缩状态，重启后可直接确认新版已加载
- liveJobsOf 再回退 `ctx.jobs`；实测面板卡按钮 + 自检构建标记
### 7.5.2-ciyuan.1 构建 cap-c4：胶囊去高亮/压缩入口、任务进度步骤化、中文思考锁

- **胶囊收缩**：去掉胶囊轮播、压缩点按、tone/icon 高亮、emoji；只输出纯文本短句（≤24 字），manifest 恢复 `panel: ciyuan-zongmi`，点胶囊打开总秘面板；压缩上下文只在面板按钮与 `/zongmi context compact`
- **移除伪高亮**：去掉上下文管理卡里的多色 spans，恢复普通摘要文本；AI 聊天正文的代码语法高亮由宿主 Markdown 渲染器/主题控制，zongmi 插件不能直接改聊天渲染器
- **任务进度刷新与步骤化**：liveJobsOf 优先动态 `ctx.get('jobs')`/`ctx.jobs`；liveTurn 记录 history（收请求→第1步→每步继续→完成某工具），面板「正在执行」卡显示「当前步骤/最近完成/已用工具/已用时间/预计完成=无定时限（按实际步骤）」+ 最近动作历史行，去掉伪百分比粗估进度条
- **中文思考自适应锁**：语言规则新增第 0 条（reasoning 第一个可见字符必须是简体中文汉字，英文草稿作废重写）、order 2147483647、ARG 为【语言铁律·中文思考锁】；检测到英文 reasoning 后开 `langForce`，此后每步注入短中文锁（无需每步常驻，省 token）
- 构建标记更新 cap-c4，自检与 `/zongmi status` 可见，便于确认重启已加载新代码
### 7.5.2-ciyuan.1 构建 cap-c5：实时进度条（8 步上限）+ 任务进度随新要求刷新

- **回合实时进度条恢复并定限**：`TURN_STEP_CAP = 8`；「正在执行」卡恢复 v2 `progress`（value=当前步，max=8，caption 第 x/8 步 · 已用时间 · 工具次数 · 最近完成），keyValue 增加「本轮上限 8 步（到上限自动提示收尾）」；胶囊显示「执行中 · 第 x/8 步」。
- **步数上限真实生效**：pre-step 到第 8 步注入「步数上限」提醒（停止调用工具、直接总结收尾）；guard 对主会话 GATED 工具在 `liveTurn.step >= 8` 时返回步数上限拒绝，避免无限步骤；turn/end 清空后下轮恢复。
- **任务进度随用户新要求更新**：pre-step step1 当任务清单没有未完成项、用户原话是新的实质要求（非继续/好的/测试等短词）且未自动登记过时，自动 addTask「执行：<原话>」并写 task 事件（任务进度 1/1 → 0/1，清单/进度条/胶囊同步刷新）；可被 zongmi_brief 沿用，不重复建任务。
- 构建标记 cap-c5（自检与 `/zongmi status` 可见）。

### 7.5.2-ciyuan.1：修复自动压缩摘要饱和不更新 + 接 DSH 原生压缩

- **摘要上限 450 字**（用户要求）：`autoContextBrief` 改为按当前状态重建：最近原话→方案→未完成→验收→复核→否决→近期事件→记忆，超过 450 字截断；不再拼接旧摘要（修“前情：前情：…”套娃）。
- **接入 DSH 原生上下文压缩**：注入 `['compaction','agents']`；在回合结束（`turn/end`）后 1.5 秒且上下文阈值（≥40k tokens 或 ≥60 条）满足时，调用 `ctx.compaction.compactNow(agent, signal, 'zongmi-auto-…')` 真正遮罩旧历史、减少 token；成功后记录 `nativeCompactAt`/`nativeCompactSaved`、重置本地计数器并写 context 事件；失败（agent 忙/无服务）静默跳过，60 秒冷却后再试。
- README 描述同步；测试 mock `compaction.compactNow` 断言达到阈值后会调用原生压缩。
### 7.5.2-ciyuan.1：修复自动压缩摘要饱和不更新

- **根因**：`autoContextBrief` 把旧摘要整段拼上新要点再 `clip(900)`；摘要一旦到 900 字就永远相同 → `maybeAutoCompact` 的 `brief !== prevBrief` 永远 false → 自动压缩不再更新摘要（表现为“没有自动压缩”，已存摘要仍是旧的）
- **修**：摘要改为“旧摘要只留 120 字前情 + 当前状态重建”（方案/验收/未完成/最近原话/否决/复核/记忆/最近动态），≤900 字；内容变化才更新，记 `autoCount` 并写事件；`maybeAutoCompact` 只在真的更新时返回 true（session/event 只在变化时 saveState）
- 手动 `zongmi_context(compact)` 缺省摘要也复用 `autoContextBrief`；`context status` 显示摘要是否自动、更新时间与自动压缩次数
- 测试：70 条事件触发自动压缩后，再发新用户消息 + 事件，`zongmi_context recall` 的摘要必须变化且包含新原话；版本 7.5.2-ciyuan.1

### 7.5.1-ciyuan.1：实时任务进度（借鉴 dsh-live-task-progress）

- 借鉴 HuanYuOWQ/dsh-live-task-progress（MIT）的手机端任务条（`lib/dsh-go.js`）：通过 `ctx.inject(['jobs'])` 读取 DSH 任务注册表，只按当前会话的 owner 过滤 `running`/`stopping` 任务，不转发命令、路径、日志原文
- **胶囊**：有运行任务时优先显示「动作 · 已用时间 · 百分比」（多任务显示「任务 N 个 · 动作 · 时间」），≤24 字，icon `running`；无任务时退回原有总秘状态/推演胶囊；每秒刷新（仅在订阅期间）
- **面板**：新增 tinted 蓝卡「实时任务」（最多 5 条，动作 · 已用时间 / 进度文本 · 百分比；动作中文映射：安装依赖、检查代码、运行测试、构建项目、读取文件、搜索代码、比较代码改动、执行命令、下载、任务）；面板数据与胶囊按秒刷新，任务变化立即反映
- **普通对话的回合执行进度**：`beforeSend`/`pre-step`/`tools/result`/`turn/end` 追踪 `liveTurn`（开始时间、第几步、工具次数、最近工具）；面板加「正在执行」card（tinted amber：已用时长、粗估进度条 value=min(95,10+step*15)、第 N 步/工具次数/最近工具）；胶囊在无 jobs 时显示「执行中 · 用时」；`turn/end` 收尾记录 `lastTurn`，面板显示「上一轮用时 x 秒 · n 步 · m 个工具」
- **下载器/暂停恢复并入了（第 20 个工具 `download_file`）**：移植 dsh-live-task-progress 的 downloader.js / transfer.js / scheduler.js / proxy.js / working-directory-compat.js（MIT，lib/dl/LICENSE-dsh-live-task-progress）：后台下载 HTTP(S)、并行分段（默认 32 连接，1-256）、断点续传（resume + .part/.resume.json）、SHA-256 校验、覆盖保护、进度回写 jobs（实时任务卡/胶囊可见）；`/tp-download pause|resume <job-id>`、`pause-all|resume-all` 控制下载；依赖宿主 jobs 服务（`ctx.inject(['jobs','tools','commands'])`）
- 版本号 `7.5.1-ciyuan.1`（对应你说的 7.5.1.ciyuan.1；npm 要求三段 + `-prerelease` 才算合法版本）

### 7.2.0-ciyuan.1：上下文压缩（借鉴 billion-context）+ 子代理任意深度继承 + 胶囊/面板美化

- **上下文压缩管理（借鉴 billion-context 的分层上下文思路）**：新增第 19 个工具 `zongmi_context`
  - `status`：消息数 / 估算 tokens / 工具结果数 / 已存摘要 / 压缩建议
  - `compact`：把方案、任务、用户原话、有效否决等压成 ≤900 字摘要存入会话（系统提示实时状态会带上）
  - `search`：在摘要 / 记忆 / 任务 / 预测 / 动态 / 旧方案里做关键词检索；`recall` / `clear` 读回、清空
  - `agent/pre-step` 每轮统计上下文占用写进会话状态；超过 40k tokens 或 60 条消息时在回合提醒里提示 `zongmi_context(compact)`；系统提示每轮带上下文占用行
- **子代理/子会话也受否决、权限、开工门禁约束（任意深度）**：记录每个会话的 `session.header.parentSession` 血缘链，guard 沿链循环找到主会话状态（最多 16 层防环）；多层嵌套子代理同样继承；找不到主会话的孤儿会话只过全局红线后放行
- **新增 `zongmi_foresee`（工具 18）**：根据用户原话、当前方案与会话上下文，推演用户接下来可能做的行为/操作、原因、苗头信号、提前准备；`adopt=true` 可落成预测；`/zongmi foresee [原话]` 命令可用；`zongmi_brief` 延伸与系统提示状态也带一行「用户接下来可能」
- **面板卡片化美化**：总秘面板新增一张 v2 样式卡片「上下文管理」（tinted 青卡：消息/工具结果/已存摘要 + 占用进度条 0–100k tokens；彩色标题 spans）
- **胶囊美化**：总秘胶囊改成状态短句 + 图标 + 色调（✦ 在线 / ✦ 在办 x/y / ⚠ 拦下 N 个操作 / ✓ 按方案推进），≤24 字
- `zongmi_context` 同步进速查技能与 `/zongmi context` 命令；版本号保持 7.2.0-ciyuan.1 不升
- **中文思考升级并入**：`ciyuan-zongmi:think-language` 独立 section（order 10300，排在提示末尾）注入强化版 7 条语言规则（从第一个字起简体中文、英文报错/日志/英文上下文不切换、工具调用前后中文、输出前自检、术语保持原文）；pre-step 回合提醒开头带语言铁律；role section 不再重复塞一份
- **推演卡放回步骤条下方独立一块**（听需求→…→交付之后、上下文管理之前；不并排，手机窄屏不拥挤）；任务列表保持单列；推演卡精简为最多 3 条「可能会…」+ 一行苗头/准备、收紧 padding
- **停用独立语言插件**：`dsh-zh-think-expand` 从 profile 的 bundles 移除（备份在 /root/workspace/backup/），中文思考提示由本插件接管
- **上下文自动压缩**：pre-step 超过阈值（约 40k tokens 或 60 条消息）自动生成/更新 `contextBrief`（`autoContextBrief`），不用问用户、不用等模型调工具；提示改为「已自动压缩成要点摘要，无需询问用户」；接近阈值时也说明到阈值自动压缩
- **延伸 5 条 + 推演 3 条**：回复和 brief 的「延伸」固定 5 条（前 3 条延伸 + 后 2 条推演内容，统一编号显示，不标「推演」字样）；推演默认 3 条（卡片/提醒/摘要/胶囊显示第一条）
- **胶囊显示推演**：总秘胶囊显示推演第一条（`推演 · …`，≤24 字，tip 图标）；拦下操作/复核打回警告优先
- **修：上下文占用统计来源错误**：pre-step 的 `decision.messages` 只是本轮 claim 进来的消息，不是整段上下文，导致阈值几乎永不触发、自动压缩形同虚设；改为在 `session/event` 里按 `user/message`、`assistant/message`、`tool/result` 事件累计（seq 去重、从已存 `ctxStats` 续算），超过阈值当场自动压缩并保存，pre-step 只负责读累计值并提醒；实测 70 条事件触发，`zongmi_context status` 显示 70 条消息、`recall` 读回摘要
- **修：胶囊空会话不再硬塞通用推演**：只有已有用户原话/方案时才显示推演条，否则回退状态文案
- **中文思考再加一层**：语言规则增第 8/9 条（思考里不写英文句子、英文工具输出只引用不照搬），`ciyuan-zongmi:think-language` section 的 order 提到 999999（排系统提示最后）；`tools/result` 检测英文结果后置 `langAlert`，下一步 pre-step（step>1）自动补一条简短语言提醒（只补一次，不刷屏）
- **专有名词规则 + 英文检测阈值**：语言规则第 10 条（库名/产品名/函数名/缩写保持原文，首次可括注，解释推理仍用简体中文）；英文结果检测调灵敏（错误结果 latin≥20 且中文<latin/2；普通结果长度>40、latin≥40 且中文<latin/3）
- **修：工具调用之间的步骤滑回英文**（截图里的英文思考）：语言铁律原来只在每轮 step 1 注入；step>1 只有在英文工具结果触发 langAlert 时才提醒，模型在连续工具调用中仍会滑回英文。改为 pre-step 对每个 step（含 step>1）都注入一条极短的语言铁律（紧贴思考前）；有英文工具结果时用强版提醒；并加一句“之前出现的英文思考也请忽略”，把会话里残留的英文思维链拉回中文
- **推演按最新对话刷新**：拆 `foreseeTopic`（只取最新用户原话/本次目标）与 `foreseeState`（任务/复核/否决/预测/上下文状态另传）；推演卡显示「依据：<最近原话>」，`zongmi_brief`、回合提醒、胶囊、`zongmi_foresee`、状态摘要统一按最新原话计算，旧方案关键词不再一直占用推演结果
- **推演出新内容**：`foreseeNext` 增加话题对象规则（推演、胶囊、面板/卡片、上下文/压缩、英文/语言等），按最新原话里点名的对象生成针对性的新推演（而不是固定模板）；「任务未完成」的状态推演带上具体任务标题（T1 …）；测试断言提到推演/胶囊/上下文/任务标题都有对应新推演
- **修：推演一直不变**：状态规则（任务未完成/未闭环预测等）原来排在话题规则前面，总把推演挤成固定三条；改为话题规则优先、状态规则后置（话题满 3 条时不出现）；新增「问题/排查/根因」「办法/方案/更好」两类话题推演；删掉永远命中的「未闭环预测」弱状态；兜底第一条带最新原话片段，任何新话都会出不同推演
- **省 token 的按需语言提醒**：取消 step>1 每步都注入语言提醒（会把 session 撑大）；改为只在检测到英文工具结果或英文思考（`assistant/message` 里 `reasoning`/`thinking` 块英文为主，拉丁字母≥40 且中文<拉丁/4）时，下一步前补一条强提醒，平时不注入；每轮第一步语言铁律与系统提示 10 条规则保留
- 面板顺序：上下文管理卡片紧跟「交付」步骤下面；「下一步推演」卡片与任务列表同一行并排（row：左任务列表 / 任务全部完成提示，右 violet 推演卡）
- 下一步推演可见化：面板加「下一步推演」v2 卡片（violet：可能会/苗头/提前准备）；pre-step 回合提醒带「用户接下来可能」；输出风格要求模型把最像的一条放进延伸
- 推演升级为状态感知：`foreseeNext(text, max, extra)` 读会话状态线索（任务未完成/待验收、复核被打回、拦下操作、未闭环预测、上下文偏大、任务全部完成），强线索优先输出；各调用点统一经 `foreseeInput(s)` 传上下文
- 面板布局二次调整：下一步推演卡与步骤条（听需求→交付）同一行放在右侧（row: steps + 推演卡），任务列表恢复独立块
- 中文思考/回复并入（吸收 dsh-zh-think-expand 的语言规则并加强）：systemPrompt 开头+结尾双处注入语言铁律、每轮 pre-step 提醒带语言前缀；对英文报错/日志/上下文和代码术语边界做了明确说明
- 面板布局再调：推演卡移到任务清单右侧（v2 `row` 并排，窄屏自动折行）；上下文管理卡紧跟交付步骤；标题行用 v2 title 加粗
- 状态总览（`/zongmi` 默认与 `zongmi_status`）也带一行「用户接下来可能」；README 命令表补 `foresee` / `context`

### 7.1.0-ciyuan.19：红线全局生效 + 偏好加载兜底

- **内置硬红线改为全局生效**：不再只拦主会话工具；子代理会话、未登记会话的 bash/write/edit/apply_patch 等命中红线同样被拒（放行列表仍只认主会话单次放行）。之前子代理里跑危险命令可绕过红线，这是安全漏洞
- **全局偏好加载兜底**：`ensureProfile()` 在存储尚未就绪时会被标记为可重试；`zongmi_profile` 工具、`/zongmi` 命令与 `zongmi` 自检工具都会再尝试加载一次，避免启动时序导致偏好永远不生效
- 版本号 7.1.0-ciyuan.19

### 7.1.0-ciyuan.18：自检工具改名 `zongmi`

- 自检工具去掉 doctor 后缀，工具名就叫 `zongmi`；guard 跳过总秘工具的判断同步兼容这个名字
- 系统提示、速查技能、README、插件目录入口里的工具名同步改成 `zongmi`
- `/zongmi` 命令（默认自检 + 状态）和 `/zongmi doctor` 子命令不变

### 7.1.0-ciyuan.17：`/zongmi` 就是自检；再修一批细节

- **`/zongmi` 不带子命令 = 状态 + 自检一起出**（原 status + doctor 合体）；`/zongmi doctor` 保留，只来自检摘要；`/zongmi status` 不变；帮助与提示里的「详查 /zongmi doctor」统一改成「/zongmi」
- **门禁第二次硬闯不再空转**：自动补开工单后本次直接放行（之前还会再拒一次、要第三次才放行）
- **`/zongmi release redline:<id>` 校验红线条目**：不存在的 id 直接报错并列出可用红线，不再往 releasedRedlines 写垃圾
- **`probePackages()` 能发现 DSH 已启用插件了**：扫 `profiles/*/package.json` 的 bundles，只列已启用的第三方包（跳过 `@deepseek-ai/*`、自己、旧 dsh-zongmi）；扫描结果缓存 60 秒，不再一次缓存到永远
- **自检工具文案**：宿主改为 `dshGo 桥（Maple Code / DSH-Go）` / `DSH / 其他（无 dshGo 桥）`；末尾停用说明不再只写 Maple Code
- **`zongmi_brief` 与 schema 对齐**：`tasks.items` 支持字符串或对象（anyOf）；goal 描述改为「可省，缺省用用户最近一条消息」；开工门禁说明补上 DSH 工具名（bash/pwsh/write/edit/apply_patch/web_fetch 等）
- **`zongmi_review` 复核单**：去掉单独那行 `subagent_type`（DSH 没有这个参数），只在首行说明 Maple Code 才传它
- 版本号 7.1.0-ciyuan.17；其余行为不变

### 7.1.0-ciyuan.16：`/zongmi` 一条就看清装没装好

- `/zongmi`（不带子命令，等同 status）末尾加一行：`版本 7.1.0-ciyuan.16 · 工具 17 个 · 自检 ✓（详查 /zongmi doctor）` —— 不用记 doctor 也能一眼确认版本和部件状态
- 其余不变


### 7.1.0-ciyuan.15：并入 6 个修复（红线引号漏拦 / 调度单漏动态插件 / 旧包误列 / 设置热读取 / 门禁计数不落盘 / 复核单 DSH 写法）

- **内置红线带引号漏拦（安全）**：`arguments` 是 JSON 文本，引号被转义成 `\"`；`matchRedline` 同时匹配原文与反转义文本，并且允许根目录被引号包围（`rm -rf "/"` 这类写法也拦）
- **`zongmi_orchestrate` 动态发现的插件不出现在调度单**：`formatOrchestration` 把 `extras` 里未在目录中的包也列进顺序
- **旧包 dsh-zongmi 被当已装插件列出**：`probePackages()` 跳过同源旧包
- **设置热读取在没 inject settings 时永远失效**：`liveConfig()` 先用 `ctx.get('settings')`（cordis 免 inject 读取），再回退 `ctx.settings` / config
- **门禁计数 `gateHits` 不落盘**：第一次被拦后保存状态，重启后「第二次硬闯自动补开工单」仍生效
- **`zongmi_review` 复核单只教 Maple Code 的 subagent_type**：同时写明 DSH 主机用 description + prompt（无 subagent_type）
- 测试 204 → 208（红线路引号、DSH 复核单、extras 调度、gateHits 落盘）


### 7.1.0-ciyuan.14：把「台账 / 账本」这类词从提示词和文档里清掉

- 系统提示、PORTABLE、adapters、README、DESIGN 里所有「台账 / 账本」字眼删掉，换成大白话（任务清单 / 任务进度）；不改任何行为
- 起因：用户明确说过不要这些词，上一轮回复里又冒出来了


### 7.1.0-ciyuan.13：防「任务清单停在旧任务」

- 每轮提醒（agent/pre-step）新增：还有未完成任务且任务清单 ≥30 分钟没更新 → 提醒「做完的马上 zongmi_task 结掉、整轮收尾 zongmi_close，别让面板还挂着旧任务」
- 起因：改名/DSH/体验升级/发版这几轮一直没走总秘开单流程，面板停在 12-31 的旧开工单（T1/T2 0/2）——把任务清单补齐，这版防复发


### 7.1.0-ciyuan.12：npm pack 打包，修 dshGo「从本地导入」报「请选择由 npm pack 生成的 .tgz 插件包」

- 发布 tgz 改用 `npm pack` 产物（tar 条目 mtime 固定 1985-10-26、无目录条目、npm 条目顺序）。DSH-Go App（`io.github.ccch1mneyyy.dsh_app`）的「从本地导入」按 Dart 侧校验只认这种；手工 `tar czf` 的包（带目录条目、当前 mtime）会被拒
- `package.json` 的 `files` 增补 `README-电脑端.md`、`install.sh`、`install-dsh.sh`、`install-dsh.ps1`、`plugin-entry.json`，npm 包里内容与之前手打包一致（22 条）
- Release 资产精简为两个：`ciyuan-zongmi-<v>.tgz`（npm pack；Maple Code 导入 / DSH-Go 从本地导入 / DSH 桌面通用）和 `ciyuan-zongmi-<v>-pc.zip`（电脑端整套）；删掉 `-dsh.tgz`（易误选成它才报那个提示）
- README 补：DSH-Go App 本地导入怎么装 + 「请选择由 npm pack 生成的 .tgz 插件包」的 FAQ


### 7.1.0-ciyuan.11：改名 ciyuan-zongmi + DSH 电脑端 + 体验升级

- **改名**：仓库、包名、技能、面板 id、存储命名空间全部去掉 `dsh-` 前缀 → `ciyuan-zongmi`
- **DSH 0.3 电脑端适配**：
  - 门禁/操作权/红线集补上 DSH 工具名（`bash` `pwsh` `write` `edit` `apply_patch` `web_fetch` `subagent_fork` `run_code` …）
  - 没有 `dshGo` 时状态改存本地文件 `~/.dsh/ciyuan-zongmi/`（重启不丢），`doctor` 显示宿主与存储类型
  - `commands` 从顶层 inject 改成 `ctx.inject(['commands'], …)` 局部注入，`/zongmi` 兼容两种 handler 签名（Maple Code 的 invocation 对象 / DSH 字符串+ctx）
  - 配置改用标准 `~standard.validate` 且空对象不再覆盖默认值
  - 去掉 `@deepseek-ai/schemastery` peer 依赖；新增 `engines.node >= 20`
- **体验升级**：
  - 门禁不死锁：模型第一次被门禁提醒后还硬闯（第 2 次）→ 自动补一张最小开工单并放行
  - `zongmi_brief` 的 `goal` 可省（默认用用户最近一句话）
  - 状态/面板新增「下一步」提示（`nextHint`），胶囊显示任务进度（在办 1/3）
  - 面板/状态里「拦下 → 下一步该干什么」一句话直达（如 `/zongmi release V1`）
- **发布物**：`ciyuan-zongmi-<ver>.tgz`（Maple Code 导入）、`-dsh.tgz`（DSH 电脑端）、`-pc.zip`（电脑端整套 + Windows/Linux/Mac 脚本）
- 发布前清理：删除 142 个已退出的 runtime 目录、proot /tmp 临时文件、workspace 旧备份与旧包


### 7.0.0-ciyuan.10：DSH 0.3 兼容修复（实机排查）

- **插件根本加载不了**：顶层 `import Schema from '@deepseek-ai/schemastery'` 在本地链接安装时解析不到宿主 node_modules → 改为零外部依赖的标准 Schema `Config`（宿主仍按 `~standard.validate` 校验配置）
- **系统提示每次组装都抛错**：`systemPrompt.section` 的 `text` 写成 `async`，宿主同步取字符串后 `.trim()` 崩（appErrors 里 session/OtherError 的来源）→ 改为同步函数；会话摘要改读内存缓存（已加载才带，未加载时后台预取）
- **17 个工具全部注册失败**：DSH 0.3 的 `tools.register` 要求 `output { schema, render }`，旧代码没写 → 全部补上纯文本输出声明
- **`/zongmi` 所有命令报「当前没有会话」**：命令回调的 invocation 只有 `agent`，没有 `session` / `scope` → 改从 `invocation.agent.session.id` 取会话 ID
- **`dshGo` 可选化**：顶层 inject 去掉 `dshGo` / `settings`，before-send、面板、胶囊改在 `ctx.inject(['dshGo'], …)` 里注册，无桥主机也能加载插件
- **并发读会话竞态**：`loadSession` 先查 cache 会把「未加载占位状态」返回给并发调用者 → 先查 loadPromises，再查已加载缓存
- **内置红线单次放行没消耗**：`/zongmi release redline:<id>` 放行一次后仍永久生效 → 命中后立即从 `releasedRedlines` 移除
- 面板步骤状态改用视图 schema 规范值（current/todo/failed）；文本 tone 只用 muted；胶囊图标 `sparkles` → `sparkle`；pre-step 注入消息补 `id`；package.json 补 `engines.dsh`

### 7.0.0-ciyuan.9：修「导入插件包」的归档格式（真机验证）

- 导入器只认 `package/` 开头的归档：`package/package.json`、`package/index.js`…
  - `./index.js`（7.0-ciyuan.4~8）被拒：`归档包含无效的包路径：./index.js`
  - 外包一层 `dsh-zongmi-x/`（7.0-ciyuan.3）也被拒
  - 归档路径里任何一段以 `.` 开头、含空格、`..`、保留名都会被拒（所以不能带 `.gitignore`）
- 版本号必须是严格 semver（`major.minor.patch`）：`7.0-ciyuan.x` 不合法 → 改成 `7.0.0-ciyuan.x`
- 发布包改为 `package/` 前缀；本地包目录部署方式不变


### 7.0.0-ciyuan.9：权限生效 + 门禁收口（复查修复）

- `/zongmi revoke` 以前只改显示、不拦工具 → 现在 guard 真拦：
  - 收回执行权（`revoke` / `revoke exec`）→ 所有动手类工具（terminal、terminal_job、write_file、edit_file、subagent、fetch_url、web_search、browser_use、generate_image）被拒
  - 收回操作权（`revoke operate`）→ terminal / terminal_job / write_file / edit_file 被拒；联网与只读工具仍放行
- `authLine` 与 `/zongmi authority` 分开显示两项权限（只收回操作权时不再误显示「操作权✓」）
- `zongmi_decide` / `zongmi_close` 不再顺手把会话标成已开工（只有 `zongmi_brief` / `zongmi_status` 登记开工）
- DESIGN.md 章节顺序修正

### 7.0-ciyuan.7：README 重写

- README 改成读者视角：30 秒上手、场景表（遇到什么它会怎么做）、执行权与操作权说明、两种安装方式（导入插件包 / 手动放）、命令表、工具表、FAQ（dsh 前缀 / 两个条目 / 与总管顾问共存 / 会不会乱改 / 跨软件使用）、文件说明、许可与署名
- 版本号统一为 7.0-ciyuan.7

### 7.0-ciyuan.6：执行权 + 操作权

- 总秘获得执行权与操作权（默认 full）：可直接拍板并动手（文件/终端/插件/配置/网络/任务清单），不必再问「要不要做」；不可逆、对外生效仍先确认
- 新命令：`/zongmi authority` 查看权限；`/zongmi grant [exec|operate]`、`/zongmi revoke [exec|operate]` 授予/收回；配置项 `authority=full|ask`
- 修复：其他 zongmi_* 工具不再解锁开工门禁（只有 brief/status 登记开工）；重复 brief 不再重复堆任务；brief 复述以本次 goal 为准；提示与门禁不再要求调旧总管/旧顾问
- 版权：LICENSE / package.json / 源码头 / README 全部归 huixinzhi（MIT）

## 设计原则

1. **少而精**：从 32 个工具砍到 19 个，去掉多余的（契约/回测/质询/欠账/经验库/健康分/能力分/战报/盯梢/复盘等）与重复入口。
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

# 总秘（dsh-zongmi）设计文档

> 版本：1.0.0-maple.1 ｜ 宿主：Maple Code 3.1.5 dsh-go 插件宿主
> 一句话：总秘 = 总管 + 顾问 + 拍板决定 + 一票否决 + 预测延伸 + 插件总调度；会话默认强制开启，插件不停它就一直在线。

## 1. 定位与硬约束

- 新对话**默认自动生效**：系统提示、每轮 pre-step 提醒、开工门禁全部无条件注入。
- **没有任何会话级关闭命令**（`/zongmi off` 只回「不可关闭」）；插件设置里也没有 enabled 开关。
  唯一停用方式：用户在 Maple Code「设置 → 插件」里禁用/卸载 `dsh-zongmi` 插件本体。
- 所有能力只落在宿主真实接口：`systemPrompt.section`、`tools.register`、`tools.guard`（同步强制力）、
  `ctx.on('agent/pre-step')`、`ctx.on('session/event')`、`ctx.on('tools/result')`、
  `ctx.dshGo.onBeforeSend`、`ctx.dshGo.panel/strip/storage`、`ctx.commands.register`、`ctx.settings`、`ctx.get('skills').register`。

## 2. 六权合一

| 权力 | 落地 | 强制力 |
|---|---|---|
| 总管（拆任务/验收/记忆） | `zongmi_task`、`zongmi_memory`、面板、胶囊 | 任务台账持久化，结项检查缺口 |
| 顾问（独立审阅） | `zongmi_review` → 任务单交 subagent(team-reviewer) → `zongmi_review(record)` | 未审阅/审阅 reject 时 pre-step 提醒；reject 阻断结项结论 |
| 决定权（拍板） | `zongmi_brief` / `zongmi_decide` 写入「生效决定」 | guard 强制：命中 forbid 词的工具调用直接拒绝；偏离须先 `zongmi_decide` 留痕 |
| 一票否决权 | `zongmi_veto`（soft/hard）+ 内置硬红线 | `tools.guard` 同步拦截：命中即拒绝；soft 可凭新证据 override 留痕，hard 只能用户 `/zongmi release` |
| 预测性 | `zongmi_predict` + 内置 playbook（12 类关键词自动补全预测/延伸） | 每轮 pre-step 提醒未闭环预测；`zongmi_close` 复盘命中率 |
| 插件总调度 | `zongmi_orchestrate` + 内置插件目录 + 包目录动态探测 | 系统提示写明各插件入口/冲突；输出调用顺序与冲突提醒 |

## 3. 工具（12 个，`zongmi_*`）

`zongmi_status`、`zongmi_brief`、`zongmi_decide`、`zongmi_veto`、`zongmi_task`、`zongmi_review`、
`zongmi_predict`、`zongmi_orchestrate`、`zongmi_memory`、`zongmi_profile`、`zongmi_close`、`zongmi_doctor`。

## 4. 强制机制

### 4.1 开工门禁
- 本会话第一次调用任何 `zongmi_*` 即 `bootstrapped=true`。
- 主会话（systemPrompt/pre-step 见过的 sessionId）未登记时，guard 拦下：
  `terminal, terminal_job, write_file, edit_file, subagent, fetch_url, web_search, browser_use, generate_image`。
- 拒绝文案：「先 zongmi_brief（+ 兼容旧总管 master_status）」。只读工具、`zongmi_*`、`master_*`、`advisor` 不拦。
- 子代理（`exec.parent` 或非主会话）直接放行，避免递归死锁；guard 异常一律 fail-open。

### 4.2 否决拦截
- 条目 `{id, kind: soft|hard, tool[], match[], reason, status}`；命中 = 工具匹配（空=任意非总秘工具）且参数文本（JSON 串 ≤8000 字）含 match 词（子串或 `/regex/flags`）。
- soft 可由 `zongmi_veto(action="override", id, evidence)` 解除并计入审计；hard 只能 `/zongmi release <id>`（命令通道，用户操作）。
- 内置硬红线（redline 配置默认开）：`rm -rf /`、`--no-preserve-root`、`mkfs.*`、`dd of=/dev/block|mmcblk`、`fastboot erase|flash`、`wipe data`、`fdisk/parted /dev/...`；只能用户 `/zongmi release redline:<id>` 本会话单次放行。

### 4.3 决定约束
- `zongmi_brief`/`zongmi_decide` 的 `forbidden[]` 进入生效决定；guard 对非总秘工具做关键词命中即拒绝，提示「先 zongmi_decide 改判」。

### 4.4 每轮提醒与上下文
- `agent/pre-step`（step 1）：未开工→注入【总秘开工门禁】；已开工且有未完成任务/未闭环预测/活跃否决/待审/审阅 reject→注入 ≤1 行【总秘·回合提醒】。
- 系统提示 section `dsh_zongmi_role`（order 5500）每轮注入守则 + 实时状态（决定/任务/预测/否决/审阅/用户原话）+ 用户偏好档案 + 附加说明。
- `session/event user/message` 与 `onBeforeSend`（300ms 预算、只做同步轻记录）双通道记录用户原话与轮次；危险措辞（格式化、清空所有、rm -rf /…）触发 confirmPrompt 让用户确认，不拦截。
- 不注册 `dshGo.onEvent`，避免占用每事件 2 个 listener 的配额（advisor 已占 turn.completed）。

### 4.5 审阅闭环
- `zongmi_review`（brief）返回审阅任务单；`zongmi_review(action="record", verdict, summary)` 记录 R 编号；reject 必须在整改后复验，`zongmi_close` 检测到 reject 或缺审阅会判「还不能交付」。
- 系统提示每 reviewEverySteps 轮提醒审阅。

## 5. 预测与延伸
- `lib/playbook.mjs`：12 类任务（插件/代码/网页/文件/安装/网络/逆向/渗透/写作/性能/提示词/游戏）内置预测 + 延伸建议 + 3 条通用兜底；`suggestPredictions(text, 8)` 合并去重。
- `zongmi_brief` 自动合并手动预测与 playbook 预测（上限 24 条/P）、延伸建议（≤10 条）；`zongmi_predict` 逐条 hit/miss；`zongmi_close` 给出命中率与未闭环列表。

## 6. 插件衔接
- `lib/catalog.mjs`：13 个内置目录项（dsh-zongmi、dsh-pentester、dsh-reverse-suite、ocr-tools、modsearch、modlens、dsh-master、dsh-advisor、dsh-context、dsh-output-styles、dsh-purge-community、dsh-permission-rules、ai-fiction-writer），含触发词、入口、冲突备注。
- `probePackages()` 尝试扫描 `/root/.maple-plugins/packages`（node --permission 拒绝时静默回退内置目录）。
- `zongmi_orchestrate(task)` 输出「插件协同调度单」：推荐顺序、入口、冲突提醒（dsh-master 双门禁兼容、dsh-advisor 重叠、dsh-pentester 网关优先）。
- 系统提示与 brief 输出提示优先调用现成插件与技能（skills_list/skills_read）。

## 7. 降 bug / 降出错 / 兼容
- 存储：按会话 scope `storage.session(sid).get/set('state')`；全局 `profile`。单值 ≤64KB：`shrinkState` 超 52KB 逐级裁剪；全部读写 try/catch；损坏数据 `normalizeState` 归一化；next 编号自动修复。
- 宿主 API 逐个 try/catch 降级；所有导出文本 clip + 控制字符清洗；错误信息友好。
- guard 全程同步、只读内存镜像、异常 fail-open；storage 写入串行链 `saveChain`。
- 独立提示节 order 5500，不覆盖其他插件；面板/胶囊/命令/技能注册失败只记日志不影响加载。
- 兼容 dsh-master 门禁（第一次并行调 `zongmi_brief` + `master_status`）、dsh-advisor（统一 zongmi_review）、dsh-pentester（按网关提示放行，不绕过）。
- 用户决定（2026-12-31）：dsh-master 与 dsh-advisor 保留作备用，不禁用；总秘系统提示已写明「备用插件」段，两套并存时以总秘为准，不重复调用旧工具。

## 8. 面板 / 胶囊 / 命令 / 设置
- 面板「总秘」（session.tab / features / chat.panel）：强制开启状态、生效决定、任务、活跃否决（带「解除」按钮）、未闭环预测、最近审阅、devlog、偏好、命令提示。
- 胶囊（composer.strip，≤24 字）：`总秘 待命` / `总秘 待开工` / `总秘 否决N` / `总秘 待整改` / `总秘 任务N` / `总秘 预测N` / `总秘 已拍板` / `总秘 在线`。
- 命令 `/zongmi`：status | brief [目标] | decide <文本> | veto <关键词>|<原因> | release <Vn|redline:id> | predict <文本> | orchestrate [任务] | review | memory <文本> | profile [add|list|remove] | close | doctor | help；**无 off**。
- 设置（热更新，无 enabled 开关）：`reviewEverySteps`(4)、`reviewer`(team-reviewer)、`instructions`、`autoExtend`(true)、`redline`(true)。

## 9. 验收
- mock 宿主测试 `/workspace/zongmi/test-host.mjs` 全过：门禁、放行、子代理放行、未加载会话放行、否决 soft/hard/override/release、红线与放行、决定 forbid、任务/审阅/结项、预测、衔接调度、偏好跨会话、命令（含 off 拒绝）、beforeSend 危险词、session/event 轮次、面板/胶囊、存储裁剪。
- 部署：uuid 包目录 + `.maple-package.tgz` + 备份后的 `plugins.json` 条目；重启 Maple Code 生效。

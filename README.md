# 总秘 · dsh-zongmi

> 总管 + 顾问 + 决定权 + 一票否决权 + 预测与延伸 + 插件总调度，六权合一的 Maple Code 插件。
> **新对话默认自动开启；没有关闭命令；唯一停用方式：设置 → 插件里禁用或卸载 `dsh-zongmi` 本体。**

## 它做什么

- **开工门禁（强制）**：主会话第一次调用高影响工具（terminal / 写文件 / subagent / 联网等）前，必须先 `zongmi_brief`（或 `zongmi_status`）登记开工，否则被 `tools.guard` 拒绝。
- **拍板决定权**：`zongmi_brief` / `zongmi_decide` 写入「生效决定」与禁止关键词；后续动作服从，偏离先改判留痕；禁止词由 guard 强制拦截。
- **一票否决权**：`zongmi_veto`（soft / hard）→ guard 同步拦下命中工具调用；soft 可由总秘凭新证据 `override` 留痕解除，hard 只能用户 `/zongmi release <id>`。内置硬红线（根级删除 rm -rf /、mkfs、dd 写块设备、fastboot erase 等）默认开，只能用户 `/zongmi release redline:<id>` 单次放行。
- **预测与延伸**：`zongmi_brief` 按任务关键词用内置 playbook 自动补全预测（12 类任务的风险 + 对策）与延伸建议；`zongmi_predict` 逐条 hit/miss 验证，`zongmi_close` 复盘命中率。
- **顾问审阅闭环**：`zongmi_review` 返回审阅任务单 → subagent（默认 team-reviewer）独立审阅 → `zongmi_review(action="record")` 记录 pass/conditional/reject；reject 不得硬交付。
- **插件衔接**：`zongmi_orchestrate` 按任务匹配已装插件（dsh-pentester、dsh-reverse-suite、ocr-tools、modsearch、modlens、dsh-master、dsh-advisor 等）给出入口、顺序与冲突提醒（如与 dsh-master 双门禁的兼容做法）。
- **总管台账**：`zongmi_task`（add/update/list/review）、`zongmi_memory`（devlog）、`zongmi_profile`（跨会话用户偏好档案，自动注入后续会话）。
- **每轮提醒**：`agent/pre-step` 注入开工门禁或回合提醒；系统提示实时注入生效决定、任务/预测/否决/审阅状态与用户偏好。
- **界面**：原生「总秘」面板（决定、任务、否决、预测、审阅、解除否决按钮）、输入框胶囊（总秘 待开工/否决N/任务N/已拍板…）、`/zongmi` 命令。

## 工具（12 个）

| 工具 | 用途 |
|---|---|
| `zongmi_status` | 状态总览（调用即登记开工） |
| `zongmi_brief` | 开工决策单（goal/intent/decision/options/tasks/forbidden/acceptance/plugins；predictions/extensions 自动补全） |
| `zongmi_decide` | 拍板 / 改判（偏离生效决定前必须调用） |
| `zongmi_veto` | 一票否决 add / list / override(soft) / release(soft) |
| `zongmi_task` | 任务台账 add / update / list / review |
| `zongmi_review` | 顾问审阅：brief 拿任务单；record 记录 verdict+summary |
| `zongmi_predict` | 预测 add / hit / miss / list |
| `zongmi_orchestrate` | 插件协同调度单 |
| `zongmi_memory` | devlog add / list |
| `zongmi_profile` | 用户偏好档案 add / list / remove（跨会话） |
| `zongmi_close` | 结项复盘（任务/审阅/预测命中率/缺口） |
| `zongmi_doctor` | 自检（guard/pre-step/beforeSend/面板/胶囊/存储/目录） |

## 命令 `/zongmi`

`status`｜`brief [目标]`｜`decide <文本>`（用户拍板）｜`veto <关键词>|<原因>`（用户硬否决）｜`release <Vn|redline:id>`｜`predict <文本>`｜`orchestrate [任务]`｜`review`｜`memory <文本>`｜`profile [add|list|remove]`｜`close`｜`doctor`｜`help`

**没有 `off`**：`/zongmi off` 只会回复「总秘不可关闭」。

## 设置（热更新）

- `reviewEverySteps`（默认 4）：每 N 轮提示一次顾问审阅
- `reviewer`（默认 team-reviewer）：审阅子代理类型
- `instructions`：附加总秘说明
- `autoExtend`（默认 true）：自动预测与延伸
- `redline`（默认 true）：内置硬红线

## 安装与生效

- 包目录：`/root/.maple-plugins/packages/<uuid>/`，注册表 `plugins.json`（改动前先备份）。
- 改插件或首次安装后需**重启 Maple Code** 生效。
- 卸载：设置 → 插件里禁用/卸载 `dsh-zongmi`（这是唯一关闭方式）。

## 兼容提示（总管和顾问作备用保留）

- 用户已决定：`dsh-master`（旧总管）与 `dsh-advisor`（旧顾问）**全部保留、作备用**，不禁用。日常以总秘为准。
- 首次开工同轮可顺手并行调 `master_status` 满足旧总管门禁；旧 advisor / 旧 master_* 不必重复调用，两套提醒并存时以总秘为准。
- 与 `dsh-pentester` 拦截网关并存：命中时按其提示 `/pentest allow <规则id>` 或换合规做法。
- 本插件不占用 `onEvent` 监听配额（用 `session/event` + `before-send`），不覆盖其它插件提示节（自有 `dsh_zongmi_role`，order 5500）。

# 总秘 · ciyuan-zongmi

给 AI 会话配一个**能拍板、能动手、会挑毛病**的中枢。

它把「先听懂你 → 给判断和方案 → 直接干完 → 交前复核 → 给下一步」固化为一套可重复的工作方式。

同一份包，四个地方能用：**Maple Code（手机）**、**DSH-Go App（手机）**、**DSH 桌面 / CLI（电脑）**，以及任何别的 AI 软件（用 `PORTABLE.md` 提示词）。

当前版本：`7.7.0-ciyuan.4` · 许可：MIT

---

## 快速开始

### 手机：Maple Code / DSH-Go App

1. 下载安装包 [ciyuan-zongmi-7.7.0-ciyuan.4.tgz](https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v7.7.0-ciyuan.4/ciyuan-zongmi-7.7.0-ciyuan.4.tgz)，或在仓库根目录执行 `npm pack` 生成。
   - **Maple Code**：设置 → 插件 → **导入插件包** → 选它。
   - **DSH-Go App**：设置 → 插件 → 已安装 页顶部 **从本地导入** → 选它（只认 npm pack 生成的 `.tgz`，不要选 zip）。
2. 重启（Maple Code 重启 App；DSH-Go 按提示重启本机引擎）。
3. 正常说话就行，例如「把插件界面上的英文换成中文」。

输入框上会出现一个 **总秘** 胶囊（带任务进度），点开是指挥台面板（下一步、当前方案、做到哪、拦下了什么）。不用记命令；想手动指挥时用 `/zongmi <子命令>`。

### 电脑：DSH 桌面 / CLI

和手机端是同一份代码。解压安装包得到 `package/`，再按 [README-电脑端.md](README-电脑端.md) 操作：Mac/Linux 跑 `install-dsh.sh`，Windows 跑 `install-dsh.ps1`。

| 你在哪用 | 安装包 | 怎么装 |
|---|---|---|
| Maple Code（手机） | `ciyuan-zongmi-7.7.0-ciyuan.4.tgz` | 设置 → 插件 → 导入插件包 |
| DSH-Go App（手机） | 同一个 `.tgz` | 设置 → 插件 → 已安装 → 从本地导入 |
| DSH 桌面 / CLI（电脑） | 解压后的 `package/` | `install-dsh.sh` / `install-dsh.ps1` |

电脑端没有 `dshGo` 时，总秘自动把状态存在 `~/.dsh/ciyuan-zongmi/`，重启不丢；门禁、否决、红线照常生效。胶囊和面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有；纯 DSH 桌面 / CLI 没有）。

---

## 核心功能

### 1. 先听懂再动手：内嵌提问引导

- `zongmi_clarify`：`ask` 生成最多 5 个问题（目标、交付物、范围限制、验收标准、注意事项），每个带推断选项与任务说明草稿；`answer` 写入你的回答并确认任务说明；`show` / `skip` 查看或跳过。
- 需求模糊时，回合提醒会先走提问确认（`ask_user_question` / 卡片），确认后再用 `zongmi_brief` 开工。
- 确认后的任务说明自动进入 `zongmi_brief` 的目标、验收标准和范围限制。
- 若同时装了外部 `dsh-help-me-to-ask`：它已确认任务说明就直接采用，不重复问；未确认时优先走内嵌 `zongmi_clarify`。

### 2. 开工单：一句话目标，得到完整方案

| 场景 | 总秘的反应 |
|---|---|
| 你说「弄一下」（含糊） | 先复述「你要的是…，对吗？」，再给 2-3 个可能意思让你挑 |
| 你给明确任务 | 说清怎么干、为什么，然后直接干，不来回问「要不要做」 |
| 事情可能黄 | 拍板前先倒推「最可能怎么失败」，给早期信号和对策 |
| 有多个方案 | 按「见效快 / 成本低 / 风险小 / 可回退 / 长期值」打分，给推荐与改选条件 |

`zongmi_brief` 输出：我理解你要的 / 我的判断 / 拍板 / 做法 / 第一步 / 做完的标准 / 可能踩的坑 / 延伸。配套工具有 `zongmi_decide`（改判留痕）、`zongmi_premortem`、`zongmi_tradeoff`、`zongmi_reframe`、`zongmi_foresee`、`zongmi_predict`。

### 3. 守护与验收

- **操作否决**：`zongmi_veto` 拦下含关键词的工具调用；根级删除、格式化、刷机分区等硬红线直接拦下，并说明原因和替代做法。`/zongmi release <id>` 解除某条否决或单次放行红线。
- **任务清单**：`zongmi_task` 记录任务与验收（只凭实际产物）。本批完成后再提新要求，从 0/1 重新开始；执行中用「再加…」「另外…」可追加要求；「继续」不新建任务；历史任务可 `list` 查询。
- **独立复核**：`zongmi_review` 交给独立第二模型复核，不通过不交付。
- **结项检查**：`zongmi_close` 汇总做完多少、复核结论、拦下的操作，判断能不能交付。

### 4. 上下文与记忆

- `zongmi_context`：看占用（`status`）、保存摘要（`compact`，≤450 字）、检索摘要 / 记忆 / 任务（`search`）、读回（`recall`）、清空（`clear`）。
- 上下文占用达到 100k tokens（`warnTokens` 可配置）时，每轮结尾的「延伸」会额外提醒用 `/compact` 压缩。
- 压缩入口：会话空闲时点面板的「压缩上下文（/compact）」按钮直接走宿主 `/compact` 指令；开始后自动防重复点击，完成后重新测量占用，显示「上一占用 → 新占用」与「第 N 次」。
- `/zongmi context compact` 只保存本地摘要，不缩短历史；要真正缩减上下文，用宿主 `/compact`。
- `zongmi_memory` 记会话备忘；`zongmi_profile` 记长期偏好（跨会话生效）；`zongmi_export` 导出通用提示词。

### 5. 团队与插件调度

- `zongmi_orchestrate`：按任务关键词给出插件调度单（推荐插件、入口、顺序、冲突提醒）。
- **AgentTeams 衔接**：已安装 `@nanmicoder/dsh-agent-teams` 且任务较复杂（≥3 个待办，或原话含团队 / 并行 / 分工等）时，总秘会提示用 `agent_teams_create`：先排成员与任务依赖图（`approval="required"`），本轮只出计划等批准，批准后由成员执行，最后用 `zongmi_task` / `zongmi_review` 验收。不能同轮批准。
- **提问引导插件**：`dsh-help-me-to-ask` 可搭配使用，规则见「先听懂再动手」。
- 不调用旧总管（`dsh-master`）和顾问（`dsh-advisor`），互不干扰。

### 6. 下载与实时任务

- `download_file`（内置下载器，移植自 dsh-live-task-progress，MIT）：后台下载 HTTP(S)、并行分段（默认 32 连接，1-256）、断点续传（`.part` / `.resume.json`）、SHA-256 校验、覆盖保护。
- 进度写入宿主 jobs，实时任务卡最多展示 5 条当前会话任务。
- `/tp-download pause|resume <job-id>` 暂停 / 继续单个下载；`pause-all` / `resume-all` 控制全部。

### 7. 每轮收尾

- 结尾固定 5 条「延伸」：前 3 条是下一步、还能加什么、可能踩的坑；后 2 条是用户下一步推演（只作推测）。

---

## 命令速查

`/zongmi` 后跟子命令：

| 命令 | 作用 |
|---|---|
| `status` | 状态总览：下一步、方案、任务进度、拦下的操作、最近复核 |
| `brief [目标]` | 记下目标，让助手先开工 |
| `decide <文本>` | 你直接拍板，覆盖当前方案 |
| `veto <关键词>\|<原因>` | 添加用户硬否决（含关键词的工具调用会被拦下） |
| `release <Vn\|redline:id>` | 解除某条否决 / 单次放行内置红线（本会话） |
| `predict <文本>` | 记一条预测，事后回来对答案 |
| `orchestrate [任务]` | 看这类活该用哪些已装插件 |
| `review` | 最近一次独立复核的结论 |
| `memory <文本>` | 记一条会话备忘 |
| `profile add <文本>` / `list` / `remove <id>` | 长期偏好（跨会话） |
| `close` | 结项检查：能不能交付 |
| `understand [原话]` | 复述并拆解某句话的含义 |
| `tradeoff a\|b\|c` | 多方案打分 |
| `premortem [事]` | 事前验尸：先想怎么黄 |
| `reframe [事]` | 升维：往上问一层 |
| `foresee [原话]` | 推演用户接下来可能的行为与操作（仅作推测） |
| `context [status\|compact <要点>\|search <词>\|recall\|clear]` | 上下文管理 |
| `export` | 导出通用总秘提示词 |
| `authority` | 查看权限（执行权 / 操作权） |
| `grant [exec\|operate]` | 授予执行权 / 操作权（默认已全授） |
| `revoke [exec\|operate]` | 收回执行权 / 操作权 |
| （不带子命令） | 自检 + 状态总览（等同 `doctor` + `status`） |
| `doctor` | 只输出自检摘要 |
| `help` | 全部命令 |

- `/zongmi off` 无效：总秘在本会话里关不掉；唯一停用方式是在 App 设置 → 插件里禁用或卸载 `ciyuan-zongmi` 本体。
- 下载控制命令：`/tp-download pause|resume <job-id>`、`/tp-download pause-all|resume-all`。

---

## 工具一览（21 个）

| 工具 | 一句话 |
|---|---|
| `zongmi_brief` | 开工单：听懂、判断、拍板、任务、做完的标准 |
| `zongmi_clarify` | 需求确认：`ask` 出问题与任务说明草稿，`answer` 确认，`show` / `skip` |
| `zongmi_status` | 当前状态（第一行是「下一步」） |
| `zongmi_decide` | 改方案（留痕） |
| `zongmi_veto` | 拦操作 / 解除拦操作 |
| `zongmi_task` | 任务清单与验收（只凭实际产物） |
| `zongmi_review` | 交独立第二模型复核 |
| `zongmi_predict` | 记预测，事后对答案 |
| `zongmi_premortem` | 事前验尸 |
| `zongmi_tradeoff` | 多方案打分 |
| `zongmi_reframe` | 升维 |
| `zongmi_understand` | 读懂你的话 |
| `zongmi_foresee` | 用户下一步推演 |
| `zongmi_context` | 上下文：占用、摘要、检索 |
| `zongmi_memory` | 会话备忘 |
| `zongmi_profile` | 长期偏好（跨会话） |
| `zongmi_orchestrate` | 调度其它插件 |
| `zongmi_close` | 结项检查 |
| `zongmi_export` | 导出通用提示词 |
| `zongmi` | 自检 |
| `download_file` | 后台下载 HTTP(S) 文件：并行分段、断点续传、SHA-256、实时进度 |

---

## 权限与红线

总秘默认拿到**执行权**（拍板并直接动手）和**操作权**（改文件、跑命令、改插件与配置、联网、任务清单）。它不会把「要不要做」抛回给你；只有不可逆或对外生效的动作（发布、删除、付款、公开）才先问一句。

随时可查、可收回：

```text
/zongmi authority      查看当前权限
/zongmi revoke exec    收回执行权 → 动手类工具全被拦下
/zongmi revoke operate 收回操作权 → 不能改文件/跑命令，只读和联网仍可用
/zongmi grant          重新授予
```

根级删除、格式化、刷机分区等不可逆操作有内置硬红线拦截；也可用 `/zongmi veto <关键词>` 禁止某类操作。

---

## 手动安装（Maple Code）

1. 解压后得到一堆文件（`index.js`、`package.json`、`lib/`、`adapters/`…），放进 Maple Code 的插件包目录，目录名用插件自己的 ID：

   ```text
   /root/.maple-plugins/packages/8757edfa-9b04-4de9-bd2f-bc59c8972a0a/
   ```

2. 在 `plugins.json`（`no_backup/plugins.json`）里加一条：

   ```json
   {
     "directory": "8757edfa-9b04-4de9-bd2f-bc59c8972a0a",
     "active": true,
     "local": true,
     "name": "ciyuan-zongmi",
     "version": "7.7.0-ciyuan.4",
     "settings": { "authority": "full" }
   }
   ```

3. 重启 Maple Code。

包里自带 `install.sh`，会帮你把文件拷到包目录；`plugins.json` 仍需手动合并（或直接用包里的 `plugin-entry.json`）。

---

## 常见问题

**Q：为什么仓库叫 ciyuan-zongmi？**
A：`ciyuan` 是这一版（自用版分支），功能上就是总秘。早期包名 `dsh-zongmi` / `zongmi-*` 已作废，新包一律 `ciyuan-zongmi-*`。

**Q：插件列表里为什么有两个跟总秘有关的条目？**
A：一个是插件本体（面板 + 胶囊 + 工具）；另一个是自带的速查技能「总秘速查」，只是一张给模型查工具用法的表，不参与运行。

**Q：会和我已装的总管（dsh-master）、顾问（dsh-advisor）冲突吗？**
A：不会。总秘不调用它们、不依赖它们；它们开着，各走各的，互不干扰。

**Q：它会不会自作主张把我的东西改坏？**
A：默认会动手（这是给它的权限）。但根级删除、格式化、刷机分区这类不可逆操作有硬红线拦截；也可以 `/zongmi revoke` 收回权限，或用 `/zongmi veto <关键词>` 禁止某类操作。

**Q：DSH 桌面 / CLI 上没有胶囊和面板？**
A：胶囊与面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有，纯 DSH 桌面 / CLI 没有）。工具、门禁、否决、红线、命令都正常；状态存在 `~/.dsh/ciyuan-zongmi/`。

**Q：DSH-Go App「从本地导入」提示「请选择由 npm pack 生成的 .tgz 插件包」？**
A：那个入口只认 npm pack 打的 `.tgz`（主包 `ciyuan-zongmi-7.7.0-ciyuan.4.tgz` 就是），不能选 `-pc.zip` 或别的压缩包。

**Q：放在别的 AI 软件里能用吗？**
A：能。`PORTABLE.md` 是通用版提示词；`adapters/` 里给了 Claude Code、Cursor、Codex、Gemini CLI、Cline、Windsurf 各自该放哪个文件。

---

## 版本记录

### 7.7.0-ciyuan.4

- 不改功能：回归测试启动时把 `DSH_HOME` 指到临时目录并登记 AgentTeams / 提问引导，干净环境 `node --test test/*.mjs` 7/7 全过（之前没装 AgentTeams 的机器会挂 1 项）。
- README 工具表补上漏掉的 `zongmi_clarify`；工具数口径改为 21 个（20 个 zongmi_* + download_file，后者需 jobs 服务才注册）。
- DESIGN 工具清单补 `zongmi_clarify` / `download_file`；index.js 头注释版本号对齐。

### 7.7.0-ciyuan.3

- 新增内嵌提问引导工具 `zongmi_clarify`（`ask` / `answer` / `show` / `skip`），确认后的任务说明自动进入 `zongmi_brief`。
- 衔接 AgentTeams：`zongmi_orchestrate` 收录 `@nanmicoder/dsh-agent-teams` 与 `dsh-help-me-to-ask`；复杂任务提示先审后跑，安装检测后自动提示。
- 面板「压缩上下文（/compact）」按钮直接走宿主 `/compact`，开始后防重复点击，完成后重新测量占用。
- 上下文达到 100k tokens（`warnTokens`）时，在每轮「延伸」外额外提醒用 `/compact`。
- 测试：`node --test test/*.mjs` 7/7 通过。

### 7.7.0-ciyuan.2

- 压缩入口改走 `/compact` 指令；100k 延伸提醒与多次压缩动态刷新。

### 7.7.0-ciyuan.1

- 修复跨轮任务进度和原生压缩结果反馈，增加回归测试。

### 7.5.0-ciyuan.1

- 上下文压缩 + 推演 + 子代理继承。

---

## 开发与测试

```bash
node --check index.js lib/*.mjs
node --test test/*.mjs
npm pack
```

版本号见 `package.json`、`plugin-entry.json`；构建标识 `BUILD_TAG` 当前为 `cap-c8`。

---

## 文件说明

| 文件 | 给谁看 |
|---|---|
| `README.md` | 你正在看的这份 |
| `DESIGN.md` | 维护者：结构与设计原则 |
| `PORTABLE.md` | 复制到别的 AI 软件用的通用提示词 |
| `adapters/` | 各 AI 软件的接入位置 |
| `install.sh` | Maple Code 一键拷贝脚本 |
| `install-dsh.sh` / `install-dsh.ps1` / `README-电脑端.md` | DSH 电脑端安装脚本与说明 |
| `index.js` / `lib/` | 插件本体 |

---

## 许可与署名

MIT License。Copyright (c) 2027 **huixinzhi** — <https://github.com/huixinzhi>

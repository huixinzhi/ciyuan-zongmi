# 总秘 · ciyuan-zongmi

和 AI 协作最累的地方，常常不是它不会，而是：你说「弄一下」，它不问就干；你说「改好了」，它没测就交；你让它顺手改个地方，它先问你「要不要我来改」。

总秘给 AI 会话加一套「像靠谱同事一样干活」的流程：先听懂，再判断，动手做完，交付前自己挑毛病，最后告诉你下一步。它不是另一个模型，而是一组提示词规则加工具，装进现有 AI 会话就能用。

同一份包可用于 **Maple Code（手机）**、**DSH-Go App（手机）**、**DSH 桌面 / CLI（电脑）**；其他 AI 软件可用 `PORTABLE.md` 的提示词。

当前版本：`8.0.0-ciyuan.10` · 许可：MIT

---

## 立场（先说清）

- 这是作者自用的总秘工作方式：默认全授执行权与操作权（`authority: full`），不提供「只读观察模式」；`/zongmi off` 无效，停用只能禁用或卸载插件。
- 每轮结尾 5 条「延伸」是固定的输出约定，不能关闭；`autoExtend` 开关只控制开工单时是否自动生成预测，不影响这 5 条。
- `PORTABLE.md` 是给别的 AI 软件的独立提示词，可自行修改；插件内置的 5 条延伸规则本身不读取它。
- 认同这套方式欢迎使用；想按自己的习惯改，请 fork。

---

## 它干活是什么样

**你说：「把界面的英文换成中文」**

- 没有它：可能直接开改，也可能先问你「要不要我改」「用哪种译法」，来回好几轮。
- 有总秘：先一句话复述「你要的是……，对吗？」确认没跑偏，说清改哪些文件、为什么，然后直接动手；做完回读验证，如实说做了什么、没做什么、还剩什么。

**你说：「弄一下」**

- 有总秘：不猜着干。先复述「你要的是……，对吗？」，再给 2-3 个可能意思让你挑，或生成带选项的问题让你选。
- 你确认后，任务说明写进开工单，后面都按它来。

## 能帮你省掉的事

| 你会遇到的 | 总秘的做法 |
|---|---|
| 需求说不清 | 先复述，再给 2-3 个可能意思或带选项的问题；确认后才动手 |
| 要选方案 | 按「见效快 / 成本低 / 风险小 / 可回退 / 长期值」打分，告诉你什么情况下该改选 |
| 怕做错事 | 根级删除、格式化这类危险命令直接拦；可按关键词禁掉某类操作；授权随时能收回 |
| 交付靠不靠谱 | 出复核任务单交给第二个模型，再记录结论；任务验收只认实际产物 |
| 不放心进度 | 每轮结尾 5 条「延伸」：下一步、还能加什么、可能踩的坑，以及你现在可能想做什么 |
| 判断靠不靠谱 | 预测记下、到点对答案，输出命中率与跨会话校准；未验证的 premortem 预测在结项前提醒 |
| 上下文越来越长 | 到 70k tokens 自动压缩；到 300k 额外提醒；面板有 /compact 按钮 |
| 活多人少 | 装了 AgentTeams 时，按任务量给派遣单（3-4 件 2 人、每 4 件 +1 人、封顶 7），先看计划、下一轮批准才执行 |

做不到的也写清楚：

- 判断、打分、预案、推演下一步都是基于文本规则的参考输出，不保证正确；
- 否决与红线按工具名和关键词匹配，不是完整安全扫描，没命中的操作拦不住；
- `zongmi_review` 只出复核任务单，要真的用 subagent 交给独立模型并记录结论才算复核；
- 写进文档的每项功能，都能在代码里找到对应的工具或规则。

---

## 快速开始

### 手机：Maple Code / DSH-Go App

1. 下载安装包 [ciyuan-zongmi-8.0.0-ciyuan.10.tgz](https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.0.0-ciyuan.10/ciyuan-zongmi-8.0.0-ciyuan.10.tgz)，或在仓库根目录执行 `npm pack` 生成。
   - **Maple Code**：设置 → 插件 → **导入插件包** → 选它。
   - **DSH-Go App**：设置 → 插件 → 已安装 页顶部 **从本地导入** → 选它（只认 npm pack 生成的 `.tgz`，不要选 zip）。
2. 重启（Maple Code 重启 App；DSH-Go 按提示重启本机引擎）。
3. 正常说话就行，例如「把插件界面上的英文换成中文」。

输入框上会出现一个 **总秘** 胶囊（带任务进度），点开是指挥台面板（下一步、当前方案、做到哪、拦下了什么）。不用记命令；想手动指挥时用 `/zongmi <子命令>`。

### 电脑：DSH 桌面 / CLI

和手机端是同一份代码。解压安装包得到 `package/`，再按 [README-电脑端.md](README-电脑端.md) 操作：Mac/Linux 跑 `install-dsh.sh`，Windows 跑 `install-dsh.ps1`。

| 你在哪用 | 安装包 | 怎么装 |
|---|---|---|
| Maple Code（手机） | `ciyuan-zongmi-8.0.0-ciyuan.10.tgz` | 设置 → 插件 → 导入插件包 |
| DSH-Go App（手机） | 同一个 `.tgz` | 设置 → 插件 → 已安装 → 从本地导入 |
| DSH 桌面 / CLI（电脑） | 解压后的 `package/` | `install-dsh.sh` / `install-dsh.ps1` |

电脑端没有 `dshGo` 时，总秘自动把状态存在 `~/.dsh/ciyuan-zongmi/`，重启不丢；门禁、否决、红线照常生效。胶囊和面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有；纯 DSH 桌面 / CLI 没有）。

---

## 六种能力

| 能力 | 它做什么 | 对应工具 |
|---|---|---|
| 判断 | 读懂你要什么，缺信息先问清楚 | `zongmi_clarify`、`zongmi_brief`、`zongmi_understand`、`zongmi_tradeoff`、`zongmi_premortem` |
| 拍板 | 定方案、列任务、验收、出复核任务单、结项 | `zongmi_decide`、`zongmi_task`、`zongmi_review`、`zongmi_close` |
| 否决 | 按关键词拦操作，危险命令直接拦 | `zongmi_veto`、`/zongmi release` |
| 预判 | 记预测、事后对答案，推演下一步 | `zongmi_predict`、`zongmi_foresee` |
| 延伸 | 每轮 5 条收尾；记备忘、长期偏好、摘要 | `zongmi_context`、`zongmi_memory`、`zongmi_profile`、`zongmi_export` |
| 调度 | 调度已装插件、按需派 AgentTeams、下载 | `zongmi_orchestrate`、`zongmi_agents`、`download_file` |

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

## 工具一览（22 个）

| 工具 | 一句话 |
|---|---|
| `zongmi_brief` | 开工单：听懂、判断、拍板、任务、做完的标准 |
| `zongmi_clarify` | 需求确认：`ask` 出问题与任务说明草稿，`answer` 确认，`show` / `skip` |
| `zongmi_status` | 当前状态（第一行是「下一步」） |
| `zongmi_decide` | 改方案（留痕） |
| `zongmi_veto` | 拦操作 / 解除拦操作 |
| `zongmi_task` | 任务清单与验收（只凭实际产物） |
| `zongmi_review` | 交独立第二模型复核 |
| `zongmi_predict` | 记预测、事后对答案；输出本会话命中率与跨会话校准 |
| `zongmi_premortem` | 事前验尸；可落成预测并到点提醒验证 |
| `zongmi_tradeoff` | 多方案打分 |
| `zongmi_reframe` | 升维 |
| `zongmi_understand` | 读懂你的话 |
| `zongmi_foresee` | 用户下一步推演 |
| `zongmi_context` | 上下文：占用、摘要、检索 |
| `zongmi_memory` | 会话备忘 |
| `zongmi_profile` | 长期偏好（跨会话） |
| `zongmi_agents` | AgentTeams 派遣：list / plan 生成先审后跑的派遣单 / learn 沉淀能力 |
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

## 诚实边界与成本

**否决（veto）在哪一层生效、拦不住什么**

- 生效位置：宿主的工具调用拦截钩子（`ctx.tools.guard`）——命中时返回拒绝原因，由宿主拦截这次调用；不是操作系统层或网络层沙箱。
- 匹配方式：按工具名 + 参数文本的关键词/正则匹配；参数里换种写法（编码、间接脚本、走别的工具名）可能绕过。
- 找不到主会话状态的非主会话：只检查内置硬红线，其他 veto 不生效（放行）。
- 结论：它是提醒层加轻量门禁，不是安全沙箱；需要硬隔离请自己配外部沙箱/权限。

**独立复核怎么工作、要不要额外花钱**

- `zongmi_review(brief)` 只生成复核任务单，不自己调用模型、不单独计费；真正复核由主模型按单调用 subagent 完成，模型与是否计费由你配置的宿主/子代理决定。
- 复核不通过（`record verdict=reject`）时，`zongmi_close` 会提示先整改再复验；插件不自动重试、不设超时，由调用方处理。
- 可以跳过复核（不调 subagent），但结项会提示「还没独立复核」。

**状态目录与卸载残留**

- 无 dshGo 桥的宿主（DSH 桌面 / CLI）：状态存在 `~/.dsh/ciyuan-zongmi/`，卸载插件不会删除它；要清干净：

  ```bash
  rm -rf ~/.dsh/ciyuan-zongmi/
  ```

- 带 dshGo 桥的宿主（Maple Code、DSH-Go App）：由宿主保存，卸载后是否保留按宿主行为。

**没有对照评估**

- 这是作者个人工作流偏好，没有做过「装与不装」的返工率、手动干预次数、平均完成时间对照评估；是否合你用取决于你的任务、模型与习惯。

**安装前预置配置**

`plugin-entry.json` 的 `settings` 可预置下面这些字段，默认值不变（都写进 `plugin-entry.json` 的 `publicConfig` / `schema`）：

| 字段 | 默认 | 说明 |
|---|---|---|
| `authority` | `full` | `full`=执行权+操作权全授；`ask`=动手前先请示 |
| `autoExtend` | `true` | 开工单时是否自动生成预测 |
| `redline` | `true` | 内置硬红线开关 |
| `reviewEverySteps` | `4` | 每几轮提醒一次复核 |
| `reviewer` | `team-reviewer` | 复核子代理名 |
| `warnTokens` | `300000` | 上下文达到多少 tokens 时额外提醒 `/compact` |

例：`"settings": { "authority": "ask" }`。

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
     "version": "8.0.0-ciyuan.10",
     "settings": { "authority": "full" }
   }
   ```

3. 重启 Maple Code。

包里自带 `install.sh`，会帮你把文件拷到包目录；`plugins.json` 仍需手动合并（或直接用包里的 `plugin-entry.json`）。

---

## 常见问题

这部分写给正在用它、或者打算用它的人。问题和答案都按实际行为写，看完能少踩坑；FAQ 收在这里，是希望用它的人觉得值得。

**Q：为什么仓库叫 ciyuan-zongmi？**
A：`ciyuan` 是「自己的」——作者想做一个属于自己的插件，构思完整后才动手；`zongmi` 就是字面意思的总秘：替你把关、拍板、干活的中心。

**Q：装完怎么确认总秘已经生效？**
A：看三处任意一处：输入框上方出现「总秘」胶囊（带任务进度，需要宿主有 dshGo 桥）；工具列表里有 `zongmi_status` 等 `zongmi` 开头的工具；回复会先复述你的要求再动手，结尾带 5 条「延伸」。也可以直接发 `/zongmi` 看自检和状态总览。

**Q：装完没变化，或者导入时被拒？**
A：先重启（Maple Code 重启 App，DSH-Go 重启本机引擎）。DSH-Go 的「从本地导入」只认 `npm pack` 生成的 `.tgz`，不要选 zip 或其他压缩包。仍不行就发 `/zongmi doctor` 看自检摘要。

**Q：它会不会不问我就改文件、跑命令？**
A：默认全授执行权和操作权：可逆、代价小的直接做；发布、删除、付款、公开等不可逆或对外生效的操作仍先问你。根级删除、格式化这类破坏性操作有内置硬红线，直接拦下，要单次放行得由你发 `/zongmi release redline:<id>`。

**Q：怎么收回权限或拦住某类操作？**
A：`/zongmi revoke` 把执行权与操作权一起收回（`/zongmi revoke exec` 只收回执行权，`/zongmi revoke operate` 只收回操作权），`/zongmi grant` 恢复全部；`/zongmi authority` 看当前权限。`/zongmi veto <关键词>|<原因>` 一票否决某类操作，命中的工具调用会被拦下。

**Q：想彻底停用总秘怎么办？**
A：总秘没有关闭命令（`/zongmi off` 无效）。到「设置 → 插件」里禁用或卸载 `ciyuan-zongmi` 即可。没有 dshGo 桥的宿主（电脑 DSH）状态存在 `~/.dsh/ciyuan-zongmi/`，卸载后不会自动删除，要彻底清掉可手动删这个目录；带 dshGo 桥的宿主（Maple Code、DSH-Go App）由宿主保存，卸载后是否保留按宿主行为。

**Q：会话状态、记忆和偏好存在哪？重启会不会丢？**
A：没有 dshGo 桥的宿主（例如电脑 DSH 桌面 / CLI）把状态存在 `~/.dsh/ciyuan-zongmi/`，重启不丢；带 dshGo 桥的宿主（Maple Code、DSH-Go App）由宿主保存。会话摘要、任务、记忆、偏好都在里面。

**Q：会和已装的 dsh-master（总管）、dsh-advisor（顾问）或其他插件冲突吗？**
A：不会。总秘不调用也不依赖它们，各走各的；总秘工具以 `zongmi` 开头（如 `zongmi_status`），另有 `download_file`。装了 AgentTeams 时，复杂任务会提示用团队调度、先审后跑；没装就不提示。

**Q：怎么更新、怎么卸载？**
A：更新：下载新版本安装包，按安装步骤重新导入并重启；宿主提示已存在时，先禁用或卸载旧版再导入。卸载在「设置 → 插件」里操作。

**Q：手机上没有胶囊和面板，电脑端也能用吗？**
A：能。胶囊和面板要宿主带 dshGo 桥（Maple Code、DSH-Go App 有；纯 DSH 桌面 / CLI 没有），工具、门禁、否决、红线、命令都照常生效。电脑端安装看 [README-电脑端.md](README-电脑端.md)。

**Q：能放到别的 AI 软件里用吗？**
A：能。把 `PORTABLE.md` 的通用提示词贴过去，或按 `adapters/` 里对应软件的位置放置；也可用 `zongmi_export` 导出提示词。

---

## 版本记录

### 8.0.0-ciyuan.10

- 预测校准加固：新增 `lib/predict.mjs`（统计 / premortem 检查点 / 结项行纯函数）与 `test/predict-check.test.mjs`（3 项，共 27 项测试全过）。
- 终态预测禁止重复 hit/miss（不再重复累加 `predictCalib`）；读跨会话校准前先等保存队列。

### 8.0.0-ciyuan.9

- premortem 活检查点：每轮 pre-step 提醒未验证的事前验尸预测；`zongmi_close` 输出预测未验证数、已判定命中率，未验证的 premortem 预测计入交付缺口。

### 8.0.0-ciyuan.8

- 预测校准：`zongmi_predict` 的 `list` / `hit` / `miss` 输出本会话命中率与待验证数；每次判定累加全局 `predictCalib`，跨会话显示累计校准。

### 8.0.0-ciyuan.7

- 本地摘要文案统一为「已保存 N 字，未压缩历史」，对齐测试断言。

### 8.0.0-ciyuan.6

- Maple Code 宿主不再 inject / 探测缺失的 jobs、compaction、agents 服务（宿主会记「Unsupported injected services」告警）；DSH 宿主行为不变。
- 其余同 8.0.0-ciyuan.5。

### 8.0.0-ciyuan.5

- AgentTeams 人数上限 4 → 7：`decideAgentCount` 按任务量（3-4 件 2 人，之后每 4 件 +1 人，≥21 件 7 人，含 lead 封顶 7）；复杂任务至少 3 人；用户明确要团队也按任务量派、不硬凑；`buildAgentPlan` 接收 `count` 裁剪成员，补 `writer` / `coder` / `helper` 角色用于补齐。
- `dependsOn` 修复：自动编号 `t1/t2/...` 字符串可直接引用（之前只认标题 / 原始 id / 数字）。
- `TEAM_ASK_RE` 去掉「并行」：不再把「并行改两个文件」当成用户明确要团队。
- 提问引导改为插件原生内置：`pre-step` 与 `zongmi_brief` 直接给 `zongmi_clarify` 指引，不再检测外部 `dsh-help-me-to-ask` 插件；AgentTeams 派遣纪律与提问引导条款已在 `ROLE_PROMPT` 常驻。
- `formatAgentPlan` 缺 `count` 时不再硬编码 `complex=true`；测试补 count 裁剪到 7、t 编号依赖、外部词判定等用例，`node --test test/*.mjs` 21/21 通过。

### 8.0.0-ciyuan.4

- 步数节奏：`ROLE_PROMPT` 与首轮 pre-step 提醒新增「每步合并多个小动作」条款，8 步上限内减少被截断。
- AgentTeams 人数判定：新增 `decideAgentCount`（3-4 件 2 人、5-8 件或复杂 3 人、≥9 件或用户明确要团队 4 人，含 lead 封顶 4）；`shouldDispatch` 返回 `count`，`formatAgentPlan` 输出「本次建议派 N 个（含 lead）」。
- `ROLE_PROMPT` 常驻「协作与提问」条款：AgentTeams 派遣纪律与提问引导用法不依赖会话记忆；profile 偏好精简到 140 字内避免截断。
- `buildAgentPlan` 的 `dependsOn` 改为按标题/编号匹配（不再按下标），排除依赖自己；测试补人数边界与依赖错序用例，`node --test test/*.mjs` 19/19 通过。

### 8.0.0-ciyuan.3

- 自动压缩阈值从 40k tokens / 60 条改为按 70k tokens 触发（`needsCompaction` 去掉 60 条消息条件），压缩后仍以实际保留量为基准。
- 上下文提醒阈值保持 300k（`warnTokens`）：达到 300k 才额外提醒 `/compact`。

### 8.0.0-ciyuan.2

- 上下文压缩提醒阈值 `warnTokens` 默认从 `100000` 改为 `300000`：上下文占用达到 300k 才在「延伸」里额外提醒用 `/compact`，300k 以下不催压缩。
- 测试补 300k 边界、自定义阈值、100k 不提前触发的回归用例；`node --test test/*.mjs` 16/16 通过。

### 8.0.0-ciyuan.1

- 新增 `zongmi_agents` 工具（`list` / `plan` / `learn`）：总秘可单独给 AgentTeams agents 下指令派遣干活；`plan` 生成 `agent_teams_create(approval="required")` 可执行派遣单（成员阵容 + 任务分工），内置派遣纪律：任务 ≤2 件或简单任务不建议派，任务 ≥3 件、复杂任务或用户明确要求并行分工才派，避免白耗 tokens；`learn` 把 agent 产出/做法写进总秘记忆，`zongmi_brief` 带出已学能力。
- `zongmi_brief` / pre-step / `zongmi_orchestrate` 的 AgentTeams 衔接统一走 `zongmi_agents(action="plan")`。
- 新增 `lib/agents.mjs` 与 `test/agents.test.mjs`；`node --test test/*.mjs` 14/14 通过。

### 7.8.0-ciyuan.1

- 版本号升级：`7.7.0-ciyuan.4` → `7.8.0-ciyuan.1`，功能与代码行为无改动。

### 7.7.0-ciyuan.4

- 不改功能：回归测试启动时把 `DSH_HOME` 指到临时目录并登记 AgentTeams / 提问引导，干净环境 `node --test test/*.mjs` 7/7 全过（之前没装 AgentTeams 的机器会挂 1 项）。
- README 工具表补上漏掉的 `zongmi_clarify`；工具数口径改为 21 个（20 个 zongmi_* + download_file，后者需 jobs 服务才注册）。
- DESIGN 工具清单补 `zongmi_clarify` / `download_file`；index.js 头注释版本号对齐。

### 7.7.0-ciyuan.3

- 新增内嵌提问引导工具 `zongmi_clarify`（`ask` / `answer` / `show` / `skip`），确认后的任务说明自动进入 `zongmi_brief`。
- 衔接 AgentTeams：`zongmi_orchestrate` 收录 `@nanmicoder/dsh-agent-teams` 与 `dsh-help-me-to-ask`；复杂任务提示先审后跑，安装检测后自动提示。
- 面板「压缩上下文（/compact）」按钮直接走宿主 `/compact`，开始后防重复点击，完成后重新测量占用。
- 上下文达到 300k tokens（`warnTokens`）时，在每轮「延伸」外额外提醒用 `/compact`；自动压缩按 70k tokens 触发。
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
| `CONTRIBUTING.md` | 贡献与提 issue 的说明 |
| `DESIGN.md` | 维护者：结构与设计原则 |
| `PORTABLE.md` | 复制到别的 AI 软件用的通用提示词 |
| `adapters/` | 各 AI 软件的接入位置 |
| `install.sh` | Maple Code 一键拷贝脚本 |
| `install-dsh.sh` / `install-dsh.ps1` / `README-电脑端.md` | DSH 电脑端安装脚本与说明 |
| `index.js` / `lib/` | 插件本体（`lib/predict.mjs` 是预测校准与 premortem 检查点纯函数） |
| `test/` | 自测用例（`node --test test/*.mjs`） |

---

## 许可与署名

MIT License。Copyright (c) 2027 **huixinzhi** — <https://github.com/huixinzhi>

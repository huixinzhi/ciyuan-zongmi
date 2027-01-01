# 总秘 · ciyuan-zongmi

一个给 AI 会话加流程约束的插件，提供六种能力：判断、拍板、否决、预判、延伸、调度。

它用提示词规则加一组工具，把「先听懂你 → 给判断和方案 → 动手做完 → 交付前复核 → 给下一步」固化为一套可重复的工作方式。

同一份包可用于 **Maple Code（手机）**、**DSH-Go App（手机）**、**DSH 桌面 / CLI（电脑）**；其他 AI 软件可用 `PORTABLE.md` 的提示词。

当前版本：`8.0.0-ciyuan.5` · 许可：MIT

---

## 快速开始

### 手机：Maple Code / DSH-Go App

1. 下载安装包 [ciyuan-zongmi-8.0.0-ciyuan.5.tgz](https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.0.0-ciyuan.5/ciyuan-zongmi-8.0.0-ciyuan.5.tgz)，或在仓库根目录执行 `npm pack` 生成。
   - **Maple Code**：设置 → 插件 → **导入插件包** → 选它。
   - **DSH-Go App**：设置 → 插件 → 已安装 页顶部 **从本地导入** → 选它（只认 npm pack 生成的 `.tgz`，不要选 zip）。
2. 重启（Maple Code 重启 App；DSH-Go 按提示重启本机引擎）。
3. 正常说话就行，例如「把插件界面上的英文换成中文」。

输入框上会出现一个 **总秘** 胶囊（带任务进度），点开是指挥台面板（下一步、当前方案、做到哪、拦下了什么）。不用记命令；想手动指挥时用 `/zongmi <子命令>`。

### 电脑：DSH 桌面 / CLI

和手机端是同一份代码。解压安装包得到 `package/`，再按 [README-电脑端.md](README-电脑端.md) 操作：Mac/Linux 跑 `install-dsh.sh`，Windows 跑 `install-dsh.ps1`。

| 你在哪用 | 安装包 | 怎么装 |
|---|---|---|
| Maple Code（手机） | `ciyuan-zongmi-8.0.0-ciyuan.5.tgz` | 设置 → 插件 → 导入插件包 |
| DSH-Go App（手机） | 同一个 `.tgz` | 设置 → 插件 → 已安装 → 从本地导入 |
| DSH 桌面 / CLI（电脑） | 解压后的 `package/` | `install-dsh.sh` / `install-dsh.ps1` |

电脑端没有 `dshGo` 时，总秘自动把状态存在 `~/.dsh/ciyuan-zongmi/`，重启不丢；门禁、否决、红线照常生效。胶囊和面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有；纯 DSH 桌面 / CLI 没有）。

---

## 六种能力

能力名对应插件里的提示词规则和工具；做不到或只做到一部分的地方，也写在这里。

### 判断：先弄清你要什么

- `zongmi_clarify`：需求模糊时生成最多 5 个带推断选项的问题（目标、交付物、范围限制、验收标准、注意事项）与任务说明草稿；`answer` 写入回答并确认任务说明，`show` / `skip` 查看或跳过。确认后的任务说明会自动进入 `zongmi_brief`。
- `zongmi_brief`：开工单，输出「我理解你要的 / 我的判断 / 拍板 / 做法 / 第一步 / 做完的标准 / 可能踩的坑 / 延伸」。
- `zongmi_understand`：复述并拆解一句话的含义，标出没说清的地方，给 2-3 个可能意思供选择。
- `zongmi_tradeoff`：按「见效快 / 成本低 / 风险小 / 可回退 / 长期值」给多个方案打分，给推荐与改选条件。
- `zongmi_premortem`：动手前倒推最可能的失败原因、早期信号与对策。
- 边界：以上都是基于文本规则的参考输出，不保证判断正确；拿不准时会直接说拿不准。

### 拍板：定方案、做任务、留痕

- `zongmi_decide`：写入新方案（可带原因与否决关键词）；`zongmi_brief` 自动给默认拍板。
- `zongmi_task`：任务清单与验收；状态有 todo / doing / review / done / blocked，验收记录只凭实际产物。
- `zongmi_review`：`brief` 生成复核任务单，按单用 subagent 交独立模型复核，再用 `record` 记录结论（pass / conditional / reject）；只出任务单不记录不算完成复核。
- `zongmi_close`：结项，汇总做完多少、复核结论、拦下的操作，判断能否交付。
- 权限：插件默认执行权 + 操作权 full（提示词层面的约定）：可逆、代价小的直接做；不可逆或对外生效（发布、删除、付款、公开）先确认。可随时 `/zongmi authority` 查看、`/zongmi revoke` 收回。

### 否决：该拦就拦

- `zongmi_veto`：按工具名和参数关键词登记否决（soft 可凭新证据 override，hard 只能用户 release）；命中时宿主 guard 拦截对应工具调用。
- 内置硬红线：根级删除、格式化、刷机分区等不可逆命令直接拦下，并说明原因；`/zongmi release <id>` 由用户单次放行。
- 边界：靠工具名和关键词匹配，不是完整安全扫描，关键词没命中的操作拦不住。

### 预判：提前想坑与下一步

- `zongmi_predict`：记一条预测（风险 / 机会、触发条件、对策），事后用 `hit` / `miss` 对答案；结项时看命中情况。
- `zongmi_foresee`：根据你的原话、当前方案与会话上下文，推演你接下来可能做的操作、苗头信号与提前准备；只是推测，不当作事实。
- 上下文阈值：自动压缩按 70k tokens 触发；上下文达到 300k（`warnTokens`，可配置）时，每轮结尾额外提醒 `/compact`。

### 延伸：收尾与持续完善

- 每轮固定 5 条「延伸」：前 3 条是下一步 / 还能加什么 / 可能踩的坑；后 2 条是用户下一步推演（推测，不写成事实）。
- `zongmi_context`：看占用（`status`）、保存摘要（`compact`，≤450 字）、检索摘要 / 记忆 / 任务（`search`）、读回（`recall`）、清空（`clear`）。
- `zongmi_memory`：会话备忘；`zongmi_profile`：长期偏好（跨会话，单条上限 140 字）。
- `zongmi_export`：导出可贴到其他 AI 软件的通用总秘提示词。
- 压缩入口：会话空闲时点面板的「压缩上下文（/compact）」按钮直接走宿主 `/compact` 指令；`/zongmi context compact` 只保存本地摘要，不缩短历史。

### 调度：把人和插件用起来

- `zongmi_orchestrate`：按任务关键词匹配已装插件，给推荐插件、入口、顺序与冲突提醒；基于目录匹配，不保证覆盖全部插件。
- `zongmi_agents`：AgentTeams 派遣。`list` 看可用情况与已学能力；`plan` 生成可执行的 `agent_teams_create(approval="required")` 派遣单；`learn` 把产出 / 做法写进记忆。人数按任务量：3-4 件 2 人、之后每 4 件 +1 人、≥21 件 7 人（含 lead，封顶 7）；复杂任务至少 3 人；用户明确要团队也按任务量派，不硬凑；≤2 件且不复杂不派。`plan` 只出计划，要下一轮批准才能 approve；没装 AgentTeams 插件时只能出计划不能执行。
- 不调用旧总管 `dsh-master` 和 `dsh-advisor`，互不干扰。
- `download_file`：内置下载器（移植自 dsh-live-task-progress，MIT）：后台 HTTP(S) 下载、并行分段（默认 32 连接，1-256）、断点续传（`.part` / `.resume.json`）、SHA-256 校验、覆盖保护；进度写入宿主 jobs，实时任务卡最多展示 5 条；`/tp-download pause|resume <job-id>` 与 `pause-all` / `resume-all` 控制下载；需宿主 jobs 服务才注册。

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
| `zongmi_predict` | 记预测，事后对答案 |
| `zongmi_premortem` | 事前验尸 |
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
     "version": "8.0.0-ciyuan.5",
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
| `DESIGN.md` | 维护者：结构与设计原则 |
| `PORTABLE.md` | 复制到别的 AI 软件用的通用提示词 |
| `adapters/` | 各 AI 软件的接入位置 |
| `install.sh` | Maple Code 一键拷贝脚本 |
| `install-dsh.sh` / `install-dsh.ps1` / `README-电脑端.md` | DSH 电脑端安装脚本与说明 |
| `index.js` / `lib/` | 插件本体 |

---

## 许可与署名

MIT License。Copyright (c) 2027 **huixinzhi** — <https://github.com/huixinzhi>

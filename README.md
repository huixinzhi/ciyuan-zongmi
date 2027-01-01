# 总秘 · ciyuan-zongmi

给你这个会话加一个**能拍板、能动手、会挑毛病**的角色。

它不是聊天机器人，也不写小作文。它每轮做五件事：**先听懂你 → 给判断和方案 → 直接干完 → 交前复核 → 给下一步**。

同一个包，四个地方能用：**Maple Code（手机）**、**DSH-Go App（手机，从本地导入）**、**DSH 桌面 / CLI（电脑）**，以及任何别的 AI 软件（用 `PORTABLE.md` 提示词）。

---

## 30 秒上手（Maple Code / DSH-Go App）

1. 下载 `ciyuan-zongmi-7.7.0-ciyuan.2.tgz`，或在仓库根目录执行 `npm pack` 生成安装包（两种 App 都能导入）。
   - Maple Code：设置 → 插件 → **导入插件包** → 选它。
   - DSH-Go App：设置 → 插件 → 已安装 页顶部 **从本地导入** → 选它（只认 npm pack 的 `.tgz`，别选 zip）。
2. 重启（Maple Code 要重启；DSH-Go 本机引擎导入后按提示重启引擎）。
3. 正常说话就行，比如「把插件界面上的英文换成中文」。

输入框上会出现一个 **总秘** 胶囊（带任务进度），点开是指挥台面板（下一步、当前方案、做到哪、拦下了什么）。

不用记命令。想手动指挥时，输入 `/zongmi` 再加子命令。

---

## 电脑端（DSH 0.3 / DSH 桌面 / CLI）

和 Maple Code 是同一份代码。按你在哪用选文件：

| 你在哪用 | 下载哪个 | 怎么装 |
|---|---|---|
| Maple Code（手机） | `ciyuan-zongmi-7.7.0-ciyuan.2.tgz` | 设置 → 插件 → 导入插件包 |
| DSH-Go App（手机） | 同一个 `.tgz` | 设置 → 插件 → 已安装 → 从本地导入（只认 npm pack 的 `.tgz`） |
| DSH 桌面 / DSH CLI（电脑） | `ciyuan-zongmi-7.7.0-ciyuan.2.tgz` 解压后的 `package/` | 看 `README-电脑端.md`：跑 `install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows） |

电脑端（DSH）没有 `dshGo` 时总秘会自动把状态存在 `~/.dsh/ciyuan-zongmi/` 下，重启不丢；门禁、否决、红线照常生效。胶囊和面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有；纯 DSH 桌面 / CLI 没有）。

---

## 它具体会做什么

| 场景 | 总秘的反应 |
|---|---|
| 你说「弄一下」（很含糊） | 先复述「你要的是…，对吗？」，再给 2-3 个可能的意思让你挑，不闷头猜 |
| 你给一个明确任务 | 先说清它打算怎么干、为什么，然后直接开干，不来回问你「要不要做」 |
| 遇到危险操作 | 根级删除、格式化、刷机分区等直接拦下，并说明原因和替代做法 |
| 有多个方案 | 自己按「见效快／成本低／风险小／可回退／长期值」打分，给推荐和改选条件 |
| 事情可能黄 | 拍板前先倒推「最可能怎么失败」，给早期信号和对策 |
| 大改动交付前 | 交第二个模型独立复核，不通过不交给你 |
| 手动压缩上下文 | 在会话空闲时点「压缩上下文」或执行 `/zongmi context compact`。卡片和 `/zongmi context status` 显示最近结果。若仅保留本地摘要，历史并未缩短，可点「原生 /compact」直接交给宿主处理。传入 `compact <内容>` 时只保存最多 450 字的自定义摘要。 |
| 长任务在跑（构建/测试/安装/下载等） | 「实时任务」卡最多展示 5 条当前会话任务。下载支持 `/tp-download pause\|resume <job-id>`、续传和 SHA-256 校验（移植自 dsh-live-task-progress，MIT）。 |
| 任务清单 | 本批完成后，新要求从 0/1 开始。执行中用「再加…」「另外…」等追加要求；「继续」不新建任务。显式拆分任务时复用本轮自动登记项。历史任务仍可用 `zongmi_task` 的 `list` 查询。 |
| 普通对话执行中 | 面板和胶囊显示第 N/8 步，记录用时与工具结果。8 是本轮步数预算，不是完成度或时间承诺；到第 8 步提示收尾并限制主会话动手类工具。实际交付以任务清单与复核为准。 |
| 每轮结束 | 给 5 条延伸建议。 |
| 模型忘了先开工 | 门禁拦一次提醒；它还硬闯就直接替你补一张最小开工单，不会卡死 |

### 权限：执行权 + 操作权

总秘默认拿到**执行权**（拍板并直接动手）和**操作权**（改文件、跑命令、改插件与配置、联网、任务清单）。
它不会把「要不要做」抛回给你。只有**不可逆或对外生效**的动作（发布、删除、付款、公开）才先问你一句。

随时可查、可收回：

```
/zongmi authority            查看当前权限
/zongmi revoke exec          收回执行权 → 动手类工具全被拦下
/zongmi revoke operate       收回操作权 → 不能改文件/跑命令，只读和联网仍可用
/zongmi grant                重新授予
```

---

## 安装（Maple Code 手动放）

1. 解压后得到一堆文件（`index.js`、`package.json`、`lib/`、`adapters/`…），把它们放进 Maple Code 的插件包目录，目录名用插件自己的 ID：

   ```
   /root/.maple-plugins/packages/8757edfa-9b04-4de9-bd2f-bc59c8972a0a/
   ```

2. 在 `plugins.json`（`no_backup/plugins.json`）里加一条：

   ```json
   {
     "directory": "8757edfa-9b04-4de9-bd2f-bc59c8972a0a",
     "active": true,
     "local": true,
     "name": "ciyuan-zongmi",
     "version": "7.7.0-ciyuan.2",
     "settings": { "authority": "full" }
   }
   ```

3. 重启 Maple Code。

包里自带 `install.sh`，会帮你把文件拷到包目录；`plugins.json` 仍需手动合并（或直接用包里的 `plugin-entry.json`）。

---

## 命令表

`/zongmi` 后面跟：

| 命令 | 作用 |
|---|---|
| `status` | 看当前：下一步该干嘛、定下的方案、任务进度、拦下的操作、最近复核 |
| `brief <目标>` | 记下目标，让助手先开工（一般不需要手动用） |
| `decide <文本>` | 你直接拍板，覆盖当前方案 |
| `veto <关键词>\|<原因>` | 禁止某类操作（含该关键词的工具调用会被拦下） |
| `release <编号>` | 解除某条禁止 / 单次放行内置红线 |
| `predict <文本>` | 记一条预测，事后回来对答案 |
| `orchestrate [任务]` | 看这类活该用哪些已装插件 |
| `review` | 最近一次独立复核的结论 |
| `memory <文本>` | 记一条会话备忘 |
| `profile add <文本>` | 记你的长期偏好（语气、格式、禁忌），跨会话生效 |
| `understand [原话]` | 让它复述并拆解某句话的含义 |
| `foresee [原话]` | 推演用户接下来可能的行为与操作（只作推测） |
| `context [status\|compact\|search\|recall\|clear]` | 管理上下文：占用、摘要、检索 |
| `tradeoff A\|B\|C` | 多个方案打分 |
| `premortem [要干的事]` | 事前验尸：先想怎么黄 |
| `reframe [要干的事]` | 升维：往上问一层 |
| `close` | 收尾检查：能不能交付 |
| `export` | 导出通用提示词，贴到别的 AI 软件用 |
| `authority` / `grant` / `revoke` | 权限查看 / 授予 / 收回 |
| （不带子命令） | **直接 `/zongmi`**：自检 + 状态总览（含版本、工具数、各部件是否正常） |
| `doctor` | 只输出自检摘要（等同上面自检部分） |
| `help` | 全部命令 |

`/zongmi off` 无效——它在本会话里关不掉，只能在设置里禁用或卸载插件。

---

## 工具一览（20 个，模型按需调用）

| 工具 | 一句话 |
|---|---|
| `zongmi_brief` | 开工单：听懂你、给判断、定方案、列任务、说清做完的标准（goal 可省，默认用你上一句话） |
| `zongmi_status` | 当前状态（第一行就是「下一步」） |
| `zongmi_decide` | 改方案（留痕） |
| `zongmi_veto` | 拦操作 / 解除拦操作 |
| `zongmi_task` | 任务清单与验收（只凭实际产物） |
| `zongmi_review` | 交独立第二模型复核 |
| `zongmi_predict` | 记预测，事后对答案 |
| `zongmi_premortem` | 事前验尸 |
| `zongmi_tradeoff` | 多方案打分 |
| `zongmi_reframe` | 升维 |
| `zongmi_understand` | 读懂你的话 |
| `zongmi_foresee` | 用户下一步推演：接下来可能怎么做、苗头信号、提前准备 |
| `zongmi_context` | 上下文管理：看占用、压缩摘要（≤450 字）、检索摘要/记忆/任务；达到阈值自动生成摘要，回合结束且 host 有 compaction 服务时还会调原生压缩真正缩减上下文 |
| `download_file` | 后台下载 HTTP(S) 文件：并行分段、断点续传（resume）、SHA-256 校验、实时进度（/tp-download pause\|resume <job-id> 暂停或继续） |
| `zongmi_orchestrate` | 调度其它插件 |
| `zongmi_memory` / `zongmi_profile` | 会话备忘 / 长期偏好 |
| `zongmi_close` | 结项检查 |
| `zongmi_export` | 导出通用提示词 |
| `zongmi` | 自检（工具名不带 doctor 后缀） |

---

## 常见问题

**Q：为什么仓库叫 ciyuan-zongmi？**
A：`ciyuan` 是这次重做的一版（自用版分支），功能上就是总秘。早期包名 `dsh-zongmi` / `zongmi-*` 已作废，新包一律 `ciyuan-zongmi-*`。

**Q：插件列表里为什么有两个跟总秘有关的条目？**
A：一个是插件本体（面板 + 胶囊 + 工具）；另一个是它自带的速查技能「总秘速查」，只是一张给模型查工具用法的表，不参与运行。

**Q：会和我已装的总管（dsh-master）、顾问（dsh-advisor）冲突吗？**
A：不会。总秘不调用它们、不依赖它们；它们开着，各走各的，互不干扰。

**Q：它会不会自作主张把我的东西改坏？**
A：默认会动手（这是给它的权限）。但根级删除、格式化、刷机分区这类不可逆操作有硬红线拦截；你也可以 `/zongmi revoke` 收回权限，或用 `/zongmi veto <关键词>` 禁止某类操作。

**Q：DSH 桌面 / CLI 上没有胶囊/面板？**
A：胶囊与面板要宿主带 dshGo 桥（Maple Code 和 DSH-Go App 都有，纯 DSH 桌面 / CLI 没有）。工具、门禁、否决、红线、命令（`/zongmi`）都正常；状态会存到 `~/.dsh/ciyuan-zongmi/`。

**Q：在 DSH-Go App「从本地导入」里选文件，提示「请选择由 npm pack 生成的 .tgz 插件包」？**
A：那个入口只认 npm pack 打的 `.tgz`（主包 `ciyuan-zongmi-7.7.0-ciyuan.2.tgz` 就是），不能选 `-pc.zip`，也不能选别的压缩包。

**Q：放在别的 AI 软件里能用吗？**
A：能。`PORTABLE.md` 是通用版提示词，`adapters/` 里给了 Claude Code、Cursor、Codex、Gemini CLI、Cline、Windsurf 各自该放哪个文件。

---

## 文件说明

| 文件 | 给谁看 |
|---|---|
| `README.md` | 你正在看的这份 |
| `DESIGN.md` | 维护者：结构与设计原则 |
| `PORTABLE.md` | 复制到别的 AI 软件用的通用提示词 |
| `adapters/` | 各 AI 软件的接入位置 |
| `install.sh` | Maple Code 一键拷贝脚本 |
| `install-dsh.sh` / `install-dsh.ps1` / `README-电脑端.md` | DSH 电脑端安装脚本与说明（在 `-pc.zip` 里，也在 npm 包里） |
| `index.js` / `lib/` | 插件本体 |

---

## 许可与署名

MIT License。Copyright (c) 2026 **huixinzhi** — 作者与版权人：<https://github.com/huixinzhi>


## 7.7.0-ciyuan.2

- 面板里的「压缩上下文（/compact）」按钮现在直接走宿主 `/compact` 指令，不再绕过斜杠命令。
- 压缩开始后按钮自动防重复点击；每次 `/compact` 完成都会重新测量上下文占用，并显示「上一占用 → 新占用 tokens」和「第 N 次」。
- 上下文占用达到 100k tokens（`warnTokens` 可配置）时，会在每轮结尾的「延伸」里额外提醒用 `/compact` 压缩。

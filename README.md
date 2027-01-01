# 总秘 · ciyuan-zongmi

给 AI 会话加一套「像靠谱同事一样干活」的流程：先听懂，再判断，动手做完，交付前自己挑毛病，最后告诉你下一步。它不是另一个模型，而是提示词规则加工具，装进现有 AI 会话就能用。

当前版本 `8.0.0-ciyuan.12` · MIT · 适用 Maple Code、DSH-Go App、DSH 桌面 / CLI；其他 AI 软件用 [PORTABLE.md](PORTABLE.md)。

## 立场

- 作者自用的总秘工作方式：默认全授执行权与操作权（`authority: full`），不提供只读观察模式；`/zongmi off` 无效，停用只能禁用或卸载插件。
- 每轮结尾 5 条「延伸」是固定输出约定；`autoExtend` 只控制开工单时是否自动生成预测。想按自己的习惯改，请 fork。

## 运行上限

- 步数上限 12，上限后本回合共可加 5 个小步收尾（跨步累计）。
- 上下文 128000 tokens 自动压缩；650000 tokens 额外提醒一次，回落阈值后重置。

## 快速开始

**手机：Maple Code / DSH-Go App**

1. 下载 [ciyuan-zongmi-8.0.0-ciyuan.12.tgz](https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.0.0-ciyuan.12/ciyuan-zongmi-8.0.0-ciyuan.12.tgz)，或在仓库根执行 `npm pack`。
   - Maple Code：设置 → 插件 → 导入插件包。
   - DSH-Go App：设置 → 插件 → 已安装 → 从本地导入（只认 `.tgz`）。
2. 重启宿主（DSH-Go 按提示重启本机引擎）。
3. 正常说话即可；输入框上方会出现「总秘」胶囊，点开是面板。`/zongmi <子命令>` 手动指挥。

**电脑：DSH 桌面 / CLI**

同一份代码。解压安装包得 `package/`，按 [README-电脑端.md](README-电脑端.md)：`install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。没有 dshGo 桥时状态存 `~/.dsh/ciyuan-zongmi/`；胶囊和面板需要 dshGo 桥。

## 它做什么

| 能力 | 它做什么 | 工具 |
|---|---|---|
| 判断 | 需求不清先问清；方案打分；事前验尸；升维 | `zongmi_clarify`、`zongmi_brief`、`zongmi_understand`、`zongmi_tradeoff`、`zongmi_premortem`、`zongmi_reframe` |
| 拍板 | 定方案、列任务、验收、复核、结项 | `zongmi_decide`、`zongmi_task`、`zongmi_review`、`zongmi_close` |
| 否决 | 按关键词拦操作，危险命令直接拦 | `zongmi_veto`、`/zongmi release` |
| 预判 | 记预测、事后对答案、推演下一步 | `zongmi_predict`、`zongmi_foresee` |
| 延伸 | 每轮 5 条收尾；备忘、偏好、摘要 | `zongmi_context`、`zongmi_memory`、`zongmi_profile`、`zongmi_export` |
| 调度 | 调度插件、按需派 AgentTeams、下载 | `zongmi_orchestrate`、`zongmi_agents`、`download_file` |
| 工程技能 | pstack 60 个技能（含 24 条原则）；常驻原则，查全文 | `zongmi_skill` |

共 23 个工具；`zongmi_status`（状态总览）与 `zongmi`（自检）未列入上表。内置 pstack 60 个技能（含 24 条原则）（MIT，来源见 `pstack/UPSTREAM.md`），每轮提醒自动带常驻原则，全文用 `zongmi_skill` 取。

## 常用命令

`/zongmi` 后跟子命令，全部见 `/zongmi help`：

| 命令 | 作用 |
|---|---|
| `status` | 状态总览：下一步、方案、任务进度、拦下的操作、最近复核 |
| `brief [目标]` | 记下目标并开工 |
| `release <Vn\|redline:id\|An>` | 解除否决或单次放行（本会话） |
| `veto <关键词>\|<原因>` | 添加硬否决（命中工具调用会被拦下） |
| `review` | 最近一次独立复核的结论 |
| `close` | 结项检查：能不能交付 |
| `authority` / `revoke [exec\|operate]` / `grant` | 查看、收回、授予权限 |

## 权限与红线

默认全授执行权（拍板并直接动手）与操作权（改文件、跑命令、改配置、联网、任务清单）；只有不可逆或对外生效的动作才先问。

```text
/zongmi revoke exec    收回执行权 → 动手类工具被拦下
/zongmi revoke operate 收回操作权 → 只读和联网仍可用
/zongmi grant          重新授予
```

根级删除、格式化、刷机分区等不可逆操作有内置硬红线；也可用 `/zongmi veto <关键词>` 禁止某类操作。

## 验收与复核

复核只证明「未发现违反已检查项」，不能证明「无 bug」；交付须附 diff 或原始命令输出。

- 四道门：机器门（全量测试/`node --check`/冷启动，完整原始输出）、断言门（假测试检验）、边界门（空输入/超长/并发/重启/换宿主）、反向门（复核者只看任务单+diff+测试输出）。
- 三手法：先报盲区再复查、交失败证据、双链隔离只比差异。工具内置：`zongmi_task` 验收须挂可核验证据；`zongmi_close` 对弱证据报缺口；`zongmi_review(brief)` 自带四道门+三手法全文。

## 诚实边界

- 否决在工具调用拦截钩子生效（`ctx.tools.guard`），按工具名 + 参数关键词/正则匹配；不是操作系统或网络沙箱，换写法可能绕过。
- `zongmi_review(brief)` 只生成复核任务单，不自己调模型、不单独计费；真正复核由主模型调用 subagent 完成。
- 判断、打分、预案、推演下一步是基于文本规则的参考输出，不保证正确。
- 没有做过装与不装的对照评估；是否合用取决于任务、模型与习惯。

## 状态与卸载

无 dshGo 桥的宿主（DSH 桌面 / CLI）：状态在 `~/.dsh/ciyuan-zongmi/`，卸载插件不会删除；清干净执行 `rm -rf ~/.dsh/ciyuan-zongmi/`。带 dshGo 桥的宿主由宿主保存，卸载后按宿主行为。

## 预置配置

`plugin-entry.json` 的 `settings` 可预置（默认值不变）：`authority`（`full`/`ask`）、`autoExtend`（`true`）、`redline`（`true`）、`reviewEverySteps`（`4`）、`reviewer`（`team-reviewer`）、`warnTokens`（`650000`）。

## 开发与测试

```bash
node --check index.js lib/*.mjs
node --test test/*.mjs
npm pack
```

版本见 `package.json`、`plugin-entry.json`；构建标识 `BUILD_TAG` 为 `shu-1`。

## 其他文件

`DESIGN.md`（维护者：结构与设计原则）· `CONTRIBUTING.md`（贡献与 issue）· `PORTABLE.md`（通用提示词）· `adapters/`（各 AI 软件接入位置）· `install.sh` / `install-dsh.*` / `README-电脑端.md`（安装脚本与电脑端说明）· `index.js` / `lib/`（插件本体）· `pstack/`（pstack 60 个技能原文、agents、上游说明）· `test/`（自测用例）

手动安装：运行 `install.sh` 拷贝文件后，把 `plugin-entry.json` 的条目合并进 `plugins.json`（完整步骤见 git 历史）。常见问题与版本记录见 git 历史。8.0.0-ciyuan.12 并入 pstack 60 个技能（含 24 条原则）：pstack/ 原文 + lib/pstack.mjs + zongmi_skill 工具 + 每轮提醒注入；现共 57 项测试全过。

---

MIT License。Copyright (c) 2027 **huixinzhi** — <https://github.com/huixinzhi>

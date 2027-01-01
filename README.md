# 总秘 · ciyuan-zongmi

给 AI 会话加一套「像靠谱同事一样干活」的流程：先听懂，再判断，动手做完，交付前自己挑毛病，最后告诉你下一步。它不是另一个模型，而是提示词规则加工具。

当前版本 `8.0.0-ciyuan.13` · MIT · 适用 Maple Code、DSH-Go App、DSH 桌面 / CLI；其他 AI 软件用 [PORTABLE.md](PORTABLE.md)。

## 安装

**手机（Maple Code / DSH-Go App）**

1. 下载安装包（都在 [Release v8.0.0-ciyuan.13](https://github.com/huixinzhi/ciyuan-zongmi/releases/tag/v8.0.0-ciyuan.13)）：
   - Maple Code 端：`ciyuan-zongmi-8.0.0-ciyuan.13-maple-code.tgz` → 设置 → 插件 → 导入插件包。
   - DSH-Go 端：`ciyuan-zongmi-8.0.0-ciyuan.13.tgz` → 设置 → 插件 → 已安装 → 从本地导入（只认 `.tgz`）。
   （两个 tgz 内容相同；也可在仓库根执行 `npm pack`。）
2. 重启宿主（DSH-Go 按提示重启本机引擎）。
3. 正常说话即可；输入框上方有「总秘」胶囊，点开是面板。`/zongmi <子命令>` 手动指挥。

**电脑（DSH 桌面 / CLI）**

下载 `ciyuan-zongmi-8.0.0-ciyuan.13-pc.zip`（Release 页）解压得 `package/`，按 [README-电脑端.md](README-电脑端.md)：`install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。

## 能力

| 能力 | 做什么 | 工具 |
|---|---|---|
| 判断 | 问清需求、方案打分、事前验尸、升维 | `zongmi_clarify`、`zongmi_brief`、`zongmi_understand`、`zongmi_tradeoff`、`zongmi_premortem`、`zongmi_reframe` |
| 拍板 | 定方案、列任务、验收、复核、结项 | `zongmi_decide`、`zongmi_task`、`zongmi_review`、`zongmi_close` |
| 否决 | 按关键词拦操作，危险命令直接拦 | `zongmi_veto`、`/zongmi release` |
| 预判 | 记预测、对答案、推演下一步 | `zongmi_predict`、`zongmi_foresee` |
| 延伸 | 每轮 5 条收尾；备忘、偏好、摘要 | `zongmi_context`、`zongmi_memory`、`zongmi_profile`、`zongmi_export` |
| 调度 | 调度插件、派 AgentTeams、下载 | `zongmi_orchestrate`、`zongmi_agents`、`download_file` |
| 工程技能 | pstack 60 个技能（含 24 条原则），按任务路由按需读取 | `zongmi_skill` |

共 23 个工具（另有 `zongmi_status` 状态总览、`zongmi` 自检）。pstack 原文在 `pstack/skills/`，每轮提醒自动带常驻原则；全文用 `zongmi_skill` 取。

## 常用命令

`/zongmi status`（状态总览）、`brief [目标]`、`veto <关键词>|<原因>`、`release <Vn|redline:id|An>`、`review`、`close`、`authority`、`revoke [exec|operate]`、`grant`。全部命令见 `/zongmi help`。

## 权限与红线

默认全授执行权（拍板并直接动手）与操作权（改文件、跑命令、改配置、联网、任务清单）；只有不可逆或对外生效的动作才先问。随时可用 `/zongmi revoke exec|operate` 收回、`/zongmi grant` 恢复。根级删除、格式化等不可逆操作有内置硬红线，也可用 `/zongmi veto` 禁止某类操作。`/zongmi off` 无效，停用只能在设置 → 插件里禁用或卸载。

## 诚实边界

- 否决在工具调用拦截钩子生效（`ctx.tools.guard`），按工具名 + 参数关键词/正则匹配；不是操作系统或网络沙箱，换写法可能绕过。
- `zongmi_review(brief)` 只生成复核任务单，不自己调模型；真正复核由主模型调用 subagent 完成。
- 判断、打分、预案、推演是基于文本规则的参考输出，不保证正确；没有做过装与不装的对照评估。

## 开发与测试

```bash
npm test                # 全部离线测试
npm run test:static     # 静态检查
npm run test:core       # 核心模块测试
npm run test:all        # 统一报告（离线）
npm run test:api        # 真实 API 集成测试（默认关闭，见 TESTING.md）
npm pack
```

零依赖测试系统说明见 [TESTING.md](TESTING.md)；会话里可用 `/总秘自检` 运行自检。

版本见 `package.json`、`plugin-entry.json`。许可：MIT License。Copyright (c) 2027 **huixinzhi** — <https://github.com/huixinzhi>

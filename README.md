# 总秘 · ciyuan-zongmi

**给 AI 会话装一套工程方法：判断 → 拍板 → 执行 → 验证 → 复核 → 延伸。**

总秘是一个 DSH 插件，不是模型：提示词规则 + 24 个工具 + 60 个 pstack 技能。装上之后，每次对话都按这套方法走。

当前版本 `8.2.0-ciyuan.5` · MIT · 免费使用 · 适用 Maple Code / DSH-Go App / DSH 桌面与 CLI（其他软件见 [PORTABLE.md](PORTABLE.md)）。

## 定位

AI 很会写代码，但往往只负责「写」。真实工程里的麻烦，常常不是不会写，而是没人先说清楚要做什么、做完谁来验证、出了问题谁负责。

总秘把这些补上：开工先复述目标、给判断再动手；方案定了再改，改判要留痕；任务有状态、验收挂证据；交付前独立复核，轮末留 5 条延伸。

它不追求让 AI 多说一点，而是让这一轮**一次做对**——少返工、少绕弯、少让你盯着。

## 突出点

- **先想清楚再动手**：每轮先复述「你要的是什么」，再给判断；需求含糊时先问清楚，不猜着干。
- **证据说话**：验收必须挂可核验证据（路径 / 命令输出 / diff）；复核有任务单、独立性判定，不能口头通过。
- **自带方法**：pstack 60 技能、24 原则，按 12 类任务自动路由，只读需要的技能，不塞满上下文。
- **一套代码多宿主**：Maple Code、DSH-Go、DSH 桌面 / CLI；零依赖测试。
- **可读源码**：运行时源码是可读版（index.js + lib + scripts），发布不靠单行压缩；技能说明与 playbook 原文保留。
- **不让会话失控**：步数上限、上下文提醒、任务进度与面板实时刷新、复核水印防重复验证。

## 能力

| 能力 | 工具 |
|---|---|
| 判断 | `zongmi_brief` `zongmi_clarify` `zongmi_understand` `zongmi_tradeoff` `zongmi_premortem` `zongmi_reframe` |
| 拍板 | `zongmi_decide` `zongmi_task` `zongmi_review` `zongmi_close` `zongmi_steps` |
| 否决 | `zongmi_veto` |
| 预判 | `zongmi_predict` `zongmi_foresee` |
| 延伸 | `zongmi_context` `zongmi_memory` `zongmi_profile` `zongmi_export` |
| 调度 | `zongmi_orchestrate` `zongmi_agents` `download_file` |
| 工程技能 | `zongmi_skill`（60 技能、24 原则、12 类路由、architect / arena / interrogate / reflect / correct） |

另有 `zongmi_status`（状态总览）与 `zongmi`（自检）。默认全授执行权与操作权；只有不可逆或对外生效的动作先确认。`/zongmi off` 无效，停用只能在宿主插件管理里禁用或卸载。

## 文档

- [DESIGN.md](DESIGN.md)：设计、核心不变量与版本记录
- [TESTING.md](TESTING.md)：离线测试体系与基线
- [CONTRIBUTING.md](CONTRIBUTING.md)：反馈与提 PR
- [PORTABLE.md](PORTABLE.md)：可粘贴到其它 AI 软件的通用版
- [adapters/README.md](adapters/README.md)：各宿主落点
- [docs/WORKFLOW.md](docs/WORKFLOW.md)：总秘工作流程
- [docs/STANDARDS.md](docs/STANDARDS.md)：文档标准
- [docs/STRUCTURE.md](docs/STRUCTURE.md)：仓库结构地图

## 安装

- 手机从链接导入：在 **设置 → 插件 → 从链接导入插件** 填入 `.tgz` 直链。不要填 Release 页面地址，页面链接会被应用拒绝。当前版本直链：`https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.2.0-ciyuan.5/ciyuan-zongmi-8.2.0-ciyuan.5.tgz`。
- 手机从本地导入：下载 [Release](https://github.com/huixinzhi/ciyuan-zongmi/releases) 的 `.tgz` → 设置 → 插件 → 从本地导入 → 重启宿主。
- 电脑（DSH 桌面 / CLI）：下载 `-pc.zip` 解压，按 [README-电脑端.md](README-电脑端.md) 运行 `install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。

## 验证

```bash
npm test          # 269 项：266 通过 / 3 跳过（真实 API）/ 0 失败
npm run test:all  # 静态 14 项 + 离线测试
npm run verify:pstack   # 20 项
npm run verify:skills   # 13 项
```

## 来源与致谢

总秘站在这些公开仓库的肩膀上，免费提供、不以此收费。用到的仓库与地址如下：

| 来源 | 仓库地址 | 用到的内容 | 许可 |
|---|---|---|---|
| pstack | https://github.com/backnotprop/pstack | `pstack/` 下 60 个 Agent Skills、playbook 原文、24 条原则与任务路由方法；原始版权归 Lauren Tan，详见 `pstack/UPSTREAM.md` | MIT |
| dsh-flash-presets | https://github.com/LarryE135/dsh-flash-presets | 效率机制（工作水印 workSeq、复核 stamp、合并验证提醒）的借鉴 | MIT |
| dsh-live-task-progress | https://github.com/HuanYuOWQ/dsh-live-task-progress | 实时任务进度条与 `download_file` 下载器的借鉴 | MIT |
| dsh-help-me-to-ask | https://github.com/DoreiHime/dsh-help-me-to-ask | 可选联动：需求确认（总秘已内嵌 `zongmi_clarify`，不装也能用） | 以仓库为准 |
| dsh-agent-teams | https://github.com/NanmiCoder/dsh-agent-teams | 可选联动：多智能体团队（`zongmi_agents` 生成派遣单，不装也能用） | 以仓库为准 |

> 说明：pstack 的 60 份 `SKILL.md` 与 22 个 playbook 为原文；被技能正文引用的核心 `references/`、`scripts/`（statechart、show-me-your-work、poteto-mode 等）自 8.1.0-ciyuan.18 起随包恢复，其余附件不随包，以正文为准。

## 许可

MIT License · Copyright (c) 2027 huixinzhi · <https://github.com/huixinzhi>

第三方归属见「来源与致谢」；各上游的版权与许可以其仓库为准。

# 总秘 · ciyuan-zongmi

总秘是一个给 AI 会话加工作流程的 DSH 插件。它不提供模型，提供的是规则和工具：一轮对话里先复述目标、给出判断，再按定好的方案动手，做完用实际产物验证，交付前做独立复核，结尾留 5 条延伸。

插件包含提示词规则、23 个工具，以及 60 个来自 pstack 的工程技能。支持的宿主是 Maple Code、DSH-Go App、DSH 桌面与 CLI。当前版本 `8.3.0`，MIT 许可，免费使用。其他 Agent 软件可以照 [PORTABLE.md](PORTABLE.md) 接入。

## 安装

- 手机从链接导入：在 **设置 → 插件 → 从链接导入插件** 填入 `.tgz` 直链，不要填 Release 页面地址。当前版本链接：

  （发布后可用：`https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.3.0/ciyuan-zongmi-8.3.0.tgz`；发布前请用 [Release](https://github.com/huixinzhi/ciyuan-zongmi/releases) 页）

- 手机从本地导入：下载 [Release](https://github.com/huixinzhi/ciyuan-zongmi/releases) 的 `.tgz` → 设置 → 插件 → 从本地导入 → 重启宿主。
- 电脑（DSH 桌面 / CLI）：下载 `-pc.zip` 解压，按 [README-电脑端.md](README-电脑端.md) 运行 `install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。

## 使用

插件启用后自动生效，每轮按下面的流程走：

1. 复述目标，确认「你要的是…，对吗？」。
2. 给出判断：真正要什么、哪里没说透。
3. 拍板并动手：可逆的直接做；不可逆或对外生效的动作先确认。
4. 用实际产物验证，重大交付前做独立复核。
5. 结尾给 5 条延伸：前 3 条带「动作 / 预计耗时 / 依赖」，后 2 条是用户下一步推演。

需求含糊时先提问再开工；验收只凭实际产物（路径、命令输出、diff）；开工前自动生成开工单。查询状态用 `zongmi_status`，自检用 `zongmi`。默认授予执行权与操作权；`/zongmi off` 无效，要停用只能在宿主插件管理里禁用或卸载。

## 工具

| 类别 | 工具 |
|---|---|
| 判断 | `zongmi_brief` `zongmi_clarify` `zongmi_understand` `zongmi_tradeoff` `zongmi_premortem` `zongmi_reframe` |
| 拍板 | `zongmi_decide` `zongmi_task` `zongmi_review` `zongmi_close` `zongmi_steps` |
| 否决 | `zongmi_veto` |
| 预判 | `zongmi_predict` `zongmi_foresee` |
| 延伸 | `zongmi_context` `zongmi_memory` `zongmi_profile` `zongmi_export` |
| 调度 | `zongmi_orchestrate` `zongmi_agents` `download_file` |
| 工程技能 | `zongmi_skill`（60 技能、24 原则、12 类路由） |
| 状态 | `zongmi_status`、`zongmi`（自检） |

## 验证

```bash
npm test          # 318 项：315 通过 / 3 跳过（真实 API）/ 0 失败
npm run test:all  # 静态 14 项 + 离线测试
npm run verify:pstack   # 20 项
npm run verify:skills   # 13 项
```

## 文档

- [DESIGN.md](DESIGN.md)：设计、核心不变量与版本记录
- [TESTING.md](TESTING.md)：离线测试体系与基线
- [CONTRIBUTING.md](CONTRIBUTING.md)：反馈与提 PR
- [PORTABLE.md](PORTABLE.md)：可粘贴到其它 AI 软件的通用版
- [adapters/README.md](adapters/README.md)：各宿主落点
- [docs/WORKFLOW.md](docs/WORKFLOW.md)：总秘工作流程
- [docs/STANDARDS.md](docs/STANDARDS.md)：文档标准
- [docs/STRUCTURE.md](docs/STRUCTURE.md)：仓库结构地图

## 来源与致谢

总秘用了这些公开仓库的内容与做法，免费提供、不以此收费：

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

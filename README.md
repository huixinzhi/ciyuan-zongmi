# 总秘 · ciyuan-zongmi

给 AI 会话装一套工程方法：判断 → 拍板 → 执行 → 验证 → 复核 → 延伸。不是模型，是 DSH 插件（提示词规则 + 24 个工具 + 60 个 pstack 技能）。

当前版本 `8.2.0-ciyuan.2` · MIT · 适用 Maple Code / DSH-Go App / DSH 桌面与 CLI（其他软件见 [PORTABLE.md](PORTABLE.md)）。

## 优势

- **少走弯路**：每轮先复述目标、给判断再动手；改判、否决、验收全留痕。
- **证据说话**：验收必须挂可核验证据（路径 / 命令输出 / diff）；复核有任务单、独立性判定，不能口头通过。
- **自带方法**：pstack 60 技能、24 原则；按 12 类任务自动路由，只读需要的技能，不塞满上下文。
- **一套代码双宿主**：Maple Code、DSH-Go、DSH 桌面 / CLI；零依赖测试。
- **可读源码**：运行时源码恢复可读版（index.js + lib + scripts），发布不再靠单行压缩；60 个技能说明与 22 个 playbook 原文保留。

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

> 说明：pstack 的 60 份 `SKILL.md` 与 22 个 playbook 为原文；被技能正文引用的核心 `references/`、`scripts/`（statechart、show-me-your-work、poteto-mode 等）自 8.1.0-ciyuan.18 起随包恢复，其余附件不随包，以正文为准。

## 安装

- 手机从链接导入：在 **设置 → 插件 → 从链接导入插件** 填入 `.tgz` 直链。不要填 Release 页面地址，页面链接会被应用拒绝。当前版本直链：`https://github.com/huixinzhi/ciyuan-zongmi/releases/download/v8.2.0-ciyuan.2/ciyuan-zongmi-8.2.0-ciyuan.2.tgz`。
- 手机从本地导入：下载 [Release](https://github.com/huixinzhi/ciyuan-zongmi/releases) 的 `.tgz` → 设置 → 插件 → 从本地导入 → 重启宿主。
- 电脑（DSH 桌面 / CLI）：下载 `-pc.zip` 解压，按 [README-电脑端.md](README-电脑端.md) 运行 `install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。

## 验证

```bash
npm test          # 271 项：268 通过 / 3 跳过（真实 API）/ 0 失败
npm run test:all  # 静态 14 项 + 离线测试
npm run verify:pstack   # 20 项
npm run verify:skills   # 13 项
```

## 许可

MIT License · Copyright (c) 2027 huixinzhi · <https://github.com/huixinzhi>

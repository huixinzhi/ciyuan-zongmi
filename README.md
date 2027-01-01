# 总秘 · ciyuan-zongmi

给 AI 会话配一套靠谱的工作流程：先复述、再判断、动手做完、交付前复核、最后给延伸。它不是模型，是提示词规则 + 工具。

当前版本 `8.0.0-ciyuan.15` · MIT · 适用 Maple Code、DSH-Go App、DSH 桌面 / CLI；其他 AI 软件用 [PORTABLE.md](PORTABLE.md)。

## 安装

**手机（Maple Code / DSH-Go App）**：下载 Release 里的 `.tgz` → 设置 → 插件 → 导入 / 从本地导入（DSH-Go 只认 `.tgz`）→ 重启宿主。也可在仓库根目录执行 `npm pack`。

**电脑（DSH 桌面 / CLI）**：下载 `-pc.zip` 解压，按 [README-电脑端.md](README-电脑端.md) 运行 `install-dsh.sh`（Mac/Linux）或 `install-dsh.ps1`（Windows）。

## 能力

| 能力 | 工具 |
|---|---|
| 判断 | `zongmi_clarify` `zongmi_brief` `zongmi_understand` `zongmi_tradeoff` `zongmi_premortem` `zongmi_reframe` |
| 拍板 | `zongmi_decide` `zongmi_task` `zongmi_review` `zongmi_close` |
| 否决 | `zongmi_veto`（`/zongmi release` 单次放行） |
| 预判 | `zongmi_predict` `zongmi_foresee` |
| 延伸 | `zongmi_context` `zongmi_memory` `zongmi_profile` `zongmi_export` |
| 调度 | `zongmi_orchestrate` `zongmi_agents` `download_file` |
| 工程技能 | `zongmi_skill`（pstack 60 技能、24 条原则，按任务路由） |

另有 `zongmi_status`（状态总览）与 `zongmi`（自检）。默认全授执行权与操作权，只有不可逆或对外生效的动作才先确认；可用 `/zongmi revoke exec|operate` 收回、`/zongmi grant` 恢复。`/zongmi off` 无效，停用只能在设置 → 插件里禁用或卸载本插件。

## 删减后的结构

按 pstack 的「先减后加」原则，仓库只保留能跑、能被读到的内容：

- `pstack/skills/`：60 个技能的 `SKILL.md`、22 个 playbook、references 原文；本机不可运行的 TS / Lean / YAML / 可执行脚本附件已删除。保留的 SKILL.md 原文里提到的 `scripts/…` 路径仅作文本参考，附件不再随包分发。
- `index.js` + `lib/`：插件本体与工具实现；`scripts/` + `test/`：零依赖校验与离线测试。
- 全仓文本行数约 2.7 万 → 约 1.35 万（-50%）；自有代码约 9.4k 行。回退点：git tag `pre-shrink-8.0.0-ciyuan.14`。

## 验证

```bash
npm test          # 离线测试：118 通过 / 0 失败（3 项真实 API 跳过）
npm run test:all  # 静态检查 14 项 + 离线测试
npm run verify:pstack && npm run verify:skills
```

更多见 [TESTING.md](TESTING.md)。

## 许可

MIT License · Copyright (c) 2027 huixinzhi · <https://github.com/huixinzhi>

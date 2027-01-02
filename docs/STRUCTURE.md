# 仓库结构地图

## 顶层

| 路径 | 作用 |
|---|---|
| `index.js` | 插件入口：工具、门禁、面板、命令、提示词（`ROLE_PROMPT`） |
| `lib/` | 逻辑模块（`.mjs`）：playbook、catalog、clarify、context、review-gates 等 |
| `test/` | 离线测试（`node --test test/*.test.mjs`） |
| `scripts/` | 校验脚本：verify-static / verify-pstack / verify-skills / verify-all 等 |
| `bench/` | 基准样本（`node bench/run.mjs`） |
| `pstack/` | 第三方 Agent Skills 原文（pstack，MIT，见 `pstack/UPSTREAM.md`） |
| `adapters/` | 各 Agent 软件的落点说明 |
| `*.tgz` / `*-pc.zip` | 打包产物 |

另有 `OPTIMIZATION.md`、`README-电脑端.md` 等文档。

## 文档地图

- 入口：[README.md](../README.md)（定位、能力、安装、验证、来源）
- 设计与版本记录：[DESIGN.md](../DESIGN.md)
- 测试体系：[TESTING.md](../TESTING.md)
- 贡献与反馈：[CONTRIBUTING.md](../CONTRIBUTING.md)
- 跨软件提示词：[PORTABLE.md](../PORTABLE.md)、[adapters/README.md](../adapters/README.md)
- 文档标准：[STANDARDS.md](STANDARDS.md)
- 工作流程：[WORKFLOW.md](WORKFLOW.md)

## 不能乱动

- `pstack/` 第三方原文：保留来源与许可。
- `node_modules/`：第三方依赖，不手改。
- `.tgz` / `-pc.zip` 打包产物。

## 来源与许可

见 [README.md](../README.md) 的「来源与致谢」与根目录 [LICENSE](../LICENSE)。

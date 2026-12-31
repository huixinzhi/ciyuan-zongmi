# dsh-zongmi · 设计

## 结构

- `index.js`：插件入口（工具、门禁、面板、命令）
- `lib/playbook.mjs`：预测 / 延伸 / 判断 / 红线
- `lib/catalog.mjs`：插件调度目录
- `PORTABLE.md` + `adapters/`：跨 Agent 软件接入

## 能力

- **决策**：brief / decide / task / close
- **否决**：veto（soft / hard）+ 内置红线 + guard 强制
- **预测**：predict + playbook 自动补全
- **延伸**：extend（下一步 / 还能加什么 / 后续坑）
- **审阅**：review → subagent → record
- **调度**：orchestrate
- **跨软件**：export / PORTABLE / adapters

## 存储

按会话存 state（≤64KB 自动裁剪），全局存 profile。全部 try/catch 降级。

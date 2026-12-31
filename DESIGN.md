# dsh-zongmi · 设计

## 结构

- `index.js`：插件入口（工具、门禁、面板、命令）
- `lib/playbook.mjs`：预测 / 延伸 / 判断 / 决策分级 / 规划 / 行业库 / 复盘 / 适配
- `lib/catalog.mjs`：插件调度目录
- `PORTABLE.md` + `adapters/`：跨 Agent 软件接入

## 能力

- **决策**：brief / decide / task / close；autonomy=auto|balanced|ask（默认 auto，总秘直接拍板）
- **规划**：plan（阶段 / 依赖 / 关键路径）
- **否决**：veto（soft / hard）+ 内置红线 + guard 强制
- **预测**：predict + playbook（技术 12 类 + 行业 12 类）自动补全
- **延伸**：extend（下一步 / 还能加什么 / 后续坑）
- **审阅**：review → subagent → record
- **复盘**：reflect（教训写入 devlog）
- **交接**：handoff
- **调度**：orchestrate
- **跨软件**：export / adapter / PORTABLE / adapters

## 存储

按会话存 state（≤64KB 自动裁剪），全局存 profile。全部 try/catch 降级。

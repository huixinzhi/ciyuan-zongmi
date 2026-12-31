# dsh-zongmi · 设计

## 结构

- `index.js`：插件入口（工具、门禁、面板、命令）
- `lib/playbook.mjs`：判断 / 决策分级 / 预测 / 延伸 / 规划 / 行业库 / 复盘 / 契约拆分 / 经验匹配 / 适配
- `lib/catalog.mjs`：插件调度目录
- `PORTABLE.md` + `adapters/`：跨 Agent 软件接入

## 能力

- **决策**：brief / decide / task / close / rewind（autonomy=auto|balanced|ask）
- **规划**：plan（阶段 / 依赖 / 关键路径）
- **否决**：veto（soft / hard）+ 内置红线 + guard
- **预测**：predict + playbook（技术 12 类 + 行业 12 类）
- **延伸**：extend（下一步 / 还能加什么 / 后续坑）
- **战报**：briefing（健康分 / 进度 / 警戒）
- **盯梢**：watch（每轮提醒直到办完）
- **问题**：questions（关键问题 + 默认做法）
- **审阅**：review → subagent → record
- **复盘**：reflect ｜ **交接**：handoff ｜ **调度**：orchestrate ｜ **跨软件**：export / adapter

## 创新件

- **需求契约**（contract）：把用户原话拆成可验收条目 C1/C2…，逐条 met/waive 对账；覆盖率进入健康分、结项检查、面板进度条
- **决策回测**（bet）：拍板时下注「若是好决定会出现什么信号」，到期 hit/miss 结算，累计决策胜率
- **跨会话经验库**（lesson）：经验全局共享，按关键词自动召回并注入开工单与系统提示

## 面板（总秘 · 指挥台）

只展示不切换：metric 健康度/决策胜率 · progress 任务与契约进度 · steps 阶段条 · callout 警戒 · table 未完成任务 · keyValue 汇总 · 事件动态。

## 存储

按会话 state（≤64KB 自动裁剪）+ 全局 profile / lessons；全 try/catch。

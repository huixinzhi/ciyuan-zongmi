# 贡献与反馈

## 提 issue 前

- 确认版本：`/zongmi` 自检或 `package.json` 版本号。
- 写清宿主（Maple Code / DSH-Go App / DSH 桌面 / CLI）与现象、复现步骤、期望结果。
- veto / 红线 / 门禁问题请注明是哪条 veto 或哪类操作，有能复现的命令更好。
- 不要贴 token、密钥或未经脱敏的诊断快照。

## 提 PR

```bash
node --check index.js lib/*.mjs
node --test test/*.mjs
npm pack
```

- 文档（README / DESIGN / TESTING / PORTABLE / adapters / docs）与实现要同步，不夸大，做不到的写明边界。
- 行为有变更时在 DESIGN.md「版本记录」加一条：改了什么、怎么验证的。
- 核心不变量见 `DESIGN.md` 的「核心不变量与适配层」。

## 核心不变量

- 总秘模式强制生效，不提供会话级关闭。
- 工具调用拦截按 guard 的顺序走。
- 验收只凭实际产物，复核要 `zongmi_review(record)` 记录才算。
- 每轮输出 5 条延伸（前 3 条延伸 + 后 2 条推演），文档不写代码里没有的功能。

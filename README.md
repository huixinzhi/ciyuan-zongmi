# 总秘（zongmi）· Maple Code 插件

一个帮你「动脑 + 动手」的会话管家：先听懂你，再给方案、干活、挑毛病、复查，最后给延伸。

## 它做什么

- **有执行权和操作权**：总秘可以直接拍板并动手（改文件、跑命令、改配置、发版），不用反复问你「要不要做」；只有不可逆/对外生效的事才先请示。
- **听懂你**：你随口一句「弄一下」，它会先复述「你要的是…，对吗？」并列出 2-3 种可能，不会闷头瞎猜。
- **给判断**：先告诉你该怎么干、为什么，不把选择题丢回给你。
- **拦危险**：根级删除、格式化、刷机分区等操作会被直接拦下，需要你 `/zongmi release` 放行。
- **挑毛病**：拍板前先反过来想「这事怎么黄」，提前给你打预防针。
- **帮复查**：大活交付前让第二个模型独立复核，不通过不交付。
- **给延伸**：每轮结尾顺手给你 1-3 条下一步建议。

## 安装（给朋友）

1. 解压 `zongmi-7.0-ciyuan.3.tar.gz`（或 `.zip`）。
2. 把 `dsh-zongmi-7.0-ciyuan.3/` 整个文件夹放到 Maple Code 的插件包目录：
   `/root/.maple-plugins/packages/8757edfa-9b04-4de9-bd2f-bc59c8972a0a/`
3. 打开 `plugins.json`（`no_backup/plugins.json`），确认里面有这么一条（或直接把包里的 `plugin-entry.json` 合并进去）：

```json
{
  "directory": "8757edfa-9b04-4de9-bd2f-bc59c8972a0a",
  "active": true,
  "local": true,
  "name": "dsh-zongmi",
  "version": "7.0-ciyuan.3",
  "settings": {}
}
```

4. 重启 Maple Code。
5. 随便发一句话，输入框上会出现「总秘」胶囊，点开就是指挥台面板。

> 也可以直接运行解压出来的 `install.sh`，它会帮你把文件拷到包目录，最后手动改一下 `plugins.json` 即可。

## 怎么用

不用记命令，正常说话就行。它会在需要时自动干活（生成方案、拦危险、提醒复查）。

想手动指挥，可以在输入框打 `/zongmi`：

| 命令 | 作用 |
|---|---|
| `/zongmi status` | 看当前进度、定下的方案、拦下的操作 |
| `/zongmi brief <目标>` | 记下目标，让助手先开工 |
| `/zongmi decide <文本>` | 你直接拍板，覆盖当前方案 |
| `/zongmi veto <关键词>\|<原因>` | 禁止某个操作（含关键词的调用会被拦） |
| `/zongmi release <编号>` | 解除某条禁止 |
| `/zongmi review` | 看最近一次独立复核结果 |
| `/zongmi close` | 收尾检查：能不能交付 |
| `/zongmi authority` | 查看总秘权限（执行权 / 操作权） |
| `/zongmi grant [exec\|operate]` | 授予总秘执行权 / 操作权（默认已全授） |
| `/zongmi revoke [exec\|operate]` | 收回权限（收回后动手前先请示） |
| `/zongmi doctor` | 自检：插件各部件是否正常 |
| `/zongmi help` | 看全部命令 |

## 常见问题

**Q：为什么文件名 / 包名里有 dsh？**
A：`dsh` 是 Maple Code 插件系统的统一前缀（类似 Android 里的 `com.`），`dsh-master`、`dsh-advisor`、`dsh-context` 都这样，不是笔误。你发给朋友的安装包已经改名为 `zongmi-*`，解压出来的文件夹仍叫 `dsh-zongmi-*`——这是插件内部标识，改名会导致插件不加载。

**Q：插件列表里为什么有两个带「总秘」的条目？**
A：一个是插件本体「总秘 · dsh-zongmi」（面板 + 输入框胶囊 + 工具），另一个是它自带的速查技能「总秘速查」（dsh-zongmi-skill），只给模型查工具用法用，不影响使用。

**Q：会不会和总管（dsh-master）、顾问（dsh-advisor）打架？**
A：不会。总秘不依赖它们，也不调它们；它们开着也不冲突，各走各的。总秘开工只调 `zongmi_brief` 一次就够。

**Q：能不能关掉？**
A：本会话里关不掉（`/zongmi off` 无效）；停用只能在 Maple Code「设置 → 插件」里禁用或卸载它。

## 工具一览

| 工具 | 一句话 |
|---|---|
| `zongmi_brief` | 开工单：听懂你、给判断、定方案、列任务、说标准 |
| `zongmi_status` | 看状态 |
| `zongmi_decide` | 改方案 |
| `zongmi_veto` | 拦操作 / 解除拦操作 |
| `zongmi_task` | 任务清单与验收 |
| `zongmi_review` | 独立复核 |
| `zongmi_predict` | 记预测，事后对答案 |
| `zongmi_premortem` | 事前验尸：先想怎么黄 |
| `zongmi_tradeoff` | 多方案打分 |
| `zongmi_reframe` | 往上问一层 |
| `zongmi_understand` | 读懂你的话 |
| `zongmi_orchestrate` | 调度其它插件 |
| `zongmi_memory` / `zongmi_profile` | 记会话记忆 / 记你的长期偏好 |
| `zongmi_close` | 结项检查 |
| `zongmi_export` | 导出通用提示词，给别的软件用 |
| `zongmi_doctor` | 自检 |

## 文件说明

- `README.md`：你正在看的这份，给人看。
- `DESIGN.md`：给维护者看的设计说明（结构、原则）。
- `PORTABLE.md`：复制到别的 AI 软件用的通用提示词。
- `adapters/`：各软件（Claude Code、Cursor、Codex…）的放置位置。
- `install.sh`：一键拷贝脚本。

## 许可

MIT © 2026 huixinzhi（作者：huixinzhi · github.com/huixinzhi）

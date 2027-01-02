# 8.3.0 测试报告

测试日期：2027-01-02（Asia/Shanghai）。环境：本机 Node（仓库 `package.json` 要求 >=20），零依赖测试。

## 汇总

| 命令 | 退出码 | 结果 |
|---|---|---|
| `node scripts/verify-static.mjs` | 0 | **14 pass / 0 fail** |
| `node --test test/*.test.mjs` | 0 | **tests 318 / pass 315 / fail 0 / skipped 3 / cancelled 0** |
| `node bench/run.mjs` | 0 | **144/144**（security 44/44、tool-policy 20/20、evidence 20/20、review-independence 15/15、dag 15/15、injection 20/20、efficiency 10/10） |
| `node scripts/verify-pstack.mjs` | 0 | ALL PASS |
| `node scripts/verify-skills.mjs` | 0 | ALL PASS |
| `node scripts/lint.mjs` | 0 | 116 文件语法检查 + 40 核心文件规则，0 fail |
| `node scripts/typecheck.mjs` | 0 | N/A（纯 ESM JavaScript，无 TypeScript/Flow 类型系统） |
| `node scripts/cold-start.mjs` | 0 | cold-start PASS（23 工具 / 2 命令 / 1 guard / mode=standard） |
| `node scripts/eval-run.mjs` | 0 | 3 项任务 3 通过 / 0 失败（static-verify、exports-compat、p0-security-regression） |

3 个 skipped 为真实 API 集成测试（需要外部 API key，按设计跳过）。

## 各阶段新增回归测试

- P0：`test/p0-security.test.mjs`、`test/security-p0.test.mjs`
- P1：`test/p1-evidence.test.mjs`（含 4 进程 × 5 次并发）、`test/evidence-concurrency.test.mjs`（6 进程 × 20 条）、`test/p1-memory.test.mjs`、`test/p1-state.test.mjs`（8 worker × 40 次写入，最终 rev=320）、`test/p1-reviewer.test.mjs`
- P2：`test/p2-mode.test.mjs`、`test/p2-once-auth.test.mjs`、`test/p2-authority.test.mjs`、`test/p2-exports-compat.test.mjs`（导出 + 23 工具 / 2 命令 / 1 guard 注册快照）、`test/p2-eval.test.mjs`

## 结论

P0 安全测试全部通过；复测：`318 tests / 315 pass / 3 skipped / 0 fail`，静态 14/14，eval 3/3，bench 144/144，verify-pstack 与 verify-skills 全部 PASS；原始日志见 `docs/8.3.0/logs/`（含命令、HEAD、退出码；R1 整改日志 `verify-e5de87d.log`，R2 整改日志 `verify-r2fix.log` 与 `verify-r2docs.log`；最终验证日志 `verify-final.log`）。**真实宿主**：DSH web profile 已做启动加载验证（见下）；Maple Code 未测；其余测试来自 mock 宿主。

## R2 整改（367d0a0）新增与调整的测试

- `test/p2-once-auth.test.mjs`：新增 bash 文本用例——删除命令（rm / rmdir / git rm / sudo rm / 连接符后的 rm）识别为 `delete`；`echo hi`、`grep rm file.txt`、`grep rmdir file.txt` 不误判。
- `test/p2-authority.test.mjs`：`evaluateTool` 拒绝结果带稳定 `code`（unknown-tool / orphan-session / exec-revoked / operate-revoked / tier-denied / not-bootstrapped）。
- `test/p2-boundary.test.mjs`（新）：无 dshGo 桥回退本地文件存储并完成真实 `zongmi_brief` 开工流程；`DSH_HOME` 指向普通文件时目录不可创建不崩溃；空输入与 10 万字符超长输入扫描不抛且放行；危险命令在长文本中仍被拦截。
- `test/tool-policy.test.mjs`：拒绝结果键集合断言更新为包含 `code`（并断言 `code === 'exec-revoked'`）。
- 先失败后通过：新增用例在修复前实测为失败（`code` 为 undefined、删除命令识别为空），修复后 12 项专项测试全绿，全量 318/315/3/0。

## 真实宿主加载验证（DSH web profile）

- 环境：dsh 0.3.0-rc.2（Node v24.22.3）；profiles/web 备份旧 8.2.0-ciyuan.5 后装入 8.3.0（package.json / plugin-entry.json 版本均 8.3.0）。
- `dsh --profile web --port 0 --no-open` 启动临时实例成功并打印本地 URL，无插件加载报错；Node fetch 根路径返回 HTTP 401（需 token 认证），实例随后终止。
- 日志：`docs/8.3.0/logs/real-dsh-web-830-verify.log`（token 已打码）；旧版备份在 /tmp/backup-zongmi-8.3.0/profile-web-zongmi（易失）；回滚亦可用 Release v8.2.0-ciyuan.5 的 .tgz 重装。
- 未做：/总秘自检、/zongmi authorize、撤权后 web_search 被拒的交互冒烟；Maple Code 未测。

## R3 整改（1b29935）后的测试

- 先失败后通过：修复前实测红（`docs/8.3.0/logs/red-r3-before-fix.log`：无桥 bash 删除命令未触发一次性授权、端到端 once-auth 用例失败，exit=1）；`index.js` 增设 `argCommandText` 让 once-auth 使用真实命令文本后，专项 13/13 转绿，全量 318/315/3/0。
- 新增/修正测试：
  - `test/p2-once-auth.test.mjs`：端到端 `bash {command:"rmdir /tmp/x"}` 未授权拒绝 → `/zongmi authorize delete rmdir /tmp/x` → 放行一次 → 再用被拒。
  - `test/p2-boundary.test.mjs`：无 dshGo 桥用真实 guard 断言一次性授权；存储不可创建断言明确原因；超长文本（10 万字符）中藏危险命令仍拦截。
  - `test/p2-authority.test.mjs`：补 `not-bootstrapped` 断言（6 个 code 全覆盖）。
- 最终验证：`docs/8.3.0/logs/verify-final.log`（HEAD、命令、exit=0：全量 318/315/3/0、静态 14/14、eval 3/3、bench 144/144、verify-pstack/verify-skills ALL PASS）。

## R4 复核整改（2ca8d88 与后续文档）

同模型盲审 R4 不通过，已整改：

1. **存储不可创建弱断言修正**：实测该场景 guard 返回「总秘开工门禁」（状态退化为空状态），断言改为精确匹配该拒绝，并断言只读放行、不崩溃。
2. **无桥回退落盘**：断言 `DSH_HOME/ciyuan-zongmi/s_<sid>__state.json` 实际存在。
3. **只读存储目录**：新增 `scripts/ro-home-probe.mjs`，用 Node 24 权限模型（`--permission --allow-fs-write=<store>`，DSH_HOME 不在可写白名单）在子进程真实禁止写状态目录，验证只读放行、非只读被拒、不抛异常。（原 `/proc/self` 方案会挂起，已弃用。）
4. **中途杀进程**：新增 `scripts/kill-mid-write.mjs` 与测试——写入循环中 SIGKILL 后，检查点可完整解析、无损坏 JSON（tmp+rename 原子）。
5. **门 1 工具**：新增 `scripts/lint.mjs`（116 文件语法检查 + 核心文件规则）、`scripts/cold-start.mjs`（冷启动导入/注册/导出契约）、`scripts/typecheck.mjs`（如实输出 N/A：纯 ESM JavaScript 无 TypeScript/Flow 类型系统）；`package.json` 增加 lint/typecheck/cold-start 脚本。
6. **文档与证据**：README「本地未入库项」旧措辞与提交清单修正；`red-r3-before-fix.log` 补 `red-r3-meta.log`（HEAD=da0f983、命令、exit=1，事后补记）；`verify-final.log` 绑定 8e4fae6 的说明，新增 `verify-r4.log`（HEAD、9 项命令、退出码）。测试总数 318 / 315 通过 / 3 跳过。

仍未满足（环境限制，本机无法补）：**Maple Code 未测**（只有 DSH 0.3.0-rc.2）；DSH 仅做启动加载与 HTTP 401，未做 `/总秘自检` 交互冒烟；独立模型复核不成立（同模型）。

## R5 复核整改（原子写与文档统一）

- **fileStoreOf 原子写**（H3）：无桥回退主存储的 `write()` 改为 tmp + rename（失败清理 tmp），SIGKILL 不会留下半截 `s_<sid>__state.json`；无桥测试加「无 .tmp 残留 + 落盘状态可解析且 bootstrapped=true」。SIGKILL 专项实验仍只覆盖 state-store（fileStore 为同一原子模式，未单独 kill 实验）。
- **只读探针断言精确化**：nonReadReason 断言改为 `/总秘开工门禁/`。
- **证据绑定约定**（H2）：验证日志的 HEAD 记录的是「生成日志时的提交」（含全部代码/测试/脚本）；之后只追加文档、日志与 diff，代码不变；`git diff <日志HEAD>..HEAD --stat` 可验证仅文档变化。把日志自身提交进 git 必然推进 HEAD，因此「日志 HEAD == 当前 HEAD」在结构上不可能，本目录以该约定为准。
- **文档统一**：04 数字统一 318/315；根 README 测试数字；01 旧「无存证/未配置」表述加注已由 R4 补齐；02 归属更正；docs README 提交清单补 493d165/abdadd2/dc75ce7；备份易失说明；后续 verify 日志用完整命令行。

## R6 复验后的未覆盖项（如实）

- fileStore 原子写已实现（tmp+rename），但**没有独立可证伪的 SIGKILL 实验**（无桥状态文件小、写入快；state-store 的 SIGKILL 实验不可直接外推）。
- fileStore 的并发写与新实例重启读回无专项测试（state-store 有并发 8×40 测试）。
- Maple Code 未测（本机只有 DSH）；DSH 仅启动加载 + HTTP 401，未做 `/总秘自检` 交互冒烟。
- Node 20/22 兼容未验证（真机 Node v24.22.3）。
- 证据绑定约定已写，`git diff 6bd734e..HEAD --stat` 的原始输出见 `logs/verify-r6.log`。

# 8.3.0 安全审计报告

- 项目：`huixinzhi/ciyuan-zongmi`
- 范围：`7aa178b`（8.2.0-ciyuan.5 基线）→ `a060a0a`（8.3.0 版本提交）及 R1–R6 复核整改提交（见文末各段）
- 审计日期：2027-01-02
- 判定：P0 安全修复全部落地并通过回归测试；P1 已落地；P2 已全部落地（分级授权在 e5de87d 完成按档判权，full 保持旧行为）；未覆盖风险见文末。

## 一、P0 安全修复（提交 b850930）

| 编号 | 问题 | 位置 | 修复 |
|---|---|---|---|
| P0-1 | guard 状态未加载时放行非只读工具 | `index.js`（guard / `loadSession`） | 未加载时只读工具放行，非只读工具拒绝并触发 `loadSession`；`loadSession` 读取失败不再标记 `_loaded = true`，错误写入 `_loadError` |
| P0-2 | 注入扫描器异常或返回无效结果时 fail-open | `index.js`、`lib/security.mjs` | 新增 `scanGuardDecision` / `evaluateScanResult`：扫描异常或无效结果一律拒绝；扫描范围限定在 `exec` 类工具 |
| P0-3 | tool-policy 与 security 分类不一致 | `lib/security.mjs`、`lib/tool-policy.mjs` | `security.mjs` 复用 `tool-policy` 的 `getPolicy`，新增 `stateLoadFallback`；`todo_write` 定为非只读（`control` + `operate`）；`send_message` 加 `exec`；`job_kill` 加 `exec` + `operate` |
| P0-4 | 手机工具读写不分 | `lib/tool-policy.mjs` | `mcp__phone__apps`、`mcp__phone__calendar_list`、`mcp__phone__diagnostics`、`mcp__phone__screen` 改为纯只读 `read`；其余手机工具保持 `device` + `exec`；新增 `isPureReadCategories`（允许 `read` 与 `device` 组合） |

验证：`test/p0-security.test.mjs`、`test/security-p0.test.mjs`、`test/security-guard.test.mjs`、`test/tool-policy.test.mjs`、`test/guard.test.mjs` 全部通过。

## 二、P1 证据与记忆

| 项 | 提交 | 实现要点 |
|---|---|---|
| 证据跨进程互斥 | `b658aef`、`ba16b88` | `lib/evidence.mjs` 新增 `acquireFileLock`（`openSync(lock,'wx')`、15s 陈旧锁清理、8s 超时）；`record()` 在锁内读记录、生成 id/hash、append，写后回读最后一条核对 `id` 与 `hash`；写入失败抛出错误，不返回成功 |
| 三级证据 | `b658aef` | `EVIDENCE_TIERS` = `execution` / `artifact` / `acceptance`，`tierForKind` 未传时按 `kind` 推断；`record` 接受 `tier` 并对非法值抛错，`verifyRecord` 校验合法性；临时文件名加随机串，失败时删除临时文件 |
| 并发回归测试 | `ba16b88` | 6 进程 × 20 条并发记录，校验 id 唯一、链完整 |
| 记忆元数据 | `85bfbc2` | `lib/memory-store.mjs` 新增 `MEMORY_STATUSES`、`GLOBAL_MEMORY_SOURCES`（`user` / `user_confirmed` / `host` / `host_confirmed`）、`normalizeConfidence`（0..1，默认 0.5）、`normalizeStatus`；`normalizeMemories` 与 `addMemory` 支持 `provenance`、`confidence`、`status` |
| 全局记忆写入来源限制 | `85bfbc2` | 全局记忆（`projectId` 为空）只允许全局来源写入，否则抛错 |
| 纠正链 | `85bfbc2` | `correctMemory` 新条目继承 `provenance`、`confidence`，`status: 'active'`；旧条写入 `supersededBy` 并置 `status: 'superseded'` |
| 文件存储并发 | `0d30ac6` | `lib/state-store.mjs` 加入同类文件锁；`writeCheckpoint` 在锁内读 rev、校验 `expectedRev`、tmp + rename 原子写；8 worker × 40 次并发测试（320 次写入，最终 `rev = 320`） |
| reviewer 身份 | `a58116c`、`7cca7f6` | `isReviewerExec` 只信宿主 preset 字段（`agent.preset`、`agent.agentPreset`、`session.header.preset`、`session.header.agentPreset`），不再按名字/角色/标题字符串匹配；`lib/review-gates.mjs` 的 `reviewerIdentity` 增加 `reviewerSource` 标记，宿主身份优先于参数自报 |

## 三、P2 架构升级

| 项 | 提交 | 实现要点 |
|---|---|---|
| light/standard/strict 工作模式 | `cba66b1` | 新增 `lib/work-mode.mjs`：`WORK_MODES`、`WORK_MODE_PROFILES`（`reviewEverySteps` 8/4/2）、`normalizeWorkMode`（默认 `standard`）、`workModeProfile`；`DEFAULTS.mode` 与 `CONFIG_KEYS` 增加 `mode`；未显式配置步数时按模式取默认，不改变高风险操作的安全门槛 |
| 目标绑定一次性授权 | `1ce149e` | 新增 `lib/once-auth.mjs`：`ONCE_AUTH_KINDS`（`delete` / `publish` / `prod`）、`onceAuthNeed`、`onceAuthTarget`、`grantOnceAuth`、`checkOnceAuth`；授权必须绑定目标，匹配后从列表移除（用一次即消耗）；未授权时 `policy-deny` 审计 code `once-auth`；新增 `/zongmi authorize <kind> <target>` |
| 分级授权 | `ad76a67` | 新增 `lib/authority.mjs`：`AUTHORITY_MODES`（`tiered` / `full` / `ask`）、`normalizeAuthority`（默认 `tiered`）、`authorityTier`（delete/prod→high；exec/device→exec；全 read→read；其余 operate）；`DEFAULTS.authority` 改为 `tiered`；e5de87d 在 `tool-policy` 接入 tiered 分级判权（operate 级需操作权、exec 级需执行权、high 级需两者）并补纯函数与端到端测试 |
| index.js 去重 | `d28de3f` | `isReviewerExec` 改为复用 `lib/tool-policy.mjs` 的 `isReviewerExecution`，保留导出名 |
| 分模块 | `89af75f` | 新增 `lib/guard-helpers.mjs`：`textOfContent`、`matchAny`、`vetoToolMatch`、`shouShuPlanCheck` 从 `index.js` 抽出；新增 `test/p2-exports-compat.test.mjs` 锁定导出（`name`/`inject`/`Config`/`apply`/`isReviewerExec`）与 23 个工具、2 个命令、1 个 guard 的注册快照 |
| 真实任务评测框架 | `518a417` | 新增 `lib/eval-runner.mjs`（`EVAL_TASKS` 三个真实任务、`runEvalTask`、`runEvalSuite`、`formatEvalReport`，用真实命令退出码与超时判定）、`scripts/eval-run.mjs` 入口、`test/p2-eval.test.mjs` |

## 四、R1 复核整改（e5de87d）

同模型盲审 R1 发现以下问题，已整改并补测试：

1. **分级授权已落地**：`evaluateTool` / `evaluateToolPolicy` 在 `policy.auth` 检查后，对 `authority === 'tiered'` 追加等级检查——`operate` 级需操作权、`exec` 级需执行权、`high` 级需执行权+操作权；`full` 保持旧行为；默认 grant 全授时行为与 8.2.0 相同（只加严不放松，不降高风险门槛）。新增纯函数测试与 mock 宿主端到端测试（tiered 撤操作权后 `web_search` 被拒，full 仍放行）。
2. **一次性授权严格绑定目标**：`checkOnceAuth` 改为 `t !== '' && g.target === t`，`*` 与空目标不再匹配任何目标；测试补 `*`、空目标、空请求目标三条反例。
3. **扫描范围**：基线 `7aa178b` 同样只对 `exec` 类工具扫描（`/tmp/base-index.js` 第 1016-1018 行：`cats.includes('exec')` 才调 `scanArguments`），本版未收窄范围；新版在扫描异常/无效结果时失败关闭（基线 `catch {}` 吞错放行），不降门槛。
4. **帮助文本**：`HELP_TEXT` 与 `/zongmi` 命令描述补 `authorize <kind> <target>`。
5. **文档不实陈述已修正**（判定行、文件清单、测试报告、变更记录）。
6. **证据链**：新增 `docs/8.3.0/logs/` 原始日志（含命令、HEAD、退出码）；新增基线 worktree 上 P0 测试先失败的原始输出（`logs/p0-red-on-base.log`）。

## 五、R2 复核整改（367d0a0）

同模型盲审 R2 继续打回，已整改：

1. **bash 删除命令绕过一次性授权**（根因）：`lib/once-auth.mjs` 新增 `DELETE_RE`，在命令位置识别 `rm` / `rmdir` / `unlink` / `git rm` / `Remove-Item` / `del`（`grep rm` 等文本不误判），命中即按 `delete` 类要求目标绑定一次性授权；新增 bash 文本用例与反例。
2. **guard 审计 code 为空**（根因）：`evaluateTool` 的 6 个拒绝分支补稳定 `code`（`unknown-tool` / `orphan-session` / `exec-revoked` / `operate-revoked` / `tier-denied` / `not-bootstrapped`）；`tool-policy` 结构断言同步更新并加 `code` 值断言。
3. **`plugin-entry.json` 未入 git**（根因）：从 `.gitignore` 移除该忽略项并纳入版本库（文件只含配置与 schema，无敏感信息）；`npm pack --dry-run` 包含它（2.2 kB）。
4. **边界门补测**：新增 `test/p2-boundary.test.mjs`——无 dshGo 桥回退本地文件存储（按真实流程 `zongmi_brief` 开工后放行）、`DSH_HOME` 指向普通文件时目录不可创建不崩溃、空输入与 10 万字符超长输入扫描放行且危险命令仍拦截。中途杀进程仍无专项存证。
5. **证据与 HEAD 绑定**：新增 `docs/8.3.0/logs/verify-r2fix.log`（含命令、HEAD、退出码，覆盖 verify-pstack / verify-skills）；本目录另有 `p0-red-on-base.log`（基线 P0 测试 `exit=1`）。
6. **文档**：README 提交计数按实际更正；`03-FULL-DIFF.diff` 重新生成时排除 `docs/8.3.0`（不再嵌套旧版 diff）；04 报告删除“R1 前后两个时点”的失实表述。

## 六、未覆盖风险与已知限制

1. **真实宿主**：DSH `0.3.0-rc.2`（web profile）已装入 8.3.0 并启动临时实例成功（`docs/8.3.0/logs/real-dsh-web-830-verify.log`：启动成功、根路径 HTTP 401 属需 token 认证；未做 /总秘自检 等交互冒烟）；**Maple Code 未测**；其余测试基于 `scripts/mock-host.mjs` 模拟宿主。
2. 状态/证据锁采用 15s 陈旧锁抢占策略，极端慢节点下的锁误抢风险未做压测评估。
3. **独立复核限制**：唯一可用子代理模型与本轮执行模型同为 `deepseek-flash`，复核只能算同模型盲审，不满足「不同模型独立复核」的独立性要求。
4. **中途杀进程 / 只读目录 / lint / cold-start**：R2 时点未覆盖，R4 已补齐（见 R4 段）；typecheck 为 N/A（无类型系统）。

## 七、R3 复核整改（1b29935）

同模型盲审 R3 仍打回，已整改：

1. **once-auth 真实接线不生效**（根因）：guard 传给 `onceAuthNeed` 的文本是 `JSON.stringify(args)`，引号破坏命令位置锚点。`index.js` 新增 `argCommandText(args, fallback)`，从 `command` / `cmd` / `input` / `text` 取真实命令文本；一次性授权检查改用它。端到端测试走真实 guard：`bash {command:"rmdir /tmp/x"}` → 未授权拒绝（理由含“一次性授权”）→ 授权后放行一次 → 再用被拒。
2. **边界测试假断言修正**：`test/p2-boundary.test.mjs` 无桥用例改为已注册 `bash` + 真实 guard；存储不可创建断言“非只读被拒且有原因”；长文本用例改为 10 万字符 + 藏危险命令仍被拦截。
3. **`not-bootstrapped` 断言补齐**（`test/p2-authority.test.mjs`）。
4. **真机证据补强**：`docs/8.3.0/logs/real-dsh-web-830-verify.log` 重新生成，记录命令、profile 版本快照（package/plugin-entry=8.3.0，mode=standard，authority=tiered）、启动日志、HTTP 401、退出码 0；`verify-final.log` 记录当前 HEAD 下全量/静态/eval/bench/pstack/skills 的退出码。
5. **文档修正**：README/02 去掉“plugin-entry.json 被 .gitignore 忽略/未入库”的过时表述；04/06 与真机段统一；删除不存在的 `verify-367d0a0.log` 引用；README 补全提交清单；`p0-red-on-base.log` 补完整 HEAD。

仍未覆盖（环境限制）：**Maple Code 无法在本环境测试**（本机只有 DSH 0.3.0-rc.2）；DSH 仅做启动加载 + 根路径 HTTP 401（未做 `/总秘自检` 等交互冒烟）；只读目录与中途杀进程已在 R4 补齐（见 R4 段）；lint / cold-start 已补，typecheck 为 N/A；独立模型复核不成立（同模型）。

## R4 复核整改（2ca8d88 与后续文档）

同模型盲审 R4 不通过，已整改：

1. **存储不可创建弱断言修正**：实测该场景 guard 返回「总秘开工门禁」（状态退化为空状态），断言改为精确匹配该拒绝，并断言只读放行、不崩溃。
2. **无桥回退落盘**：断言 `DSH_HOME/ciyuan-zongmi/s_<sid>__state.json` 实际存在。
3. **只读存储目录**：新增 `scripts/ro-home-probe.mjs`，用 Node 24 权限模型（`--permission --allow-fs-write=<store>`，DSH_HOME 不在可写白名单）在子进程真实禁止写状态目录，验证只读放行、非只读被拒、不抛异常。（原 `/proc/self` 方案会挂起，已弃用。）
4. **中途杀进程**：新增 `scripts/kill-mid-write.mjs` 与测试——写入循环中 SIGKILL 后，检查点可完整解析、无损坏 JSON（tmp+rename 原子）。
5. **门 1 工具**：新增 `scripts/lint.mjs`（116 文件语法检查 + 核心文件规则）、`scripts/cold-start.mjs`（冷启动导入/注册/导出契约）、`scripts/typecheck.mjs`（如实输出 N/A：纯 ESM JavaScript 无 TypeScript/Flow 类型系统）；`package.json` 增加 lint/typecheck/cold-start 脚本。
6. **文档与证据**：README「本地未入库项」旧措辞与提交清单修正；`red-r3-before-fix.log` 补 `red-r3-meta.log`（HEAD=da0f983、命令、exit=1，事后补记）；`verify-final.log` 绑定 8e4fae6 的说明，新增 `verify-r4.log`（HEAD、9 项命令、退出码）。测试总数 318 / 315 通过 / 3 跳过。

仍未满足（环境限制，本机无法补）：**Maple Code 未测**（只有 DSH 0.3.0-rc.2）；DSH 仅做启动加载与 HTTP 401，未做 `/总秘自检` 交互冒烟；独立模型复核不成立（同模型）。

## 九、R5 复核整改（原子写与文档统一）

同模型盲审 R5 不通过，已整改：

1. **fileStoreOf 原子写**（H3 根因）：无桥回退主存储 `write()` 改 tmp + rename（失败清理 tmp）；测试断言无 `.tmp` 残留、落盘状态可解析且 bootstrapped=true。SIGKILL 专项实验仍只覆盖 state-store。
2. **证据绑定约定**（H2）：验证日志 HEAD = 生成日志时的提交（含全部代码/测试/脚本），其后仅文档/日志/diff；`git diff <日志HEAD>..HEAD --stat` 可证代码未变。日志自身提交必然推进 HEAD，故「日志 HEAD == 当前 HEAD」结构上不可能。
3. **文档统一**：04/根 README 测试数字、01 旧表述、02 归属、docs README 提交清单、备份易失说明。

仍未满足（环境限制）：**Maple Code 未测**、DSH 无交互冒烟、独立模型复核不成立（同模型）、Node 20/22 兼容未验证。

## 十、R7 复验结论（B8，conditional）

R7 复验（同模型盲审）：在已检查项范围内未发现安全门槛/代码层面的违反；R6 整改 13 项中 12 项落实，1 项证据标注问题（verify-r6.log 的「excluding docs (expect empty)」因根 README 变更实际非空、且命令不完整）已在 `logs/verify-r7.log` 修正（完整命令行并排除根 README）。R7 结论：条件通过（conditional）；未达成硬约束：Maple Code 未测、DSH 无交互冒烟；未覆盖：fileStore 原子写无可证伪实验、fileStore 并发/重启、Node 20/22；非不同模型独立复核。

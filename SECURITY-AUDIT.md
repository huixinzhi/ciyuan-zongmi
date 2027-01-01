# 安全审计与第一阶段修复（2027-01-02）

对象：ciyuan-zongmi 8.0.0-ciyuan.12（提交 bb2a0f9 基础上）
方法：读代码 + 修复 + 自动化测试；不虚构未验证的能力。

## 一、现有架构与问题清单

### 已确认并修复（代码位置 + 再现方式）

1. **Guard 顶层 catch 失败放行（P0）**
   - 原来：`index.js` guard 回调最后是 `} catch { return undefined }`，任何检查异常都等于放行高风险工具。
   - 修复：新增 `lib/security.mjs` 的 `guardErrorFallback(exec)`；异常时按风险分类处理：执行/写入/网络/数据库/部署/权限/未知工具一律拒绝（失败关闭），只读工具（read/glob/grep/web_search/zongmi_*）保留放行。拒绝原因带工具类别，不泄露参数。
   - 审计日志：异常时追加 `~/.dsh/ciyuan-zongmi/security.log`，字段：时间、工具名、会话 ID、异常摘要、是否拒绝（不记录参数值，避免密码泄露）。
   - 测试：`test/security-guard.test.mjs`「guard 异常兜底：高风险拒绝、只读放行」。

2. **危险参数被 8000 字符截断漏检（P0）**
   - 原来：`argText = JSON.stringify(args).slice(0, 8000)`，超长参数尾部（如长脚本末尾）不参与红线/否决匹配。
   - 修复：`argText` 不再截断（全量 JSON 文本），显示处另行 `clip()`。
   - 测试：「guard：超长参数尾部的危险命令不被截断漏过」用 9000+ 字符参数构造，确认真实 guard 返回硬红线拒绝。

3. **红线匹配只看原文（P1）**
   - 修复：`lib/playbook.mjs` 增加 `decodeVariants()`，对原文、引号反转义、`\uXXXX` 解码、URL 编码解码、去零宽字符后的文本逐一匹配 `matchRedline`。
   - 测试：「危险命令编码变体仍命中红线」（原文/Unicode 转义/URL 编码三种形态）。

4. **没有统一工具风险分类（P1）**
   - 修复：`lib/security.mjs` 的 `classifyExec(exec)` 输出 `{ name, level, high, categories, known }`：只读（read/glob/grep/web_search/zongmi_* 等）= low；exec / write / network / delete / db / deploy / permission = high；未知工具默认 high（新接入工具默认受限）。
   - 测试：「风险分类：执行/写入/网络/未知工具默认高风险，只读与总秘工具低风险」。

5. **guard catch 内二次失败仍会放行（复核发现，P0）**
   - 修复：catch 里先默认 `allow = false`，只有 `guardErrorFallback(exec).allow === true` 才放行；该调用自身抛错也保持拒绝；审计写入单独 try 且放在拒绝返回之后，不阻塞拒绝。错误文本只记 `name + message 前 120 字符`，不记参数。
   - 测试：「guard：内部抛异常时高风险拒绝并写 security.log」「guard：参数无法序列化时高风险工具失败关闭」。

6. **参数无法序列化等于空文本（P0）**
   - 修复：`argText` 序列化失败返回 `null`；guard 在 `txt === null` 时对高风险工具调用 `guardErrorFallback` 拒绝（只读工具保留容错），并写 `security.log` 的 `guard-unserializable` 事件。

7. **匹配性能边界（P2）**
   - `matchRedline` 在解码变体后用廉价子串预筛（12 个提示词），命中才跑 31 条正则；保持原有红线语义。

### 已核实但暂不改（第二阶段起）

5. **权限颗粒度**：现只有执行权/操作权两级（`/zongmi grant|revoke exec|operate`）+ 单次放行 `/zongmi release`。建议书的 read/write/exec/network/db/delete/deploy/external 细粒度、任务绑定、有效期、一次性授权尚未实现；默认全授的现有行为保持不变（不破坏兼容）。
6. **真正独立的安全边界**：guard 是宿主工具调用拦截层，不是 OS 沙箱；文件系统/net 出口/密钥隔离依赖宿主能力（容器、权限、网络控制），插件层无法单独实现，未声称已实现。
7. **AI 授权请求**：现有 `/zongmi release` 只能由用户输入 slash 命令触发，AI 无「自批准」入口（现状符合「AI 请求不视为批准」）；继续保持。

## 二、第一阶段验证证据

- `node --test test/*.mjs`：**65 项全过**（新增 8 项安全测试）。
- `node scripts/verify-gates-behavior.mjs` / `verify-five-boundaries.mjs` / `verify-runtime-hooks.mjs` / `verify-pstack.mjs`：全部 ALL PASS、退出码 0。
- `node --check`：index.js / lib/security.mjs / lib/playbook.mjs / test/security-guard.test.mjs 通过。
- 证据文件：/root/workspace/evidence-security-r16.txt

## 三、风险与后续路线

- 阶段一剩余（未做）：细粒度权限模型、审批与任务/工具绑定、撤销立即生效的并发测试、编码变体更全的覆盖（base64/分片拼接）、审计日志防篡改。
- 阶段二（任务闭环）：统一任务状态机（CREATED…CANCELLED）、验收证据制度强化、失败恢复/检查点/有限重试。
- 阶段三（Agent 协作）：角色/能力注册、任务队列、依赖、超时、重试、冲突检测、隔离工作区。
- 阶段四（长期记忆）：分层记忆、来源/可信度/时间戳/版本、用户纠错。
- 阶段五（技能体系）：技能评价指标与淘汰。
- 阶段六（架构）：index.js 拆分 core/security/agents/memory/skills/observability，补集成/端到端/并发/兼容测试。

以上每阶段都遵循：先审计定位、再最小修复、加测试、给 commit，不一次性重写。

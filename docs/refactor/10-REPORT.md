# ciyuan-zongmi 行为保持型代码精简 · 最终报告

基线：`6d4c18d`（8.3.0 收尾，全量 318/315/3/0）；交付时 main：`e03a151`（含 WBS 12 一级步骤、agent-scaling、M4-1/M4-2/M5-1、R1 复核整改）。本报告覆盖专项各模块与最终状态。

## 一、目录结构（前后）

- 重构前（6d4c18d）：116 个 JS/MJS 文件、17,392 行；index.js 4,068 行；lib/ 下无 file-lock.mjs、hash.mjs、config.mjs、prompts.mjs、format.mjs、roles.mjs、scaling.mjs。
- 现在（e03a151）：index.js 3,864 行（-204）；新增 lib/file-lock.mjs、lib/hash.mjs、lib/config.mjs、lib/prompts.mjs、lib/format.mjs、lib/selfcheck.mjs（重构抽出）与 lib/roles.mjs、lib/scaling.mjs（agent-scaling 新功能）；test 新增 7 个文件；docs/refactor、docs/wbs-12-steps、docs/agent-scaling。

## 二、模块修改说明

| 模块 | 改动 | 提交 | 报告 |
|---|---|---|---|
| M1 文件锁 | 抽出 lib/file-lock.mjs（sleepSync + acquireFileLock）；evidence.mjs / state-store.mjs 删本地重复实现改 import，各传原超时文案；event-log.mjs sleepSync 改 import；新增 test/file-lock.test.mjs | c2cbb97 | 03-MODULE-1.md |
| M2 sha256 | 抽出 lib/hash.mjs；audit-log / evidence（保留 sha256 导出）/ event-log 复用；新增 test/hash.test.mjs | 85617f8 | 04-MODULE-2.md |
| M3 配置 | 抽出 lib/config.mjs（DEFAULTS/CONFIG_KEYS/Config/clip/normCfg）；index.js 改 import 且保留 export { Config }；新增 test/config.test.mjs；同步 verify-static 与 thresholds 的 warnTokens 检查目标 | 6a6e59c | 05-MODULE-3.md |
| M4-1 提示词/格式化 | 抽出 lib/prompts.mjs、lib/format.mjs；index.js 改 import（4026→3884）；同步 thresholds 的文本断言目标 | 6f94973 | 06-MODULE-4.md |
| WBS 12 一级步骤（同分支并行交付） | 见 docs/wbs-12-steps；lib/steps.mjs 实现、迁移、面板；zongmi_steps 新参数/update；新增 test/wbs-steps.test.mjs（12）、test/wbs-numbering.test.mjs | 3e9c9f6、fb83ef4（设计 bfce735） | docs/wbs-12-steps/ |
| agent-scaling（同分支并行交付） | lib/roles.mjs、lib/scaling.mjs、lib/agents.mjs、lib/dispatch.mjs 等；test/agent-scaling.test.mjs | a9e0469、b55ab88 | docs/agent-scaling/ |

## 三、删掉的代码与依据

- 仅删掉被抽出的重复实现（逐行照搬进新模块）：evidence.mjs 的 sleepSync/acquireFileLock（约 20 行）、state-store.mjs 同款（约 20 行）、event-log.mjs 的 sleepSync（3 行）、audit-log.mjs 的 sha256（3 行）、evidence.mjs 的 sha256（1 行）、event-log.mjs 的 createHash/sha（2 行）、index.js 的 DEFAULTS/CONFIG_KEYS/Config/clip/normCfg 与提示词常量/格式化函数（迁到 lib/config.mjs、lib/prompts.mjs、lib/format.mjs）。
- 没有按猜测删掉任何业务代码；M5 死代码清理未做（见「尚未解决」）。

## 四、合并的重复逻辑

- 文件锁与 sleepSync：3 处 → lib/file-lock.mjs。
- sha256：3 处 → lib/hash.mjs。
- 配置与 clip：index.js 内联 → lib/config.mjs（单一来源：DEFAULTS/CONFIG_KEYS/Config/normCfg/clip）。
- 提示词与格式化：index.js 内联 → lib/prompts.mjs、lib/format.mjs。
- 不合并（语义/算法不同，已写理由）：audit-log 与 event-log 的哈希链（字段、分隔符、GENESIS、verify 返回结构不同）；canonicalJson 与 canonicalize 形态不同；tail 语义不同。

## 五、保持不变与验证

- 公开导出、23 工具 / 2 命令 / 1 guard、配置默认（mode=standard、authority=tiered、warnTokens=650000 等）、五种步骤状态、TURN_STEP_CAP=12、SUBSTEP_CAP=5、数据格式与旧数据兼容（normalize 宽进、旧 13+ 迁移）。
- 验证方式：p2-exports-compat 快照、cold-start（23 工具/2 命令/1 guard/mode=standard）、全量测试、static 14/14、lint 129 文件 0 fail。

## 六、测试数量

- 重构前基线：318 tests / 315 pass / 3 skipped / 0 fail。
- 现在（e03a151）：365 tests / 362 pass / 3 skipped / 0 fail（exit 0）。新增 47 个测试（file-lock 3、hash 3、config 4、WBS 12 + 4、numbering、selfcheck 2、agent-scaling 等）。
- 安全回归集全过：p0-security、security-p0、security-guard、guard、tool-policy、injection、p1-reviewer、p2-once-auth、p2-authority、p1-evidence、evidence-concurrency、p1-memory、p1-state、p2-boundary、p2-exports-compat。

## 七、宿主环境测试

- 三平台 mock（platform-integration）通过；DSH 冷启动（mock 宿主）PASS；真实 DSH：此前（1b29935 时点）启动加载 + HTTP 401 验证通过；dsh-go 插件目录与 web profile 已更新到 fb83ef4 内容（M4-2 之后版本未部署，未重启生效，交互冒烟未做）。
- Maple Code 本机无环境：未测。非 git 目录下证据版本校验会拒（已知边界，未改安全门）。

## 八、规模与复杂度对比

| 指标 | 前（6d4c18d） | 后（fb83ef4） | 说明 |
|---|---|---|---|
| 文件数 | 116 | 129 | +13（新增模块/测试/文档） |
| 总行数 | 17,392 | 18,529 | +1,137（含新功能 WBS/agent-scaling） |
| index.js | 4,068 | 3,864 | -204（M4-1/M4-2 抽出，WBS 也改动了 index.js） |
| apply 函数 | 约 3,700 行 | 仍大（M4 后续未做） | 复杂度主要残留 |
| 跨 lib 重复顶层函数 | 8 组 | 已处理 4 组（锁/sleep、sha256、配置、提示词/格式化）；4 组保留（语义不同） | |

## 九、性能

- 测试 duration：M1 后约 7.4s（321 tests）；现约 15–18s（365 tests，测试数增加 47 个）；无性能退化证据。bench 144/144（历史），eval 3/3（历史）。

## 十、提交记录与回滚

- 提交链：c2cbb97 M1 → 85617f8 M2 → 6a6e59c M3 → 6f94973 M4-1 → bfce735 WBS 设计/失败测试 → 3e9c9f6 WBS 实现 → a9e0469 agent-scaling 测试/设计 → b55ab88 agent-scaling 实现 → fb83ef4 WBS 一级固定/迁移/面板（main）。
- 回滚：单个模块 `git revert <commit>`；整体回滚 `git reset --hard 6d4c18d`（基线）；WBS 回滚 `git revert fb83ef4 3e9c9f6 bfce735`。

## 十一、尚未解决

- M4 后续：M4-2（f0ba753）把 runSelfcheck 抽到 lib/selfcheck.mjs（+2 测试）；apply 仍约 3,900 行，工具注册 / 命令 handler / guard 中间件未继续抽取（风险高）。
- M5 死代码：M5-1 清理 lib/event-log.mjs 的 writeJsonAtomic（全仓库零引用，见 08-M5-DEADCODE.md）；其余候选在文件内有使用，保留。
- R1 复核整改（e03a151）：done 后补送验修好（一级进度可达 12/12）+ MAX_STEPS=80 与 verified 持久化测试；其余项见 09-REVIEW-R1-FIXES.md。
- 非 git 目录证据版本校验拒绝（已知边界）。
- Maple Code 未测；DSH 交互冒烟需重启宿主；同模型复核不构成独立复核；守枢 A19 拦下 subagent 复核；未推送未发布（GitHub 推送失败：无凭据，报错 fatal: could not read Username for 'https://github.com'）。

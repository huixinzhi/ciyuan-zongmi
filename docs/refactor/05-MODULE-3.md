# 模块 3：配置集中（M3）

- 基线：85617f8（M2 后，324/321/3/0）。
- 涉及文件：index.js；新增 lib/config.mjs、test/config.test.mjs；同步 scripts/verify-static.mjs、test/thresholds.test.mjs 的检查目标。

## 现状分析
- index.js 内联 DEFAULTS、CONFIG_KEYS、Config（Cordis 标准 Schema 协议）、clip、normCfg；normCfg 依赖 normalizeAuthority、normalizeWorkMode、workModeProfile 与 clip。
- 使用点：liveConfig（574-587 区域）、多个工具 handler；对外导出 Config（exports-compat/cold-start 锁定）。
- verify-static.mjs 与 test/thresholds.test.mjs 曾断言 warnTokens 字面量出现在 index.js 源码中（位置假设，值仍为 650000）。

## 改动
- 新增 lib/config.mjs：导出 DEFAULTS、CONFIG_KEYS、Config、clip、normCfg（实现逐行照搬，仅补充注释）。
- index.js：删除本地 DEFAULTS/CONFIG_KEYS/Config/clip/normCfg 定义；改为 `import { DEFAULTS, CONFIG_KEYS, normCfg, clip } from './lib/config.mjs'` 与 `export { Config } from './lib/config.mjs'`（对外导出不变）。
- 新增 test/config.test.mjs：4 用例——DEFAULTS/CONFIG_KEYS 契约；Config.validate 键过滤与默认；normCfg 默认/边界/mode 联动/长度截断；clip 压缩空白与截断。
- 检查器同步：verify-static.mjs 的 warnTokens 检查改读 lib/config.mjs（TURN_STEP_CAP/SUBSTEP_CAP 仍查 index.js）；thresholds.test.mjs 同改（值标准仍为 650000）。

## 行为对比
- DEFAULTS/CONFIG_KEYS 值不变；Config.validate 行为不变（只保留 CONFIG_KEYS、非对象输入回退默认）；normCfg 边界与默认不变（测试锁定）；clip 不变；公共导出 `Config` 仍可用。

## 验证
- 专项：config + exports-compat + mode + tool-policy + authority → 31 tests / 31 pass / 0 fail。
- 全量：node --test test/*.test.mjs → 328 tests / 325 pass / 3 skipped / 0 fail。
- verify-static 14/14；lint 122 文件 0 fail；cold-start PASS（23 工具/2 命令/1 guard/mode=standard）。

## 回滚
git revert <M3 提交>（同时把 verify-static.mjs、thresholds.test.mjs 的检查目标恢复为 index.js）。

## 状态
完成。

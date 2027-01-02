# 总秘零依赖测试系统

不绑定任何模型供应商，不需要 API Key、网络或新增 npm 依赖。Node.js 原生模块实现（`node:test` / `node:assert` / `node:fs` / `node:path` / `node:os` / `node:child_process`），要求 Node ≥ 20（当前环境 v24）。

## 命令

| 命令 | 做什么 |
|---|---|
| `npm test` | 全部离线测试（静态 + 核心 + 模拟运行 + 真实 API 测试自动 SKIP） |
| `npm run test:static` | 静态检查：语法、JSON、核心文件、模块引用/导入、工具注册、入口配置、占位扫描 |
| `npm run test:core` | 核心模块测试：安全分级、红线、pstack、Agent 调度、复核门禁、上下文阈值、参数与异常 |
| `npm run test:mock` | 模拟运行测试：假宿主真实执行 index.js 的 apply（工具、命令、guard），无真实 API |
| `npm run test:api` | 真实 API 集成测试（默认关闭，见下） |
| `npm run test:all` | 统一报告：静态检查 + 全部离线测试，区分 PASS / FAIL / SKIP / NOT RUN，失败返回非零退出码 |

`npm run test:all` 报告包含：测试总数、通过、失败、跳过、未执行（真实 API 测试默认计为未执行）、失败模块、失败原因、建议修复；失败时把完整原始输出保存到系统临时目录并打印路径（只创建自己的临时文件）。

## 四层体系

1. **静态检查**：`scripts/verify-static.mjs`，只读，不改生产代码。
2. **核心模块测试**：`test/core.test.mjs`、`test/guard.test.mjs`、`test/review.test.mjs`（叠加已有的 `test/*.test.mjs`，全部使用真实项目模块）。
3. **模拟运行测试**：`test/mock-runtime.test.mjs` + 假宿主 `scripts/mock-host.mjs`。真实调用 `apply(ctx)` 注册的 pre-step / guard / 工具 / 命令；不调用真实模型 API，不执行真实危险操作。覆盖：正常工具调用、参数错误、权限撤回与恢复、危险操作拦截、弱证据不能自判成功、复核打回与结项缺口、任务中断后新实例读回。
4. **真实 API 集成测试**：`test/api-integration.test.mjs`，可选、默认关闭。

## 隔离与安全

- 测试数据都写入 `mkdtempSync(join(tmpdir(), ...))` 独立临时目录，不读写用户真实配置、记忆或会话状态（`DSH_HOME` 指向临时目录）。
- 测试不删除真实文件、不发送真实请求（API 层除外）；不要求网络。
- 测试结束后只清理自己创建的临时目录（由 Node 进程退出；或用 `rmSync` 处理）。

## 真实 API 集成测试（可选）

只在用户主动配置环境变量并运行 `npm run test:api` 时执行；未配置时 SKIP，不算通过、也不影响基础测试。

| 环境变量 | 必填 | 说明 |
|---|---|---|
| `ZONGMI_API_URL` | 是 | 完整的 chat completions 端点（OpenAI 风格，如 `https://host/v1/chat/completions`） |
| `ZONGMI_API_MODEL` | 是 | 模型名（任意供应商，不写死） |
| `ZONGMI_API_KEY` | 否 | 以 `Authorization: Bearer` 发送；不需要鉴权的本地服务可省略 |

示例：

```bash
ZONGMI_API_URL=http://127.0.0.1:8000/v1/chat/completions \
ZONGMI_API_MODEL=my-model \
ZONGMI_API_KEY=sk-... \
npm run test:api
```

测试内容：请求格式与响应解析（choices / message.content）、工具调用结构（`tool_calls` 存在时校验 id/type/function.name/arguments 可解析，不支持时回退为文本内容）、超时异常（AbortError）。

## 会话内自检

在会话里输入 `/总秘自检`：检查核心文件、模块语法与配置、工具注册，运行离线测试（排除真实 API 集成测试），输出问题清单与修复建议。**只检查和报告，不自动修改生产代码**；自动修复需用户明确授权。


## 8.2.0-ciyuan.5 基线
- `node --test test/*.test.mjs` → 269 项 / 266 通过 / 3 跳过（3 真实 API；原面板时序用例已修复并在 `test/progress-batch.test.mjs` 通过；新增 `test/progress-refresh.test.mjs` 3 项）
- `node bench/run.mjs` → 144/144
- `node scripts/verify-static.mjs` 14/14、`verify-pstack` 20/20、`verify-skills` 13/13

## 8.3.0 基线
- `node --test test/*.test.mjs` → 318 项 / 315 通过 / 3 跳过（3 真实 API）
- `node bench/run.mjs` → 144/144
- `node scripts/verify-static.mjs` 14/14、`verify-pstack` 20/20、`verify-skills` 13/13
- `node scripts/eval-run.mjs` → 3 项任务全部 PASS
- R1 整改复测（e5de87d）：全量 310/307/3/0，静态 14/14，eval 3/3
- R2 整改复测（367d0a0）：全量 315/312/3/0，静态 14/14，eval 3/3，bench 144/144，verify-pstack / verify-skills 全 PASS
- R3 整改复测（1b29935）：全量 316/313/3/0，静态 14/14，eval 3/3，bench 144/144，verify-pstack / verify-skills 全 PASS
- R4 整改复测（2ca8d88）：全量 318/315/3/0；静态 14/14；lint 116 文件 0 fail；cold-start PASS；typecheck N/A；eval 3/3；bench 144/144；verify-pstack / verify-skills 全 PASS
- R5 复核整改（原子写与文档统一）：fileStoreOf 改 tmp+rename 原子写；只读探针断言精确化；文档数字/归属统一

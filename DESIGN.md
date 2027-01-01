# 总秘（ciyuan-zongmi）· 设计

## 一句话

总秘是能力（判断 · 拍板 · 否决 · 预判 · 延伸 · 调度），不是文员。小事直接干，不为了填表而填表。

## 结构

- `index.js`：插件入口（工具、门禁、面板、命令、提示词）
- `lib/playbook.mjs`：判断 / 拍板 / 预测 / 延伸 / 事前验尸 / 权衡打分 / 升维 / 读懂用户 / 适配
- `lib/catalog.mjs`：插件调度目录
- `PORTABLE.md` + `adapters/`：跨 Agent 软件接入

## 工具（17 个）

- 开工：`zongmi_brief`（自动补全理解/判断/拍板/任务/做完的标准/可能踩的坑/延伸）、`zongmi_status`、`zongmi_doctor`
- 决策：`zongmi_decide`、`zongmi_veto`（soft/hard + 内置红线 + guard）
- 执行：`zongmi_task`（验收只凭实际产物）、`zongmi_review`（独立第二模型复核）
- 预判：`zongmi_predict`、`zongmi_premortem`（事前验尸）
- 能力件：`zongmi_tradeoff`（权衡打分）、`zongmi_reframe`（升维）、`zongmi_understand`（读懂用户）
- 其他：`zongmi_orchestrate`（插件调度）、`zongmi_memory`、`zongmi_profile`、`zongmi_export`、`zongmi_close`

## 版本记录

### 7.1.0-ciyuan.16：`/zongmi` 一条就看清装没装好

- `/zongmi`（不带子命令，等同 status）末尾加一行：`版本 7.1.0-ciyuan.16 · 工具 17 个 · 自检 ✓（详查 /zongmi doctor）` —— 不用记 doctor 也能一眼确认版本和部件状态
- 其余不变


### 7.1.0-ciyuan.15：并入 6 个修复（红线引号漏拦 / 调度单漏动态插件 / 旧包误列 / 设置热读取 / 门禁计数不落盘 / 复核单 DSH 写法）

- **内置红线带引号漏拦（安全）**：`arguments` 是 JSON 文本，引号被转义成 `\"`；`matchRedline` 同时匹配原文与反转义文本，并且允许根目录被引号包围（`rm -rf "/"` 这类写法也拦）
- **`zongmi_orchestrate` 动态发现的插件不出现在调度单**：`formatOrchestration` 把 `extras` 里未在目录中的包也列进顺序
- **旧包 dsh-zongmi 被当已装插件列出**：`probePackages()` 跳过同源旧包
- **设置热读取在没 inject settings 时永远失效**：`liveConfig()` 先用 `ctx.get('settings')`（cordis 免 inject 读取），再回退 `ctx.settings` / config
- **门禁计数 `gateHits` 不落盘**：第一次被拦后保存状态，重启后「第二次硬闯自动补开工单」仍生效
- **`zongmi_review` 复核单只教 Maple Code 的 subagent_type**：同时写明 DSH 主机用 description + prompt（无 subagent_type）
- 测试 204 → 208（红线路引号、DSH 复核单、extras 调度、gateHits 落盘）


### 7.1.0-ciyuan.14：把「台账 / 账本」这类词从提示词和文档里清掉

- 系统提示、PORTABLE、adapters、README、DESIGN 里所有「台账 / 账本」字眼删掉，换成大白话（任务清单 / 任务进度）；不改任何行为
- 起因：用户明确说过不要这些词，上一轮回复里又冒出来了


### 7.1.0-ciyuan.13：防「任务清单停在旧任务」

- 每轮提醒（agent/pre-step）新增：还有未完成任务且任务清单 ≥30 分钟没更新 → 提醒「做完的马上 zongmi_task 结掉、整轮收尾 zongmi_close，别让面板还挂着旧任务」
- 起因：改名/DSH/体验升级/发版这几轮一直没走总秘开单流程，面板停在 12-31 的旧开工单（T1/T2 0/2）——把任务清单补齐，这版防复发


### 7.1.0-ciyuan.12：npm pack 打包，修 dshGo「从本地导入」报「请选择由 npm pack 生成的 .tgz 插件包」

- 发布 tgz 改用 `npm pack` 产物（tar 条目 mtime 固定 1985-10-26、无目录条目、npm 条目顺序）。DSH-Go App（`io.github.ccch1mneyyy.dsh_app`）的「从本地导入」按 Dart 侧校验只认这种；手工 `tar czf` 的包（带目录条目、当前 mtime）会被拒
- `package.json` 的 `files` 增补 `README-电脑端.md`、`install.sh`、`install-dsh.sh`、`install-dsh.ps1`、`plugin-entry.json`，npm 包里内容与之前手打包一致（22 条）
- Release 资产精简为两个：`ciyuan-zongmi-<v>.tgz`（npm pack；Maple Code 导入 / DSH-Go 从本地导入 / DSH 桌面通用）和 `ciyuan-zongmi-<v>-pc.zip`（电脑端整套）；删掉 `-dsh.tgz`（易误选成它才报那个提示）
- README 补：DSH-Go App 本地导入怎么装 + 「请选择由 npm pack 生成的 .tgz 插件包」的 FAQ


### 7.1.0-ciyuan.11：改名 ciyuan-zongmi + DSH 电脑端 + 体验升级

- **改名**：仓库、包名、技能、面板 id、存储命名空间全部去掉 `dsh-` 前缀 → `ciyuan-zongmi`
- **DSH 0.3 电脑端适配**：
  - 门禁/操作权/红线集补上 DSH 工具名（`bash` `pwsh` `write` `edit` `apply_patch` `web_fetch` `subagent_fork` `run_code` …）
  - 没有 `dshGo` 时状态改存本地文件 `~/.dsh/ciyuan-zongmi/`（重启不丢），`doctor` 显示宿主与存储类型
  - `commands` 从顶层 inject 改成 `ctx.inject(['commands'], …)` 局部注入，`/zongmi` 兼容两种 handler 签名（Maple Code 的 invocation 对象 / DSH 字符串+ctx）
  - 配置改用标准 `~standard.validate` 且空对象不再覆盖默认值
  - 去掉 `@deepseek-ai/schemastery` peer 依赖；新增 `engines.node >= 20`
- **体验升级**：
  - 门禁不死锁：模型第一次被门禁提醒后还硬闯（第 2 次）→ 自动补一张最小开工单并放行
  - `zongmi_brief` 的 `goal` 可省（默认用用户最近一句话）
  - 状态/面板新增「下一步」提示（`nextHint`），胶囊显示任务进度（在办 1/3）
  - 面板/状态里「拦下 → 下一步该干什么」一句话直达（如 `/zongmi release V1`）
- **发布物**：`ciyuan-zongmi-<ver>.tgz`（Maple Code 导入）、`-dsh.tgz`（DSH 电脑端）、`-pc.zip`（电脑端整套 + Windows/Linux/Mac 脚本）
- 发布前清理：删除 142 个已退出的 runtime 目录、proot /tmp 临时文件、workspace 旧备份与旧包


### 7.0.0-ciyuan.10：DSH 0.3 兼容修复（实机排查）

- **插件根本加载不了**：顶层 `import Schema from '@deepseek-ai/schemastery'` 在本地链接安装时解析不到宿主 node_modules → 改为零外部依赖的标准 Schema `Config`（宿主仍按 `~standard.validate` 校验配置）
- **系统提示每次组装都抛错**：`systemPrompt.section` 的 `text` 写成 `async`，宿主同步取字符串后 `.trim()` 崩（appErrors 里 session/OtherError 的来源）→ 改为同步函数；会话摘要改读内存缓存（已加载才带，未加载时后台预取）
- **17 个工具全部注册失败**：DSH 0.3 的 `tools.register` 要求 `output { schema, render }`，旧代码没写 → 全部补上纯文本输出声明
- **`/zongmi` 所有命令报「当前没有会话」**：命令回调的 invocation 只有 `agent`，没有 `session` / `scope` → 改从 `invocation.agent.session.id` 取会话 ID
- **`dshGo` 可选化**：顶层 inject 去掉 `dshGo` / `settings`，before-send、面板、胶囊改在 `ctx.inject(['dshGo'], …)` 里注册，无桥主机也能加载插件
- **并发读会话竞态**：`loadSession` 先查 cache 会把「未加载占位状态」返回给并发调用者 → 先查 loadPromises，再查已加载缓存
- **内置红线单次放行没消耗**：`/zongmi release redline:<id>` 放行一次后仍永久生效 → 命中后立即从 `releasedRedlines` 移除
- 面板步骤状态改用视图 schema 规范值（current/todo/failed）；文本 tone 只用 muted；胶囊图标 `sparkles` → `sparkle`；pre-step 注入消息补 `id`；package.json 补 `engines.dsh`

### 7.0.0-ciyuan.9：修「导入插件包」的归档格式（真机验证）

- 导入器只认 `package/` 开头的归档：`package/package.json`、`package/index.js`…
  - `./index.js`（7.0-ciyuan.4~8）被拒：`归档包含无效的包路径：./index.js`
  - 外包一层 `dsh-zongmi-x/`（7.0-ciyuan.3）也被拒
  - 归档路径里任何一段以 `.` 开头、含空格、`..`、保留名都会被拒（所以不能带 `.gitignore`）
- 版本号必须是严格 semver（`major.minor.patch`）：`7.0-ciyuan.x` 不合法 → 改成 `7.0.0-ciyuan.x`
- 发布包改为 `package/` 前缀；本地包目录部署方式不变


### 7.0.0-ciyuan.9：权限生效 + 门禁收口（复查修复）

- `/zongmi revoke` 以前只改显示、不拦工具 → 现在 guard 真拦：
  - 收回执行权（`revoke` / `revoke exec`）→ 所有动手类工具（terminal、terminal_job、write_file、edit_file、subagent、fetch_url、web_search、browser_use、generate_image）被拒
  - 收回操作权（`revoke operate`）→ terminal / terminal_job / write_file / edit_file 被拒；联网与只读工具仍放行
- `authLine` 与 `/zongmi authority` 分开显示两项权限（只收回操作权时不再误显示「操作权✓」）
- `zongmi_decide` / `zongmi_close` 不再顺手把会话标成已开工（只有 `zongmi_brief` / `zongmi_status` 登记开工）
- DESIGN.md 章节顺序修正

### 7.0-ciyuan.7：README 重写

- README 改成读者视角：30 秒上手、场景表（遇到什么它会怎么做）、执行权与操作权说明、两种安装方式（导入插件包 / 手动放）、命令表、工具表、FAQ（dsh 前缀 / 两个条目 / 与总管顾问共存 / 会不会乱改 / 跨软件使用）、文件说明、许可与署名
- 版本号统一为 7.0-ciyuan.7

### 7.0-ciyuan.6：执行权 + 操作权

- 总秘获得执行权与操作权（默认 full）：可直接拍板并动手（文件/终端/插件/配置/网络/任务清单），不必再问「要不要做」；不可逆、对外生效仍先确认
- 新命令：`/zongmi authority` 查看权限；`/zongmi grant [exec|operate]`、`/zongmi revoke [exec|operate]` 授予/收回；配置项 `authority=full|ask`
- 修复：其他 zongmi_* 工具不再解锁开工门禁（只有 brief/status 登记开工）；重复 brief 不再重复堆任务；brief 复述以本次 goal 为准；提示与门禁不再要求调旧总管/旧顾问
- 版权：LICENSE / package.json / 源码头 / README 全部归 huixinzhi（MIT）

## 设计原则

1. **少而精**：从 32 个工具砍到 17 个，去掉多余的（契约/回测/质询/欠账/经验库/健康分/能力分/战报/盯梢/复盘等）与重复入口。
2. **说人话**：提示词、面板、胶囊、返回文案全部大白话，不出现内部词。
3. **能力优先**：先读懂（复述 + 可能意思）、先想坑（验尸）、多方案打分（权衡）、往上问一层（升维）。
4. **权限可收可放**：默认执行权 + 操作权全授；用户随时可 `/zongmi revoke` 收回，收回后 guard 真拦；不依赖旧总管/旧顾问，它们开着也不冲突。
5. **默认强制开启**：无会话级关闭命令（`/zongmi off` 无效）；停用只能在设置→插件里禁用/卸载本体。

## 面板

只展示不切换：定下的方案、做完的标准、任务进度、阶段条（听需求 → 定方案 → 动手 → 自查 → 复核 → 交付）、我这样理解你的话、拦下的操作、最近复核、最近动态。

## 存储

按会话 state（≤64KB 自动裁剪）+ 全局 profile；全 try/catch。

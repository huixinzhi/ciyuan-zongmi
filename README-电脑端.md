# 总秘 · 电脑端（DSH 桌面 / CLI）安装说明

这个 `-pc.zip` 里是 DSH 电脑端能直接用的总秘插件（和 Maple Code 手机版同一份代码），外加安装脚本和其它 AI 软件的接入提示词。

> 如果你是 DSH-Go 手机 App「从本地导入」选文件：那个入口只认 `ciyuan-zongmi-7.5.0-ciyuan.1.tgz`（npm pack 打的包），**不是这个 zip**。先回 release 页下载那个 `.tgz`。

## 最快：跑安装脚本

- **Windows**：解压后右键 `install-dsh.ps1` → 使用 PowerShell 运行；或在该目录执行：
  ```
  powershell -ExecutionPolicy Bypass -File .\install-dsh.ps1
  ```
- **macOS / Linux**：解压后在该目录执行：
  ```
  sh install-dsh.sh
  ```

脚本会把插件拷到 `~/.dsh/plugins/ciyuan-zongmi`（可用环境变量 `DSH_HOME` 改位置），装了 `dsh` 命令的话顺手帮你挂上。

## 手动装

1. 把整个 `ciyuan-zongmi` 文件夹放到 `~/.dsh/plugins/`（或你的 `$DSH_HOME/plugins/`）下，里面要有 `index.js`、`package.json`、`lib/`。
2. 在 DSH 的 cordis / plugins 配置里加一条：
   ```yaml
   - insert:
       - id: ciyuan-zongmi
         name: ciyuan-zongmi
   ```
3. 重启 DSH。

## 装完怎么用

- 直接说话：总秘会自动进入角色（先复述、再判断、再动手、交前复核、结尾给延伸）。
- 命令：`/zongmi help` 看全部子命令（status / decide / veto / release / doctor / authority …）。
- 状态：存到 `~/.dsh/ciyuan-zongmi/`（没有 Maple Code 的 dshGo 存储时自动用本地文件，重启不丢）。

## 电脑端和手机版差在哪

| | Maple Code（手机） | DSH 桌面（电脑） |
|---|---|---|
| 19 个工具 | ✓ | ✓ |
| 开工门禁 / 否决 / 红线 / 权限 | ✓ | ✓ |
| `/zongmi` 命令 | ✓ | ✓ |
| 胶囊 + 指挥台面板 | ✓（dshGo 界面件） | —（DSH 没有这套界面件，其余全部可用） |
| 状态存储 | dshGo 存储 | `~/.dsh/ciyuan-zongmi/` 本地文件 |

## 装不上时

- 进 DSH 里看插件列表有没有 `ciyuan-zongmi`；没有的话把目录放到 `$DSH_HOME/plugins/ciyuan-zongmi` 并在配置里 `insert`。
- 看 DSH 日志里有没有 `[ciyuan-zongmi] 已加载（工具 19 个…）` 这行。
- 在会话里敲 `/zongmi` 直接看自检 + 状态总览（`/zongmi doctor` 只来自检摘要，也可用）。

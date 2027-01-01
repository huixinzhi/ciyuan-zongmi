# Copyright (c) 2026 huixinzhi — MIT License
# ciyuan-zongmi（总秘）DSH 电脑端一键安装（Windows PowerShell）
# 用法：右键「使用 PowerShell 运行」，或：powershell -ExecutionPolicy Bypass -File .\install-dsh.ps1
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dshHome = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $HOME ".dsh" }
$dest = Join-Path $dshHome "plugins\ciyuan-zongmi"

Write-Host "[1/3] 复制插件到 $dest"
New-Item -ItemType Directory -Force -Path $dest | Out-Null
foreach ($f in @("index.js", "package.json", "cordis.patch.yml", "README.md", "LICENSE")) {
  Copy-Item -Force (Join-Path $here $f) (Join-Path $dest $f)
}
if (Test-Path (Join-Path $dest "lib")) { Remove-Item -Recurse -Force (Join-Path $dest "lib") }
Copy-Item -Recurse -Force (Join-Path $here "lib") (Join-Path $dest "lib")
if (Test-Path (Join-Path $dest "pstack")) { Remove-Item -Recurse -Force (Join-Path $dest "pstack") }
Copy-Item -Recurse -Force (Join-Path $here "pstack") (Join-Path $dest "pstack")

Write-Host "[2/3] 把插件挂到 DSH（如果装了 dsh 命令）"
$dsh = Get-Command dsh -ErrorAction SilentlyContinue
if ($dsh) {
  try { & dsh plugin --profile desktop add "file:$dest" } catch { Write-Host "  dsh 命令没接受，请在 DSH 的 cordis 配置里手动加：- insert: [{id: ciyuan-zongmi, name: ciyuan-zongmi}]" }
} else {
  Write-Host "  没找到 dsh 命令：请在 DSH 的 cordis 配置里手动加一条："
  Write-Host "    - insert:"
  Write-Host "        - id: ciyuan-zongmi"
  Write-Host "          name: ciyuan-zongmi"
}
Write-Host "[3/3] 完成。重启 DSH 后在会话里输入 /zongmi 或直接说话即可。"
Write-Host "     状态会存在 $dshHome\ciyuan-zongmi\ 下。"

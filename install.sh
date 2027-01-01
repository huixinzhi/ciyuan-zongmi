#!/bin/sh
# Copyright (c) 2026 huixinzhi — MIT License
# ciyuan-zongmi 一键安装（Maple Code 插件）
# 用法：sh install.sh
set -e
UUID="8757edfa-9b04-4de9-bd2f-bc59c8972a0a"
PKG_DIR="${MAPLE_PLUGINS_DIR:-/root/.maple-plugins/packages}/$UUID"
HERE="$(cd "$(dirname "$0")" && pwd)"
echo "[1/3] 复制插件到 $PKG_DIR"
mkdir -p "$PKG_DIR"
cp -r "$HERE/index.js" "$HERE/lib" "$HERE/package.json" "$HERE/cordis.patch.yml" "$HERE/README.md" "$HERE/DESIGN.md" "$HERE/LICENSE" "$HERE/PORTABLE.md" "$HERE/adapters" "$HERE/pstack" "$PKG_DIR/"
cp "$HERE/plugin-entry.json" "$PKG_DIR/.plugin-entry.json" 2>/dev/null || true
echo "[2/3] 完成。注意：本脚本不修改注册表 plugins.json（各设备路径不同）。"
echo "[3/3] 请把 plugin-entry.json 的内容合并进 Maple Code 的 plugins.json（设置→插件 或 no_backup/plugins.json），然后重启 Maple Code。"

#!/bin/sh
# Copyright (c) 2026 huixinzhi — MIT License
# ciyuan-zongmi（总秘）DSH 电脑端一键安装（Linux / macOS）
# 用法：sh install-dsh.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
DEST="$DSH_HOME/plugins/ciyuan-zongmi"

echo "[1/3] 复制插件到 $DEST"
mkdir -p "$DEST"
cp "$HERE/index.js" "$HERE/package.json" "$HERE/cordis.patch.yml" "$HERE/README.md" "$HERE/LICENSE" "$DEST/"
rm -rf "$DEST/lib"
cp -R "$HERE/lib" "$DEST/lib"
rm -rf "$DEST/pstack"
cp -R "$HERE/pstack" "$DEST/pstack"

echo "[2/3] 把插件挂到 DSH（如果装了 dsh 命令）"
if command -v dsh >/dev/null 2>&1; then
  dsh plugin --profile desktop add "file:$DEST" || echo "  dsh 命令没接受，请手动在 DSH 的 cordis 配置里加：- insert: [{id: ciyuan-zongmi, name: ciyuan-zongmi}]"
else
  echo "  没找到 dsh 命令：请手动在 DSH 的 cordis / plugins 配置里加一条："
  echo "    - insert:"
  echo "        - id: ciyuan-zongmi"
  echo "          name: ciyuan-zongmi"
fi
echo "[3/3] 完成。重启 DSH 后在会话里输入 /zongmi 或直接说话即可。"
echo "     状态会存在 ${DSH_HOME}/ciyuan-zongmi/ 下。"

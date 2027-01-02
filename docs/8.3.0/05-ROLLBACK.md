# 8.3.0 回滚方案

## 1. 回滚应用（已发布的 8.3.0）

1. 安装上一版本包 `ciyuan-zongmi-8.2.0-ciyuan.5.tgz`（Release 页 `v8.2.0-ciyuan.5`），Maple Code / DSH 均按原安装方式覆盖安装。
2. 重启宿主。
3. 冒烟：`/总秘自检` 通过，工具数量恢复为 23 个、版本显示 `8.2.0-ciyuan.5`。

## 2. 回滚代码（本地 / 尚未推送）

- 完全回到基线：`git reset --hard 7aa178b`（会丢弃 `a060a0a` 之后的全部提交，慎用）。
- 保留历史、追加还原（推荐，适合已推送场景）：
  ```bash
  git revert --no-commit 7aa178b..HEAD
  git commit -m "revert: 回滚 8.3.0 整改"
  ```
- 发布版本回滚：删除/标记 `v8.3.0` Release 为 prerelease 或撤回，恢复 README 指向 8.2.0-ciyuan.5 的旧链接。

## 3. 数据兼容性注意

- `lib/memory-store.mjs` 引入 `provenance`、`confidence`、`status` 字段；`lib/state-store.mjs`、`lib/evidence.mjs` 引入锁文件与临时文件写入。回滚前先备份 `$DSH_HOME/ciyuan-zongmi/`（含 `state/`、`evidence/`、`audit/`）与 `~/.dsh` 下相关数据。
- 回滚到旧版后，旧代码可能无法识别新增字段（`status`、`provenance`、`tier` 等），建议升级期间不要混合运行新旧版本写入同一数据目录。
- 锁文件（`*.lock`）为临时文件，回滚时可安全忽略；若残留陈旧锁，新版 15s 后自动清理，旧版不感知锁文件。

## 4. 回滚后验证

- `node --test test/*.test.mjs`（旧版本应回到基线 269 项）
- `node scripts/verify-static.mjs`
- 真实宿主启动一次 `/总秘自检`

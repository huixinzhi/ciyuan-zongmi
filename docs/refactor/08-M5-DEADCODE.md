# M5 死代码清理第一刀：writeJsonAtomic

- 起点：0161337（main；全量 361/358/3/0）。
- 方法：全仓库引用扫描（lib/、test/、scripts/、docs/、pstack/、index.js、根 md/json）统计「其他文件零引用」的导出，再核查每项在本文件内、字符串/动态名、re-export 的引用。
- 结果：27 个库外零引用导出候选中，26 个在本文件内仍有使用（保留，不动）；唯一真正零引用且无字符串、无动态引用、无再导出的：lib/event-log.mjs 的 writeJsonAtomic（全仓库仅定义处 1 次，无任何调用方）。
- 处置：删掉 writeJsonAtomic 函数体（7 行）及仅它使用的 writeFileSync、renameSync 导入；其余 26 项保留。
- 行为：无调用方，清理不影响行为；全量 361/358/3/0 + verify-static 14/14 + lint 0 fail（提交号见 git log）。
- 证据：grep 全仓库 writeJsonAtomic 只有 lib/event-log.mjs:86 一处定义。
- 回滚：git revert 本次提交。
- 未做：M4 剩余（23 个 registerTool 拆分、/zongmi 命令 handler、guard 中间件）。

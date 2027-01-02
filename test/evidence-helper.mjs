// 测试 helper：真实执行命令采集证据并落盘，返回可挂到任务验收的 evidence:<id> 引用。
// 必须在设置临时 DSH_HOME（boot）之后调用；证据写入 $DSH_HOME/ciyuan-zongmi/evidence。
import { collectEvidence, writeEvidence } from '../lib/evidence.mjs'

export function makeEvidence(cmd = 'echo ok') {
  const rec = collectEvidence({ cmd, cwd: process.cwd() })
  writeEvidence(rec)
  return 'evidence:' + rec.id
}

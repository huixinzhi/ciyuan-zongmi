// SHA-256 十六进制摘要（证据/审计/事件链共用纯函数）。
// 与原先三处实现等价：字符串默认 UTF-8；Buffer/ArrayBuffer 原样参与哈希（update 无 encoding）。
import { createHash } from 'node:crypto'

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex')
}

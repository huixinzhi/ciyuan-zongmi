// 下载器：移植自 HuanYuOWQ/dsh-live-task-progress v0.3.5（MIT，见同目录 LICENSE-dsh-live-task-progress）的 registerDownload
import { promises as fs } from 'node:fs'
import { basename, dirname, isAbsolute, resolve } from 'node:path'
import { clampConnections, downloadFile, formatBytes, formatClock, pathKey } from './downloader.js'
import { resolveDownloadTransport } from './proxy.js'
import { downloadQueue } from './scheduler.js'
import { downloadDirectory } from './working-directory-compat.js'
import { createPauseControl } from './transfer.js'

function clampNumber(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}
async function pathStat(target) {
  try { return await fs.lstat(target) } catch { return undefined }
}
function argumentError(message) { return new Error(message) }
function displayUrl(url) { return url.origin + url.pathname }

export function registerDownload(ctx, config = {}) {
  if (!ctx?.tools || !ctx?.jobs) return false
  const transfers = new Map()
  if (ctx.commands) ctx.effect(() => ctx.commands.register({
    name: 'tp-download',
    description: '暂停或继续本会话的后台下载（pause|resume <job-id> 或 pause-all|resume-all）',
    input: { hint: 'pause|resume <job-id> 或 pause-all|resume-all' },
    handler(input) {
      const { agent, rawInput } = input || {}
      const [action, id, extra] = String(rawInput || '').trim().split(/\s+/)
      const owner = agent?.id ?? agent?.session?.id
      if (!id && owner && ['pause-all', 'resume-all'].includes(action)) {
        let count = 0
        for (const transfer of transfers.values()) {
          if (transfer.owner !== owner || !transfer.active) continue
          transfer.control.setPaused(action === 'pause-all')
          count++
        }
        return { kind: 'success', text: action + ': ' + count }
      }
      const entry = transfers.get(id)
      if (!entry || !entry.owner || entry.owner !== owner || !entry.active || extra || !['pause', 'resume'].includes(action)) {
        return { kind: 'error', text: '当前会话没有匹配的活动下载。' }
      }
      entry.control.setPaused(action === 'pause')
      return { kind: 'success', text: (action === 'pause' ? '已暂停 ' : '已继续 ') + id }
    },
  }), 'ciyuan-zongmi: download controls')

  const acquire = downloadQueue(config.maxActiveDownloads || 0)
  const destinations = new Set()
  const defaultConnections = clampConnections(config.connections ?? 32)
  const connectTimeoutMs = clampNumber(config.connectTimeoutMs, 30000, 1000, 600000)
  const stallAfterMs = clampNumber(config.stallAfterMs, 15000, 1000, 600000)
  const proxy = typeof config.proxy === 'string' ? config.proxy.trim() : ''
  const useSystemProxy = config.useSystemProxy !== false

  const downloadTool = {
    name: 'download_file',
    description: '在后台下载 HTTP(S) 文件并显示实时进度，返回 job ID。支持并行分段、断点续传（resume，需 Range + 强 ETag 或 sha256）与 SHA-256 校验；用 job_output 等待完成。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        url: { type: 'string' },
        path: { type: 'string', description: '保存路径，绝对路径或工作区相对路径。' },
        estimate_seconds: { type: 'number', description: '已知进度前的预计耗时（秒）。' },
        connections: { type: 'number', description: '并行分段数（1-256）。' },
        sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$', description: '可信的 64 位十六进制 SHA-256，下载完成后校验再落盘。' },
        resume: { type: 'boolean', description: '用相同 URL/path/sha256 续传 .part；不能与 overwrite 同用。' },
        overwrite: { type: 'boolean', description: '只有明确要替换时才传 true。' },
      },
      required: ['url', 'path'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { jobId: { type: 'string' }, path: { type: 'string' } },
        required: ['jobId', 'path'],
      },
      render(_args, value) {
        return [{ type: 'text', text: `正在下载到 ${value.path}。等待完成，或用 job_output(${value.jobId}) 查看。` }]
      },
    },
    presentCall(args) {
      const path = args !== null && args !== undefined && typeof args.path === 'string' ? args.path : ''
      const url = typeof args?.url === 'string' ? URL.parse(args.url) : null
      return {
        card: 'generic',
        title: path !== '' ? `下载 ${basename(path)}` : '下载文件',
        kind: 'fetch',
        content: url && (url.protocol === 'https:' || url.protocol === 'http:') ? [{ type: 'text', text: displayUrl(url) }] : [],
      }
    },
    async execute(args, exec) {
      const urlText = typeof args.url === 'string' ? args.url.trim() : ''
      let targetUrl
      try { targetUrl = new URL(urlText) } catch {
        throw argumentError('invalid url: expected an absolute HTTP or HTTPS URL')
      }
      if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') throw argumentError('invalid url: only http and https are supported')
      if (targetUrl.username || targetUrl.password) throw argumentError('invalid url: embedded HTTP credentials are unsupported')
      const pathText = typeof args.path === 'string' ? args.path.trim() : ''
      if (pathText === '') throw argumentError('invalid path: expected a non-empty string')
      if (args.sha256 !== undefined && (typeof args.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(args.sha256))) throw argumentError('sha256 must contain 64 hexadecimal digits')
      if (args.resume === true && args.overwrite === true) throw argumentError('resume and overwrite cannot be combined')
      if (args.estimate_seconds !== undefined && (!Number.isFinite(args.estimate_seconds) || args.estimate_seconds <= 0)) throw argumentError('invalid estimate_seconds: expected a positive number')
      if (args.connections !== undefined && (!Number.isFinite(args.connections) || args.connections < 1 || args.connections > 256)) throw argumentError('invalid connections: expected a number from 1 to 256')
      exec.signal?.throwIfAborted?.()

      const cwd = await downloadDirectory(ctx, exec.agent, exec.signal)
      const finalPath = isAbsolute(pathText) ? resolve(pathText) : resolve(cwd, pathText)
      const partPath = `${finalPath}.part`
      const label = basename(finalPath)
      if (label === '') throw argumentError('invalid path: expected a file path')

      const targetStat = await pathStat(finalPath)
      if (targetStat !== undefined && targetStat.isDirectory()) throw new Error(`destination is a directory: ${finalPath}`)
      const overwrite = args.overwrite === true
      if (!overwrite) {
        if (targetStat !== undefined) throw new Error(`destination already exists: ${finalPath}; pass overwrite: true only when the user wants it replaced`)
        if (!args.resume && await pathStat(partPath)) throw new Error(`partial download already exists: ${partPath}; try resume: true with the same URL and digest, or overwrite: true only to replace it`)
      }
      exec.signal?.throwIfAborted?.()
      await fs.mkdir(dirname(finalPath), { recursive: true })

      const connections = clampConnections(args.connections ?? defaultConnections)
      const estimateSeconds = args.estimate_seconds
      const owner = exec.agent?.id ?? exec.agent?.session?.id
      exec.signal?.throwIfAborted?.()
      const paths = [finalPath, partPath, partPath + '.resume.json'].map(pathKey)
      const jobId = ctx.jobs.start({
        kind: 'download',
        label,
        ...owner === undefined ? {} : { owner },
        toolCall: { callId: exec.callId, rootCallId: exec.rootCallId },
        run: (job) => {
          if (paths.some((p) => destinations.has(p))) {
            return { cancel() {}, done: Promise.resolve({ status: 'failed', detail: 'destination conflict with another download' }) }
          }
          for (const p of paths) destinations.add(p)
          const controller = new AbortController()
          const entry = { owner, control: createPauseControl(), active: false }
          transfers.set(String(job.id), entry)
          const append = (text, channel = 'log') => { try { job.append(text, { channel }) } catch {} }
          append(`源：${displayUrl(targetUrl)}\n保存到：${finalPath}\n`)
          const done = (async () => {
            let transport, release
            try {
              release = await acquire(controller.signal, () => job.updateProgress('排队中'))
              controller.signal.throwIfAborted()
              entry.started = true
              job.updateProgress('连接中')
              transport = await resolveDownloadTransport({ proxy, useSystemProxy, url: targetUrl.href, log: (text) => append(text) })
              const result = await downloadFile({
                url: targetUrl.href, partPath, finalPath, overwrite, resume: args.resume === true, sha256: args.sha256,
                control: entry.control, downloadLimitKiBps: config.downloadLimitKiBps, signal: controller.signal,
                estimateSeconds, connections, connectTimeoutMs, stallAfterMs,
                dispatcher: transport?.dispatcher, fetchImpl: transport?.fetch,
                onProgress: (line, bytes, total) => {
                  entry.bytes = bytes
                  entry.total = total
                  entry.active = !/^(Connecting|Verifying|Saving)/.test(line)
                  job.updateProgress(line)
                },
                log: (text) => append(text),
              })
              const summary = `已下载 ${formatBytes(result.bytes)} 到 ${result.path}，用时 ${formatClock(result.elapsedMs / 1000)}（${result.connections} 个连接）`
                + (args.sha256 ? `；SHA-256 已校验` : '')
              append(summary + '\n')
              return { status: 'completed', result: summary }
            } catch (error) {
              const kept = await pathStat(partPath).then((s) => s?.isFile(), () => false)
              const resumable = kept && await pathStat(partPath + '.resume.json').then((s) => s?.isFile(), () => false)
              const partialNote = kept ? `partial file kept at ${partPath}${resumable ? ' (checkpoint saved, retry with resume: true)' : ''}` : ''
              if (error?.name === 'AbortError' || controller.signal.aborted) return { status: 'killed', ...kept ? { detail: partialNote } : {} }
              const message = error instanceof Error ? error.message : String(error)
              append(`下载失败：${message}\n`)
              return { status: 'failed', detail: kept ? `${message}; ${partialNote}` : message }
            } finally {
              transfers.delete(String(job.id))
              for (const p of paths) destinations.delete(p)
              release?.()
              try { await transport?.close?.() } catch {}
            }
          })()
          return {
            cancel: (reason) => { try { controller.abort(reason) } catch {} },
            done,
          }
        },
      })
      return { jobId: String(jobId), path: finalPath }
    },
  }

  ctx.effect(() => ctx.tools.register(downloadTool), 'ciyuan-zongmi: download_file')
  return true
}

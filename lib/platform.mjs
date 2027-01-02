// Copyright (c) 2026 huixinzhi — MIT License（作者：huixinzhi · https://github.com/huixinzhi）
// 总秘·三平台适配层：DSH-Go / Maple Code / DSH 桌面与 CLI。
// 检测宿主能力并返回统一适配器契约；业务模块只依赖契约，不直接写宿主分支。

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

export const PLATFORMS = ['dsh-go', 'maple-code', 'dsh-desktop']
export const PLATFORM_LABELS = {
  'dsh-go': 'DSH-Go 手机 App',
  'maple-code': 'Maple Code',
  'dsh-desktop': 'DSH 桌面 / CLI',
}

const ADAPTERS = Object.freeze({
  'dsh-go': Object.freeze({
    platform: 'dsh-go', label: PLATFORM_LABELS['dsh-go'], hasUi: true, storage: 'dshGo',
    absentServices: Object.freeze(['jobs', 'compaction', 'agents']), toolStyle: 'dsh', subagentHint: 'subagent',
  }),
  'maple-code': Object.freeze({
    platform: 'maple-code', label: PLATFORM_LABELS['maple-code'], hasUi: true, storage: 'dshGo',
    absentServices: Object.freeze(['jobs', 'compaction', 'agents']), toolStyle: 'maple', subagentHint: 'subagent_type',
  }),
  'dsh-desktop': Object.freeze({
    platform: 'dsh-desktop', label: PLATFORM_LABELS['dsh-desktop'], hasUi: false, storage: 'file',
    absentServices: Object.freeze([]), toolStyle: 'dsh', subagentHint: 'subagent',
  }),
})

export function hasDshGoService(ctx) {
  try { return Boolean(typeof ctx?.get === 'function' ? ctx.get('dshGo') : ctx?.dshGo) } catch { return false }
}

export function detectPlatform({ ctx, env = process.env, exists = existsSync } = {}) {
  const hasDshGo = hasDshGoService(ctx)
  const forced = String(env?.ZONGMI_PLATFORM || '').toLowerCase()
  if (PLATFORMS.includes(forced)) return { platform: forced, label: PLATFORM_LABELS[forced], source: 'env', hasDshGo }

  const home = env?.DSH_HOME || join(homedir(), '.dsh')
  let dshGoDir = false
  let mapleDir = false
  try { dshGoDir = Boolean(exists(join(home, 'dsh-go'))) } catch {}
  try {
    const mapleRoot = env?.MAPLE_PLUGINS_DIR || '/root/.maple-plugins'
    mapleDir = Boolean(exists(join(mapleRoot, 'packages')) || exists(join(mapleRoot, 'plugins.json')))
  } catch {}

  let platform, source
  if (hasDshGo) {
    if (dshGoDir) { platform = 'dsh-go'; source = 'dshGo + dsh-go dir' }
    else if (mapleDir) { platform = 'maple-code'; source = 'dshGo + maple dir' }
    else { platform = 'dsh-go'; source = 'dshGo service' }
  } else if (mapleDir) { platform = 'maple-code'; source = 'maple dir' }
  else { platform = 'dsh-desktop'; source = 'default' }
  return { platform, label: PLATFORM_LABELS[platform], source, hasDshGo }
}

export function adapterFor(platform) { return ADAPTERS[platform] || ADAPTERS['dsh-desktop'] }

export function detectHost(ctx, opts = {}) {
  const info = detectPlatform({ ctx, ...opts })
  return { ...info, adapter: adapterFor(info.platform) }
}

export function formatPlatform(info = {}) {
  return `${info.label || PLATFORM_LABELS[info.platform] || '未知宿主'}（${info.source || '默认'}）`
}

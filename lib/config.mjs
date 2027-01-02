// 配置的单一事实来源（M3 从 index.js 抽出）：DEFAULTS / CONFIG_KEYS / Config（Cordis 标准 Schema 协议）/ normCfg / clip。
// 行为不变：validate 只保留 CONFIG_KEYS 中的键并回退 DEFAULTS；normCfg 的边界、默认值与归一化保持原实现。
import { normalizeAuthority } from './authority.mjs'
import { normalizeWorkMode, workModeProfile } from './work-mode.mjs'

export const DEFAULTS = { reviewEverySteps: 4, reviewer: 'team-reviewer', instructions: '', autoExtend: true, redline: true, autonomy: 'auto', authority: 'tiered', mode: 'standard', warnTokens: 650000 }
export const CONFIG_KEYS = ['reviewEverySteps', 'reviewer', 'instructions', 'autoExtend', 'redline', 'autonomy', 'authority', 'mode', 'warnTokens']

// 不依赖 @deepseek-ai/schemastery：本地链接安装的插件解析不到宿主的 node_modules，
// 顶层 import 会让整个插件加载失败。这里用标准 Schema 协议给 Cordis 校验配置。
export const Config = {
  '~standard': {
    version: 1,
    vendor: 'ciyuan-zongmi',
    validate(input) {
      const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
      const value = {}
      for (const key of CONFIG_KEYS) if (raw[key] !== undefined) value[key] = raw[key]
      return { value: { ...DEFAULTS, ...value } }
    },
  },
}

export const clip = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  return text.length > max ? text.slice(0, Math.max(0, max - 1)) + '…' : text
}

export function normCfg(raw) {
  const v = raw && typeof raw === 'object' ? raw : {}
  const steps = Number(v.reviewEverySteps)
  const warnTokens = Number(v.warnTokens)
  const aut = ['auto', 'balanced', 'ask'].includes(String(v.autonomy || '')) ? String(v.autonomy) : DEFAULTS.autonomy
  const auth = normalizeAuthority(v.authority)
  const mode = normalizeWorkMode(v.mode)
  const modeSteps = workModeProfile(mode).reviewEverySteps
  return {
    reviewEverySteps: Number.isFinite(steps) && steps >= 1 && steps <= 50 ? Math.floor(steps) : modeSteps,
    reviewer: clip(v.reviewer, 40) || DEFAULTS.reviewer,
    instructions: clip(v.instructions, 4000),
    autoExtend: v.autoExtend === undefined ? DEFAULTS.autoExtend : v.autoExtend !== false,
    redline: v.redline === undefined ? DEFAULTS.redline : v.redline !== false,
    autonomy: aut,
    authority: auth,
    mode,
    warnTokens: Number.isFinite(warnTokens) && warnTokens >= 1000 && warnTokens <= 2000000 ? Math.floor(warnTokens) : DEFAULTS.warnTokens,
  }
}

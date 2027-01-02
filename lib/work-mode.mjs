// P2 工作模式：只影响流程参数（复核频率等），不参与任何授权判定。
// light 复核更稀疏，standard 居中，strict 复核更频繁；非法值回退 standard。
export const WORK_MODES = Object.freeze(['light', 'standard', 'strict'])

const PROFILES = Object.freeze({
  light: Object.freeze({ name: 'light', reviewEverySteps: 6, label: '轻量', hint: '复核更稀疏' }),
  standard: Object.freeze({ name: 'standard', reviewEverySteps: 3, label: '标准', hint: '默认' }),
  strict: Object.freeze({ name: 'strict', reviewEverySteps: 1, label: '严格', hint: '复核最频繁' }),
})

export function normalizeWorkMode(value) {
  const v = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return WORK_MODES.includes(v) ? v : 'standard'
}

export function workModeProfile(mode) {
  return { ...PROFILES[normalizeWorkMode(mode)] }
}

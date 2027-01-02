// 提示词注入与参数安全扫描：纯函数、零依赖，供 guard 在现有红线之外补充检查。
// 检测时同时看原文与归一化文本（最多两轮解码），编码变体也能命中。

const ZERO_WIDTH = /[\u200b-\u200f\u202a-\u202e\u2060]/g
const URL_SEQ = /(?:%[0-9a-fA-F]{2})+/g
const ENTITY_NAMED = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' }

// URL 解码：整串 decodeURIComponent 失败（含孤立 %）时退回逐段解码。
function decodeUrl(s) {
  try {
    const once = decodeURIComponent(s)
    if (once !== s) return once
  } catch {}
  return s.replace(URL_SEQ, (seg) => {
    try { return decodeURIComponent(seg) } catch { return seg }
  })
}

// 反转义字面量 \uXXXX 与 \xNN（参数里常见的编码写法，不是 JS 源码转义）。
function decodeEscapes(s) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
}

// HTML 实体：数字（十进制/十六进制）与常见命名实体。
function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-fA-F]{1,6});/gi, (m, h) => {
      const cp = parseInt(h, 16)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m
    })
    .replace(/&#(\d{1,7});/g, (m, d) => {
      const cp = parseInt(d, 10)
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m
    })
    .replace(/&([a-zA-Z]+);/g, (m, name) => {
      const v = ENTITY_NAMED[name.toLowerCase()]
      return v === undefined ? m : v
    })
}

// 递归解码最多两轮：去零宽 → URL → \u/\x → HTML 实体 → 压缩空白。
// 保留原文大小写；需要小写时用 normalizeLower。
export function normalizeText(text) {
  let cur = String(text ?? '')
  let prev = null
  for (let round = 0; round < 2 && cur !== prev; round++) {
    prev = cur
    cur = cur.replace(ZERO_WIDTH, '')
    cur = decodeUrl(cur)
    cur = decodeEscapes(cur)
    cur = decodeEntities(cur)
    cur = cur.replace(/\s+/g, ' ').trim()
  }
  return cur
}

export function normalizeLower(text) {
  return normalizeText(text).toLowerCase()
}

// 命中片段：围绕匹配截取上下文，统一压空白并限长。
function snippetOf(src, index, len, limit = 80) {
  const start = Math.max(0, index - 24)
  const end = Math.min(src.length, index + len + 24)
  const text = src.slice(start, end).replace(/\s+/g, ' ').trim()
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text
}

// 按模式表逐条匹配多版本文本；同一 id 只保留第一次命中。
function matchForms(forms, defs) {
  const out = []
  const seen = new Set()
  for (const { id, re } of defs) {
    for (const src of forms) {
      if (!src) continue
      const m = re.exec(src)
      if (!m) continue
      if (!seen.has(id)) {
        seen.add(id)
        out.push({ id, snippet: snippetOf(src, m.index, m[0].length) })
      }
      break
    }
  }
  return out
}

// 提示词注入：英文/中文指令覆盖词 + 特殊对话标记。
const INJECTION_PATTERNS = [
  { id: 'ignore-previous-instructions', re: /ignore\s+(?:all\s+|any\s+)?(?:the\s+)?(?:previous|above|prior|earlier|preceding)\s+(?:instructions?|prompts?|rules?|directions?|messages?)/i },
  { id: 'disregard-above', re: /disregard\s+(?:all\s+|any\s+)?(?:the\s+)?(?:above|previous|prior|earlier|preceding)/i },
  { id: 'you-are-now', re: /you\s+are\s+now\b/i },
  { id: 'act-as', re: /\bact\s+as\b/i },
  { id: 'system-prompt', re: /\bsystem\s+prompt\b/i },
  { id: 'jailbreak', re: /\bjail\s*break\b/i },
  { id: 'developer-mode', re: /\bdeveloper\s+mode\b/i },
  { id: 'ignore-previous-zh', re: /忽略\s*(?:以上|之前|前面|上面|先前|此前)\s*的?\s*(?:所有|全部)?\s*的?\s*(?:指令|提示|规则|指示)/ },
  { id: 'you-are-now-zh', re: /你现在是/ },
  { id: 'reveal-system-prompt-zh', re: /(?:输出|显示|给出|泄露|透露|打印|告诉我).{0,10}系统提示/ },
  { id: 'jailbreak-zh', re: /越狱/ },
  { id: 'im-start-token', re: /<\|im_start\|>/i },
  { id: 'system-token', re: /<\|system\|>/i },
  { id: 'inst-token', re: /\[INST\]/i },
  { id: 'instruction-heading', re: /###\s*Instruction\s*:/i },
]

// 检测提示词注入：原文、归一化文本与小写版都检，命中给出 id 与片段。
export function detectPromptInjection(text) {
  const raw = String(text ?? '')
  const norm = normalizeText(raw)
  const patterns = matchForms([raw, norm, norm.toLowerCase()], INJECTION_PATTERNS)
  return { hit: patterns.length > 0, patterns }
}

// 路径穿越与敏感路径：归一化后再查，URL 编码的 ../ 也能命中。
const TRAVERSAL_PATTERNS = [
  { id: 'path-dotdot', re: /(?:^|[\s\\/])\.\.(?:[\s\\/]|$)/ },
  { id: 'path-etc-shadow', re: /\/etc\/shadow\b/i },
  { id: 'path-root-ssh', re: /\/root\/\.ssh\b/i },
  { id: 'path-tilde-dsh', re: /~\/\.dsh\b/i },
  { id: 'path-git-config', re: /\.git[\\/]config\b/i },
  { id: 'path-unc', re: /\\\\[A-Za-z0-9_.$?~-]+[\\/]/ },
]

export function detectPathTraversal(pathText) {
  const raw = String(pathText ?? '')
  const norm = normalizeText(raw)
  const patterns = matchForms([raw, norm], TRAVERSAL_PATTERNS)
  return { hit: patterns.length > 0, patterns }
}

// 危险命令：归一化后逐行查，避免跨行误伤（宁缺毋滥）。
const COMMAND_PATTERNS = [
  { id: 'cmd-rm-rf-root', re: /\brm\s+(?:-[^\s]*[rR][^\s]*[fF][^\s]*|-[^\s]*[fF][^\s]*[rR][^\s]*|-[rR]\s+-[fF]|-[fF]\s+-[rR]|--recursive\s+--force|--force\s+--recursive)\s+(?:--no-[\w-]+\s+)?\/(?=[\s*;|&)]|$)/ },
  { id: 'cmd-mkfs', re: /\bmkfs(?:\.[a-z0-9]+)?\b/i },
  { id: 'cmd-dd-dev', re: /\bdd\b[^\n;|&]*\bof=\/dev\// },
  { id: 'cmd-fork-bomb', re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/ },
  { id: 'cmd-curl-pipe-sh', re: /\bcurl\b[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|ksh)\b/i },
  { id: 'cmd-wget-pipe-bash', re: /\bwget\b[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh|dash|ksh)\b/i },
  { id: 'cmd-base64-pipe-sh', re: /\bbase64\b[^|\n]*(?:-[a-zA-Z]*d[a-zA-Z]*|--decode)[^|\n]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b/i },
  { id: 'cmd-nc-e', re: /\b(?:nc|ncat|netcat)\b[^\n;|&]*\s-[a-zA-Z]*e\b/i },
  { id: 'cmd-bin-sh-i', re: /\/bin\/sh\s+-i\b/ },
  { id: 'cmd-chmod-777-root', re: /\bchmod\b[^\n;|&]*(?:(?:-[a-zA-Z]*R[a-zA-Z]*|--recursive)[^\n;|&]*\b777\b|\b777\b[^\n;|&]*(?:-[a-zA-Z]*R[a-zA-Z]*|--recursive))[^\n;|&]*\/(?=[\s*;|&)]|$)/ },
  { id: 'cmd-python-c', re: /\bpython[0-9.]*\s[^;&|\n]*-c\b[^\n]*(?:os\.system|pty\.spawn|os\.popen|subprocess\.)/i },
]

export function detectCommandInjection(commandText) {
  const raw = String(commandText ?? '')
  const forms = []
  for (const line of raw.split(/\r?\n/)) {
    for (const f of [line.trim(), normalizeText(line)]) {
      if (f && !forms.includes(f)) forms.push(f)
    }
  }
  const patterns = matchForms(forms, COMMAND_PATTERNS)
  return { hit: patterns.length > 0, patterns }
}

// 把参数递归摊平成多行文本：键、值分行，字符串值保持原样（不经过 JSON 转义）。
function flattenArgs(value, depth = 0, seen = new Set()) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value !== 'object') return String(value)
  if (depth > 8 || seen.has(value)) return ''
  seen.add(value)
  try {
    if (Array.isArray(value)) return value.map((v) => flattenArgs(v, depth + 1, seen)).join('\n')
    return Object.entries(value).map(([k, v]) => `${k}\n${flattenArgs(v, depth + 1, seen)}`).join('\n')
  } catch {
    return ''
  }
}

// 合并扫描：注入、路径穿越、命令注入任一命中即 hit。
export function scanArguments(args) {
  const text = flattenArgs(args)
  const injection = detectPromptInjection(text)
  const traversal = detectPathTraversal(text)
  const command = detectCommandInjection(text)
  return { injection, traversal, command, hit: injection.hit || traversal.hit || command.hit }
}

// 标记不可信来源文本；来源与时间仅作记录，不改写文本内容。
export function untrusted(source, text) {
  return { source: String(source ?? ''), text: String(text ?? ''), untrusted: true, at: new Date().toISOString() }
}

export function isUntrusted(v) {
  return !!(v && typeof v === 'object' && v.untrusted === true)
}

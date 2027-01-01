// pstack 技能索引与原则提示（skills 原文随插件分发，按需读取）。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'pstack')
export const PSTACK_SKILLS_DIR = join(ROOT, 'skills')

function parseFrontmatter(md) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(md)
  const out = {}
  if (!m) return out
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line)
    if (kv) out[kv[1]] = kv[2].replace(/^["']|["']$/g, '')
  }
  return out
}

let indexCache = null
export function pstackIndex() {
  if (indexCache) return indexCache
  const list = []
  try {
    for (const name of readdirSync(PSTACK_SKILLS_DIR)) {
      const dir = join(PSTACK_SKILLS_DIR, name)
      let st
      try { st = statSync(dir) } catch { continue }
      if (!st.isDirectory()) continue
      const skill = join(dir, 'SKILL.md')
      if (!existsSync(skill)) continue
      const md = readFileSync(skill, 'utf8')
      const fm = parseFrontmatter(md)
      list.push({
        name,
        description: fm.description || '',
        path: `pstack/skills/${name}/SKILL.md`,
        lines: md.split('\n').length,
        hasPlaybooks: existsSync(join(dir, 'playbooks')),
      })
    }
  } catch {}
  indexCache = list.sort((a, b) => a.name.localeCompare(b.name))
  return indexCache
}

export function pstackSearch(query, limit = 8) {
  const words = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const scored = []
  for (const s of pstackIndex()) {
    const hay = (s.name + ' ' + s.description).toLowerCase()
    let score = 0
    for (const w of words) if (hay.includes(w)) score += s.name.includes(w) ? 2 : 1
    if (score) scored.push([score, s])
  }
  scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name))
  return scored.slice(0, Math.max(1, Math.min(30, Number(limit) || 8))).map(([, s]) => s)
}

export function pstackRead(name, max = 12000) {
  const raw = String(name || '').trim().replace(/^skills\//, '').replace(/\.md$/, '')
  if (!raw) return null
  const parts = raw.split('/')
  const base = parts[0]
  if (!pstackIndex().some((s) => s.name === base)) return null
  const rel = parts.length === 1 ? join(base, 'SKILL.md') : join(...parts)
  const rootDir = resolve(PSTACK_SKILLS_DIR)
  let full = resolve(rootDir, rel)
  if (full !== rootDir && !full.startsWith(rootDir + sep)) return null
  let st
  try { st = statSync(full) } catch {
    const withMd = resolve(rootDir, rel + '.md')
    if (!withMd.startsWith(rootDir + sep)) return null
    try { st = statSync(withMd); full = withMd } catch { return null }
  }
  if (st.isDirectory()) {
    const names = readdirSync(full).filter((n) => n.endsWith('.md') || n.endsWith('.tsv')).sort()
    if (!names.length) return null
    return { name: raw, path: `pstack/skills/${parts.join('/')}`, lines: names.length, text: names.join('\n'), truncated: false }
  }
  if (!st.isFile()) return null
  const text = readFileSync(full, 'utf8')
  const cap = Math.max(500, Math.min(40000, Number(max) || 12000))
  const truncated = text.length > cap
  return { name: raw, path: `pstack/skills/${rel.split(sep).join('/')}`, lines: text.split('\n').length, text: truncated ? text.slice(0, cap) : text, truncated }
}

const CORE = ['principle-laziness-protocol', 'principle-subtract-before-you-add', 'principle-prove-it-works']
const RULES = [
  [/(bug|error|fix|crash|修复|报错|崩溃|失败)/i, ['principle-fix-root-causes', 'tdd', 'principle-prove-it-works']],
  [/(重构|清理|简化|删|删除|refactor|simplify|cleanup|delete)/i, ['principle-laziness-protocol', 'principle-subtract-before-you-add', 'principle-migrate-callers-then-delete-legacy-apis']],
  [/(测试|验证|验收|test|verify|proof)/i, ['principle-prove-it-works', 'principle-test-behavior-not-implementation', 'principle-sequence-verifiable-units']],
  [/(文档|readme|说明|prose|doc)/i, ['no-prose', 'technical-writing', 'unslop']],
  [/(性能|慢|速度|perf|latency|bench)/i, ['principle-explain-the-number', 'benchmark-checklist']],
  [/(架构|设计|类型|architect|design|type)/i, ['principle-foundational-thinking', 'principle-boundary-discipline', 'principle-type-system-discipline']],
  [/(审查|审阅|评审|review)/i, ['interrogate', 'blast-radius', 'principle-prove-it-works']],
]
const LABELS = {
  'principle-laziness-protocol': '先删后加、最小改动',
  'principle-subtract-before-you-add': '先减法再加法',
  'principle-prove-it-works': '以真实产物验证',
  'principle-fix-root-causes': '修根因',
  'principle-test-behavior-not-implementation': '测行为不测实现',
  'principle-sequence-verifiable-units': '小步可验证',
  'principle-explain-the-number': '数字要能解释',
  'principle-migrate-callers-then-delete-legacy-apis': '迁完调用方再删旧接口',
  'no-prose': '文档删废话',
  'technical-writing': '技术写作',
  'unslop': '去 AI 腔',
  tdd: '测试先行',
  'principle-foundational-thinking': '先定数据结构',
  'principle-boundary-discipline': '边界校验',
  'principle-type-system-discipline': '让非法状态不可表示',
  interrogate: '对抗审查',
  'blast-radius': '影响面',
  'benchmark-checklist': '基准数字核对',
}

export function pstackHint(text = '') {
  const picks = new Set(CORE)
  for (const [re, names] of RULES) if (re.test(String(text))) for (const n of names) picks.add(n)
  const idx = pstackIndex()
  const names = [...picks].filter((n) => idx.some((s) => s.name === n)).slice(0, 6)
  const line = names.map((n) => `${LABELS[n] || n}（${n}）`).join('；')
  return `pstack 原则常驻：${line}——全文用 zongmi_skill(name=…）取，playbook 用 poteto-mode/playbooks/<名>`
}

// pstack 技能索引与原则提示（skills 原文随插件分发，按需读取）。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { routeTask } from './skill-router.mjs'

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

export function pstackHint(text = '') {
  const r = routeTask(text)
  const head = r.type === 'general' ? 'pstack 原则常驻' : `pstack 路由：${r.label}（${r.type}）`
  return `${head}：${r.skills.slice(0, 5).join('、')}——全文用 zongmi_skill(name=…) 取，playbook 用 poteto-mode/playbooks/<名>`
}

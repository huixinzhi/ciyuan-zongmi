// M4-3 抽出的插件目录探测：probePackages（行为保持）。
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { PLUGIN_CATALOG } from './catalog.mjs'
import { clip } from './config.mjs'

export function createPackagesProbe({ probe, packagesDir, pluginName }) {
  return function probePackages() {
    if (probe.dynamicPackages && Date.now() - (probe.packagesAt || 0) < 60000) return probe.dynamicPackages
    probe.packagesAt = Date.now()
    const extras = []
    const seen = new Set()
    const addPkg = (pkg) => {
      if (!pkg?.name || pkg.name === pluginName || pkg.name === 'dsh-zongmi') return
      if (pkg.name.startsWith('@deepseek-ai/')) return
      if (PLUGIN_CATALOG.some((x) => x.name === pkg.name) || seen.has(pkg.name)) return
      seen.add(pkg.name)
      extras.push({
        name: pkg.name, title: clip(pkg.dshGo?.title || pkg.title || pkg.name, 30),
        summary: clip(pkg.description || '', 100), triggers: [],
        entry: ['（动态发现，未收录入口：用工具列表 / skills_list 确认）'],
      })
    }
    const home = process.env.DSH_HOME || join(homedir(), '.dsh')
    for (const dir of [packagesDir, join(home, 'dsh-go', 'plugins')]) {
      let entries
      try { entries = readdirSync(dir, { withFileTypes: true }) } catch { continue }
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('workspaces-') || ent.name.startsWith('.')) continue
        try { addPkg(JSON.parse(readFileSync(join(dir, ent.name, 'package.json'), 'utf8'))) } catch {}
      }
    }
    for (const profileName of ['web', 'desktop']) {
      const profileDir = join(home, 'profiles', profileName)
      let manifest
      try { manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8')) } catch { continue }
      const bundles = manifest?.dsh?.profile?.bundles
      if (!Array.isArray(bundles)) continue
      for (const bundleName of bundles) {
        if (typeof bundleName !== 'string' || !bundleName || bundleName.startsWith('@deepseek-ai/')) continue
        try { addPkg(JSON.parse(readFileSync(join(profileDir, 'node_modules', ...bundleName.split('/'), 'package.json'), 'utf8'))) } catch {}
      }
    }
    probe.dynamicPackages = extras
    return extras
  }
}

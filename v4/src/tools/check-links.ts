// Read-only Markdown link check. Resolves relative link and image targets.
// External URLs, anchors and data URIs are skipped. Exits non-zero on any miss.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../../..')
const skip = new Set(['.git', '.archive', 'node_modules', 'handoff-package'])

function walk(dir: string, out: string[] = []) {
  for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!skip.has(entry.name)) walk(full, out)
    } else if (entry.name.endsWith('.md')) out.push(full)
  }
  return out
}

const files = walk(root)
const link = /!?\[[^\]]*\]\(\s*(<[^>\n]*>|[^)\s]+)/g
const external = /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|#)/
const decode = (s: string) => {
  try { return decodeURIComponent(s) } catch { return s }
}

let checked = 0
const missing: string[] = []
for (const file of files) {
  let fence: string | null = null
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const marker = line.match(/^\s*(```+|~~~+)/)
    if (marker) {
      if (!fence) fence = marker[1][0]
      else if (marker[1][0] === fence) fence = null
      continue
    }
    if (fence) continue
    for (const match of line.matchAll(link)) {
      const raw = match[1]
      if (external.test(raw)) continue
      const body = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw
      const cut = body.search(/[#?]/)
      const target = cut >= 0 ? body.slice(0, cut) : body
      if (!target || target.startsWith('data/')) continue
      checked++
      const fromFile = path.resolve(path.dirname(file), decode(target))
      const fromRoot = path.resolve(root, decode(target))
      if (!fs.existsSync(fromFile) && !fs.existsSync(fromRoot)) {
        missing.push(path.relative(root, file) + ' => ' + raw)
      }
    }
  }
}

if (missing.length) {
  console.error(`${missing.length} unresolved of ${checked} relative links in ${files.length} Markdown files:`)
  for (const row of missing) console.error('  ' + row)
  process.exit(1)
}
console.log(`${checked} relative links resolved in ${files.length} Markdown files; 0 unresolved.`)

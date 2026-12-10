#!/usr/bin/env node
// clean-up-folder CLI.
// Read-only by default: scan -> plan (review) -> apply --yes -> undo.
// Node 22+ runs this TypeScript file directly; no third-party dependencies.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const scriptPath = fileURLToPath(import.meta.url)

const VERSION = 1
const STATE_DIR = '.cleanup'

// Directories that are never walked, planned, renamed or removed.
const PROTECTED_DIRS = new Set([
  '.git', '.cleanup', '.claude', '.github', '.idea', '.vscode',
  'node_modules', 'bower_components', 'dist', 'build', 'out', 'coverage',
  '.next', '.nuxt', '.svelte-kit', '.venv', 'venv', 'env', '__pycache__',
  '.cache', '.turbo', '.parcel-cache', 'target', '.gradle', '.m2', 'vendor',
])

// OS / editor droppings. Tracked files with these names are reported, never moved.
const JUNK_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini'])
const JUNK_RE = /(?:\.(?:swp|swo|tmp|bak|orig|rej)|~)$/i
const JUNK_PREFIX = /^\._/

// Only document/resource extensions are renamed automatically.
const RENAME_EXTS = new Set([
  '.md', '.markdown', '.txt', '.rst', '.adoc', '.org', '.tex',
  '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp',
  '.csv', '.log', '.html',
])

// Conventional names stay as-is even when they violate the naming rules.
const EXEMPT_NAMES = new Set([
  'readme.md', 'license', 'license.md', 'licence', 'licence.md',
  'changelog.md', 'contributing.md', 'code_of_conduct.md', 'security.md',
  'agents.md', 'skill.md', 'makefile', 'dockerfile', 'justfile', 'procfile',
  'codeowners', 'start_here.md', 'plan.md', 'report.md', 'summary.md',
  'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock',
  'tsconfig.json', 'cargo.lock', 'go.mod', 'go.sum', 'pyproject.toml',
  'requirements.txt', 'gemfile', 'rakefile', 'cmakelists.txt',
  '.gitignore', '.gitattributes', '.editorconfig', '.env',
])

type Kind = 'trash' | 'rename' | 'move' | 'rmdir'

type FileInfo = {
  path: string
  size: number
  mtimeMs: number
  ext: string
  tracked: boolean
}

type Skip = {path: string, reason: string}

type NameIssue = {
  path: string
  proposed: string
  reasons: string[]
  tracked: boolean
}

type CopyCandidate = {
  path: string
  base: string
  sameHash: boolean | null
  tracked: boolean
}

type DuplicateGroup = {
  hash: string
  size: number
  keep: string
  remove: string[]
}

type ScanResult = {
  root: string
  git: boolean
  files: FileInfo[]
  dirs: string[]
  emptyDirs: string[]
  junk: {path: string, tracked: boolean}[]
  nameIssues: NameIssue[]
  copyCandidates: CopyCandidate[]
  duplicates: DuplicateGroup[]
  skipped: Skip[]
}

type Action = {
  kind: Kind
  from: string
  to?: string
  reason: string
  size?: number
}

type ReviewItem = {path: string, reason: string, suggestion?: string}

type Plan = {
  version: number
  root: string
  createdAt: string
  options: Record<string, unknown>
  actions: Action[]
  review: ReviewItem[]
  skipped: Skip[]
}

type Result = {
  action: Action
  status: 'ok' | 'failed'
  error?: string
}

type Manifest = {
  version: number
  root: string
  planPath: string
  appliedAt: string
  results: Result[]
}

type Options = {
  includeTracked: boolean
  dedupe: boolean
  staleDays: number
  archiveDir: string
  maxHashSize: number
  ignore: string[]
}

function fail(message: string): never {
  process.stderr.write('error: ' + message + '\n')
  process.exit(1)
}

function log(line = '') {
  process.stdout.write(line + '\n')
}

function flag(value: string | boolean | undefined) {
  return value === true || value === 'true'
}

function numberOption(value: string | boolean | undefined, name: string, fallback: number) {
  if (value === undefined) return fallback
  if (typeof value !== 'string') fail(name + ' requires a numeric value')
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) fail(name + ' requires a numeric value')
  return parsed
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

function toPosix(p: string) {
  return p.split(path.sep).join('/')
}

function humanSize(n: number) {
  const units = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return n.toFixed(i ? 1 : 0) + ' ' + units[i]
}

function parseArgs(argv: string[]) {
  const opts: Record<string, string | boolean> = {}
  const positional: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        opts[key] = next
        i++
      } else {
        opts[key] = true
      }
    } else {
      positional.push(arg)
    }
  }
  return {opts, positional}
}

function resolveRoot(input: string) {
  const root = path.resolve(input)
  let stat
  try {
    stat = fs.statSync(root)
  } catch {
    fail('not found: ' + root)
  }
  if (!stat.isDirectory()) fail('not a directory: ' + root)
  return fs.realpathSync(root)
}

function relInside(root: string, rel: string) {
  if (rel === '') return true
  if (path.isAbsolute(rel)) return false
  const normalized = path.normalize(rel)
  return normalized !== '..' && !normalized.startsWith('..' + path.sep)
}

function sameFile(a: string, b: string) {
  try {
    const left = fs.statSync(a)
    const right = fs.statSync(b)
    return left.dev === right.dev && left.ino === right.ino
  } catch {
    return false
  }
}

function absPath(root: string, rel: string) {
  if (!relInside(root, rel)) fail('unsafe relative path: ' + rel)
  return path.join(root, ...rel.split('/'))
}

function loadGit(root: string) {
  try {
    const top = execFileSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const prefix = toPosix(path.relative(top, root))
    const output = execFileSync('git', ['-C', root, 'ls-files', '-z', '--full-name'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
    return {git: true, prefix, files: new Set(output.split('\0').filter(Boolean))}
  } catch {
    return {git: false, prefix: '', files: new Set<string>()}
  }
}

function isTracked(git: ReturnType<typeof loadGit>, rel: string) {
  if (!git.git) return false
  const key = git.prefix ? git.prefix + '/' + rel : rel
  return git.files.has(key)
}

function readIgnore(root: string) {
  const file = path.join(root, '.cleanupignore')
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
}

function globToRegExp(glob: string) {
  let pattern = glob
  const basenameOnly = !pattern.includes('/') || pattern.startsWith('**/')
  if (pattern.startsWith('**/')) pattern = pattern.slice(3)
  let body = ''
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i]
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        i++
        if (pattern[i + 1] === '/') i++
        body += '.*'
      } else {
        body += '[^/]*'
      }
    } else if (char === '?') {
      body += '[^/]'
    } else if ('.+^${}()|[]\\'.includes(char)) {
      body += '\\' + char
    } else {
      body += char
    }
  }
  return {re: new RegExp('^' + body + '$'), basenameOnly}
}

function isIgnored(rel: string, patterns: string[]) {
  for (const pattern of patterns) {
    const {re, basenameOnly} = globToRegExp(pattern)
    if (re.test(basenameOnly ? path.posix.basename(rel) : rel)) return true
    if (pattern.endsWith('/') && rel.startsWith(pattern)) return true
  }
  return false
}

function isProtectedDir(name: string) {
  return PROTECTED_DIRS.has(name) || name === STATE_DIR
}

function isJunkName(name: string) {
  return JUNK_NAMES.has(name.toLowerCase()) || JUNK_RE.test(name) || JUNK_PREFIX.test(name)
}

function stripCopyMark(stem: string) {
  const patterns = [
    /\s*[-_.]?\s*(?:copy|副本|复件|conflicted copy)\s*[-_.]?\s*\d*$/i,
    /\s*[（(]\d+[)）]\s*$/,
  ]
  let next = stem
  for (const pattern of patterns) next = next.replace(pattern, '')
  return next.replace(/[\s._-]+$/, '')
}

function hasCopyMark(stem: string) {
  return stripCopyMark(stem) !== stem
}

function normalizeStem(stem: string) {
  let next = stem
  // Existing date prefixes become YYYY-MM-DD; we never invent a date.
  next = next.replace(/^(\d{4})[-_. ]?(\d{2})[-_. ]?(\d{2})(?=$|[-_. ])/, '$1-$2-$3')
  next = next.replace(/(^|[-_. ])v(\d+)(?=$|[-_. ])/gi, (_, prefix, digits) => prefix + 'v' + digits)
  next = next.replace(/[\s_]+/g, '-')
  next = next.replace(/-{2,}/g, '-')
  next = next.toLowerCase()
  next = next.replace(/^[-.]+|[-.]+$/g, '')
  return next
}

function proposeName(name: string) {
  const ext = path.extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  const reasons: string[] = []
  if (!ext) return null
  if (/\s/.test(name)) reasons.push('spaces')
  if (/_/.test(stem)) reasons.push('underscores')
  if (/[A-Z]/.test(stem)) reasons.push('uppercase')
  if (hasCopyMark(stem)) reasons.push('copy suffix')
  if (/[（()）]/.test(stem)) reasons.push('brackets')
  if (/[^a-z0-9\u4e00-\u9fff._-]/.test(normalizeStem(stem)) && reasons.length === 0) reasons.push('unsafe characters')
  const normalized = normalizeStem(stripCopyMark(stem))
  if (!normalized) return null
  const proposed = normalized + ext.toLowerCase()
  return proposed === name ? null : {proposed, reasons}
}

function copyBase(name: string) {
  const ext = path.extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  if (!hasCopyMark(stem)) return null
  const base = stripCopyMark(stem)
  if (!base) return null
  return base + ext
}

async function sha256(file: string) {
  const hash = crypto.createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk as Buffer)
  return hash.digest('hex')
}

function addAncestors(occupied: Set<string>, rel: string) {
  let parent = path.posix.dirname(rel)
  while (parent && parent !== '.' && parent !== '/') {
    occupied.add(parent)
    parent = path.posix.dirname(parent)
  }
}

async function scanFolder(root: string, options: Options): Promise<ScanResult> {
  const git = loadGit(root)
  const files: FileInfo[] = []
  const dirs: string[] = []
  const skipped: Skip[] = []
  const occupied = new Set<string>()

  async function walk(rel: string) {
    let entries: fs.Dirent[]
    try {
      entries = await fsp.readdir(absPath(root, rel), {withFileTypes: true})
    } catch (error) {
      skipped.push({path: rel || '.', reason: 'unreadable: ' + String(error)})
      return
    }
    for (const entry of entries) {
      const child = rel ? rel + '/' + entry.name : entry.name
      if (entry.isSymbolicLink()) {
        skipped.push({path: child, reason: 'symbolic link'})
        addAncestors(occupied, child)
        continue
      }
      if (entry.isDirectory()) {
        if (isProtectedDir(entry.name) || isIgnored(child, options.ignore)) {
          skipped.push({path: child, reason: isProtectedDir(entry.name) ? 'protected directory' : 'ignored'})
          addAncestors(occupied, child)
          continue
        }
        dirs.push(child)
        await walk(child)
        continue
      }
      if (!entry.isFile()) {
        skipped.push({path: child, reason: 'special file'})
        addAncestors(occupied, child)
        continue
      }
      if (isIgnored(child, options.ignore)) {
        skipped.push({path: child, reason: 'ignored'})
        addAncestors(occupied, child)
        continue
      }
      let stat: fs.Stats
      try {
        stat = await fsp.lstat(absPath(root, child))
      } catch (error) {
        skipped.push({path: child, reason: 'unreadable: ' + String(error)})
        addAncestors(occupied, child)
        continue
      }
      files.push({
        path: child,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        ext: path.extname(entry.name).toLowerCase(),
        tracked: isTracked(git, child),
      })
      addAncestors(occupied, child)
    }
  }

  await walk('')

  const depth = (value: string) => value.split('/').length
  const emptyDirs = dirs
    .filter((dir) => !occupied.has(dir))
    .sort((a, b) => depth(b) - depth(a) || b.length - a.length)

  const junk = files
    .filter((file) => isJunkName(path.posix.basename(file.path)))
    .map((file) => ({path: file.path, tracked: file.tracked}))

  const nameIssues: NameIssue[] = []
  for (const file of files) {
    const name = path.posix.basename(file.path)
    if (name.startsWith('.') || EXEMPT_NAMES.has(name.toLowerCase())) continue
    if (!RENAME_EXTS.has(file.ext)) continue
    const proposed = proposeName(name)
    if (proposed) nameIssues.push({path: file.path, proposed: proposed.proposed, reasons: proposed.reasons, tracked: file.tracked})
  }

  const copyCandidates: CopyCandidate[] = []
  const byPath = new Map(files.map((file) => [file.path, file]))
  for (const file of files) {
    const base = copyBase(path.posix.basename(file.path))
    if (!base) continue
    const basePath = path.posix.join(path.posix.dirname(file.path), base)
    const target = byPath.get(basePath)
    let sameHash: boolean | null = null
    if (target && target.size === file.size && file.size <= options.maxHashSize) {
      sameHash = (await sha256(absPath(root, file.path))) === (await sha256(absPath(root, basePath)))
    } else if (target) {
      sameHash = false
    }
    copyCandidates.push({path: file.path, base: basePath, sameHash, tracked: file.tracked})
  }

  const untrackedBySize = new Map<number, FileInfo[]>()
  for (const file of files) {
    if (file.tracked || file.size === 0 || file.size > options.maxHashSize) continue
    const group = untrackedBySize.get(file.size) ?? []
    group.push(file)
    untrackedBySize.set(file.size, group)
  }
  const duplicates: DuplicateGroup[] = []
  for (const [size, group] of untrackedBySize) {
    if (group.length < 2) continue
    const byHash = new Map<string, FileInfo[]>()
    for (const file of group) {
      const hash = await sha256(absPath(root, file.path))
      const same = byHash.get(hash) ?? []
      same.push(file)
      byHash.set(hash, same)
    }
    for (const [hash, same] of byHash) {
      if (same.length < 2) continue
      const sorted = [...same].sort((a, b) => a.path.length - b.path.length || a.path.localeCompare(b.path))
      duplicates.push({hash, size, keep: sorted[0].path, remove: sorted.slice(1).map((file) => file.path)})
    }
  }

  return {root, git: git.git, files, dirs, emptyDirs, junk, nameIssues, copyCandidates, duplicates, skipped}
}

function optionsFrom(opts: Record<string, string | boolean>, root: string): Options {
  const staleDays = numberOption(opts['stale-days'], '--stale-days', 0)
  const maxHashMB = numberOption(opts['max-hash-size'], '--max-hash-size', 64)
  if (staleDays < 0) fail('--stale-days must be non-negative')
  if (maxHashMB <= 0) fail('--max-hash-size must be positive')
  const rawArchive = opts['archive-dir']
  if (rawArchive !== undefined && typeof rawArchive !== 'string') fail('--archive-dir requires a path')
  const archiveDir = String(rawArchive ?? 'archive')
  if (!relInside(root, archiveDir)) fail('--archive-dir must be a relative path inside the root')
  return {
    includeTracked: flag(opts['include-tracked']),
    dedupe: flag(opts.dedupe),
    staleDays,
    archiveDir,
    maxHashSize: maxHashMB * 1024 * 1024,
    ignore: readIgnore(root),
  }
}

function printScanSummary(scan: ScanResult) {
  const tracked = scan.files.filter((file) => file.tracked).length
  const untracked = scan.files.length - tracked
  const totalSize = scan.files.reduce((sum, file) => sum + file.size, 0)
  const duplicateFiles = scan.duplicates.reduce((sum, group) => sum + group.remove.length, 0)
  log('路径: ' + scan.root)
  log('Git: ' + (scan.git ? 'yes' : 'no'))
  log('文件: ' + scan.files.length + ' (tracked ' + tracked + ', untracked ' + untracked + '), ' + humanSize(totalSize))
  log('目录: ' + scan.dirs.length + ', 空目录: ' + scan.emptyDirs.length)
  log('junk: ' + scan.junk.length)
  log('命名可规范化: ' + scan.nameIssues.length + ' (tracked ' + scan.nameIssues.filter((item) => item.tracked).length + ')')
  log('疑似副本: ' + scan.copyCandidates.length + ', 可安全移除: ' + scan.copyCandidates.filter((item) => item.sameHash === true && !item.tracked).length)
  log('重复内容组: ' + scan.duplicates.length + ' (未跟踪文件 ' + duplicateFiles + ')')
  log('跳过: ' + scan.skipped.length)
  for (const item of scan.skipped.slice(0, 10)) log('  - ' + item.path + ' [' + item.reason + ']')
  if (scan.skipped.length > 10) log('  ... 另有 ' + (scan.skipped.length - 10) + ' 项')
}

async function buildPlan(root: string, options: Options) {
  const scan = await scanFolder(root, options)
  const actions: Action[] = []
  const review: ReviewItem[] = []
  const claimed = new Set<string>()
  const claimedTargets = new Set<string>()
  const trashDir = STATE_DIR + '/trash/' + stamp()

  const claim = (from: string, to?: string) => {
    claimed.add(from)
    if (to) claimedTargets.add(to)
  }
  const reviewItem = (pathValue: string, reason: string, suggestion?: string) => {
    review.push({path: pathValue, reason, ...(suggestion ? {suggestion} : {})})
  }
  const targetExists = (rel: string) => fs.existsSync(absPath(root, rel))

  for (const item of scan.junk) {
    if (item.tracked) {
      reviewItem(item.path, 'tracked junk file', '确认后手动处理；脚本不会移动 tracked 文件')
      continue
    }
    const to = trashDir + '/' + item.path
    actions.push({kind: 'trash', from: item.path, to, reason: 'system or editor junk'})
    claim(item.path, to)
  }

  for (const item of scan.copyCandidates) {
    if (claimed.has(item.path)) continue
    if (item.tracked) {
      reviewItem(item.path, 'tracked copy candidate', '确认无引用后再处理')
      continue
    }
    if (targetExists(item.base)) {
      if (item.sameHash === true) {
        const to = trashDir + '/' + item.path
        actions.push({kind: 'trash', from: item.path, to, reason: 'duplicate copy of ' + item.base})
        claim(item.path, to)
      } else {
        reviewItem(item.path, 'copy suffix but content differs from ' + item.base, '确认保留哪一份')
      }
      continue
    }
    const name = path.posix.basename(item.path)
    const ext = path.posix.extname(item.path).toLowerCase()
    const proposed = proposeName(name)
    if (proposed && RENAME_EXTS.has(ext)) {
      const to = path.posix.join(path.posix.dirname(item.path), proposed.proposed)
      if (targetExists(to) || claimedTargets.has(to)) {
        reviewItem(item.path, 'rename target exists: ' + to)
      } else {
        actions.push({kind: 'rename', from: item.path, to, reason: 'remove copy suffix'})
        claim(item.path, to)
      }
    } else {
      reviewItem(item.path, 'copy suffix on a non-document file', '确认是否改名或删除')
    }
  }

  for (const item of scan.nameIssues) {
    if (claimed.has(item.path)) continue
    if (item.tracked && !options.includeTracked) continue
    const ext = path.posix.extname(item.path).toLowerCase()
    if (!RENAME_EXTS.has(ext)) continue
    const to = path.posix.join(path.posix.dirname(item.path), item.proposed)
    if (targetExists(to) || claimedTargets.has(to)) {
      reviewItem(item.path, 'rename target exists: ' + to)
      continue
    }
    actions.push({kind: 'rename', from: item.path, to, reason: 'naming: ' + item.reasons.join(', ')})
    claim(item.path, to)
  }

  if (options.dedupe) {
    for (const group of scan.duplicates) {
      const candidates = [group.keep, ...group.remove].filter((file) => !claimed.has(file))
      if (candidates.length < 2) continue
      const sorted = candidates.sort((a, b) => a.length - b.length || a.localeCompare(b))
      const keep = sorted[0]
      for (const file of sorted.slice(1)) {
        const to = trashDir + '/' + file
        actions.push({kind: 'trash', from: file, to, reason: 'duplicate of ' + keep})
        claim(file, to)
      }
    }
  } else {
    for (const group of scan.duplicates) {
      const remaining = [group.keep, ...group.remove].filter((file) => !claimed.has(file))
      if (remaining.length < 2) continue
      reviewItem(remaining[0], 'duplicate group (' + remaining.length + ' files, ' + humanSize(group.size) + ')', '保留一份，其余可 --dedupe 清理')
    }
  }

  if (options.staleDays > 0) {
    const cutoff = Date.now() - options.staleDays * 24 * 60 * 60 * 1000
    for (const file of scan.files) {
      if (file.tracked || claimed.has(file.path)) continue
      if (!RENAME_EXTS.has(file.ext)) continue
      if (file.mtimeMs >= cutoff) continue
      const year = new Date(file.mtimeMs).getFullYear().toString()
      const to = options.archiveDir + '/' + year + '/' + path.posix.basename(file.path)
      if (targetExists(to) || claimedTargets.has(to)) {
        reviewItem(file.path, 'archive target exists: ' + to)
        continue
      }
      actions.push({kind: 'move', from: file.path, to, reason: 'stale untracked file (' + options.staleDays + '+ days)'})
      claim(file.path, to)
    }
  }

  for (const dir of scan.emptyDirs) {
    if (claimed.has(dir)) continue
    actions.push({kind: 'rmdir', from: dir, reason: 'empty directory'})
    claim(dir)
  }

  const plan: Plan = {
    version: VERSION,
    root,
    createdAt: new Date().toISOString(),
    options: {...options, ignore: options.ignore},
    actions,
    review,
    skipped: scan.skipped,
  }
  return {plan, scan}
}

function printPlanSummary(plan: Plan, planPath: string) {
  const counts: Record<Kind, number> = {trash: 0, rename: 0, move: 0, rmdir: 0}
  for (const action of plan.actions) counts[action.kind]++
  log('计划: ' + planPath)
  log('待执行 ' + plan.actions.length + ': trash ' + counts.trash + ', rename ' + counts.rename + ', move ' + counts.move + ', rmdir ' + counts.rmdir)
  log('需人工复核 ' + plan.review.length)
  log('跳过 ' + plan.skipped.length)
  for (const action of plan.actions.slice(0, 20)) {
    log('  - ' + action.kind + ' ' + action.from + (action.to ? ' -> ' + action.to : '') + ' [' + action.reason + ']')
  }
  if (plan.actions.length > 20) log('  ... 另有 ' + (plan.actions.length - 20) + ' 个动作')
  for (const item of plan.review.slice(0, 10)) {
    log('  ? ' + item.path + ' [' + item.reason + ']' + (item.suggestion ? ' — ' + item.suggestion : ''))
  }
  if (plan.review.length > 10) log('  ... 另有 ' + (plan.review.length - 10) + ' 项复核')
}

function ensureParent(absolute: string) {
  fs.mkdirSync(path.dirname(absolute), {recursive: true})
}

function checkSource(root: string, action: Action) {
  const absolute = absPath(root, action.from)
  let stat
  try {
    stat = fs.lstatSync(absolute)
  } catch {
    throw new Error('source missing: ' + action.from)
  }
  if (stat.isSymbolicLink()) throw new Error('refusing symbolic link: ' + action.from)
  if (!stat.isFile() && action.kind !== 'rmdir') throw new Error('not a regular file: ' + action.from)
  if (action.size !== undefined && stat.isFile() && stat.size !== action.size) {
    throw new Error('size changed since scan: ' + action.from)
  }
}

function checkTarget(root: string, action: Action) {
  if (!action.to) throw new Error('missing target: ' + action.from)
  const absolute = absPath(root, action.to)
  if (fs.existsSync(absolute)) {
    // Case-only renames resolve to the same inode on case-insensitive volumes.
    const source = absPath(root, action.from)
    if (!sameFile(source, absolute)) throw new Error('target exists: ' + action.to)
  }
  return absolute
}

function applyOne(root: string, action: Action) {
  const from = absPath(root, action.from)
  if (action.kind === 'rmdir') {
    if (!fs.existsSync(from)) throw new Error('directory missing: ' + action.from)
    if (!fs.lstatSync(from).isDirectory()) throw new Error('not a directory: ' + action.from)
    const entries = fs.readdirSync(from)
    if (entries.length) throw new Error('directory not empty: ' + action.from)
    fs.rmdirSync(from)
    return
  }
  checkSource(root, action)
  const to = checkTarget(root, action)
  ensureParent(to)
  fs.renameSync(from, to)
}

async function applyPlan(planPath: string, opts: Record<string, string | boolean>) {
  const absolutePlan = path.resolve(planPath)
  if (!fs.existsSync(absolutePlan)) fail('plan not found: ' + absolutePlan)
  let plan: Plan
  try {
    plan = JSON.parse(fs.readFileSync(absolutePlan, 'utf8')) as Plan
  } catch (error) {
    fail('invalid plan JSON: ' + String(error))
  }
  if (plan.version !== VERSION || !Array.isArray(plan.actions)) fail('unsupported plan format')
  if (!fs.existsSync(plan.root)) fail('plan root missing: ' + plan.root)

  if (!flag(opts.yes)) {
    log('dry-run: 计划包含 ' + plan.actions.length + ' 个动作，未做任何修改。')
    log('确认后重新运行并加 --yes：')
    log('  node ' + scriptPath + ' apply ' + absolutePlan + ' --yes')
    return
  }

  const results: Result[] = []
  for (const action of plan.actions) {
    try {
      applyOne(plan.root, action)
      results.push({action, status: 'ok'})
    } catch (error) {
      results.push({action, status: 'failed', error: String(error)})
    }
  }

  const appliedAt = stamp()
  const manifestPath = path.join(plan.root, STATE_DIR, 'manifests', appliedAt + '.json')
  const manifest: Manifest = {version: VERSION, root: plan.root, planPath: absolutePlan, appliedAt, results}
  fs.mkdirSync(path.dirname(manifestPath), {recursive: true})
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')

  const ok = results.filter((result) => result.status === 'ok').length
  const failed = results.length - ok
  log('执行完成: 成功 ' + ok + ', 失败 ' + failed)
  for (const result of results.filter((item) => item.status === 'failed')) {
    log('  ! ' + result.action.kind + ' ' + result.action.from + ' — ' + result.error)
  }
  log('manifest: ' + manifestPath)
  log('回滚: node ' + scriptPath + ' undo ' + manifestPath + ' --yes')
}

function undoManifest(manifestPath: string, opts: Record<string, string | boolean>) {
  const absoluteManifest = path.resolve(manifestPath)
  if (!fs.existsSync(absoluteManifest)) fail('manifest not found: ' + absoluteManifest)
  let manifest: Manifest
  try {
    manifest = JSON.parse(fs.readFileSync(absoluteManifest, 'utf8')) as Manifest
  } catch (error) {
    fail('invalid manifest JSON: ' + String(error))
  }
  if (manifest.version !== VERSION || !Array.isArray(manifest.results)) fail('unsupported manifest format')
  if (!fs.existsSync(manifest.root)) fail('manifest root missing: ' + manifest.root)

  if (!flag(opts.yes)) {
    const pending = manifest.results.filter((result) => result.status === 'ok').length
    log('dry-run: 将回滚 ' + pending + ' 个成功动作，未做任何修改。')
    log('确认后重新运行并加 --yes：')
    log('  node ' + scriptPath + ' undo ' + absoluteManifest + ' --yes')
    return
  }

  const restored: string[] = []
  const failed: {path: string, error: string}[] = []
  for (const result of [...manifest.results].reverse()) {
    if (result.status !== 'ok') continue
    const action = result.action
    try {
      if (action.kind === 'rmdir') {
        const target = absPath(manifest.root, action.from)
        if (fs.existsSync(target)) throw new Error('already exists: ' + action.from)
        fs.mkdirSync(target, {recursive: true})
        restored.push('mkdir ' + action.from)
        continue
      }
      if (!action.to) throw new Error('missing target path')
      const to = absPath(manifest.root, action.to)
      const from = absPath(manifest.root, action.from)
      if (!fs.existsSync(to)) throw new Error('moved file missing: ' + action.to)
      if (fs.existsSync(from) && !sameFile(to, from)) throw new Error('original path occupied: ' + action.from)
      ensureParent(from)
      fs.renameSync(to, from)
      restored.push(action.kind + ' ' + action.to + ' -> ' + action.from)
    } catch (error) {
      failed.push({path: action.from, error: String(error)})
    }
  }
  log('回滚完成: 成功 ' + restored.length + ', 失败 ' + failed.length)
  for (const item of failed) log('  ! ' + item.path + ' — ' + item.error)
}

function verifyManifest(manifestPath: string) {
  const absoluteManifest = path.resolve(manifestPath)
  if (!fs.existsSync(absoluteManifest)) fail('manifest not found: ' + absoluteManifest)
  const manifest = JSON.parse(fs.readFileSync(absoluteManifest, 'utf8')) as Manifest
  if (manifest.version !== VERSION || !Array.isArray(manifest.results)) fail('unsupported manifest format')
  let ok = 0
  const problems: string[] = []
  for (const result of manifest.results) {
    if (result.status !== 'ok') continue
    const action = result.action
    if (action.kind === 'rmdir') {
      if (fs.existsSync(absPath(manifest.root, action.from))) problems.push('still exists: ' + action.from)
      else ok++
      continue
    }
    if (!action.to) {
      problems.push('missing target path: ' + action.from)
      continue
    }
    const fromExists = fs.existsSync(absPath(manifest.root, action.from))
    const toExists = fs.existsSync(absPath(manifest.root, action.to))
    const same = fromExists && toExists && sameFile(absPath(manifest.root, action.from), absPath(manifest.root, action.to))
    if ((!fromExists || same) && toExists) ok++
    else problems.push('unexpected state: ' + action.from + ' (from: ' + fromExists + ', to: ' + toExists + ')')
  }
  log('校验: 正常 ' + ok + ', 异常 ' + problems.length)
  for (const problem of problems) log('  ! ' + problem)
}

function usage() {
  log(`clean-up-folder — scan, plan and apply a folder cleanup

Usage:
  node cleanup.ts scan [dir] [--json] [--out file] [--include-tracked] [--max-hash-size MB]
  node cleanup.ts plan [dir] [--out file] [--print] [--include-tracked] [--dedupe]
                       [--stale-days N] [--archive-dir dir] [--max-hash-size MB]
  node cleanup.ts apply <plan.json> [--yes]
  node cleanup.ts undo <manifest.json> [--yes]
  node cleanup.ts verify <manifest.json>

Safety:
  scan and plan never modify anything. apply/undo only modify with --yes.
  Junk and duplicates are moved to .cleanup/trash/<timestamp>/, never deleted.
  Tracked files are reported, not renamed or moved, unless --include-tracked is set.
  Code and configuration files are never renamed automatically.
  Edit .cleanupignore in the target root to exclude paths (one glob per line).`)
}

async function main() {
  const [command, ...rest] = process.argv.slice(2)
  const {opts, positional} = parseArgs(rest)
  switch (command) {
    case 'scan': {
      const root = resolveRoot(positional[0] ?? '.')
      const options = optionsFrom(opts, root)
      const scan = await scanFolder(root, options)
      if (opts.out !== undefined) {
        if (typeof opts.out !== 'string') fail('--out requires a path')
        const out = path.resolve(opts.out)
        fs.mkdirSync(path.dirname(out), {recursive: true})
        fs.writeFileSync(out, JSON.stringify(scan, null, 2) + '\n')
        log('scan JSON: ' + out)
      }
      if (flag(opts.json)) log(JSON.stringify(scan, null, 2))
      else printScanSummary(scan)
      return
    }
    case 'plan': {
      const root = resolveRoot(positional[0] ?? '.')
      const options = optionsFrom(opts, root)
      const {plan} = await buildPlan(root, options)
      if (opts.out !== undefined && typeof opts.out !== 'string') fail('--out requires a path')
      const out = path.resolve(String(opts.out ?? path.join(root, STATE_DIR, 'plans', stamp() + '.json')))
      fs.mkdirSync(path.dirname(out), {recursive: true})
      fs.writeFileSync(out, JSON.stringify(plan, null, 2) + '\n')
      printPlanSummary(plan, out)
      if (flag(opts.print)) log(JSON.stringify(plan, null, 2))
      return
    }
    case 'apply': {
      if (!positional[0]) fail('usage: apply <plan.json> [--yes]')
      await applyPlan(positional[0], opts)
      return
    }
    case 'undo': {
      if (!positional[0]) fail('usage: undo <manifest.json> [--yes]')
      undoManifest(positional[0], opts)
      return
    }
    case 'verify': {
      if (!positional[0]) fail('usage: verify <manifest.json>')
      verifyManifest(positional[0])
      return
    }
    case 'help':
    case undefined:
      usage()
      return
    default:
      fail('unknown command: ' + command + ' (try help)')
  }
}

main().catch((error) => {
  process.stderr.write('error: ' + (error?.stack ?? String(error)) + '\n')
  process.exit(1)
})

#!/usr/bin/env node
// Audit research/<NN>/ against the project layout spec.
// Read-only. Run from the repository root, or pass --root.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const defaultRoot = path.resolve(scriptDir, '../../../..')

const ALLOWED_FILES = new Set([
  'README.md', 'REPORT.md', 'PLAN.md', 'protocol.md', 'protocol.sha256',
  'topic-review.md', 'CHAIN.md', 'milestones.md',
  'review-decision.json', 'novelty.json', 'registration.json',
  'freeze.json', 'freeze.sha256', 'findings.json', 'diagnosis.json',
  'attribution.json', 'discrimination.json', 'choice.json',
])

const ALLOWED_DIRS = new Set([
  'public', 'private', 'runs', 'reports', 'grades', 'mini', 'first',
  'audit', 'shared', 'selected', 'data', 'tools', 'artifacts', 'logs',
  'archive', 'recovery', 'assemblies', 'removal', 'diagnostic', 'feedback',
])

const REQUIRED_FILES = [
  'README.md', 'REPORT.md', 'topic-review.md', 'review-decision.json',
  'novelty.json', 'registration.json', 'findings.json',
]
const REQUIRED_DIRS = ['public', 'runs', 'reports']
const EVIDENCE_DIRS = ['private', 'selected']
const ENTRY_DOCS = new Set(['README.md', 'REPORT.md', 'PLAN.md', 'CHAIN.md'])
const LEGACY_MAX = 28

type Violation = {path: string, kind: string, reason: string, suggestion?: string}
type CaseReport = {
  id: number
  dir: string
  legacy: boolean
  frozen: boolean
  status: 'ok' | 'fail' | 'legacy'
  rootFiles: string[]
  rootDirs: string[]
  violations: Violation[]
}

function parseArgs(argv: string[]) {
  const opts: Record<string, string | boolean> = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    const next = argv[i + 1]
    if (next !== undefined && !next.startsWith('--')) {
      opts[key] = next
      i++
    } else {
      opts[key] = true
    }
  }
  return opts
}

function flag(value: string | boolean | undefined) {
  return value === true || value === 'true'
}

function suggestionFor(name: string) {
  if (/\.(ts|mts|mjs|js|cjs)$/i.test(name)) return 'tools/' + name
  if (/\.log$/i.test(name)) return 'logs/' + name
  if (/\.(html|png|pdf|svg|jpg|jpeg|gif|webp)$/i.test(name)) return 'artifacts/' + name
  if (/\.(json|jsonl|csv)$/i.test(name)) return 'data/' + name
  return 'archive/' + name
}

function auditCase(dir: string, id: number): CaseReport {
  const legacy = id <= LEGACY_MAX
  const entries = fs.readdirSync(dir, {withFileTypes: true})
  const rootFiles = entries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort()
  const rootDirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()
  const violations: Violation[] = []
  const add = (pathValue: string, kind: string, reason: string, suggestion?: string) => {
    violations.push({path: pathValue, kind, reason, ...(suggestion ? {suggestion} : {})})
  }

  for (const name of rootFiles) {
    if (!ALLOWED_FILES.has(name)) {
      add(name, 'misplaced', 'not in the root allowlist', suggestionFor(name))
    }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(name) && !ENTRY_DOCS.has(name)) {
      add(name, 'naming', 'root files must use lowercase kebab-case')
    }
  }

  for (const name of rootDirs) {
    if (!ALLOWED_DIRS.has(name)) {
      add(name, 'unexpected-dir', 'not a recognized case subdirectory')
    }
    if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) {
      add(name, 'naming', 'directories must use lowercase kebab-case')
    }
  }

  const frozen = rootFiles.includes('freeze.json') || rootFiles.includes('freeze.sha256')
  if (!legacy) {
    for (const name of REQUIRED_FILES) {
      if (!rootFiles.includes(name)) add(name, 'missing', 'required contract file is missing')
    }
    for (const name of REQUIRED_DIRS) {
      if (!rootDirs.includes(name)) add(name, 'missing', 'required directory is missing')
    }
    if (!frozen) add('freeze.json', 'missing', 'missing freeze.json or freeze.sha256')
    if (!EVIDENCE_DIRS.some((name) => rootDirs.includes(name))) {
      add('private/', 'missing', 'need an isolated answer area: private/ or selected/')
    }
  }

  const status: CaseReport['status'] = legacy ? 'legacy' : violations.length ? 'fail' : 'ok'
  return {id, dir, legacy, frozen, status, rootFiles, rootDirs, violations}
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const root = path.resolve(String(opts.root ?? defaultRoot))
  const research = path.join(root, 'research')
  if (!fs.existsSync(research)) {
    process.stderr.write('error: research/ not found under ' + root + '\n')
    process.exit(1)
  }

  const only = opts.case !== undefined ? Number(opts.case) : null
  if (only !== null && !Number.isInteger(only)) {
    process.stderr.write('error: --case requires an integer\n')
    process.exit(1)
  }

  const ids = fs
    .readdirSync(research, {withFileTypes: true})
    .filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
    .map((entry) => Number(entry.name))
    .filter((id) => only === null || id === only)
    .sort((a, b) => a - b)

  const reports = ids.map((id) => auditCase(path.join(research, String(id)), id))
  const summary = {
    ok: reports.filter((report) => report.status === 'ok').length,
    fail: reports.filter((report) => report.status === 'fail').length,
    legacy: reports.filter((report) => report.status === 'legacy').length,
  }

  if (flag(opts.json)) {
    process.stdout.write(JSON.stringify({generatedAt: new Date().toISOString(), root, cases: reports, summary}, null, 2) + '\n')
  } else {
    process.stdout.write('research 规范审计 · ' + new Date().toISOString() + '\n')
    for (const report of reports) {
      const label = report.status === 'ok' ? 'ok  ' : report.status === 'fail' ? 'fail' : 'old '
      const head = `[${label}] ${report.id} · ${report.frozen ? 'frozen' : 'unfrozen'} · 根级 ${report.rootFiles.length} 文件 / ${report.rootDirs.length} 目录`
      process.stdout.write(head + '\n')
      const limit = report.legacy ? 3 : 50
      for (const item of report.violations.slice(0, limit)) {
        process.stdout.write('  - ' + item.path + ' [' + item.kind + '] ' + item.reason + (item.suggestion ? ' -> ' + item.suggestion : '') + '\n')
      }
      if (report.violations.length > limit) {
        process.stdout.write('  ... 另有 ' + (report.violations.length - limit) + ' 项\n')
      }
    }
    process.stdout.write(`合计: ok ${summary.ok}, fail ${summary.fail}, legacy ${summary.legacy}\n`)
  }

  if (flag(opts.strict) && summary.fail > 0) process.exit(1)
}

main()

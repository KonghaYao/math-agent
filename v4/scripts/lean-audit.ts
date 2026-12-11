// In-container Lean audit for V4 submissions.
//
// The controller compiles an untouched Problem/Work pair with Lean 4.24.0 and
// checks the original target: by default `solution : Target` must exist, its
// axioms must be a subset of propext/Classical.choice/Quot.sound, and
// `sorryAx` (or any extra axiom) is a failure. A caller can pass a case-specific
// `target` through AuditOptions. Compilation alone is not a solution: a
// Work.lean that compiles without a `solution` is rejected.
//
// `lean Work.lean` alone does not emit Work.olean, so the module cannot be
// imported by Audit.lean. The audit therefore runs the requested
// `lean Work.lean` compile check and then `lean -o Work.olean Work.lean` to
// materialize the import. Problem.lean gets the same treatment first.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

export const AXIOM_WHITELIST = ['propext', 'Classical.choice', 'Quot.sound']
export const DEFAULT_TARGET = 'Target'
export const DEFAULT_ROOT = 'solution'
const DEFAULT_TIMEOUT_MS = 600000
const MAX_DIAGNOSTICS = 8000

export interface LeanAudit {
  role: string
  work: string | null
  compiled: boolean
  hasSolution: boolean
  solutionTypeOk: boolean
  axioms: string[]
  axiomsOk: boolean
  pass: boolean
  exitCode: number | null
  timeout: boolean
  diagnostics: string
  root: string
  type: string
  kernel: boolean
}

export interface AuditOptions {
  timeoutMs?: number
  // Top-level Lean declaration the submission must establish. `type` is the
  // current spelling; `target` is kept for existing callers.
  target?: string
  type?: string
  // Declaration whose type and axioms are checked; defaults to `solution`.
  root?: string
  // false: compilation only (partial drafts). true: root, type and axioms.
  strict?: boolean
  // true: independent kernel audit through v4/src/verify/Audit.lean.
  kernel?: boolean
  // Root for the per-audit temporary directory. Smoke points this at its own
  // output directory so no audit artifact is written under /workspace/case.
  tmpRoot?: string
}

export function auditTarget(opts: AuditOptions = {}): string {
  return opts.type?.trim() || opts.target?.trim() || DEFAULT_TARGET
}

export function auditRoot(opts: AuditOptions = {}): string {
  return opts.root?.trim() || DEFAULT_ROOT
}

interface LeanRun {
  status: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  error?: string
}

function timeoutMs(opts: AuditOptions): number {
  const env = Number(process.env.LEAN_AUDIT_TIMEOUT_MS)
  if (Number.isFinite(env) && env > 0) return env
  if (opts.timeoutMs && opts.timeoutMs > 0) return opts.timeoutMs
  return DEFAULT_TIMEOUT_MS
}

function clip(text: string, limit = MAX_DIAGNOSTICS): string {
  if (text.length <= limit) return text
  return text.slice(0, limit) + `\n[... truncated ${text.length - limit} chars]`
}

function runLean(cwd: string, args: string[], limit: number): LeanRun {
  const leanPath = [cwd, process.env.LEAN_PATH].filter((value): value is string => Boolean(value)).join(path.delimiter)
  const result = spawnSync('lean', args, {
    cwd,
    env: {...process.env, LEAN_PATH: leanPath},
    encoding: 'utf8',
    timeout: limit,
    killSignal: 'SIGKILL',
    maxBuffer: 64 * 1024 * 1024,
  })
  const error = result.error as NodeJS.ErrnoException | undefined
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    timedOut: error?.code === 'ETIMEDOUT',
    error: error ? `${error.code ?? 'ERROR'}: ${error.message}` : undefined,
  }
}

function describe(label: string, run: LeanRun, limit: number): string {
  const parts = [`## ${label}: exit=${run.status}${run.timedOut ? ' timeout' : ''}`]
  if (run.error) parts.push(`spawn: ${run.error}`)
  const output = [run.stdout, run.stderr].filter(Boolean).join('\n').trim()
  if (output) parts.push(output)
  return clip(parts.join('\n'), limit)
}

// Lean 4.24 prints either `'solution' does not depend on any axioms` or
// `'solution' depends on axioms: [a, b]`.
function parseAxioms(output: string, root = DEFAULT_ROOT): {found: boolean, axioms: string[]} {
  const name = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (new RegExp(`'${name}' does not depend on any axioms`).test(output)) return {found: true, axioms: []}
  const match = output.match(new RegExp(`'${name}' depends on axioms:\\s*\\[([^\\]]*)\\]`))
  if (!match) return {found: false, axioms: []}
  return {
    found: true,
    axioms: match[1].split(',').map((name) => name.trim()).filter(Boolean),
  }
}

function failure(
  role: string,
  work: string | null,
  diagnostics: string,
  exitCode: number | null = null,
  timeout = false,
  opts: AuditOptions = {},
): LeanAudit {
  return {
    role,
    work,
    compiled: false,
    hasSolution: false,
    solutionTypeOk: false,
    axioms: [],
    axiomsOk: false,
    pass: false,
    exitCode,
    timeout,
    diagnostics: clip(diagnostics),
    root: auditRoot(opts),
    type: auditTarget(opts),
    kernel: Boolean(opts.kernel),
  }
}

// Final gate: compile the untouched Problem and Work bytes as modules named
// Problem/Submission, then run the independent kernel audit. Audit.lean checks
// that `solution` is a theorem whose type is the frozen Target definition,
// rejects extra axioms and records the reachable declaration graph. When
// Problem.lean has no root `Target`, a local alias is appended to the Problem
// copy so the same Audit.lean serves every case.
function auditKernel(
  role: string,
  workPath: string,
  problemDir: string,
  opts: AuditOptions = {},
): LeanAudit {
  const work = path.resolve(workPath)
  const problem = path.join(problemDir, 'Problem.lean')
  const timeout = timeoutMs(opts)
  if (!fs.existsSync(work)) return failure(role, work, `missing Work.lean: ${work}`, null, false, opts)
  if (!fs.existsSync(problem)) return failure(role, work, `missing Problem.lean: ${problem}`, null, false, opts)
  const target = auditTarget(opts)
  const root = auditRoot(opts)
  if (root !== DEFAULT_ROOT) return failure(role, work, `kernel audit expects root ${DEFAULT_ROOT}, got ${root}`, null, false, opts)
  const auditSource = path.join(import.meta.dirname, '../src/verify/Audit.lean')
  if (!fs.existsSync(auditSource)) return failure(role, work, `missing kernel audit: ${auditSource}`, null, false, opts)

  const tmpRoot = opts.tmpRoot ? path.resolve(opts.tmpRoot) : os.tmpdir()
  fs.mkdirSync(tmpRoot, {recursive: true})
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'lean-kernel-'))
  let problemText = fs.readFileSync(problem, 'utf8')
  if (!/^\s*(?:theorem|def|abbrev|lemma)\s+Target\b/m.test(problemText)) {
    if (target === 'Target') return failure(role, work, 'kernel audit needs an explicit type when Problem has no root Target', null, false, opts)
    problemText += `\n-- audit alias for the frozen case target\nabbrev Target := ${target}\n`
  }
  fs.writeFileSync(path.join(dir, 'Problem.lean'), problemText)
  const toolchain = path.join(problemDir, 'lean-toolchain')
  if (fs.existsSync(toolchain)) fs.copyFileSync(toolchain, path.join(dir, 'lean-toolchain'))
  fs.copyFileSync(work, path.join(dir, 'Submission.lean'))
  fs.copyFileSync(auditSource, path.join(dir, 'Audit.lean'))

  const diagnostics: string[] = []
  const problemRun = runLean(dir, ['-o', 'Problem.olean', 'Problem.lean'], timeout)
  diagnostics.push(describe('Problem.lean', problemRun, MAX_DIAGNOSTICS))
  if (problemRun.status !== 0) {
    return failure(role, work, diagnostics.join('\n\n'), problemRun.status, problemRun.timedOut, opts)
  }
  const submissionRun = runLean(dir, ['-o', 'Submission.olean', 'Submission.lean'], timeout)
  diagnostics.push(describe('Submission.lean', submissionRun, MAX_DIAGNOSTICS))
  if (submissionRun.status !== 0) {
    return failure(role, work, diagnostics.join('\n\n'), submissionRun.status, submissionRun.timedOut, opts)
  }
  let auditRun = runLean(dir, ['-DmaxHeartbeats=10000000', 'Audit.lean'], timeout)
  if (auditRun.status !== 0 && /unknown (?:option|configuration option)|unrecognized option|invalid option/i.test(auditRun.stdout + auditRun.stderr)) {
    diagnostics.push('[fallback] kernel audit repeated without -DmaxHeartbeats')
    auditRun = runLean(dir, ['Audit.lean'], timeout)
  }
  diagnostics.push(describe('Audit.lean', auditRun, MAX_DIAGNOSTICS))
  let receipt: {target?: string, root?: string, axioms?: string[], graph?: unknown[]} | null = null
  const receiptPath = path.join(dir, 'audit.json')
  if (fs.existsSync(receiptPath)) {
    try { receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) } catch { receipt = null }
  }
  const axioms = Array.isArray(receipt?.axioms) ? receipt.axioms : []
  const axiomsOk = Boolean(receipt) && axioms.every((name) => AXIOM_WHITELIST.includes(name)) && !axioms.includes('sorryAx')
  // This kernel path is the legacy positive-target one only. Decision cases
  // use AuditDecision through v4/src/verify/common.ts and never reach here.
  const shapesOk = receipt?.target === 'Problem/Target' && receipt?.root === 'Submission/solution'
  const pass = submissionRun.status === 0 && auditRun.status === 0 && shapesOk && axiomsOk
  if (!pass && receipt) diagnostics.push(JSON.stringify({target: receipt.target, root: receipt.root, axioms}))
  return {
    role,
    work,
    compiled: submissionRun.status === 0,
    hasSolution: Boolean(receipt),
    solutionTypeOk: shapesOk,
    axioms,
    axiomsOk,
    pass,
    exitCode: auditRun.status,
    timeout: problemRun.timedOut || submissionRun.timedOut || auditRun.timedOut,
    diagnostics: clip(diagnostics.join('\n\n')),
    root,
    type: target,
    kernel: true,
  }
}

export function auditWork(
  role: string,
  workPath: string,
  problemDir: string,
  opts: AuditOptions = {},
): LeanAudit {
  const work = path.resolve(workPath)
  const problem = path.join(problemDir, 'Problem.lean')
  const timeout = timeoutMs(opts)
  if (!fs.existsSync(work)) return failure(role, work, `missing Work.lean: ${work}`, null, false, opts)
  if (!fs.existsSync(problem)) return failure(role, work, `missing Problem.lean: ${problem}`, null, false, opts)

  const tmpRoot = opts.tmpRoot ? path.resolve(opts.tmpRoot) : os.tmpdir()
  const target = auditTarget(opts)
  const root = auditRoot(opts)
  const strict = opts.strict !== false
  if (opts.kernel) return auditKernel(role, work, problemDir, opts)
  fs.mkdirSync(tmpRoot, {recursive: true})
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'lean-audit-'))
  fs.copyFileSync(problem, path.join(dir, 'Problem.lean'))
  const toolchain = path.join(problemDir, 'lean-toolchain')
  if (fs.existsSync(toolchain)) fs.copyFileSync(toolchain, path.join(dir, 'lean-toolchain'))
  fs.copyFileSync(work, path.join(dir, 'Work.lean'))

  const diagnostics: string[] = []
  const problemRun = runLean(dir, ['-o', 'Problem.olean', 'Problem.lean'], timeout)
  diagnostics.push(describe('Problem.lean', problemRun, MAX_DIAGNOSTICS))
  if (problemRun.status !== 0) {
    return failure(role, work, diagnostics.join('\n\n'), problemRun.status, problemRun.timedOut, opts)
  }

  // The requested compile check, exactly `lean Work.lean`.
  const workRun = runLean(dir, ['Work.lean'], timeout)
  diagnostics.push(describe('Work.lean', workRun, MAX_DIAGNOSTICS))
  if (workRun.status !== 0) {
    return failure(role, work, diagnostics.join('\n\n'), workRun.status, workRun.timedOut, opts)
  }

  // Audit.lean imports both modules, so Work needs an olean too.
  const oleanRun = runLean(dir, ['-o', 'Work.olean', 'Work.lean'], timeout)
  if (oleanRun.status !== 0) {
    diagnostics.push(describe('Work.olean', oleanRun, MAX_DIAGNOSTICS))
    return {
      ...failure(role, work, diagnostics.join('\n\n'), oleanRun.status, oleanRun.timedOut, opts),
      compiled: true,
    }
  }

  const auditFile = path.join(dir, 'Audit.lean')
  const checks = [
    'import Problem',
    'import Work',
    `#check (${root} : ${target})`,
    `#print axioms ${root}`,
  ].join('\n')
  fs.writeFileSync(auditFile, checks + '\n')

  let auditRun = runLean(dir, ['-DmaxHeartbeats=10000000', 'Audit.lean'], timeout)
  // Lean builds without the -D parser fall back to the command-level option.
  // The option is only reported as unknown; any other failure is real.
  if (auditRun.status !== 0 && /unknown (?:option|configuration option)|unrecognized option|invalid option/i.test(auditRun.stdout + auditRun.stderr)) {
    fs.writeFileSync(auditFile, [
      'import Problem',
      'import Work',
      'set_option maxHeartbeats 10000000 in',
      `#check (${root} : ${target})`,
      `#print axioms ${root}`,
      '',
    ].join('\n'))
    auditRun = runLean(dir, ['Audit.lean'], timeout)
    diagnostics.push('[fallback] -DmaxHeartbeats unsupported; used set_option maxHeartbeats 10000000 in')
  }
  diagnostics.push(describe('Audit.lean', auditRun, MAX_DIAGNOSTICS))

  const auditText = [auditRun.stdout, auditRun.stderr].filter(Boolean).join('\n')
  // Lean 4.24 prints: Unknown identifier `solution` (backticks, capital U).
  const escaped = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const missing = new RegExp('unknown (?:identifier|constant) [`\']' + escaped + '[`\']', 'i').test(auditText)
  const typeMismatch = /type mismatch/i.test(auditText)
  const parsed = parseAxioms(auditText, root)
  const hasSolution = !missing && (auditRun.status === 0 || typeMismatch || parsed.found)
  const solutionTypeOk = auditRun.status === 0 && !typeMismatch
  const axiomsOk = parsed.found && parsed.axioms.every((name) => AXIOM_WHITELIST.includes(name))
    && !parsed.axioms.includes('sorryAx')
  const pass = strict
    ? workRun.status === 0 && hasSolution && solutionTypeOk && axiomsOk
    : workRun.status === 0

  return {
    role,
    work,
    compiled: workRun.status === 0,
    hasSolution,
    solutionTypeOk,
    axioms: parsed.axioms,
    axiomsOk,
    pass,
    exitCode: auditRun.status,
    timeout: problemRun.timedOut || workRun.timedOut || oleanRun.timedOut || auditRun.timedOut,
    diagnostics: clip(diagnostics.join('\n\n')),
    root,
    type: target,
    kernel: false,
  }
}

export function auditRun(
  runDir: string,
  problemDir: string,
  roles: string[],
  opts: AuditOptions = {},
): Record<string, LeanAudit> {
  const result: Record<string, LeanAudit> = {}
  for (const role of roles) {
    const work = path.join(runDir, 'native', role, 'out', '000001', 'Work.lean')
    result[role] = fs.existsSync(work)
      ? auditWork(role, work, problemDir, opts)
      : failure(role, null, `missing Work.lean: ${work}`, null, false, opts)
  }
  return result
}

function selftest(x1Work: string, problemDir: string) {
  const target = process.env.LEAN_AUDIT_TARGET?.trim() || DEFAULT_TARGET
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lean-selftest-'))
  const badDir = path.join(root, 'bad')
  fs.mkdirSync(badDir, {recursive: true})
  const badWork = path.join(badDir, 'Work.lean')
  fs.writeFileSync(badWork, [
    'import Problem',
    '',
    `axiom smoke_bad : ${target}`,
    '',
    `theorem solution : ${target} := smoke_bad`,
    '',
  ].join('\n'))

  const options = {tmpRoot: path.join(root, 'tmp'), target}
  const bad = auditWork('selftest-bad', badWork, problemDir, options)
  const x1 = auditWork('selftest-x1', x1Work, problemDir, options)
  const checks = {
    badRejected: bad.pass === false,
    badAxiomVisible: bad.axioms.includes('smoke_bad'),
    x1Compiled: x1.compiled === true,
    x1NotSolved: x1.pass === false,
  }
  const report = {
    kind: 'lean-audit-selftest',
    problem: path.resolve(problemDir),
    x1Work: path.resolve(x1Work),
    target,
    checks,
    ok: Object.values(checks).every(Boolean),
    bad,
    x1,
  }
  console.log(JSON.stringify(report, null, 2))
  if (!report.ok) process.exitCode = 1
}

const invoked = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invoked && invoked === fileURLToPath(import.meta.url)) {
  const [mode, x1Work, problemDir] = process.argv.slice(2)
  if (mode !== '--selftest' || !x1Work || !problemDir) {
    console.error('usage: node v4/scripts/lean-audit.ts --selftest <x1WorkPath> <problemDir>')
    process.exitCode = 2
  } else {
    selftest(x1Work, problemDir)
  }
}

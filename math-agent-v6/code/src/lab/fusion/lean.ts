import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

type Kind = 'draft' | 'local' | 'final'
type Branch = 'claim' | 'counterexample'
type Result = { pass: boolean, evidence: string, branch?: Branch }
export type LeanOptions = {
  problemDir: string, workDir: string, lean: string,
  expectedProblemSha?: string, expectedToolchainSha?: string
}
type Callbacks = {
  screen: (source: string, final: boolean) => void,
  gate: (source: string) => { pass: boolean, evidence: string }
}
const toolchain = 'leanprover/lean4:v4.24.0'
const digest = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const detail = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 4096)

// Restrict this interface to a small declaration language. No strings, quoted
// identifiers, syntax extensions or command evaluation. Preserve line numbers.
function codeOnly(source: string) {
  if (Buffer.byteLength(source) > 262144 || /\r(?!\n)|[\p{Cf}\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(source))
    throw Error('invalid source size or encoding')
  let out = '', depth = 0, line = false
  for (let i = 0; i < source.length; i++) {
    const c = source[i], pair = source.slice(i, i + 2)
    if (c === '\n') { line = false; out += c; continue }
    if (line) { out += ' '; continue }
    if (pair === '/-') { depth++; i++; out += '  '; continue }
    if (depth && pair === '-/') { depth--; i++; out += '  '; continue }
    if (!depth && pair === '--') { line = true; i++; out += '  '; continue }
    if (!depth && /["«»`#]/.test(c)) throw Error('unsupported syntax or directive')
    out += depth ? ' ' : c
  }
  if (depth) throw Error('unclosed comment')
  return out
}

const draftBody = ':= by sorry'
const forbidden = new Set([
  'unsafe', 'partial', 'axiom', 'axioms', 'postulate', 'constant', 'constants',
  'opaque', 'admit', 'sorryAx', 'admitAx', 'native_decide', 'reduceBool', 'reduceNat',
  'unsafeCast', 'castUnsafe', 'trustCompiler', 'IO', 'EIO', 'BaseIO', 'System',
  'Lean', 'ST', 'MetaM', 'CoreM', 'initialize', 'attribute', 'local', 'prefix',
  'postfix', 'declare_syntax_cat', 'set_option', 'open', 'export', 'section',
  'namespace', 'end', 'module', 'prelude', 'include', 'omit', 'alias', 'abbrev',
  'inductive', 'structure', 'class', 'instance', 'deriving', 'mutual', 'private',
  'protected', 'noncomputable', 'implemented_by', 'extern', 'scoped', 'declare_config',
  'recommended_spelling', 'add_decl_doc', 'grind_pattern', 'register_option'
])
const reservedPrefix = /^(?:ofReduce|run_|macro|elab|syntax|notation|infix|register_|universe|variable|builtin_|eval|dbg|trace|simproc|initialize_)/
function examine(source: string, kind: Kind) {
  const code = codeOnly(source)
  if (!/^\s*import[ \t]+Problem[ \t]*\r?\n/.test(code) || code.match(/\bimport\b/g)?.length !== 1)
    throw Error('only import Problem is allowed')
  const bad = code.match(/\b[A-Za-z_]\w*\b/g)?.find(word => forbidden.has(word) || reservedPrefix.test(word))
  if (bad || /@\s*\[|\+\s*native\b|\bdecide\s*\+\s*kernel\b/.test(code))
    throw Error('forbidden syntax ' + (bad ?? 'attribute or evaluator'))
  const starts = [...code.matchAll(/\b(?:def|theorem|lemma|example)\b/g)]
  if (!starts.length || code.slice(0, starts[0]!.index).trim().replace(/[ \t]+/, ' ') !== 'import Problem')
    throw Error('expected a declaration after import Problem')
  const holes: string[] = []
  let branch: Branch | undefined
  for (const [i, start] of starts.entries()) {
    const decl = code.slice(start.index, starts[i + 1]?.index).trimEnd()
    const name = /^(?:theorem|lemma|def)\s+([\p{L}_][\p{L}\p{N}_']*)/u.exec(decl)?.[1]
    if (kind === 'final' && name === 'solution') {
      const match = /^theorem\s+solution\s*:\s*(Claim|Counterexample)\s*:=/.exec(decl)
      if (!match || branch) throw Error('expected one exact theorem solution : Claim or Counterexample')
      branch = match[1] === 'Claim' ? 'claim' : 'counterexample'
    }
    if (/\bsorry\b/.test(decl)) {
      if (kind !== 'draft' || !name || start[0] === 'def' ||
          !decl.endsWith(draftBody) || /\bsorry\b|:=/.test(decl.slice(0, -draftBody.length)))
        throw Error('only a complete draft theorem body may be := by sorry')
      holes.push(name)
    }
  }
  if (kind === 'final' && !branch) throw Error('missing theorem solution')
  return { branch, holes }
}

export function screen(source: string, final: boolean): void {
  examine(source, final ? 'final' : 'local')
}

// Share one byte-level binding between compilation, final acceptance and reuse.
export function freezeLeanInputs({problemDir, workDir, lean, expectedProblemSha, expectedToolchainSha}: LeanOptions) {
  const base = resolve(workDir)
  const root = resolve(problemDir)
  const exe = lean.includes('/') ? resolve(lean) : lean
  const snapshot = () => ({
    problem: readFileSync(join(root, 'Problem.lean')),
    pin: readFileSync(join(root, 'lean-toolchain'))
  })
  const {problem, pin} = snapshot()
  const info = { problemSha256: digest(problem), toolchainSha256: digest(pin), toolchain }
  if (expectedProblemSha !== undefined && expectedProblemSha !== info.problemSha256)
    throw Error('frozen Problem.lean SHA-256 mismatch, observed ' + info.problemSha256)
  if (expectedToolchainSha !== undefined && expectedToolchainSha !== info.toolchainSha256)
    throw Error('frozen lean-toolchain SHA-256 mismatch, observed ' + info.toolchainSha256)
  function verify() {
    const now = snapshot()
    if (!problem.equals(now.problem) || !pin.equals(now.pin)) throw Error('frozen problem or toolchain changed')
    if (pin.toString().trim() !== toolchain) throw Error('expected ' + toolchain)
  }
  return { base, exe, info, problem, pin, verify }
}

function axioms(output: string) {
  const matches = [...output.matchAll(/^'solution' (?:does not depend on any axioms|depends on axioms:\s*\[([^\]]+)\])\s*$/gm)]
  if (matches.length !== 1) throw Error('missing or ambiguous #print axioms output')
  const names = matches[0]![1]?.split(',').map(s => s.trim()) ?? []
  if (names.some(n => !['propext','Quot.sound','Classical.choice'].includes(n)))
    throw Error('unexpected axioms ' + names.join(', '))
  return names
}

function checker(options: LeanOptions, callbacks?: Callbacks) {
  // Never silently switch a run to a later problem if initialization failed.
  let frozen: ReturnType<typeof freezeLeanInputs>
  try { frozen = freezeLeanInputs(options) } catch (error) {
    return (source: string, kind: Kind): Result => ({
      pass:false, evidence:JSON.stringify({kind, status:'infrastructure',
        diagnostic:detail(error), sourceSha256:digest(source)})
    })
  }
  return (source: string, kind: Kind): Result => {
    const info: Record<string,unknown> = { ...frozen.info, kind, sourceSha256: digest(source) }
    let status = 'source_rejected'
    const evidence = () => JSON.stringify({ ...info, status })
    try {
      if (!['draft','local','final'].includes(kind)) throw Error('invalid mode')
      const {branch, holes} = examine(source, kind)
      info.holes = holes
      // The public screen never accepts a placeholder. Only the validated
      // complete draft bodies are masked for that screen, never for Lean.
      callbacks?.screen(holes.length ? source.replaceAll(draftBody, ':= by trivial') : source, kind === 'final')
      status = 'infrastructure'
      frozen.verify()
      if (callbacks && kind === 'final') {
        const result = callbacks.gate(source)
        frozen.verify()
        return result
      }

      mkdirSync(frozen.base, {recursive:true, mode:0o700})
      const dir = mkdtempSync(join(frozen.base, 'lean-'))
      try {
        const write = (name:string, data:string | Buffer) => writeFileSync(join(dir,name),data,{flag:'wx',mode:0o600})
        write('Problem.lean', frozen.problem)
        write('lean-toolchain', frozen.pin)
        write('Candidate.lean', source)
        const run = (args: string[], rejected = 'infrastructure') => {
          const proc = spawnSync(frozen.exe, args, {
            cwd:dir, encoding:'utf8', timeout:30000, killSignal:'SIGKILL', maxBuffer:512*1024,
            env:{ PATH:process.env.PATH, HOME:process.env.HOME, ELAN_HOME:process.env.ELAN_HOME,
              LEAN_PATH:dir, TMPDIR:dir, LANG:'C.UTF-8' }
          })
          if (proc.error || proc.signal) throw proc.error ?? Error('Lean terminated ' + proc.signal)
          const output = (proc.stdout + '\n' + proc.stderr).trim().replaceAll(dir, '<check>')
          if (proc.status !== 0) {
            status = rejected
            throw Error(output || 'Lean exited ' + proc.status)
          }
          return output
        }
        const version = run(['--version'])
        info.version = version.slice(0, 256)
        if (!/^Lean \(version 4\.24\.0(?:[, )]|$)/.test(version)) throw Error('Lean version mismatch')
        run(['-o','Problem.olean','Problem.lean'])
        const log = run(['-o','Candidate.olean','Candidate.lean'], 'compile_failed')
        if (log) info.diagnostic = log.slice(0, 4096)
        if (kind === 'final') {
          const target = branch === 'claim' ? 'Claim' : 'Counterexample'
          write('Audit.lean', 'import Candidate\nexample : ' + target + ' := @solution\n#print axioms solution\n')
          const audit = run(['Audit.lean'], 'audit_rejected')
          status = 'audit_rejected'
          info.axioms = axioms(audit)
          info.branch = branch
        }
        status = 'infrastructure'
        frozen.verify()
      } finally { rmSync(dir, {recursive:true, force:true}) }
      status = 'pass'
      return {pass:true, evidence:evidence(), ...(branch ? {branch} : {})}
    } catch (e) {
      info.diagnostic = detail(e)
      return {pass:false, evidence:evidence()}
    }
  }
}

export function makeDecisionGate(options: LeanOptions) {
  const check = checker(options)
  return (source: string): Result => check(source, 'final')
}

export function makeLeanCheck(options: LeanOptions & Callbacks) {
  return checker(options, {screen: options.screen, gate: options.gate})
}

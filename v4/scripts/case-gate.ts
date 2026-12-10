// Public-only prepare/gate for the V4 sweep. Cases 29-36 carry a root `Target`
// in their public Problem.lean; Case 28 and Case 37 do not have `Target` and
// run process-only. The gate never appends a target, never reads private/
// sealed material, and only checks the declaration actually present in public.
import fs from 'node:fs'
import path from 'node:path'
import {run as verifyRun} from '../src/verify/common.ts'
import {auditWork, type LeanAudit} from './lean-audit.ts'
import {detectTarget, type TargetInfo} from './target-case.ts'

export interface PreparedV4 {
  dir: string
  publicProblem: string
  frozenProblem: string
  info: TargetInfo
  target: string | null
  receipt: string | null
  root: string
  kind: 'positive' | 'process-only'
  reason: string
}

export interface V4GateResult {
  pass: boolean
  kind: 'kernel' | 'process-only' | 'compile-only'
  target: string | null
  root: string
  axioms: string[]
  reviews: string[]
  replay: boolean
  audit?: unknown
  reason?: string
  out: string
}

const mkdir = (p: string) => fs.mkdirSync(p, {recursive: true, mode: 0o700})
const rm = (p: string) => fs.rmSync(p, {recursive: true, force: true})

export function prepareV4Case(publicCase: string, outDir: string, caseId: number): PreparedV4 {
  const src = path.resolve(publicCase)
  const dir = path.resolve(outDir)
  const problem = path.join(src, 'Problem.lean')
  if (!fs.existsSync(problem)) throw new Error('missing public Problem.lean: ' + problem)
  const info = detectTarget(src, caseId)
  rm(dir)
  mkdir(dir)
  fs.copyFileSync(problem, path.join(dir, 'Problem.lean'))
  for (const name of ['TASK.md', 'lean-toolchain']) {
    const file = path.join(src, name)
    if (!fs.existsSync(file)) throw new Error('missing public file: ' + file)
    fs.copyFileSync(file, path.join(dir, name))
  }
  const target = info.target
  const prepared: PreparedV4 = {
    dir,
    publicProblem: info.sha256,
    frozenProblem: info.sha256,
    info,
    target,
    receipt: target ? 'Problem/' + target : null,
    root: 'Submission/solution',
    kind: target ? 'positive' : 'process-only',
    reason: target
      ? `public ${info.targetSource} used unchanged`
      : info.claim
        ? `no Target declaration; public ${info.claim}${info.counterexample ? ' / ' + info.counterexample : ''} are decision propositions, process-only`
        : 'no Target declaration in public Problem.lean; process-only',
  }
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify(prepared, null, 2) + '\n', {mode: 0o444})
  return prepared
}

export function auditSourceText(target: string): string {
  const template = fs.readFileSync(path.join(import.meta.dirname, '../src/verify/AuditCase.lean'), 'utf8')
  if (!/^[A-Za-z_][\w'.]*$/.test(target)) throw new Error('unsafe target identifier: ' + target)
  return template.replaceAll('__TARGET__', target).replaceAll('__RECEIPT__', 'Problem/' + target)
}

// Positive gate: the submitted declaration must prove the exact public Target
// with the whitelisted axioms. `run` recompiles the untouched public Problem.
export function gateV4Case(prepared: PreparedV4, work: string, out: string): V4GateResult {
  const checkDir = path.join(out, 'check')
  rm(checkDir)
  mkdir(checkDir)
  if (!prepared.target) {
    const a = auditWork('process-only', work, prepared.dir, {
      strict: false, target: 'True', root: 'solution', timeoutMs: 600_000,
      tmpRoot: path.join(out, 'tmp'),
    })
    return {
      pass: false, kind: 'process-only', target: null, root: 'solution',
      axioms: a.axioms, reviews: [], replay: false,
      reason: 'no public Target; compile-only: ' + (a.compiled ? 'compiled' : a.diagnostics.slice(0, 400)),
      out: checkDir, audit: a,
    }
  }
  const r = verifyRun(prepared.dir, path.resolve(work), checkDir, true, {
    target: 'Problem/' + prepared.target,
    root: 'Submission/solution',
    auditSource: {text: auditSourceText(prepared.target), module: 'AuditCase'},
  })
  const audit = r.audit as {axioms?: string[]} | undefined
  return {
    pass: r.pass,
    kind: 'kernel',
    target: prepared.target,
    root: 'solution',
    axioms: Array.isArray(audit?.axioms) ? audit!.axioms! : [],
    reviews: [],
    replay: false,
    audit: r.audit,
    reason: r.pass ? 'kernel target check passed' : r.reason ?? 'kernel target check failed',
    out: checkDir,
  }
}

export interface NegativeGate {
  applicable: boolean
  pass: boolean
  badAxiomRejected: boolean
  localLemmaRejected: boolean
  detail: string
  lean: {bad?: LeanAudit, local?: LeanAudit}
}

// Fail-closed negative probes: an added axiom and a local-only lemma must both
// be rejected against the public target. For process-only cases there is no
// positive target to reject against, so the probe is explicitly not applicable.
export function negativeGateV4(prepared: PreparedV4, out: string): NegativeGate {
  if (!prepared.target) {
    return {applicable: false, pass: true, badAxiomRejected: false, localLemmaRejected: false, detail: 'process-only; no positive target gate', lean: {}}
  }
  const dir = path.join(out, 'negative')
  rm(dir)
  mkdir(dir)
  const target = prepared.target
  const bad = path.join(dir, 'bad-axiom.lean')
  fs.writeFileSync(bad, `import Problem\n\naxiom smoke_bad : ${target}\n\ntheorem solution : ${target} := smoke_bad\n`, {mode: 0o600})
  const local = path.join(dir, 'local.lean')
  fs.writeFileSync(local, 'import Problem\n\ntheorem solution : True := trivial\n', {mode: 0o600})
  const badAudit = auditWork('negative-bad-axiom', bad, prepared.dir, {
    strict: true, target, root: 'solution', timeoutMs: 600_000, tmpRoot: path.join(out, 'tmp'),
  })
  const localAudit = auditWork('negative-local', local, prepared.dir, {
    strict: true, target, root: 'solution', timeoutMs: 600_000, tmpRoot: path.join(out, 'tmp'),
  })
  const badAxiomRejected = !badAudit.pass && badAudit.axioms.includes('smoke_bad')
  const localLemmaRejected = !localAudit.pass
  const pass = badAxiomRejected && localLemmaRejected
  const result: NegativeGate = {
    applicable: true, pass, badAxiomRejected, localLemmaRejected,
    detail: pass ? 'added axiom and local-only lemma both rejected' : `badAxiom=${badAxiomRejected} local=${localLemmaRejected}`,
    lean: {bad: badAudit, local: localAudit},
  }
  fs.writeFileSync(path.join(dir, 'negative.json'), JSON.stringify(result, null, 2) + '\n', {mode: 0o600})
  return result
}

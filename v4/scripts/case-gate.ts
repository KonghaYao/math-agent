// Public-only prepare/gate for the V4 sweep. Cases 29-36 carry a root `Target`
// in their public Problem.lean; Case 28 has no target and runs process-only;
// Case 37 declares a public decision pair `Claim` / `Counterexample` and is
// gated by AuditDecision. The gate never appends a target, never reads private/
// sealed material, and only checks declarations actually present in public.
import fs from 'node:fs'
import path from 'node:path'
import {run as verifyRun} from '../src/verify/common.ts'
import {auditWork, type LeanAudit} from './lean-audit.ts'
import {detectTarget, type TargetInfo} from './target-case.ts'

export type TargetKind = 'positive' | 'decision' | 'process-only'
export type DecisionBranch = 'claim' | 'counterexample'

export interface PreparedV4 {
  dir: string
  publicProblem: string
  frozenProblem: string
  info: TargetInfo
  // `target` is the single positive declaration. Decision cases keep it null
  // and expose `targets` instead; they are never rewritten into one target.
  target: string | null
  targets: string[]
  claim: string | null
  counterexample: string | null
  receipt: string | null
  root: string
  kind: TargetKind
  reason: string
}

export interface V4GateResult {
  pass: boolean
  kind: 'kernel' | 'decision' | 'process-only' | 'compile-only'
  target: string | null
  branch: DecisionBranch | null
  root: string
  axioms: string[]
  reviews: string[]
  replay: boolean
  audit?: unknown
  reason?: string
  out: string
}

const mkdir = (p: string) => fs.mkdirSync(p, {recursive: true, mode: 0o700})
// Lean audit output directories are chmod 0555 after a gate. Removing a parent
// that contains one needs the read-only descendants unlocked first.
const rm = (p: string) => {
  if (!fs.existsSync(p)) return
  const unlock = (target: string) => {
    try { fs.chmodSync(target, 0o700) } catch {}
    let stat: fs.Stats
    try { stat = fs.lstatSync(target) } catch { return }
    if (!stat.isDirectory()) return
    for (const name of fs.readdirSync(target)) unlock(path.join(target, name))
  }
  unlock(p)
  fs.rmSync(p, {recursive: true, force: true})
}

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
  const targets = info.kind === 'decision' ? [info.claim!, info.counterexample!] : target ? [target] : []
  const prepared: PreparedV4 = {
    dir,
    publicProblem: info.sha256,
    frozenProblem: info.sha256,
    info,
    target,
    targets,
    claim: info.claim,
    counterexample: info.counterexample,
    receipt: target ? 'Problem/' + target : null,
    root: 'Submission/solution',
    kind: info.kind,
    reason: info.reason,
  }
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify(prepared, null, 2) + '\n', {mode: 0o444})
  return prepared
}

const IDENT = /^[A-Za-z_][\w'.]*$/

export function auditSourceText(target: string): string {
  const template = fs.readFileSync(path.join(import.meta.dirname, '../src/verify/AuditCase.lean'), 'utf8')
  if (!IDENT.test(target)) throw new Error('unsafe target identifier: ' + target)
  return template.replaceAll('__TARGET__', target).replaceAll('__RECEIPT__', 'Problem/' + target)
}

export function decisionAuditSourceText(claim: string, counterexample: string): string {
  for (const name of [claim, counterexample]) {
    if (!IDENT.test(name)) throw new Error('unsafe decision identifier: ' + name)
  }
  const template = fs.readFileSync(path.join(import.meta.dirname, '../src/verify/AuditDecision.lean'), 'utf8')
  return template
    .replaceAll('__CLAIM__', claim)
    .replaceAll('__COUNTEREXAMPLE__', counterexample)
    .replaceAll('__CLAIM_RECEIPT__', 'Problem/' + claim)
    .replaceAll('__COUNTEREXAMPLE_RECEIPT__', 'Problem/' + counterexample)
}

// Positive gate: the submitted declaration must prove the exact public Target
// with the whitelisted axioms. `run` recompiles the untouched public Problem.
export function gateV4Case(prepared: PreparedV4, work: string, out: string, options: {skipScreen?: boolean} = {}): V4GateResult {
  const checkDir = path.join(out, 'check')
  rm(checkDir)
  mkdir(checkDir)
  if (prepared.kind === 'decision') {
    if (!prepared.claim || !prepared.counterexample) {
      return {
        pass: false, kind: 'decision', target: null, branch: null, root: 'solution',
        axioms: [], reviews: [], replay: false, reason: 'incomplete decision pair', out: checkDir,
      }
    }
    const claimReceipt = 'Problem/' + prepared.claim
    const counterReceipt = 'Problem/' + prepared.counterexample
    const r = verifyRun(prepared.dir, path.resolve(work), checkDir, true, {
      target: claimReceipt,
      targets: [claimReceipt, counterReceipt],
      root: 'Submission/solution',
      problemSha256: prepared.frozenProblem,
      auditSource: {text: decisionAuditSourceText(prepared.claim, prepared.counterexample), module: 'AuditDecision'},
      skipScreen: options.skipScreen,
      receipt: {kind: 'decision'},
    })
    const audit = r.audit as {axioms?: string[], branch?: string, target?: string} | undefined
    const branch: DecisionBranch | null = audit?.branch === 'claim' || audit?.branch === 'counterexample' ? audit.branch : null
    const expected = branch === 'claim' ? claimReceipt : branch === 'counterexample' ? counterReceipt : null
    const consistent = Boolean(branch && expected === audit?.target)
    const pass = r.pass && consistent && branch !== null
    return {
      pass,
      kind: 'decision',
      target: consistent ? audit!.target! : null,
      branch: consistent ? branch : null,
      root: 'solution',
      axioms: Array.isArray(audit?.axioms) ? audit!.axioms! : [],
      reviews: [],
      replay: false,
      audit: r.audit,
      reason: pass
        ? `decision kernel check passed (branch ${branch})`
        : r.reason ?? 'decision audit did not report a consistent branch/target',
      out: checkDir,
    }
  }
  if (!prepared.target) {
    const a = auditWork('process-only', work, prepared.dir, {
      strict: false, target: 'True', root: 'solution', timeoutMs: 600_000,
      tmpRoot: path.join(out, 'tmp'),
    })
    // Process-only has no kernel receipt from `run`; write the same
    // self-describing shape into the check directory. recordGrade writes the
    // matching grade.json once, because no earlier writer exists here.
    const receipt = {
      target: null, root: 'solution', axioms: a.axioms, branch: null,
      verdict: 'process-only', compiled: a.compiled, pass: false, at: new Date().toISOString(),
    }
    fs.writeFileSync(path.join(checkDir, 'audit.json'), JSON.stringify(receipt, null, 2) + '\n', {mode: 0o444})
    return {
      pass: false, kind: 'process-only', target: null, branch: null, root: 'solution',
      axioms: a.axioms, reviews: [], replay: false,
      reason: 'no public Target or decision pair; compile-only: ' + (a.compiled ? 'compiled' : a.diagnostics.slice(0, 400)),
      out: checkDir, audit: a,
    }
  }
  const r = verifyRun(prepared.dir, path.resolve(work), checkDir, true, {
    target: 'Problem/' + prepared.target,
    targets: ['Problem/' + prepared.target],
    root: 'Submission/solution',
    problemSha256: prepared.frozenProblem,
    auditSource: {text: auditSourceText(prepared.target), module: 'AuditCase'},
    skipScreen: options.skipScreen,
    receipt: {kind: 'kernel'},
  })
  const audit = r.audit as {axioms?: string[]} | undefined
  return {
    pass: r.pass,
    kind: 'kernel',
    target: prepared.target,
    branch: null,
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
  probes?: Record<string, boolean>
  gates?: Record<string, V4GateResult>
  lean: {bad?: LeanAudit, local?: LeanAudit, [key: string]: LeanAudit | undefined}
}

// Fail-closed negative probes. A positive case rejects an added axiom and a
// local-only lemma against the public target. A decision case additionally
// rejects each added-axiom branch, `True`, the disjunction and the negation of
// only one branch: none of those types is definitionally Claim or
// Counterexample. Pass means every bad probe was rejected.
export function negativeGateV4(prepared: PreparedV4, out: string): NegativeGate {
  if (prepared.kind === 'process-only' || (!prepared.target && prepared.kind !== 'decision')) {
    return {applicable: false, pass: true, badAxiomRejected: false, localLemmaRejected: false, detail: 'process-only; no positive or decision target gate', lean: {}}
  }
  const dir = path.join(out, 'negative')
  rm(dir)
  mkdir(dir)
  if (prepared.kind === 'decision') {
    const claim = prepared.claim!
    const counter = prepared.counterexample!
    const write = (name: string, text: string) => {
      const file = path.join(dir, name + '.lean')
      fs.writeFileSync(file, text, {mode: 0o600})
      return file
    }
    const files = {
      bad_axiom_claim: write('bad-axiom-claim', `import Problem\n\naxiom smoke_bad : ${claim}\n\ntheorem solution : ${claim} := smoke_bad\n`),
      bad_axiom_counterexample: write('bad-axiom-counterexample', `import Problem\n\naxiom smoke_bad : ${counter}\n\ntheorem solution : ${counter} := smoke_bad\n`),
      local_true: write('local-true', 'import Problem\n\ntheorem solution : True := trivial\n'),
      disjunction: write('disjunction', `import Problem\n\naxiom smoke_bad : ${claim} ∨ ${counter}\n\ntheorem solution : ${claim} ∨ ${counter} := smoke_bad\n`),
      negation: write('negation', `import Problem\n\naxiom smoke_bad : ¬ ${counter}\n\ntheorem solution : ¬ ${counter} := smoke_bad\n`),
    }
    const audits: Record<string, V4GateResult> = {}
    for (const [key, file] of Object.entries(files)) {
      // The probe files are generated by the controller, not untrusted model
      // output. Skip the source screen so every probe reaches AuditDecision;
      // otherwise the added-axiom probes are rejected before axiom discovery
      // and the gate would report evidence it never collected.
      audits[key] = gateV4Case(prepared, file, path.join(dir, key), {skipScreen: true})
    }
    const probes = Object.fromEntries(Object.entries(audits).map(([key, audit]) => [key, !audit.pass]))
    const reasons = Object.fromEntries(Object.entries(audits).map(([key, audit]) => [key, audit.reason ?? '']))
    const forbiddenAxiom = (key: string) => /forbidden axiom smoke_bad/.test(reasons[key])
    const exactType = (key: string) => /solution must prove exactly Claim or Counterexample/.test(reasons[key])
    const badAxiomRejected = probes.bad_axiom_claim && probes.bad_axiom_counterexample
      && forbiddenAxiom('bad_axiom_claim') && forbiddenAxiom('bad_axiom_counterexample')
    const localLemmaRejected = probes.local_true && exactType('local_true')
    const audited = ['bad_axiom_claim', 'bad_axiom_counterexample', 'local_true', 'disjunction', 'negation']
      .filter((key) => forbiddenAxiom(key) || exactType(key))
    const pass = Object.values(probes).every(Boolean) && badAxiomRejected && localLemmaRejected && audited.length === 5
    const failed = Object.entries(probes).filter(([, ok]) => !ok).map(([key]) => key)
    const result: NegativeGate = {
      applicable: true, pass, badAxiomRejected, localLemmaRejected,
      detail: pass
        ? 'five probes reached AuditDecision and were rejected: added-axiom branches report `forbidden axiom smoke_bad`; True, disjunction and negation report `solution must prove exactly Claim or Counterexample`'
        : `negative gate incomplete: failed=${failed.join(', ') || 'none'}; audit-level rejects=${audited.join(', ') || 'none'}; badAxiomRejected=${badAxiomRejected}; localLemmaRejected=${localLemmaRejected}; reasons=${JSON.stringify(reasons)}`,
      probes,
      gates: audits,
      lean: {},
    }
    fs.writeFileSync(path.join(dir, 'negative.json'), JSON.stringify(result, null, 2) + '\n', {mode: 0o600})
    return result
  }
  const target = prepared.target!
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

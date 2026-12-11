import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {runV4Case, cli, type AuditFn, type GateFn, type TurnFn} from '../../scripts/run-v4-case.ts'
import {detectTarget} from '../../scripts/target-case.ts'
import {prepareV4Case, gateV4Case, negativeGateV4, decisionAuditSourceText} from '../../scripts/case-gate.ts'
import {auditWork, type LeanAudit} from '../../scripts/lean-audit.ts'
import {screen} from '../../src/verify/common.ts'
import {SWEEP_CONFIG, FOCUS_CONFIG} from '../../src/lab/coop/seats.ts'

const here = import.meta.dirname
const repo = path.resolve(here, '../../..')
const public37 = path.join(repo, '.archive', '37', 'public')
const lean = process.env.LEAN ?? 'lean'
const hasLean = spawnSync(lean, ['--version'], {encoding: 'utf8'}).status === 0
const MORE = JSON.stringify({action: 'MORE', notes: 'decision fixture'})

function temp(t: {after: (fn: () => void) => void}, name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name))
  t.after(() => {
    const unlock = (p: string) => {
      if (!fs.existsSync(p)) return
      try { fs.chmodSync(p, 0o755) } catch {}
      for (const e of fs.readdirSync(p, {withFileTypes: true})) if (e.isDirectory()) unlock(path.join(p, e.name))
    }
    unlock(dir)
    fs.rmSync(dir, {recursive: true, force: true})
  })
  return dir
}

function decisionCase(t: {after: (fn: () => void) => void}, name: string, claim = '∀ n : Nat, n = n', counterexample = '∃ n : Nat, n = n') {
  const root = temp(t, name)
  const dir = path.join(root, 'public')
  fs.mkdirSync(dir, {recursive: true})
  fs.writeFileSync(path.join(dir, 'Problem.lean'), `def Claim : Prop := ${claim}\n\ndef Counterexample : Prop := ${counterexample}\n`)
  fs.writeFileSync(path.join(dir, 'TASK.md'), '# Synthetic decision\n\nSubmit exactly one of `theorem solution : Claim` or `theorem solution : Counterexample`.\n')
  fs.writeFileSync(path.join(dir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  return {root, dir}
}

function fakeAudit(strictFailure = 'type mismatch: solution does not prove the exact target'): AuditFn {
  return (role, work, _caseDir, opts): LeanAudit => {
    const text = fs.existsSync(work) ? fs.readFileSync(work, 'utf8') : ''
    const solutions = /^\s*(?:theorem|lemma)\s+solution\b/m.test(text)
    const bad = solutions && /theorem\s+solution\s*:\s*True\b/.test(text)
    const pass = bad ? false : true
    return {
      role, work, compiled: true, hasSolution: solutions, solutionTypeOk: pass && solutions,
      axioms: [], axiomsOk: true, pass, exitCode: 0, timeout: false,
      diagnostics: pass ? '' : strictFailure, root: 'solution', type: opts.target, kernel: false,
    }
  }
}

function fakeGate(prepared: {kind: string}, work: string, out: string) {
  fs.mkdirSync(out, {recursive: true})
  const text = fs.readFileSync(work, 'utf8')
  const claim = /theorem\s+solution\s*:\s*Claim\b/.test(text)
  const counter = /theorem\s+solution\s*:\s*Counterexample\b/.test(text)
  const pass = prepared.kind === 'decision' ? claim || counter : text.includes('theorem solution')
  const branch = claim ? 'claim' as const : counter ? 'counterexample' as const : null
  const result = {
    pass, kind: prepared.kind === 'decision' ? 'decision' as const : 'kernel' as const,
    target: branch === 'claim' ? 'Problem/Claim' : branch === 'counterexample' ? 'Problem/Counterexample' : null,
    branch, root: 'solution', axioms: [], reviews: [], replay: false,
    reason: pass ? 'synthetic decision gate pass' : 'synthetic decision gate rejected', out,
  }
  fs.writeFileSync(path.join(out, 'grade.json'), JSON.stringify(result, null, 2))
  return result
}

const scriptedResponses = (good: string): Record<string, string[]> => ({
  s1: [
    JSON.stringify({
      action: 'SUBMIT',
      lean: 'import Problem\n\ntheorem solution : True := trivial\n',
      plan: {
        statement: 'the pointwise Claim', statement_lean: '∀ n E T u v, Valid E → Count E T u v true ≤ Count E T u v false',
        claim_relation: 'exact', representation: {name: 'count-route', definitions: ['def CountRoute']},
      },
      submit: {solution: 'import Problem\n\ntheorem solution : True := trivial\n', notes: 'bad first', branch: 'claim'},
    }),
    JSON.stringify({action: 'SUBMIT', submit: {solution: good, notes: 'exact claim', branch: 'claim'}}),
  ],
  i1: [MORE],
  i2: [MORE],
  f1: [MORE],
  f2: [MORE],
  h1: [MORE],
  h2: [MORE],
  h3: [MORE],
  v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact Claim branch'})],
  r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'selected is exact Claim'})],
  r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'independent accept'})],
})

const smallConfig = (caseId: number) => ({
  ...SWEEP_CONFIG, caseId,
  // Case 37 requires a config profile alias, not the raw sweep model.
  model: caseId === 37 ? 'sonnet' : SWEEP_CONFIG.model,
  groups: {S: 1, I: 2, F: 2, H: 3} as const,
  turns: {S: 2, I: 1, F: 1, H: 1} as const,
})

test('case 37 public detection is a decision pair, not process-only', {skip: fs.existsSync(public37) ? false : 'archived case 37 unavailable'}, (t) => {
  const info = detectTarget(public37, 37)
  assert.equal(info.kind, 'decision')
  assert.equal(info.processOnly, false)
  assert.equal(info.claim, 'Claim')
  assert.equal(info.counterexample, 'Counterexample')
  assert.match(info.reason, /decision pair/)
  const out = temp(t, 'decision37-prepare-')
  const prepared = prepareV4Case(public37, path.join(out, 'case'), 37)
  assert.equal(prepared.kind, 'decision')
  assert.equal(prepared.target, null)
  assert.equal(prepared.receipt, null)
  assert.deepEqual(prepared.targets, ['Claim', 'Counterexample'])
  const target = JSON.parse(fs.readFileSync(path.join(prepared.dir, 'target.json'), 'utf8'))
  assert.equal(target.kind, 'decision')
  assert.deepEqual(target.targets, ['Claim', 'Counterexample'])
  assert.equal(target.claim, 'Claim')
  assert.equal(target.counterexample, 'Counterexample')
})

test('an incomplete Claim/Counterexample pair fails closed to process-only', (t) => {
  const root = temp(t, 'decision37-incomplete-')
  const dir = path.join(root, 'public')
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'Problem.lean'), 'def Claim : Prop := True\n')
  fs.writeFileSync(path.join(dir, 'TASK.md'), '# Incomplete\n')
  fs.writeFileSync(path.join(dir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  const info = detectTarget(dir, 37)
  assert.equal(info.kind, 'process-only')
  assert.equal(info.processOnly, true)
  assert.match(info.reason, /incomplete decision pair/)
  const prepared = prepareV4Case(dir, path.join(root, 'case'), 37)
  assert.equal(prepared.kind, 'process-only')
  assert.deepEqual(prepared.targets, [])
})

test('decision audit source substitutes only checked identifiers', () => {
  const text = decisionAuditSourceText('Claim', 'Counterexample')
  assert.match(text, /mkConst `Claim\b/)
  assert.match(text, /mkConst `Counterexample\b/)
  assert.match(text, /Problem\/Claim/)
  assert.match(text, /Problem\/Counterexample/)
  assert.doesNotThrow(() => decisionAuditSourceText('Case37.Claim', 'Case37.Counterexample'))
  assert.throws(() => decisionAuditSourceText('Claim; #eval 1', 'Counterexample'))
})

test('scripted bad-then-good SUBMIT selects the good file and feeds diagnostics forward', async (t) => {
  const fixture = decisionCase(t, 'decision37-chain-')
  const out = path.join(fixture.root, 'out')
  const good = 'import Problem\n\ntheorem solution : Claim := fun n => rfl\n'
  const fakeTurn: TurnFn = async () => ({text: MORE})
  const r = await runV4Case({
    caseId: 37, caseDir: fixture.dir, out, mode: 'dry-run', config: smallConfig(37),
    concurrency: 1, startMcp: false, responses: scriptedResponses(good),
    turnImpl: fakeTurn, auditImpl: fakeAudit(), gateImpl: fakeGate as GateFn,
  })
  assert.equal(r.state.drafts.length, 2)
  assert.equal(r.state.drafts[0].gate?.pass, false)
  assert.equal(r.state.drafts[1].gate?.pass, true)
  assert.equal(r.state.selected?.path, r.state.drafts[1].path)
  assert.equal(r.state.selected?.target.pass, true)
  assert.equal(r.state.selected?.target.branch, 'claim')
  assert.equal(r.state.selected?.target.reviews.length, 2)
  assert.equal(r.state.selected?.target.replay, true)
  assert.equal(r.settlement.mathematics.pass, true)
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.result, 'proof')
  assert.equal(run.target_mode, 'decision')
  assert.equal(run.branch, 'claim')
  assert.equal(run.submissions.length, 2)
  assert.equal(run.gate_failures.length, 1)
  assert.equal(run.decision_attempted, true)
  const plan = JSON.parse(fs.readFileSync(path.join(out, '02-run/work/s1/plan.json'), 'utf8'))
  assert.equal(plan.claim_relation, 'exact')
  assert.match(plan.statement_lean, /∀ n E T u v/)
  // Turn 2 must carry both the failed check semantics and the failed SUBMIT gate.
  const prompt = fs.readFileSync(path.join(out, '02-run/prompts/s1/000002.txt'), 'utf8')
  assert.match(prompt, /"last_check"/)
  assert.match(prompt, /solution-type-mismatch/)
  assert.match(prompt, /"last_submit"/)
  assert.match(prompt, /decision gate rejected/)
  // Reviewers see the selected exact Claim file and the public case files.
  const rroot = path.join(out, '02-run/seats/r1')
  assert.equal(fs.readFileSync(path.join(rroot, 'selected/Solution.lean'), 'utf8'), good)
  assert.equal(fs.existsSync(path.join(rroot, 'case/Problem.lean')), true)
  assert.equal(fs.existsSync(path.join(rroot, 'case/TASK.md')), true)
  const vroot = path.join(out, '02-run/seats/v1')
  assert.equal(fs.existsSync(path.join(vroot, 'case/Problem.lean')), true)
  assert.equal(fs.existsSync(path.join(vroot, 'case/TASK.md')), true)
})

test('proof objectives are positive and no decision gate is invented for case 28', {skip: fs.existsSync(path.join(repo, '.archive', '28', 'public')) ? false : 'archived case 28 unavailable'}, (t) => {
  const info = detectTarget(path.join(repo, '.archive', '28', 'public'), 28)
  assert.equal(info.kind, 'process-only')
  const out = temp(t, 'decision37-28-')
  const prepared = prepareV4Case(path.join(repo, '.archive', '28', 'public'), path.join(out, 'case'), 28)
  assert.equal(prepared.kind, 'process-only')
  assert.equal(prepared.claim, null)
  assert.equal(prepared.counterexample, null)
})

test('screen accepts decide and rejects the final-gate forbidden forms', () => {
  screen('import Problem\n\ntheorem solution : Claim := by decide\n', true)
  for (const bad of [
    'import Problem\n\ntheorem solution : Claim := by native_decide\n',
    'import Problem\n\ntheorem solution : Claim := by sorry\n',
    'import Problem\n\naxiom smoke : Claim\n\ntheorem solution : Claim := smoke\n',
    'import Problem\nimport Lean\n\ntheorem solution : Claim := by decide\n',
  ]) assert.throws(() => screen(bad, true), undefined as any, bad)
})

test('decision focus config keeps 37 off the reduced 28-36 sweep budget', () => {
  assert.equal(FOCUS_CONFIG.scope, 'technical-rerun')
  assert.equal(FOCUS_CONFIG.balanced, false)
  // The focus model is a config profile alias (sonnet = deepseek-v4-flash /
  // effort max), not a raw model name; the CLI rejects raw focus models.
  // The exact focus model is owned by the runtime/model fix; this controller
  // test only guards that Case 37 is not left on the raw sweep model.
  assert.notEqual(FOCUS_CONFIG.model, 'deepseek-v4-pro')
  assert.equal(FOCUS_CONFIG.model.trim().length > 0, true)
  assert.equal(FOCUS_CONFIG.verify, 1)
  assert.equal(FOCUS_CONFIG.review, 2)
  assert.deepEqual(FOCUS_CONFIG.turns, {S: 12, I: 6, F: 6, H: 6})
  assert.deepEqual(SWEEP_CONFIG.turns, {S: 4, I: 2, F: 2, H: 3})
})

test('focus CLI rejects non-37 cases and raw models before any run', (t) => {
  const previousModel = process.env.MINI_MODEL
  const previousFocus = process.env.EXPERIMENT_V4_FOCUS
  const out = path.join(temp(t, 'decision37-cli-'), 'out')
  try {
    process.env.MINI_MODEL = 'deepseek-v4-pro'
    delete process.env.EXPERIMENT_V4_FOCUS
    assert.throws(() => cli(['--mode', 'dry-run', '--case-id', '37', '--out', out]), /config profile alias/)
    assert.equal(fs.existsSync(out), false)

    process.env.MINI_MODEL = 'sonnet'
    assert.throws(() => cli(['--mode', 'dry-run', '--focus', '--case-id', '30', '--out', out]), /only supported for case 37/)
    assert.equal(fs.existsSync(out), false)

    process.env.MINI_MODEL = 'deepseek-v4-pro'
    process.env.EXPERIMENT_V4_FOCUS = '1'
    assert.throws(() => cli(['--mode', 'dry-run', '--case-id', '37', '--out', out]), /config profile alias/)

    delete process.env.MINI_MODEL
    process.env.EXPERIMENT_V4_FOCUS = 'maybe'
    assert.throws(() => cli(['--mode', 'dry-run', '--case-id', '37', '--out', out]), /EXPERIMENT_V4_FOCUS must be/)
  } finally {
    if (previousModel === undefined) delete process.env.MINI_MODEL
    else process.env.MINI_MODEL = previousModel
    if (previousFocus === undefined) delete process.env.EXPERIMENT_V4_FOCUS
    else process.env.EXPERIMENT_V4_FOCUS = previousFocus
  }
})

test('AuditDecision accepts exactly Claim or Counterexample and rejects wrong types', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, (t) => {
  const fixture = decisionCase(t, 'decision37-audit-')
  const out = path.join(fixture.root, 'out')
  const prepared = prepareV4Case(fixture.dir, path.join(out, 'case'), 37)
  const submit = (name: string, source: string) => {
    const file = path.join(out, name + '.lean')
    fs.writeFileSync(file, source)
    return gateV4Case(prepared, file, path.join(out, 'gate-' + name))
  }
  const claim = submit('claim', 'import Problem\n\ntheorem solution : Claim := fun n => rfl\n')
  assert.equal(claim.pass, true, claim.reason)
  assert.equal(claim.kind, 'decision')
  assert.equal(claim.branch, 'claim')
  assert.equal(claim.target, 'Problem/Claim')
  assert.deepEqual(claim.axioms, [])
  const counter = submit('counter', 'import Problem\n\ntheorem solution : Counterexample := ⟨0, rfl⟩\n')
  assert.equal(counter.pass, true, counter.reason)
  assert.equal(counter.branch, 'counterexample')
  assert.equal(counter.target, 'Problem/Counterexample')
  for (const [name, source] of [
    ['true', 'import Problem\n\ntheorem solution : True := trivial\n'],
    ['disjunction', 'import Problem\n\ntheorem solution : Claim ∨ Counterexample := Or.inl (fun n => rfl)\n'],
    ['axiom', 'import Problem\n\naxiom smoke_bad : Claim\n\ntheorem solution : Claim := smoke_bad\n'],
    ['sorry', 'import Problem\n\ntheorem solution : Claim := by sorry\n'],
  ] as const) {
    const result = submit(name, source)
    assert.equal(result.pass, false, name)
    assert.equal(result.branch, null, name)
  }
  // A negation of one branch is not the other branch either.
  const falseCounter = decisionCase(t, 'decision37-neg-', '∀ n : Nat, n = n', 'False')
  const negPrepared = prepareV4Case(falseCounter.dir, path.join(out, 'case-neg'), 37)
  const negFile = path.join(out, 'neg.lean')
  fs.writeFileSync(negFile, 'import Problem\n\ntheorem solution : ¬ Counterexample := fun h => h\n')
  const neg = gateV4Case(negPrepared, negFile, path.join(out, 'gate-neg'))
  assert.equal(neg.pass, false)
  assert.equal(neg.branch, null)
  // Same bytes in a fresh directory replay identically.
  const replay = submit('claim-replay', 'import Problem\n\ntheorem solution : Claim := fun n => rfl\n')
  assert.equal(replay.pass, true)
  assert.deepEqual(replay.axioms, claim.axioms)
})

test('negative decision gate rejects added axioms, True, disjunction and negation', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, (t) => {
  const fixture = decisionCase(t, 'decision37-negative-')
  const out = path.join(fixture.root, 'out')
  const prepared = prepareV4Case(fixture.dir, path.join(out, 'case'), 37)
  const negative = negativeGateV4(prepared, path.join(out, 'negative'))
  assert.equal(negative.applicable, true)
  assert.equal(negative.pass, true, negative.detail)
  assert.deepEqual(negative.probes, {
    bad_axiom_claim: true, bad_axiom_counterexample: true, local_true: true, disjunction: true, negation: true,
  })
  // The added-axiom probes must prove axiom discovery, not just a screen
  // rejection; the other three must reach AuditDecision's exact-type check.
  assert.equal(negative.badAxiomRejected, true)
  assert.equal(negative.localLemmaRejected, true)
  assert.match(negative.detail, /forbidden axiom smoke_bad/)
  assert.match(negative.detail, /solution must prove exactly Claim or Counterexample/)
})

test('model-free dry-run drives decision gate, selection, review and replay with real Lean', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, async (t) => {
  const fixture = decisionCase(t, 'decision37-real-')
  const out = path.join(fixture.root, 'out')
  const good = 'import Problem\n\ntheorem solution : Claim := fun n => rfl\n'
  const realAudit: AuditFn = (role, work, caseDir, opts) => auditWork(role, work, caseDir, opts)
  const r = await runV4Case({
    caseId: 37, caseDir: fixture.dir, out, mode: 'dry-run', config: smallConfig(37),
    concurrency: 1, startMcp: false, responses: scriptedResponses(good),
    auditImpl: realAudit,
  })
  assert.equal(r.state.drafts.length, 2)
  assert.equal(r.state.drafts[0].gate?.pass, false)
  assert.equal(r.state.drafts[1].gate?.pass, true)
  assert.equal(r.state.selected?.path, r.state.drafts[1].path)
  assert.equal(r.state.selected?.target.branch, 'claim')
  assert.equal(r.state.selected?.target.reviews.length, 2)
  assert.equal(r.state.selected?.target.replay, true)
  assert.equal(r.settlement.mathematics.pass, true)
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.result, 'proof')
  assert.equal(run.target_mode, 'decision')
  assert.equal(run.branch, 'claim')
  assert.equal(run.decision_attempted, true)
  const audit = JSON.parse(fs.readFileSync(path.join(r.state.selected!.gate.out, 'audit.json'), 'utf8'))
  assert.equal(audit.branch, 'claim')
  assert.equal(audit.target, 'Problem/Claim')
  assert.equal(audit.root, 'Submission/solution')
  const prompt = fs.readFileSync(path.join(out, '02-run/prompts/s1/000002.txt'), 'utf8')
  assert.match(prompt, /"last_check"/)
  assert.match(prompt, /solution-type-mismatch/)
  assert.match(prompt, /"last_submit"/)
})

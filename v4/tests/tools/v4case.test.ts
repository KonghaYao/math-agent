import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {runV4Case, cli, DEFAULT_TURN_TIMEOUT_MS, type GateFn, type AuditFn, type TurnFn} from '../../scripts/run-v4-case.ts'
import {prepareV4Case, gateV4Case} from '../../scripts/case-gate.ts'
import {detectTarget} from '../../scripts/target-case.ts'
import {mergeReceipt} from '../../src/verify/common.ts'
import {independentReviewPass} from '../../src/lab/coop/settle.ts'
import {sha256} from '../../src/lab/coop/materials.ts'
import {SWEEP_CONFIG} from '../../src/lab/coop/seats.ts'
import {statementSha} from '../../src/lab/coop/cocreate.ts'
import {promptLeak, targetCheck} from '../../src/lab/coop/audit.ts'

const repo = path.resolve(import.meta.dirname, '../../..')
const publicCase = (n: number) => path.join(repo, '.archive', String(n), 'public')
const hasLean = spawnSync(process.env.LEAN ?? 'lean', ['--version'], {encoding: 'utf8'}).status === 0

function temp(t: {after: (fn: () => void) => void}, name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name))
  t.after(() => {
    // verifyRun seals check directories 0555; unlock before removing.
    const unlock = (target: string) => {
      if (!fs.existsSync(target)) return
      try { fs.chmodSync(target, 0o755) } catch {}
      let stat: fs.Stats
      try { stat = fs.lstatSync(target) } catch { return }
      if (!stat.isDirectory()) return
      for (const entry of fs.readdirSync(target)) unlock(path.join(target, entry))
    }
    unlock(dir)
    fs.rmSync(dir, {recursive: true, force: true})
  })
  return dir
}

// A synthetic positive case whose Target is actually provable by `trivial`.
// Real-Lean tests must not use archived cases whose Target is non-trivial.
function positiveCase(t: {after: (fn: () => void) => void}, name: string, target = 'True') {
  const root = temp(t, name)
  const dir = path.join(root, 'public')
  fs.mkdirSync(dir, {recursive: true})
  fs.writeFileSync(path.join(dir, 'Problem.lean'), `def Target : Prop := ${target}\n`)
  fs.writeFileSync(path.join(dir, 'TASK.md'), '# Synthetic positive case\n\nProve `Target`.\n')
  fs.writeFileSync(path.join(dir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  return {root, dir}
}

function walk(root: string, rel = ''): string[] {
  return fs.readdirSync(path.join(root, rel), {withFileTypes: true}).flatMap((e) => {
    const r = rel ? rel + '/' + e.name : e.name
    return e.isDirectory() ? walk(root, r) : [r]
  })
}

test('target detection uses only the public Problem.lean', () => {
  const c29 = detectTarget(publicCase(29), 29)
  assert.equal(c29.target, 'Target')
  assert.equal(c29.targetSource, 'root Target')
  assert.equal(c29.processOnly, false)
  const c36 = detectTarget(publicCase(36), 36)
  assert.equal(c36.target, 'Target')
  const c37 = detectTarget(publicCase(37), 37)
  assert.equal(c37.target, null)
  assert.equal(c37.kind, 'decision')
  assert.equal(c37.processOnly, false)
  assert.equal(c37.claim, 'Claim')
  assert.equal(c37.counterexample, 'Counterexample')
  const c28 = detectTarget(publicCase(28), 28)
  assert.equal(c28.target, null)
  assert.equal(c28.kind, 'process-only')
  assert.equal(c28.processOnly, true)
})

test('dry-run 29 writes the case layout and a positive public target', async (t) => {
  const dir = temp(t, 'v4case29-')
  const r = await runV4Case({caseId: 29, caseDir: publicCase(29), out: dir, mode: 'dry-run', config: SWEEP_CONFIG, maxTurns: 1, startMcp: false})
  assert.equal(r.prepared.target, 'Target')
  assert.equal(r.prepared.kind, 'positive')
  for (const rel of [
    '01-intake/public/Problem.lean', '01-intake/registration.md', '01-intake/target.json',
    '02-run/seats/h1/MANIFEST.json', '02-run/responses/h1/000001.json',
    '03-review/negative.json', '04-output/data/ledger.json', '04-output/data/timeline.json',
    '04-output/data/capability.json', '04-output/data/settlement.json', 'run.json', 'case.json', 'REPORT.md',
  ]) assert.equal(fs.existsSync(path.join(dir, rel)), true, rel)
  const caseDoc = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'))
  assert.equal(caseDoc.target.process_only, false)
  assert.equal(caseDoc.target.declared, 'Target')
  assert.equal(caseDoc.archived, true)
  assert.equal(caseDoc.not_a_new_sample, true)
  for (const file of walk(dir)) {
    assert.doesNotMatch(file, /(^|\/)private(\/|$)|FINDINGS\.md|board\.html|\.archive/i, file)
    if (/REPORT\.md$/.test(file)) assert.ok(file === 'REPORT.md' || file === '04-output/REPORT.md', file)
  }
  assert.equal(promptLeak(JSON.stringify(r.state.prompts)), null)
})

test('dry-run 37 is a decision case and records public Claim/Counterexample', async (t) => {
  const dir = temp(t, 'v4case37-')
  const r = await runV4Case({caseId: 37, caseDir: publicCase(37), out: dir, mode: 'dry-run', config: {...SWEEP_CONFIG, model: 'sonnet'}, maxTurns: 1, startMcp: false})
  assert.equal(r.prepared.target, null)
  assert.equal(r.prepared.kind, 'decision')
  assert.deepEqual(r.prepared.targets, ['Claim', 'Counterexample'])
  const caseDoc = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'))
  assert.equal(caseDoc.target.process_only, false)
  assert.equal(caseDoc.target.mode, 'decision')
  assert.equal(caseDoc.target.claim, 'Claim')
  assert.equal(caseDoc.target.counterexample, 'Counterexample')
  assert.equal(caseDoc.target_mode, 'decision')
  assert.equal(caseDoc.decision_attempted, false)
  assert.equal(caseDoc.result, 'incomplete')
  const run = JSON.parse(fs.readFileSync(path.join(dir, 'run.json'), 'utf8'))
  assert.equal(run.target_mode, 'decision')
  assert.equal(run.process_only, false)
  assert.equal(run.result, 'incomplete')
  const reg = fs.readFileSync(path.join(dir, '01-intake/registration.md'), 'utf8')
  assert.match(reg, /AuditDecision/)
  assert.match(reg, /Claim/)
  assert.doesNotMatch(reg, /process-only。公开/)
})

test('same-directory rerun and --resume fail with a clear error', async (t) => {
  const dir = temp(t, 'v4case-rerun-')
  const options = {caseId: 29, caseDir: publicCase(29), out: dir, mode: 'dry-run' as const, config: SWEEP_CONFIG, maxTurns: 0, startMcp: false}
  await runV4Case(options)
  await assert.rejects(runV4Case(options), /already contains a completed run.*same-directory resume/)
  await assert.rejects(runV4Case({...options, resume: true}), /--resume is not supported/)
  const other = temp(t, 'v4case-nonempty-')
  fs.writeFileSync(path.join(other, 'leftover.txt'), 'partial\n')
  await assert.rejects(runV4Case({...options, out: other}), /already contains V4 run artifacts/)
})

test('fake transport exercises the full V4 capability matrix', async (t) => {
  const dir = temp(t, 'v4case-matrix-')
  const h1s = statementSha('h1 plan'), h2s = statementSha('h2 plan')
  const plan = (statement: string, name: string) => ({statement, representation: {name, definitions: ['def ' + name]}})
  const responses: Record<string, string[]> = {
    h1: [
      JSON.stringify({action: 'PUBLISH', plan: plan('h1 plan', 'route-a'), lean: 'import Problem\n\ntheorem h1_probe (n : Nat) : n = n := rfl\n', publish: {kind: 'lemma', summary: 'h1 lemma', visibility: 'H'}, demand: {statement: 'need a route-B bridge', purpose: 'connect the representations', acceptable_weakening: 'conditional is enough'}}),
      JSON.stringify({action: 'PROPOSE_H', lean: 'import Problem\n\ntheorem h1_bridge : 0 < 1 := by decide\n', publish: {kind: 'bridge', summary: 'h1 bridge', visibility: 'H'}, response: {supply: 'supply-0001', decision: 'accepted', reason: 'usable'}, h: {
        authors: ['h1', 'h2'], source_goals: [{seat: 'h1', goal_id: 'g1', statement_sha: h1s}, {seat: 'h2', goal_id: 'g2', statement_sha: h2s}],
        incompatibility: {kind: 'missing_bridge', evidence: ['artifact-h1-1']}, statement_lean: '∀ m : Nat, m = m',
        representation: {name: 'joint-bridge', definitions: ['def H']}, hypotheses: [],
        obligations: [{id: 'o1', statement: 'local bridge', status: 'local', evidence: 'turn-2'}],
        bridge_claim: 'claim-artifact-h1-3', novelty: {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'},
      }}),
      JSON.stringify({action: 'RETRACT', retract: {claim: 'claim-artifact-h1-1', reason: 'controlled counterexample'}}),
    ],
    h2: [
      JSON.stringify({action: 'OFFER', plan: plan('h2 plan', 'route-b'), lean: 'import Problem\n-- artifact-h1-1\ntheorem h2_probe : True := trivial\n', publish: {kind: 'lemma', summary: 'h2 lemma', visibility: 'H'}, offer: {demand: 'demand-0001', note: 'conditional bridge'}}),
      JSON.stringify({action: 'AMEND_H', lean: 'import Problem\n\ntheorem h1_probe (n : Nat) : n = n := rfl\n\ntheorem h2_dep (n : Nat) : n = n := h1_probe n\n', publish: {kind: 'lemma', summary: 'h2 depends on h1', visibility: 'H', deps: ['claim-artifact-h1-1']}, amend: {h: 'h-0001', diff: 'weaken the hypothesis', reason: 'conditional result'}}),
      JSON.stringify({action: 'PUBLISH', lean: 'import Problem\n-- failed route\ntheorem h2_fail : True := trivial\n', publish: {kind: 'lemma', summary: 'failed route', visibility: 'H', failed: true}}),
    ],
    h3: [
      JSON.stringify({action: 'MORE', plan: plan('h3 plan', 'route-c')}),
      JSON.stringify({action: 'ACCEPT_H', h: 'h-0001', lean: 'import Problem\ntheorem h3_check : True := trivial\n'}),
      JSON.stringify({action: 'SUBMIT', submit: {solution: 'import Problem\n\ntheorem solution : Target := by\n  trivial\n'}}),
    ],
    v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'checked H and the selected draft'})],
    r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'axioms and target shape checked'})],
    r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'independent review accepted'})],
    forkA: [JSON.stringify({action: 'SUBMIT', submit: {solution: 'import Problem\n\ntheorem solution : Target := by\n  trivial\n'}})],
    forkB: [JSON.stringify({action: 'SUBMIT', submit: {solution: 'import Problem\n\ntheorem solution : Target := by\n  trivial\n'}})],
    forkC: [JSON.stringify({action: 'MORE', notes: 'material unavailable'})],
  }
  const more = JSON.stringify({action: 'MORE', notes: 'fake'})
  for (const [seat, n] of [['s1', 4], ['i1', 2], ['i2', 2], ['f1', 2], ['f2', 2]] as const) responses[seat] = Array(n).fill(more)
  for (const b of ['forkA', 'forkB', 'forkC']) responses[b] = [responses[b][0], more, more]
  const fakeTurn: TurnFn = async (dir, _key, _model, input) => {
    const prompt = JSON.parse(input) as {seat: string, turn: string, fork?: {branch: string}}
    const key = prompt.fork ? 'fork' + prompt.fork.branch : prompt.seat
    const turn = Number(String(prompt.turn).split('/')[0])
    const text = responses[key]?.[turn - 1] ?? more
    const steps = path.join(dir, 'steps', '000001')
    fs.mkdirSync(steps, {recursive: true})
    fs.writeFileSync(path.join(steps, 'proof.json'), JSON.stringify({terminal: {value: {usage: {input_tokens: 10, output_tokens: 5, total_tokens: 15}}}}))
    return {text}
  }
  const fakeAudit: AuditFn = () => ({role: 'fake', work: null, compiled: true, hasSolution: true, solutionTypeOk: true, axioms: [], axiomsOk: true, pass: true, exitCode: 0, timeout: false, diagnostics: '', root: 'solution', type: 'Target', kernel: false})
  const fakeGate: GateFn = (_prepared, _work, out) => {
    fs.mkdirSync(out, {recursive: true})
    const result = {pass: true, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out}
    fs.writeFileSync(path.join(out, 'grade.json'), JSON.stringify(result))
    return result
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: dir, mode: 'dry-run', config: SWEEP_CONFIG,
    concurrency: 1, enableFork: true, startMcp: false, turnImpl: fakeTurn, auditImpl: fakeAudit, gateImpl: fakeGate,
    readLogs: {h1: [{at: '2026-01-01T00:00:00Z', tool: 'read_text_file', path: 'materials/artifact-h2-5.lean', bytes: 10}]},
  })
  const rows = new Map(r.audit.rows.map((x) => [x.capability, x]))
  for (const cap of ['independent_inputs', 'demand_channel', 'local_discovery', 'cross_representation', 'H_cocreation', 'evidence_dependency', 'collaboration_cost', 'counterfactual', 'delta', 'seat_manifests']) {
    assert.equal(rows.get(cap)?.pass, true, cap + ': ' + rows.get(cap)?.detail)
  }
  assert.equal(r.audit.pass, true)
  assert.equal(r.state.hs.length, 1)
  assert.equal(r.state.hs[0].status, 'accepted')
  assert.equal(r.state.demand.supplies[0].decision, 'accepted')
  assert.equal(r.state.claims.claims.some((x) => x.kind === 'bridge' && x.checker.pass), true)
  assert.equal(r.state.claims.claims.some((x) => x.status === 'unsupported'), true)
  assert(r.state.fork, 'fork should trigger at the first used handoff')
  assert.equal(r.state.forkResults.length, 3)
  assert.equal(r.state.forkResults.find((x) => x.branch === 'A')?.solved, true)
  assert.equal(r.state.forkResults.find((x) => x.branch === 'C')?.solved, false)
  assert.equal(r.state.selected?.target.pass, true)
  assert.equal(r.state.selected?.target.reviews.length, 2)
  assert.equal(r.state.selected?.target.replay, true)
  assert.equal(r.settlement.mathematics.pass, true)
  assert.equal(r.settlement.delta.delta_case, 1)
  const evidence = JSON.parse(fs.readFileSync(path.join(dir, '04-output/data/evidence.json'), 'utf8'))
  assert(evidence.handoffs.length > 0)
  assert.equal(evidence.fork_results.length, 3)
  const planTrack = evidence.propositions.find((p: {id: string}) => p.id === 'plan-h1')
  assert(planTrack?.first)
  assert.equal(planTrack?.superseded?.by, 'h-0001')
  const hTrack = evidence.propositions.find((p: {id: string}) => p.id === 'h-0001')
  assert(hTrack?.first)
  assert(evidence.propositions.some((p: {id: string, delivered: unknown}) => p.id === 'public-target' && p.delivered))
  for (const file of walk(dir)) {
    assert.doesNotMatch(file, /(^|\/)private(\/|$)|FINDINGS\.md|board\.html|\.archive/i, file)
    if (/REPORT\.md$/.test(file)) assert.ok(file === 'REPORT.md' || file === '04-output/REPORT.md', file)
  }
  assert.equal(promptLeak(JSON.stringify(r.state.prompts)), null)
})

test('negative and positive gates reject bad solutions when Lean is available', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, async (t) => {
  const dir = temp(t, 'v4case-gate-')
  const r = await runV4Case({caseId: 29, caseDir: publicCase(29), out: dir, mode: 'dry-run', config: SWEEP_CONFIG, maxTurns: 0, startMcp: false})
  const {negativeGateV4} = await import('../../scripts/case-gate.ts')
  const n = negativeGateV4(r.prepared, path.join(dir, 'neg'))
  assert.equal(n.pass, true, n.detail)
})

const MORE = JSON.stringify({action: 'MORE', notes: 'fixture'})
const tinyConfig = (caseId = 29, over: Partial<typeof SWEEP_CONFIG> = {}) => ({
  ...SWEEP_CONFIG, caseId,
  groups: {S: 1, I: 1, F: 1, H: 1},
  turns: {S: 1, I: 1, F: 1, H: 1},
  ...over,
})
const GOOD = 'import Problem\n\ntheorem solution : Target := by\n  trivial\n'
const BAD = 'import Problem\n\n-- bad draft\ntheorem solution : Target := by\n  trivial\n'
const contentGate = (predicate: (text: string) => boolean): GateFn => (_prepared, work, out) => {
  const text = fs.readFileSync(work, 'utf8')
  const pass = predicate(text)
  fs.mkdirSync(out, {recursive: true})
  const result = {pass, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out, reason: pass ? 'fixture pass' : 'fixture reject'}
  fs.writeFileSync(path.join(out, 'grade.json'), JSON.stringify(result))
  return result
}
const passAudit: AuditFn = () => ({role: 'fake', work: null, compiled: true, hasSolution: true, solutionTypeOk: true, axioms: [], axiomsOk: true, pass: true, exitCode: 0, timeout: false, diagnostics: '', root: 'solution', type: 'Target', kernel: false})
const decisionResponses = (verifier: 'ACCEPT' | 'REJECT', extra: Record<string, string[]> = {}): Record<string, string[]> => ({
  s1: [JSON.stringify({action: 'SUBMIT', submit: {solution: GOOD, notes: 'good'}})],
  i1: [MORE], f1: [MORE], h1: [MORE],
  v1: [JSON.stringify({action: 'VERIFY', decision: verifier, reasons: verifier === 'ACCEPT' ? 'exact target' : 'statement mismatch'})],
  r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'review one'})],
  r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'review two'})],
  ...extra,
})

test('verifier REJECT blocks proof; ACCEPT is required for proof and delivery events', async (t) => {
  const reject = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: temp(t, 'v4-v-reject-'), mode: 'dry-run',
    config: tinyConfig(), startMcp: false, responses: decisionResponses('REJECT'), gateImpl: contentGate((s) => s.includes('solution')),
  })
  assert.equal(reject.state.selected?.target.pass, true)
  assert.equal(reject.state.selected?.target.reviews.length, 2)
  assert.equal(reject.settlement.mathematics.pass, false)
  assert.equal(reject.settlement.delta.delta_case, 0)
  assert.equal(reject.state.verifier?.decision, 'REJECT')
  const rejectRun = JSON.parse(fs.readFileSync(path.join(reject.out, 'run.json'), 'utf8'))
  assert.equal(rejectRun.result, 'incomplete')
  assert.equal(rejectRun.verifier.decision, 'REJECT')
  assert.match(reject.settlement.mathematics.reason, /verifier rejected/)

  const accept = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: temp(t, 'v4-v-accept-'), mode: 'dry-run',
    config: tinyConfig(), startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: contentGate((s) => s.includes('solution')),
  })
  assert.equal(accept.settlement.mathematics.pass, true)
  assert.equal(accept.settlement.delta.delta_case, 1)
  const acceptRun = JSON.parse(fs.readFileSync(path.join(accept.out, 'run.json'), 'utf8'))
  assert.equal(acceptRun.result, 'proof')
  assert.equal(acceptRun.verifier.decision, 'ACCEPT')
  // Four events: the public target is first proposed, proved by a passing
  // gate, and delivered after verifier + reviews + replay. H/plan tracks only
  // gain superseded/proved evidence when the controller actually records it.
  const targetTrack = accept.state.propositions.find((p) => p.id === 'public-target')
  assert(targetTrack?.first)
  assert.equal(targetTrack?.proved?.root, 'solution')
  assert(targetTrack?.delivered)
  assert.deepEqual(targetTrack?.delivered?.reviews.length, 2)
  const evidence = JSON.parse(fs.readFileSync(path.join(accept.out, '04-output/data/evidence.json'), 'utf8'))
  assert(Array.isArray(evidence.propositions) && evidence.propositions.length > 0)
})

test('dry-run is hermetic: missing V/R responses never call the transport or MCP', async (t) => {
  const out = temp(t, 'v4-hermetic-')
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: true,
    // Only the research SUBMIT is scripted; V/R have no response and must use
    // deterministic synthetic rejections, not a real turn.
    responses: {s1: [JSON.stringify({action: 'SUBMIT', submit: {solution: GOOD}})], i1: [MORE], f1: [MORE], h1: [MORE]},
    gateImpl: contentGate((s) => s.includes('solution')),
  })
  assert.equal(r.state.verifier?.decision, 'REJECT')
  assert.match(r.state.verifier?.reasons ?? '', /dry-run/)
  assert.equal(r.settlement.mathematics.pass, false)
  for (const file of walk(out)) {
    assert.doesNotMatch(file, /created\.json$|\.read-log\.jsonl$|turn-failure\.json$/, file)
  }
})

test('a transient submit-gate failure is retried and a later bad draft cannot overwrite a good one', async (t) => {
  const out = temp(t, 'v4-selection-')
  let goodCalls = 0
  const gate: GateFn = (_prepared, work, dir) => {
    const text = fs.readFileSync(work, 'utf8')
    const isGood = text.includes('good') || text === GOOD
    const pass = isGood ? goodCalls++ >= 2 : false
    fs.mkdirSync(dir, {recursive: true})
    const result = {pass, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: pass ? 'recovered' : 'transient'}
    fs.writeFileSync(path.join(dir, 'grade.json'), JSON.stringify(result))
    return result
  }
  const responses: Record<string, string[]> = {
    s1: [
      JSON.stringify({action: 'SUBMIT', submit: {solution: GOOD, notes: 'good first'}}),
      JSON.stringify({action: 'SUBMIT', submit: {solution: BAD, notes: 'bad second'}}),
    ],
    i1: [MORE], f1: [MORE], h1: [MORE],
    v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
    r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
    r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run',
    config: tinyConfig(29, {turns: {S: 2, I: 1, F: 1, H: 1}}),
    startMcp: false, responses, gateImpl: gate,
  })
  assert.equal(r.state.drafts.length, 2)
  assert.equal(r.state.drafts[0].gate?.pass, false, 'submit-time transient failure')
  assert.equal(r.state.drafts[1].gate?.pass, false, 'later bad draft')
  assert.match(r.state.selected?.path ?? '', /s1-000001/)
  assert.equal(r.settlement.mathematics.pass, true)
  assert(r.state.selectionAttempts.some((a) => a.attempt > 1 && a.pass))
})

test('fork freezes at the handoff: C gets no handoff material and no post-handoff pool', async (t) => {
  const out = temp(t, 'v4-fork-snapshot-')
  const artifact = 'import Problem\n\ntheorem shared (n : Nat) : n = n := rfl\n'
  const responses: Record<string, string[]> = {
    h1: [
      JSON.stringify({action: 'PUBLISH', plan: {statement: 'h1 route', representation: {name: 'r1', definitions: ['def r1']}}, lean: artifact, publish: {kind: 'lemma', summary: 'shared lemma', visibility: 'H'}}),
      JSON.stringify({action: 'PUBLISH', plan: {statement: 'h1 later', representation: {name: 'r1', definitions: ['def r1']}}, lean: 'import Problem\n\ntheorem later_only (n : Nat) : n = n := rfl\n', publish: {kind: 'lemma', summary: 'post-handoff lemma', visibility: 'H'}}),
    ],
    h2: [
      JSON.stringify({action: 'SUBMIT', plan: {statement: 'h2 route', representation: {name: 'r2', definitions: ['def r2']}}, lean: 'import Problem\n\ntheorem shared (n : Nat) : n = n := rfl\n', submit: {solution: GOOD}}),
      MORE,
    ],
    s1: [MORE], i1: [MORE], f1: [MORE],
    v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
    r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
    r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
    forkA: [
      JSON.stringify({action: 'SUBMIT', submit: {solution: BAD}}),
      JSON.stringify({action: 'SUBMIT', submit: {solution: GOOD}}),
      MORE,
    ],
    forkB: [
      JSON.stringify({action: 'SUBMIT', submit: {solution: GOOD}}),
      JSON.stringify({action: 'SUBMIT', submit: {solution: BAD}}),
      MORE,
    ],
    forkC: [MORE, MORE, MORE],
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run',
    config: tinyConfig(29, {groups: {S: 1, I: 1, F: 1, H: 2}, turns: {S: 1, I: 1, F: 1, H: 2}, fork: {branches: 3, receiverTurns: 3}}),
    concurrency: 1, enableFork: true, startMcp: false, responses,
    auditImpl: passAudit,
    gateImpl: contentGate((s) => s.includes('good') || (s.includes('solution') && !s.includes('bad draft'))),
  })
  assert.equal(r.state.handoffs.length, 1, 'a redeclared artifact name is a real handoff')
  assert(r.state.forkSnapshot, 'handoff captured a freeze snapshot')
  const snap = r.state.forkSnapshot!
  const paths = snap.index.artifacts.map((a) => a.id)
  assert(paths.includes('artifact-h1-1'))
  assert(!snap.index.artifacts.some((a) => a.summary === 'post-handoff lemma'), 'snapshot precedes the later publication')
  assert(r.state.index.artifacts.some((a) => a.summary === 'post-handoff lemma'), 'the final pool does contain the later publication')
  const cMaterials = walk(path.join(out, '02-run/forks/C/seat')).filter((p) => p.startsWith('materials/'))
  const aMaterials = walk(path.join(out, '02-run/forks/A/seat')).filter((p) => p.startsWith('materials/'))
  assert(!cMaterials.some((p) => p.includes('artifact-h1-1')), 'C never receives the handoff artifact')
  assert(aMaterials.some((p) => p.includes('artifact-h1-1')), 'A receives the handoff artifact')
  // Branch A submits bad then good; every draft is gated, so the good one wins.
  assert.equal(r.state.forkResults.find((x) => x.branch === 'A')?.solved, true)
  // Branch B is good then bad; the later bad draft must not erase the pass.
  assert.equal(r.state.forkResults.find((x) => x.branch === 'B')?.solved, true)
  assert.equal(r.state.forkResults.find((x) => x.branch === 'C')?.solved, false)
  const cPrompt = JSON.parse(fs.readFileSync(path.join(out, '02-run/forks/C/prompts/000001.txt'), 'utf8'))
  assert(!JSON.stringify(cPrompt.visible?.pool ?? []).includes('artifact-h1-1'))
  assert(!JSON.stringify(cPrompt.visible?.pool ?? []).includes('later_only'))
})

test('a comment mention is not a handoff', async (t) => {
  const out = temp(t, 'v4-handoff-comment-')
  const responses: Record<string, string[]> = {
    h1: [JSON.stringify({action: 'PUBLISH', plan: {statement: 'h1 route', representation: {name: 'r1', definitions: ['def r1']}}, lean: 'import Problem\n\ntheorem shared (n : Nat) : n = n := rfl\n', publish: {kind: 'lemma', summary: 'shared', visibility: 'H'}})],
    h2: [JSON.stringify({action: 'SUBMIT', plan: {statement: 'h2 route', representation: {name: 'r2', definitions: ['def r2']}}, lean: 'import Problem\n-- artifact-h1-1\n-- theorem shared\ntheorem h2_only (n : Nat) : n = n := rfl\n', submit: {solution: GOOD}})],
    s1: [MORE], i1: [MORE], f1: [MORE],
    v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
    r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
    r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run',
    config: tinyConfig(29, {groups: {S: 1, I: 1, F: 1, H: 2}, turns: {S: 1, I: 1, F: 1, H: 1}}),
    concurrency: 1, enableFork: true, startMcp: false, responses,
    auditImpl: passAudit, gateImpl: contentGate((s) => s.includes('solution')),
  })
  assert.equal(r.state.handoffs.length, 0)
  assert.equal(r.state.forkSnapshot, null)
  assert.equal(r.state.fork, null)
})

test('prompt boundaries: no S/I pool, no R grade, H plans only from H seats', async (t) => {
  const matrix = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: temp(t, 'v4-prompts-'), mode: 'dry-run',
    config: tinyConfig(29, {groups: {S: 1, I: 1, F: 1, H: 2}, turns: {S: 2, I: 1, F: 1, H: 2}}),
    concurrency: 1, startMcp: false,
    responses: {
      s1: [MORE, MORE], i1: [MORE], f1: [MORE],
      h1: [
        JSON.stringify({action: 'PUBLISH', plan: {statement: 'h1', representation: {name: 'a', definitions: ['def a']}}, lean: 'import Problem\n\ntheorem h1_l (n : Nat) : n = n := rfl\n', publish: {kind: 'lemma', summary: 'h1', visibility: 'H'}}),
        MORE,
      ],
      h2: [
        JSON.stringify({action: 'SUBMIT', plan: {statement: 'h2', representation: {name: 'b', definitions: ['def b']}}, submit: {solution: GOOD}}),
        MORE,
      ],
      v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
      r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
      r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
    },
    auditImpl: passAudit, gateImpl: contentGate((s) => s.includes('solution')),
  })
  const sPrompt = JSON.parse(matrix.state.prompts.s1)
  assert.equal(sPrompt.visible.pool, undefined)
  const rPrompt = JSON.parse(matrix.state.prompts.r1)
  assert.equal(rPrompt.visible.pool, undefined)
  assert.doesNotMatch(JSON.stringify(rPrompt), /"grade"\s*:/)
  const hPrompt = JSON.parse(matrix.state.prompts.h1)
  assert((hPrompt.visible.plans ?? []).every((p: {seat: string}) => p.seat.startsWith('h')))
  assert((hPrompt.visible.claims ?? []).every((c: {author: string}) => c.author.startsWith('h')))
  const vPrompt = JSON.parse(matrix.state.prompts.v1)
  assert.equal(vPrompt.visible.plans, undefined)
  assert((vPrompt.visible.claims ?? []).every((c: {author: string}) => c.author.startsWith('h')))
  const rManifest = matrix.state.manifests.r1
  assert(rManifest.entries.some((e) => e.path === 'selected/Solution.lean'))
  assert(rManifest.entries.some((e) => e.path === 'selected/grade.json'))
  assert(!rManifest.entries.some((e) => e.path.startsWith('materials/')))
  assert(matrix.state.manifests.v1.entries.some((e) => e.path === 'selected/Solution.lean'))
  for (const id of ['s1', 'i1']) {
    assert(!matrix.state.manifests[id].entries.some((e) => e.path.startsWith('materials/') || e.path.startsWith('h/')))
  }
})

test('promptLeak is group-aware for the pool and gate grade', () => {
  assert.equal(promptLeak('{"visible":{"pool":[]}}', 'S'), 'pool summary')
  assert.equal(promptLeak('{"visible":{"pool":[]}}', 'I'), 'pool summary')
  assert.equal(promptLeak('{"grade":{"pass":true}}', 'R'), 'gate grade')
  assert.equal(promptLeak('{"visible":{"pool":[]}}', 'H'), null)
})

test('CLI rejects non-integer timeouts before starting a run', (t) => {
  const out = path.join(temp(t, 'v4-timeout-'), 'out')
  const previousFocus = process.env.EXPERIMENT_V4_FOCUS
  delete process.env.EXPERIMENT_V4_FOCUS
  t.after(() => {
    if (previousFocus === undefined) delete process.env.EXPERIMENT_V4_FOCUS
    else process.env.EXPERIMENT_V4_FOCUS = previousFocus
  })
  for (const flag of ['--turn-timeout-ms', '--case-timeout-ms']) {
    for (const bad of ['abc', '0', '-1', '1.5', 'NaN', 'Infinity']) {
      assert.throws(
        () => cli(['--mode', 'dry-run', '--case-id', '28', '--out', out, flag, bad]),
        (error: unknown) => error instanceof Error && error.message.includes(flag) && error.message.includes(bad),
      )
    }
  }
  assert.equal(fs.existsSync(out), false)
})

test('CLI rejects turn timeouts outside the controller range', (t) => {
  const out = path.join(temp(t, 'v4-timeout-range-'), 'out')
  const previousFocus = process.env.EXPERIMENT_V4_FOCUS
  delete process.env.EXPERIMENT_V4_FOCUS
  t.after(() => {
    if (previousFocus === undefined) delete process.env.EXPERIMENT_V4_FOCUS
    else process.env.EXPERIMENT_V4_FOCUS = previousFocus
  })
  for (const bad of ['1', '59999', '7200001', 'abc']) {
    assert.throws(
      () => cli(['--mode', 'dry-run', '--case-id', '28', '--out', out, '--turn-timeout-ms', bad]),
      (error: unknown) => error instanceof Error && error.message.includes('--turn-timeout-ms') && error.message.includes(bad),
    )
  }
  assert.equal(fs.existsSync(out), false)
})

test('audit receipt merge records target/axioms/branch/root/verdict', () => {
  const positive = mergeReceipt({target: 'Problem/Target', root: 'Submission/solution', axioms: ['propext'], graph: [{name: 'solution'}]}, 'kernel')
  assert.equal(positive.target, 'Problem/Target')
  assert.deepEqual(positive.axioms, ['propext'])
  assert.equal(positive.branch, null)
  assert.equal(positive.root, 'Submission/solution')
  assert.equal(positive.verdict, 'kernel')
  const decision = mergeReceipt({target: 'Problem/Claim', root: 'Submission/solution', axioms: [], branch: 'claim'}, 'decision')
  assert.equal(decision.branch, 'claim')
  assert.equal(decision.verdict, 'decision')
})

test('recordGrade never overwrites a sealed gate receipt', async (t) => {
  const out = temp(t, 'v4-grade-present-')
  const sealed = JSON.stringify({marker: 'sealed', pass: true}) + '\n'
  const gate: GateFn = (_prepared, _work, dir) => {
    fs.mkdirSync(dir, {recursive: true})
    fs.writeFileSync(path.join(dir, 'grade.json'), sealed, {mode: 0o444})
    return {pass: true, kind: 'kernel', target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: 'sealed gate'}
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  const file = path.join(out, '02-run/work/s1/turns/1/submit-gate/grade.json')
  assert.equal(fs.readFileSync(file, 'utf8'), sealed, 'the sealed receipt must survive recordGrade')
  assert.equal(r.state.errors.some((e) => e.error.startsWith('grade:')), false)
})

test('recordGrade writes a verdict-bearing summary when no gate receipt exists', async (t) => {
  const out = temp(t, 'v4-grade-written-')
  const gate: GateFn = (_prepared, _work, dir) => {
    fs.mkdirSync(dir, {recursive: true})
    return {pass: true, kind: 'kernel', target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: 'no receipt'}
  }
  await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  const grade = JSON.parse(fs.readFileSync(path.join(out, '02-run/work/s1/turns/1/submit-gate/grade.json'), 'utf8'))
  assert.equal(grade.verdict, 'kernel')
  assert.equal(grade.target, 'Target')
  assert.deepEqual(grade.axioms, [])
})

test('grade write failures are errors and never pollute turn_failures', async (t) => {
  const out = temp(t, 'v4-grade-error-count-')
  const gate: GateFn = (_prepared, _work, dir) => {
    fs.mkdirSync(dir, {recursive: true})
    // A file where the gate wants a directory makes every grade write fail.
    const blocked = path.join(dir, 'blocked')
    fs.writeFileSync(blocked, 'not a directory\n')
    return {pass: true, kind: 'kernel', target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: path.join(blocked, 'check'), reason: 'unwritable grade'}
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  assert.equal(r.state.turnFailures, 0)
  assert(r.state.errors.some((e) => e.error.startsWith('grade:')), 'grade failure is recorded as an error')
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.counts.turn_failures, 0)
  assert.equal(run.counts.errors, r.state.errors.length)
  assert(run.counts.errors > 0)
})

test('kernel gate grade.json carries target/axioms/verdict', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, (t) => {
  // Use a genuinely provable synthetic Target. The archived Case 29 Target is
  // non-trivial, so a `trivial` fixture would fail before writing a receipt.
  const fixture = positiveCase(t, 'v4-grade-lean-', 'True')
  const out = path.join(fixture.root, 'out')
  const prepared = prepareV4Case(fixture.dir, path.join(out, 'case'), 29)
  const work = path.join(out, 'good.lean')
  fs.writeFileSync(work, 'import Problem\n\ntheorem solution : Target := by\n  trivial\n')
  const result = gateV4Case(prepared, work, out)
  assert.equal(result.pass, true, result.reason)
  const grade = JSON.parse(fs.readFileSync(path.join(out, 'check', 'grade.json'), 'utf8'))
  assert.equal(grade.pass, true)
  assert.equal(grade.verdict, 'kernel')
  assert.equal(grade.target, 'Problem/Target')
  assert.equal(grade.root, 'Submission/solution')
  assert.ok(Array.isArray(grade.axioms))
  assert.equal(grade.audit?.verdict, 'kernel')
})

test('failed kernel gate grade.json is self-describing and still fails closed', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, (t) => {
  const fixture = positiveCase(t, 'v4-grade-fail-', 'False')
  const out = path.join(fixture.root, 'out')
  const prepared = prepareV4Case(fixture.dir, path.join(out, 'case'), 29)
  const work = path.join(out, 'bad.lean')
  fs.writeFileSync(work, 'import Problem\n\ntheorem solution : Target := by\n  trivial\n')
  const result = gateV4Case(prepared, work, out)
  assert.equal(result.pass, false)
  const grade = JSON.parse(fs.readFileSync(path.join(out, 'check', 'grade.json'), 'utf8'))
  assert.equal(grade.pass, false)
  assert.equal(grade.kind, 'formal-check-only')
  assert.equal(grade.verdict, 'kernel')
  assert.equal(grade.target, 'Problem/Target')
  assert.equal(grade.root, 'Submission/solution')
  assert.equal('branch' in grade, false, 'an unknown branch is omitted, not invented')
  assert.equal(fs.existsSync(path.join(out, 'check', 'audit.json')), false)
})

test('independentReviewPass requires distinct per-seat checks and grade digests', () => {
  const solution = 'a'.repeat(64)
  const seat = (n: number) => ({check: '/checks/' + n, grade_sha256: String(n).repeat(64).slice(0, 64), solution_sha256: solution, pass: true, target: 'Target'})
  assert.equal(independentReviewPass({r1: seat(1), r2: seat(2)}, solution), true)
  assert.equal(independentReviewPass({r1: seat(1)}, solution), false, 'one seat is not enough')
  assert.equal(independentReviewPass({r1: seat(1), r2: {...seat(2), check: '/checks/1'}}, solution), false, 'copied check dir fails')
  assert.equal(independentReviewPass({r1: seat(1), r2: {...seat(2), check: '/checks/1/'}}, solution), false, 'trailing slash is the same directory')
  assert.equal(independentReviewPass({r1: seat(1), r2: {...seat(2), grade_sha256: seat(1).grade_sha256}}, solution), false, 'copied grade fails')
  assert.equal(independentReviewPass({r1: seat(1), r2: {...seat(2), solution_sha256: 'b'.repeat(64)}}, solution), false, 'stale artifact fails')
})

test('independentReviewPass normalizes check paths before uniqueness', () => {
  const solution = 'a'.repeat(64)
  const review = (check: string, grade: string) => ({check, grade_sha256: grade.repeat(64), solution_sha256: solution, pass: true, target: 'Target'})
  assert.equal(independentReviewPass({r1: review('/checks/1', '1'), r2: review('/checks/1/', '2')}, solution), false, 'trailing slash is the same directory')
  assert.equal(independentReviewPass({r1: review('/checks/1', '1'), r2: review('/checks/2/', '2')}, solution), true, 'distinct directories pass')
})

test('each V/R seat rechecks the selected artifact in its own directory', async (t) => {
  const out = temp(t, 'v4-seat-checks-')
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: contentGate((s) => s.includes('solution')),
  })
  const ids = ['v1', 'r1', 'r2'] as const
  const selectedSha = r.state.selected?.sha256
  assert.ok(selectedSha)
  for (const id of ids) {
    const check = r.state.reviewChecks[id]
    assert.equal(check.pass, true, id)
    assert.equal(check.solution_sha256, selectedSha, id)
    assert.match(check.grade_sha256, /^[a-f0-9]{64}$/, id)
    const grade = r.state.manifests[id].entries.find((e) => e.path === 'selected/grade.json')
    assert.equal(grade?.sha256, check.grade_sha256, id + ' copies its own grade')
  }
  assert.equal(new Set(ids.map((id) => r.state.reviewChecks[id].check)).size, ids.length)
  assert.equal(new Set(ids.map((id) => r.state.reviewChecks[id].grade_sha256)).size, ids.length)
  assert.equal(r.settlement.mathematics.pass, true)
  const track = r.state.propositions.find((p) => p.id === 'public-target')
  assert.equal(track?.delivered?.reproved, undefined, 'the same artifact is not a reproof')
})

test('a gate that returns one shared out for every seat fails mathPass', async (t) => {
  const out = temp(t, 'v4-shared-grade-')
  const shared = path.join(out, '02-run', 'legacy-shared-check')
  const gate: GateFn = (_prepared, _work, _dir) => {
    fs.mkdirSync(shared, {recursive: true})
    const result = {pass: true, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: shared, reason: 'legacy copy'}
    fs.writeFileSync(path.join(shared, 'grade.json'), JSON.stringify(result))
    return result
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  const checks = Object.values(r.state.reviewChecks)
  assert.equal(new Set(checks.map((c) => c.check)).size, 1)
  assert.equal(new Set(checks.map((c) => c.grade_sha256)).size, 1)
  assert.equal(r.settlement.mathematics.pass, false)
  assert.equal(r.settlement.mathematics.reason.includes('verifier'), false)
})

test('a failed per-seat gate blocks mathPass even when the reviewer reply says ACCEPT', async (t) => {
  const out = temp(t, 'v4-r2-gate-fail-')
  const gate: GateFn = (_prepared, _work, dir) => {
    const pass = !dir.endsWith(path.join('reviews', 'r2'))
    fs.mkdirSync(dir, {recursive: true})
    const result = {pass, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: pass ? 'check passed' : 'r2 check failed'}
    fs.writeFileSync(path.join(dir, 'grade.json'), JSON.stringify(result))
    return result
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  assert.equal(r.state.reviewChecks.r1.pass, true)
  assert.equal(r.state.reviewChecks.r2.pass, false)
  assert.deepEqual(r.state.selected?.target.reviews, ['r1'])
  assert.equal(r.settlement.mathematics.pass, false)
  assert.equal(r.state.selectionAttempts.some((a) => a.stage === 'replay'), false, 'replay is skipped without two passing seats')
})

test('v1 ACCEPT text cannot bypass a failed v1 per-seat gate', async (t) => {
  const out = temp(t, 'v4-v1-gate-fail-')
  const gate: GateFn = (_prepared, _work, dir) => {
    const pass = !dir.endsWith(path.join('verify', 'v1'))
    fs.mkdirSync(dir, {recursive: true})
    const result = {pass, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: pass ? 'check passed' : 'v1 check failed'}
    fs.writeFileSync(path.join(dir, 'grade.json'), JSON.stringify(result))
    return result
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses: decisionResponses('ACCEPT'), gateImpl: gate,
  })
  assert.equal(r.state.verifier?.decision, 'ACCEPT', 'the verifier text still says ACCEPT')
  assert.equal(r.state.reviewChecks.v1.pass, false)
  assert.equal(r.state.reviewChecks.r1.pass, true)
  assert.equal(r.state.reviewChecks.r2.pass, true)
  assert.equal(r.settlement.mathematics.pass, false)
  assert.equal(r.state.selected?.target.replay, false)
  assert.equal(fs.existsSync(path.join(out, '03-review', 'replay')), false, 'no replay without a passing v1 gate')
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.result, 'incomplete')
  assert.match(r.settlement.mathematics.reason, /verifier ACCEPT is not backed/)
})

test('targetCheck rejects an ACCEPT verifier whose per-seat recheck failed', () => {
  const solution = 'a'.repeat(64)
  const target = {
    path: 'selected/Solution.lean', sha256: solution, kind: 'kernel' as const, pass: true,
    target: 'Target', root: 'solution', axioms: [], reviews: ['r1', 'r2'], replay: true,
    reviewChecks: {
      v1: {check: '/checks/1', grade_sha256: '1'.repeat(64), solution_sha256: solution, pass: false, target: 'Target'},
      r1: {check: '/checks/2', grade_sha256: '2'.repeat(64), solution_sha256: solution, pass: true, target: 'Target'},
      r2: {check: '/checks/3', grade_sha256: '3'.repeat(64), solution_sha256: solution, pass: true, target: 'Target'},
    },
    verifier: {seat: 'v1', decision: 'ACCEPT' as const, reasons: 'text accept'},
  }
  assert.equal(targetCheck(target).pass, false)
  assert.match(targetCheck(target).detail, /verifier ACCEPT/)
  assert.equal(targetCheck({...target, verifier: undefined}).pass, false, 'a missing decision fails closed when v1 evidence exists')
  target.reviewChecks.v1.pass = true
  assert.equal(targetCheck(target).pass, true)
})

test('proved and delivered carry hashes and mark a different delivered artifact as reproved', async (t) => {
  const out = temp(t, 'v4-proved-hash-')
  const first = 'import Problem\n\n-- i1 proof first\n\ntheorem solution : Target := by\n  trivial\n'
  const selected = 'import Problem\n\n-- s1 proof selected later\n\ntheorem solution : Target := by\n  trivial\n'
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run',
    config: tinyConfig(29, {turns: {S: 2, I: 1, F: 1, H: 1}}),
    startMcp: false, gateImpl: contentGate((s) => s.includes('solution')),
    responses: {
      s1: [MORE, JSON.stringify({action: 'SUBMIT', submit: {solution: selected}})],
      i1: [JSON.stringify({action: 'SUBMIT', submit: {solution: first}})],
      f1: [MORE], h1: [MORE],
      v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
      r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
      r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
    },
  })
  assert.equal(r.settlement.mathematics.pass, true)
  const track = r.state.propositions.find((p) => p.id === 'public-target')
  assert.equal(track?.proved?.sha256, sha256(first))
  assert.equal(track?.delivered?.sha256, sha256(selected))
  assert.notEqual(track?.proved?.sha256, track?.delivered?.sha256)
  assert.match(track?.proved?.path ?? '', /i1-/)
  assert.match(track?.proved?.check ?? '', /i1/)
  assert.match(track?.delivered?.path ?? '', /s1-/)
  assert.equal(track?.delivered?.reproved, true)
  assert.equal(track?.first?.artifact_sha, r.prepared.publicProblem)
})

test('a passing per-seat check does not replace a reviewer REJECT decision', async (t) => {
  const out = temp(t, 'v4-r2-review-reject-')
  const responses = decisionResponses('ACCEPT', {
    r2: [JSON.stringify({action: 'REVIEW', decision: 'REJECT', reasons: 'statement mismatch'})],
  })
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: tinyConfig(),
    startMcp: false, responses, gateImpl: contentGate((s) => s.includes('solution')),
  })
  assert.equal(r.state.reviewChecks.r2.pass, true, 'deterministic recheck still passed')
  assert.deepEqual(r.state.selected?.target.reviews, ['r1'])
  assert.equal(r.settlement.mathematics.pass, false)
})

test('replay fallback rebuilds V/R evidence for the replacement artifact and fails closed', async (t) => {
  const out = temp(t, 'v4-fallback-evidence-')
  const first = 'import Problem\n\n-- i1 alternate proof\n\ntheorem solution : Target := by\n  trivial\n'
  const selected = 'import Problem\n\n-- s1 initially selected\n\ntheorem solution : Target := by\n  trivial\n'
  const gate: GateFn = (_prepared, _work, dir) => {
    const pass = !/(?:replay|replay-retry)$/.test(dir)
    fs.mkdirSync(dir, {recursive: true})
    const result = {pass, kind: 'kernel' as const, target: 'Target', branch: null, root: 'solution', axioms: [], reviews: [], replay: false, out: dir, reason: pass ? 'gate passed' : 'replay failed'}
    fs.writeFileSync(path.join(dir, 'grade.json'), JSON.stringify(result))
    return result
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run',
    config: tinyConfig(29, {turns: {S: 2, I: 1, F: 1, H: 1}}),
    startMcp: false, gateImpl: gate,
    responses: {
      s1: [MORE, JSON.stringify({action: 'SUBMIT', submit: {solution: selected}})],
      i1: [JSON.stringify({action: 'SUBMIT', submit: {solution: first}})],
      f1: [MORE], h1: [MORE],
      v1: [JSON.stringify({action: 'VERIFY', decision: 'ACCEPT', reasons: 'exact'})],
      r1: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'one'})],
      r2: [JSON.stringify({action: 'REVIEW', decision: 'ACCEPT', reasons: 'two'})],
    },
  })
  assert.equal(r.state.selected?.path.endsWith('i1-000001.lean'), true, 'fallback selected the alternate artifact')
  assert.equal(r.state.selected?.sha256, sha256(first))
  assert.equal(r.state.selectionAttempts.some((a) => a.stage === 'fallback' && a.pass), true)
  assert.match(r.state.verifier?.reasons ?? '', /stale/)
  assert.equal(r.state.selected?.target.reviews.length, 0)
  assert.equal(r.settlement.mathematics.pass, false)
  for (const id of ['v1', 'r1', 'r2']) {
    assert.equal(r.state.reviewChecks[id].solution_sha256, sha256(first), id + ' was rechecked on the replacement')
  }
  const stale = JSON.parse(fs.readFileSync(path.join(out, '03-review/stale-after-fallback.json'), 'utf8'))
  assert.equal(stale.previous?.sha256, sha256(selected))
  assert.equal(stale.selected?.sha256, sha256(first))
  assert.equal(stale.verifier?.decision, 'ACCEPT')
})

// One research seat, one turn: retry tests exercise exactly one TurnFn call
// site and never start MCP, Lean or a network turn.
const soloConfig = (caseId = 29) => ({
  ...SWEEP_CONFIG, caseId,
  groups: {S: 1, I: 0, F: 0, H: 0},
  turns: {S: 1, I: 1, F: 1, H: 1},
  balanced: false,
})

const turnJson = (out: string, seat = 's1', turn = 1) =>
  path.join(out, '02-run', 'native', seat, String(turn).padStart(6, '0'))

test('poll timeout resumes once with the same dir/key/prompt and records attempts', async (t) => {
  const out = temp(t, 'v4-resume-poll-')
  const calls: Array<{dir: string, key: string, prompt: string}> = []
  const turnImpl: TurnFn = async (dir, key, _model, prompt) => {
    calls.push({dir, key, prompt})
    if (calls.length === 1) throw new Error('swarm: poll timeout, resume the same key')
    return {text: MORE}
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].key, calls[1].key, 'resume must reuse the same key')
  assert.equal(calls[0].dir, calls[1].dir, 'resume must reuse the same turn directory')
  assert.equal(calls[0].prompt, calls[1].prompt, 'resume must reuse the same prompt')
  assert.equal(r.state.turns.length, 1)
  assert.equal(r.state.turns[0].status, 'completed')
  assert.equal(r.state.turns[0].attempts, 2)
  const dir = turnJson(out)
  assert.equal(fs.existsSync(path.join(dir, 'turn-failure.json')), false, 'a successful resume writes no turn-failure')
  const resume = fs.readFileSync(path.join(dir, 'resume.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(resume.length, 1)
  assert.equal(resume[0].attempt, 2)
  assert.equal(resume[0].kind, 'poll_timeout')
  const timing = JSON.parse(fs.readFileSync(path.join(dir, 'timing.json'), 'utf8'))
  assert.equal(timing.attempts, 2)
  assert.equal(typeof timing.first_attempt_ms, 'number')
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.counts.turn_failures, 0, 'a recovered turn is not a turn failure')
})

test('no-final-answer resumes once after a short wait and records the kind', async (t) => {
  const out = temp(t, 'v4-resume-final-')
  const calls: Array<{dir: string, key: string, prompt: string}> = []
  const turnImpl: TurnFn = async (dir, key, _model, prompt) => {
    calls.push({dir, key, prompt})
    if (calls.length === 1) throw new Error('swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0')
    return {text: MORE}
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].key, calls[1].key)
  assert.equal(calls[0].dir, calls[1].dir)
  assert.equal(calls[0].prompt, calls[1].prompt)
  assert.equal(r.state.turns[0].status, 'completed')
  assert.equal(r.state.turns[0].attempts, 2)
  const dir = turnJson(out)
  assert.equal(fs.existsSync(path.join(dir, 'turn-failure.json')), false)
  const resume = fs.readFileSync(path.join(dir, 'resume.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(resume.length, 1)
  assert.equal(resume[0].attempt, 2)
  assert.equal(resume[0].kind, 'no_final_answer')
})

test('two no-final-answer turns keep kind no_final_answer with attempts 2', async (t) => {
  const out = temp(t, 'v4-resume-final-fail-')
  const calls: Array<{dir: string, key: string, prompt: string}> = []
  const turnImpl: TurnFn = async (dir, key, _model, prompt) => {
    calls.push({dir, key, prompt})
    throw new Error('swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0')
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].key, calls[1].key)
  assert.equal(r.state.turns.length, 1)
  assert.equal(r.state.turns[0].status, 'failed')
  assert.equal(r.state.turns[0].attempts, 2)
  const dir = turnJson(out)
  const failures = walk(out).filter((file) => file.endsWith('turn-failure.json'))
  assert.deepEqual(failures, ['02-run/native/s1/000001/turn-failure.json'])
  const failure = JSON.parse(fs.readFileSync(path.join(dir, 'turn-failure.json'), 'utf8'))
  assert.equal(failure.kind, 'no_final_answer')
  assert.equal(failure.attempts, 2)
})

test('two poll timeouts write exactly one final turn-failure with kind and attempts', async (t) => {
  const out = temp(t, 'v4-resume-fail-')
  const calls: Array<{dir: string, key: string, prompt: string}> = []
  const turnImpl: TurnFn = async (dir, key, _model, prompt) => {
    calls.push({dir, key, prompt})
    throw new Error('swarm: poll timeout, resume the same key')
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl,
  })
  assert.equal(calls.length, 2, 'one initial attempt plus exactly one resume')
  assert.equal(calls[0].key, calls[1].key)
  assert.equal(calls[0].dir, calls[1].dir)
  assert.equal(calls[0].prompt, calls[1].prompt)
  assert.equal(r.state.turns.length, 1)
  assert.equal(r.state.turns[0].status, 'failed')
  assert.equal(r.state.turns[0].attempts, 2)
  const dir = turnJson(out)
  const failures = walk(out).filter((file) => file.endsWith('turn-failure.json'))
  assert.deepEqual(failures, ['02-run/native/s1/000001/turn-failure.json'])
  const failure = JSON.parse(fs.readFileSync(path.join(dir, 'turn-failure.json'), 'utf8'))
  assert.equal(failure.kind, 'poll_timeout')
  assert.equal(failure.attempts, 2)
  const resume = fs.readFileSync(path.join(dir, 'resume.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(resume.length, 1, 'only the first failure is followed by a resume record')
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.counts.turn_failures, 1, 'turn_failures counts final failures only')
})

test('resume budget is capped by the configured turn timeout', async (t) => {
  const out = temp(t, 'v4-resume-cap-')
  const deadlines: number[] = []
  const turnImpl: TurnFn = async (_dir, _key, _model, _prompt, opts) => {
    deadlines.push(opts.deadlineMs ?? -1)
    if (deadlines.length === 1) throw new Error('swarm: poll timeout, resume the same key')
    return {text: MORE}
  }
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl, turnTimeoutMs: 60000,
  })
  assert.equal(deadlines.length, 2)
  assert.ok(deadlines[1] <= 60000, `resume budget ${deadlines[1]} exceeds the configured 60000ms`)
  assert.equal(r.state.turns[0].status, 'completed')
  assert.equal(r.state.turns[0].attempts, 2)
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.turn_timeout_ms, 60000)
})

test('the no-final-answer wait never overruns a short case deadline', async (t) => {
  const out = temp(t, 'v4-case-deadline-')
  let calls = 0
  const turnImpl: TurnFn = async () => {
    calls++
    throw new Error('swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0')
  }
  const started = Date.now()
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl, caseTimeoutMs: 1200, turnTimeoutMs: 60000,
  })
  const elapsed = Date.now() - started
  assert.equal(calls, 1, 'no resume without enough case-clock budget')
  assert.ok(elapsed <= 1200 + 750, `run took ${elapsed}ms for a 1200ms case deadline`)
  assert.equal(r.state.timeCap, false, 'skipping the resume is not a case-time cap')
  assert.equal(r.state.turnFailures, 1)
  const run = JSON.parse(fs.readFileSync(path.join(out, 'run.json'), 'utf8'))
  assert.equal(run.counts.turn_failures, 1)
})

test('turn deadline defaults to 30 minutes and honours an explicit override', async (t) => {
  const deadlines: number[] = []
  const turnImpl: TurnFn = async (_dir, _key, _model, _prompt, opts) => {
    deadlines.push(opts.deadlineMs ?? -1)
    return {text: MORE}
  }
  const def = temp(t, 'v4-deadline-default-')
  await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: def, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl,
  })
  assert.equal(deadlines[0], DEFAULT_TURN_TIMEOUT_MS)
  const defRun = JSON.parse(fs.readFileSync(path.join(def, 'run.json'), 'utf8'))
  assert.equal(defRun.turn_timeout_ms, DEFAULT_TURN_TIMEOUT_MS)
  assert.equal(defRun.turn_timeout_source, 'default')

  const over = temp(t, 'v4-deadline-override-')
  await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: over, mode: 'dry-run', config: soloConfig(),
    maxTurns: 1, startMcp: false, turnImpl, turnTimeoutMs: 60000,
  })
  assert.equal(deadlines[1], 60000)
  const overRun = JSON.parse(fs.readFileSync(path.join(over, 'run.json'), 'utf8'))
  assert.equal(overRun.turn_timeout_ms, 60000)
  assert.equal(overRun.turn_timeout_source, 'cli')
})

test('CLI records turn_timeout_ms and source with CLI > env > default', async (t) => {
  const names = ['EXPERIMENT_V4_TURN_TIMEOUT_MS', 'EXPERIMENT_V4_FOCUS', 'MINI_MODEL'] as const
  const previous = new Map(names.map((name) => [name, process.env[name]]))
  for (const name of names) delete process.env[name]
  t.after(() => {
    for (const name of names) {
      const value = previous.get(name)
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  const cliOut = temp(t, 'v4-cli-timeout-flag-')
  await cli(['--mode', 'dry-run', '--case-id', '29', '--case', publicCase(29), '--seat', 's1', '--turns', '1', '--out', cliOut, '--turn-timeout-ms', '60000'])
  const cliRun = JSON.parse(fs.readFileSync(path.join(cliOut, 'run.json'), 'utf8'))
  assert.equal(cliRun.turn_timeout_ms, 60000)
  assert.equal(cliRun.turn_timeout_source, 'cli')

  const envOut = temp(t, 'v4-cli-timeout-env-')
  process.env.EXPERIMENT_V4_TURN_TIMEOUT_MS = '120000'
  await cli(['--mode', 'dry-run', '--case-id', '29', '--case', publicCase(29), '--seat', 's1', '--turns', '1', '--out', envOut])
  const envRun = JSON.parse(fs.readFileSync(path.join(envOut, 'run.json'), 'utf8'))
  assert.equal(envRun.turn_timeout_ms, 120000)
  assert.equal(envRun.turn_timeout_source, 'env')
})

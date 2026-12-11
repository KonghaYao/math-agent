import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {runV4Case, cli, type GateFn, type AuditFn, type TurnFn} from '../../scripts/run-v4-case.ts'
import {detectTarget} from '../../scripts/target-case.ts'
import {SWEEP_CONFIG} from '../../src/lab/coop/seats.ts'
import {statementSha} from '../../src/lab/coop/cocreate.ts'
import {promptLeak} from '../../src/lab/coop/audit.ts'

const repo = path.resolve(import.meta.dirname, '../../..')
const publicCase = (n: number) => path.join(repo, '.archive', String(n), 'public')
const hasLean = spawnSync(process.env.LEAN ?? 'lean', ['--version'], {encoding: 'utf8'}).status === 0

function temp(t: {after: (fn: () => void) => void}, name: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name))
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}))
  return dir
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

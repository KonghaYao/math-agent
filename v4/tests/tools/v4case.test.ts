import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {runV4Case, type GateFn, type AuditFn, type TurnFn} from '../../scripts/run-v4-case.ts'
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
  assert.equal(c37.processOnly, true)
  assert.equal(c37.claim, 'Claim')
  assert.equal(c37.counterexample, 'Counterexample')
  const c28 = detectTarget(publicCase(28), 28)
  assert.equal(c28.target, null)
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

test('dry-run 37 is process-only and records public Claim/Counterexample', async (t) => {
  const dir = temp(t, 'v4case37-')
  const r = await runV4Case({caseId: 37, caseDir: publicCase(37), out: dir, mode: 'dry-run', config: SWEEP_CONFIG, maxTurns: 1, startMcp: false})
  assert.equal(r.prepared.target, null)
  assert.equal(r.prepared.kind, 'process-only')
  const caseDoc = JSON.parse(fs.readFileSync(path.join(dir, 'case.json'), 'utf8'))
  assert.equal(caseDoc.target.process_only, true)
  assert.equal(caseDoc.target.claim, 'Claim')
  assert.equal(caseDoc.target.counterexample, 'Counterexample')
  assert.equal(caseDoc.result, 'process-only')
  const reg = fs.readFileSync(path.join(dir, '01-intake/registration.md'), 'utf8')
  assert.match(reg, /process-only/)
  assert.match(reg, /Claim/)
})

test('fake transport exercises the full V4 capability matrix', async (t) => {
  const dir = temp(t, 'v4case-matrix-')
  const h1s = statementSha('h1 plan'), h2s = statementSha('h2 plan')
  const plan = (statement: string, name: string) => ({statement, representation: {name, definitions: ['def ' + name]}})
  const responses: Record<string, string[]> = {
    h1: [
      JSON.stringify({action: 'PUBLISH', plan: plan('h1 plan', 'route-a'), lean: 'import Problem\n-- artifact-h1-1\ntheorem h1_probe : True := trivial\n', publish: {kind: 'lemma', summary: 'h1 lemma', visibility: 'H'}, demand: {statement: 'need a route-B bridge', purpose: 'connect the representations', acceptable_weakening: 'conditional is enough'}}),
      JSON.stringify({action: 'PROPOSE_H', lean: 'import Problem\ntheorem h1_bridge : True := trivial\n', publish: {kind: 'bridge', summary: 'h1 bridge', visibility: 'H'}, response: {supply: 'supply-0001', decision: 'accepted', reason: 'usable'}, h: {
        authors: ['h1', 'h2'], source_goals: [{seat: 'h1', goal_id: 'g1', statement_sha: h1s}, {seat: 'h2', goal_id: 'g2', statement_sha: h2s}],
        incompatibility: {kind: 'missing_bridge', evidence: ['artifact-h1-1']}, statement_lean: 'H: joint bridge proposition',
        representation: {name: 'joint-bridge', definitions: ['def H']}, hypotheses: [],
        obligations: [{id: 'o1', statement: 'local bridge', status: 'local', evidence: 'turn-2'}],
        bridge_claim: 'claim-artifact-h1-3', novelty: {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'},
      }}),
      JSON.stringify({action: 'RETRACT', retract: {claim: 'claim-artifact-h1-1', reason: 'controlled counterexample'}}),
    ],
    h2: [
      JSON.stringify({action: 'OFFER', plan: plan('h2 plan', 'route-b'), lean: 'import Problem\n-- artifact-h1-1\ntheorem h2_probe : True := trivial\n', publish: {kind: 'lemma', summary: 'h2 lemma', visibility: 'H'}, offer: {demand: 'demand-0001', note: 'conditional bridge'}}),
      JSON.stringify({action: 'AMEND_H', lean: 'import Problem\n-- uses artifact-h1-1\ntheorem h2_dep : True := trivial\n', publish: {kind: 'lemma', summary: 'h2 depends on h1', visibility: 'H', deps: ['claim-artifact-h1-1']}, amend: {h: 'h-0001', diff: 'weaken the hypothesis', reason: 'conditional result'}}),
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
  const fakeTurn: TurnFn = async () => ({text: more})
  const fakeAudit: AuditFn = () => ({role: 'fake', work: null, compiled: true, hasSolution: true, solutionTypeOk: true, axioms: [], axiomsOk: true, pass: true, exitCode: 0, timeout: false, diagnostics: '', root: 'solution', type: 'Target', kernel: false})
  const fakeGate: GateFn = (_prepared, _work, out) => ({pass: true, kind: 'kernel', target: 'Target', root: 'solution', axioms: [], reviews: [], replay: false, out})
  const r = await runV4Case({
    caseId: 29, caseDir: publicCase(29), out: dir, mode: 'dry-run', config: SWEEP_CONFIG,
    concurrency: 1, enableFork: true, startMcp: false, responses, turnImpl: fakeTurn, auditImpl: fakeAudit, gateImpl: fakeGate,
    readLogs: {h1: [{at: '2026-01-01T00:00:00Z', tool: 'read_text_file', path: 'materials/artifact-h2-5.lean', bytes: 10}]},
  })
  const rows = new Map(r.audit.rows.map((x) => [x.capability, x]))
  for (const cap of ['independent_inputs', 'demand_channel', 'local_discovery', 'cross_representation', 'H_cocreation', 'evidence_dependency', 'collaboration_cost', 'counterfactual', 'delta']) {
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

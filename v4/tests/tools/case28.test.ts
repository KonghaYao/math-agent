import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {runCase28, type TurnFn} from '../../scripts/run-case28-v4.ts'
import {hGate, statementSha} from '../../src/lab/coop/cocreate.ts'
import {promptLeak} from '../../src/lab/coop/audit.ts'

const publicCase = path.resolve(import.meta.dirname, '../../../.archive/28/public')
function walk(root: string, rel = ''): string[] {
  return fs.readdirSync(path.join(root, rel), {withFileTypes: true}).flatMap((e) => {
    const r = rel ? rel + '/' + e.name : e.name
    return e.isDirectory() ? walk(root, r) : [r]
  })
}

const fakeTurn: TurnFn = async (_dir, _key, _model, input) => {
  const prompt = JSON.parse(input) as {seat: string}
  const plan = (statement: string, name: string) => ({statement, representation: {name, definitions: ['def ' + name]}})
  const base = {notes: 'fake transport', action: 'MORE'}
  if (prompt.seat === 'h1') {
    return {text: JSON.stringify({
      ...base, action: 'PROPOSE_H',
      plan: plan('h1 route: lattice count', 'lattice-count'),
      lean: 'import Problem\n\ntheorem h1_partial : True := trivial\n',
      publish: {kind: 'lemma', summary: 'h1 partial count', visibility: 'H'},
      demand: {statement: 'need a bridge from counts to links', purpose: 'connect the two local results', acceptable_weakening: 'a conditional bridge is enough'},
      h: {
        authors: ['h1', 'h2'], source_goals: [{seat: 'h1', goal_id: 'g1', statement_sha: statementSha('h1 route: lattice count')}, {seat: 'h2', goal_id: 'g2', statement_sha: statementSha('h2 route: modular form')}],
        incompatibility: {kind: 'missing_bridge', evidence: ['h1 partial count']}, statement_lean: '∀ m x, Domain m x → (A m x ↔ B m x)',
        representation: {name: 'joint-bridge', definitions: ['def H']}, hypotheses: ['m odd'],
        obligations: [{id: 'o1', statement: 'local bridge fragment', status: 'local', evidence: 'turn-1'}], dependencies: [], bridge_claim: null,
        novelty: {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'},
      },
    })}
  }
  if (prompt.seat === 'h2') {
    return {text: JSON.stringify({...base, action: 'AMEND_H', plan: plan('h2 route: modular form', 'modular-form'), amend: {h: 'h-0001', diff: 'weaken the bridge hypothesis', reason: 'the modular result is conditional'}})}
  }
  if (prompt.seat === 'h3') return {text: JSON.stringify({...base, action: 'ACCEPT_H', h: 'h-0001'})}
  return {text: JSON.stringify(base)}
}

test('fake transport end-to-end dry run writes roots, manifests, demand, H and audit', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'case28-run-'))
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}))
  const r = await runCase28({
    caseDir: publicCase, out: dir, mode: 'dry-run', maxTurns: 1, startMcp: false, turnImpl: fakeTurn,
    auditImpl: () => ({pass: true, compiled: true, hasSolution: false, solutionTypeOk: false, axioms: [], axiomsOk: false, timeout: false, diagnostics: '', root: 'solution', type: 'Case28.Target', kernel: false}),
    gateImpl: () => ({pass: false, kind: 'full', caseDir: '', work: '', out: '', target: 'Case28.Target', reason: 'not run in dry-run'}),
  })
  assert.equal(r.state.turns.length, 8, 'one turn for each of 8 research seats')
  assert.equal(fs.existsSync(path.join(dir, 'run.json')), true)
  assert.equal(fs.existsSync(path.join(dir, 'capabilities.json')), true)
  assert.equal(fs.existsSync(path.join(dir, 'deployment.json')), true)
  assert.equal(r.audit.rows.length, 9)
  assert(r.audit.negatives.every((n) => n.pass))
  assert.equal(r.settlement.mathematics.pass, false)
  assert.equal(r.settlement.incomplete, true)
  assert.equal(r.settlement.delta.non_v4_delta, true)

  const p1 = r.state.plans.h1, p2 = r.state.plans.h2
  assert(p1 && p2 && p1.statement_sha !== p2.statement_sha && p1.representation.name !== p2.representation.name)
  assert(r.state.manifests.h1.entries.some((e) => e.path === 'own/h1/plan.json'))
  assert(!r.state.manifests.h1.entries.some((e) => e.path.startsWith('own/h2/')))
  assert.equal(r.state.demand.demands.length, 1)
  assert.equal(r.state.hs.length, 1)
  assert.equal(r.state.hs[0].status, 'accepted')
  const gate = hGate(r.state.hs[0], {plans: r.state.plans, claims: r.state.claims.claims, verifierSeats: []})
  assert.equal(gate.pass, true, gate.reasons.join('; '))
  assert.equal(r.state.claims.claims.some((c) => c.status === 'local'), true)

  const deployment = JSON.parse(fs.readFileSync(path.join(dir, 'deployment.json'), 'utf8'))
  assert.equal(deployment.model_requested, 'deepseek-v4-pro')
  assert.equal(deployment.archive_target, 'sealed/unknown')
  assert.equal(deployment.frozen_problem_sha256.length, 64)

  for (const file of walk(dir)) {
    assert.doesNotMatch(file, /(^|\/)private(\/|$)|REPORT\.md|FINDINGS\.md|board\.html|\.archive/i, 'private material in output: ' + file)
  }
  assert.equal(promptLeak(JSON.stringify(r.state.prompts)), null)
})

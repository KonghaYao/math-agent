import test from 'node:test'
import assert from 'node:assert/strict'
import {hGate, needsRevision, statementSha, type HRecord, type InitialPlan} from '../../src/lab/coop/cocreate.ts'
import {addClaim, emptyClaims} from '../../src/lab/coop/claims.ts'

const plans: Record<string, InitialPlan> = {
  h1: {seat: 'h1', plan_id: 'p1', statement: 'route one', statement_sha: statementSha('route one'), representation: {name: 'quaternion-lattice', definitions: ['def one']}, created_at: '2026-01-01T00:00:00Z'},
  h2: {seat: 'h2', plan_id: 'p2', statement: 'route two', statement_sha: statementSha('route two'), representation: {name: 'modular-count', definitions: ['def two']}, created_at: '2026-01-01T00:00:00Z'},
}

const record = (over: Partial<HRecord> = {}): HRecord => ({
  id: 'h-0001', arm: 'H', authors: ['h1', 'h2'], proposer: 'h1', created_at: '2026-01-01T00:00:00Z', status: 'amended',
  source_goals: [{seat: 'h1', goal_id: 'g1', statement_sha: plans.h1.statement_sha}, {seat: 'h2', goal_id: 'g2', statement_sha: plans.h2.statement_sha}],
  incompatibility: {kind: 'missing_bridge', evidence: ['claim-1']},
  statement_lean: '∀ m x, Domain m x → (A m x ↔ B m x)', representation: {name: 'new-bridge', definitions: ['def H']},
  hypotheses: ['m odd'], obligations: [
    {id: 'o1', statement: 'local bridge lemma', status: 'local', evidence: 'checks/1'},
    {id: 'h-statement-elaborates', statement: 'H statement elaborates', status: 'local', evidence: 'checks/h-statement.lean'},
  ],
  amendments: [{at: '2026-01-01T00:10:00Z', seat: 'h2', diff: 'weakened the hypothesis', reason: 'Q only gives the weak form'}],
  dependencies: [], bridge_claim: null,
  verification: {local: 'checks/h-statement.lean', kernel: null, verifier: null, at: null},
  novelty: {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'},
  checks: [{kind: 'local', work: 'checks/h-statement.lean', sha256: 'a'.repeat(64), pass: true, at: '2026-01-01T00:00:00Z'}],
  controller_written: false,
  ...over,
})

const ctx = (claims = emptyClaims().claims) => ({plans, claims, verifierSeats: ['v1']})

test('two independent plans, an amendment and a checked obligation pass', () => {
  const g = hGate(record(), ctx())
  assert.equal(g.pass, true, g.reasons.join('; '))
  assert(g.evidence.some((e) => e.startsWith('statement_sha:')))
})

test('one author, a shared plan, no amendment, controller writing and initial-plan match fail', () => {
  assert.equal(hGate(record({authors: ['h1']}), ctx()).pass, false)
  const shared = {...plans.h2, plan_id: 'p1', statement: plans.h1.statement, statement_sha: plans.h1.statement_sha}
  assert.equal(hGate(record(), {plans: {h1: plans.h1, h2: shared}, claims: [], verifierSeats: []}).pass, false)
  assert.equal(hGate(record({amendments: []}), ctx()).pass, false)
  assert.equal(hGate(record({controller_written: true}), ctx()).pass, false)
  assert.equal(hGate(record({novelty: {initial_plan_match: true, archive_match: 'sealed', scope: 'run-local'}}), ctx()).pass, false)
})

test('a bridge claim must exist, be checked and bind the actual declaration', () => {
  const claims = emptyClaims()
  addClaim(claims, {id: 'b1', author: 'h1', arm: 'H', kind: 'bridge', statement: 'bridge', lean_name: 'b1', artifact_sha: 'a'.repeat(64), checker: {kind: 'local', pass: true, at: '2026', work: 'checks/b1.lean', sha256: 'b'.repeat(64), decl: 'bridge_decl'}, checked: 'local', status: 'local', deps: [], visibility: 'H', supersedes: null, retracted_by: null})
  assert.equal(hGate(record({bridge_claim: 'b1'}), ctx(claims.claims)).pass, true)
  assert.equal(hGate(record({bridge_claim: 'missing'}), ctx(claims.claims)).pass, false)
  const unbound = emptyClaims()
  addClaim(unbound, {id: 'b2', author: 'h1', arm: 'H', kind: 'bridge', statement: 'bridge', lean_name: 'b2', artifact_sha: 'a'.repeat(64), checker: {kind: 'local', pass: true, at: '2026'}, checked: 'local', status: 'local', deps: [], visibility: 'H', supersedes: null, retracted_by: null})
  assert.equal(hGate(record({bridge_claim: 'b2'}), ctx(unbound.claims)).pass, false)
})

test('H without a controller check or with a trivial statement fails closed', () => {
  const noCheck = record({checks: [], verification: {local: null, kernel: null, verifier: null, at: null}})
  assert.equal(hGate(noCheck, ctx()).pass, false)
  const trivial = record({statement_lean: 'True', checks: [{kind: 'local', work: 'checks/h.lean', sha256: 'a'.repeat(64), pass: true, at: '2026'}]})
  assert.equal(hGate(trivial, ctx()).pass, false)
})

test('needsRevision reopens kernel obligations and clears verification time', () => {
  const h = record({status: 'proved', obligations: [{id: 'o1', statement: 'x', status: 'kernel', evidence: 'k1'}], verification: {local: 'l', kernel: 'k', verifier: 'v1', at: '2026'}})
  needsRevision(h, 'claim-1')
  assert.equal(h.status, 'needs_revision')
  assert.equal(h.obligations[0].status, 'open')
  assert.equal(h.verification.at, null)
})

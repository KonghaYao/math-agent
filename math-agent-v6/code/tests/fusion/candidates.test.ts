import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Candidates } from '../../src/lab/fusion/candidates.ts'
import { makeDecisionGate } from '../../src/lab/fusion/lean.ts'

const yes = 'import Problem\ntheorem solution : Claim := by exact True.intro\n'
const no = 'import Problem\ntheorem local_only : True := by trivial\n'
const problem = 'def Claim := True\ndef Counterexample := False\n'
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const config = { problemSha: sha(problem), environment: 'leanprover/lean4:v4.24.0', emit: () => {} }
const mockGate = (s: string) => ({ pass: s === yes, branch: 'claim' as const, evidence: 'fixture' })

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(process.cwd(), '.candidate-test-'))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  writeFileSync(join(dir, 'Problem.lean'), problem)
  writeFileSync(join(dir, 'lean-toolchain'), config.environment + '\n')
  return dir
}

function voteAll(queue: Candidates, hash: string) {
  for (const role of ['v1', 'r1', 'r2'] as const) {
    assert.equal(queue.review(role, 'actor-' + role, hash, 'ACCEPT', 'fixture vote'), true)
  }
}

test('R02 queue pins bytes, keeps all origins and rechecks each stage independently (fixture)', () => {
  const seen: string[] = []
  const q = new Candidates({ ...config, gate(s) { seen.push(s); return mockGate(s) } })
  const hash = q.add(yes, 'one', 'origin1')
  assert.equal(q.add(yes, 'two', 'origin2'), hash)
  assert.equal(hash, sha(yes))
  assert.equal(seen.length, 1)
  const view = q.select()!
  assert.deepEqual(view.authors, ['one', 'two'])
  assert.deepEqual(view.notes, ['origin1', 'origin2'])
  view.authors.pop()
  view.source = no
  const rejected = q.add(no, 'one', 'late')
  assert.equal(q.select()?.source, yes)
  assert.throws(() => q.review('v1', 'two', hash, 'ACCEPT', 'ok'), /independent/)
  assert.throws(() => q.review('v1', 'third', rejected, 'ACCEPT', 'ok'), /matching/)
  assert.throws(() => q.review('r2', 'third', hash, 'ACCEPT', 'ok'), /verification/)
  q.review('v1', 'third', hash, 'ACCEPT', 'ok')
  assert.throws(() => q.review('r1', 'third', hash, 'ACCEPT', 'ok'), /independent/)
  q.review('r2', 'fourth', hash, 'ACCEPT', 'ok')
  assert.equal(q.finish().reason, 'missing_review')
  assert.equal(q.finish().replay, 'not_run')
  q.review('r1', 'fifth', hash, 'ACCEPT', 'ok')
  assert.equal(q.finish().pass, true)
  assert.deepEqual(seen, [yes, no, yes, yes, yes, yes])
  q.add(yes, 'fourth', 'belated coauthor')
  assert.equal(q.finish().pass, false)
})

test('R02 on-disk changes revoke old votes even after the original bytes are restored', t => {
  const file = join(fixture(t), 'Selected.lean')
  const q = new Candidates({ ...config, gate: mockGate })
  const hash = q.add(yes, 'author', 'origin')
  q.select()
  writeFileSync(file, yes)
  assert.ok(q.bind(hash, () => readFileSync(file, 'utf8')))
  voteAll(q, hash)
  writeFileSync(file, yes + '\n')
  assert.equal(q.finish().reason, 'selected_bytes_changed')
  writeFileSync(file, yes)
  assert.equal(q.finish().pass, false)
})

test('R02 a newly selected revision starts with no prior approvals (fixture)', () => {
  const q = new Candidates({ ...config, gate: () => mockGate(yes) })
  const original = q.add(yes, 'author', 'first')
  q.select()
  const revised = q.add(yes + '\n', 'author', 'second')
  assert.equal(q.select()?.hash, original)
  q.review('v1', 'verifier', original, 'ACCEPT', 'ok')
  q.review('r1', 'reviewer', original, 'REJECT', 'insufficient')
  assert.equal(q.select()?.hash, revised)
  assert.throws(() => q.review('r2', 'late', original, 'ACCEPT', 'old'), /matching/)
  assert.deepEqual(q.finish().reviews, { v1: 'not_run', r1: 'not_run', r2: 'not_run' })
})

test('R02 rejection, changed branch, gate outage and expired authority block closure (fixture)', () => {
  let restricted = false
  const q = new Candidates({ ...config, gate: mockGate, excluded: () => restricted })
  const hash = q.add(yes, 'author', 'origin')
  q.select()
  voteAll(q, hash)
  restricted = true
  assert.equal(q.finish().reason, 'reviewer_ineligible')
  const denied = new Candidates({ ...config, gate: mockGate })
  denied.add(yes, 'author', 'origin')
  denied.select()
  assert.equal(denied.review('v1', 'verifier', hash, 'REJECT', 'wrong'), false)
  assert.equal(denied.finish().reason, 'rejected')
  for (const outage of [false, true]) {
    let calls = 0
    const stale = new Candidates({ ...config, gate(s) {
      if (++calls === 5) {
        if (outage) throw Error('unavailable')
        return { pass: true, branch: 'counterexample', evidence: 'drift' }
      }
      return mockGate(s)
    } })
    stale.add(yes, 'author', 'origin')
    stale.select()
    voteAll(stale, hash)
    assert.equal(stale.finish().reason, 'replay_failed')
    assert.equal(stale.finish().pass, false)
  }
})

test('R03 source gate rejects added axiom, fragment, changed target and disjunction separately', t => {
  const dir = fixture(t)
  const gate = makeDecisionGate({problemDir: dir, workDir: join(dir, 'checks'), lean: 'missing'})
  const statuses: string[] = []
  const q = new Candidates({ ...config, gate, emit(name, data) {
    if (name === 'candidate_check') statuses.push(JSON.parse((data as { evidence: string }).evidence).status)
  } })
  for (const s of [yes + 'axiom extra : False\n', no, yes.replace('Claim','True'),
    yes.replace('Claim','Claim ∨ Counterexample')]) q.add(s, 'author', 'negative probe')
  assert.deepEqual(statuses, Array(4).fill('source_rejected'))
  assert.equal(q.select(), null)
  assert.equal(q.finish().pass, false)
})

test('R03 Lean positive fixture with three synthetic votes and a fresh final replay',
  { skip: process.env.LEAN ? false : 'requires Lean 4.24.0' }, t => {
    const dir = fixture(t)
    const gate = makeDecisionGate({problemDir: dir, workDir: join(dir, 'checks'), lean: process.env.LEAN!})
    const q = new Candidates({ ...config, gate })
    const hash = q.add(yes, 'author', 'fixture')
    assert.equal(q.select()?.hash, hash)
    voteAll(q, hash)
    assert.equal(q.finish().pass, true)
  })

test('R04 no candidate means no positive or review evidence', () => {
  const q = new Candidates({ ...config, gate() { throw Error('must not run') } })
  assert.equal(q.select(), null)
  assert.deepEqual(q.finish(), { pass: false, reason: 'no_candidate', hash: null, branch: null,
    kernel: 'not_run', reviews: { v1:'not_run', r1:'not_run', r2:'not_run' }, replay: 'not_run' })
})

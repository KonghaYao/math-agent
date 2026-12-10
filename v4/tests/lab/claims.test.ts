import test from 'node:test'
import assert from 'node:assert/strict'
import {addClaim, alternativePaths, emptyClaims, evaluateClaims, retract, staleAfterRetraction, verifyClaimEvents, type Claim} from '../../src/lab/coop/claims.ts'

const claim = (id: string, kind: Claim['kind'], deps: Claim['deps'] = [], checked: Claim['checked'] = 'local'): Claim => ({
  id, author: 'h1', arm: 'H', kind, statement: 'stmt ' + id, lean_name: id, artifact_sha: 'a'.repeat(64),
  checker: {kind: 'local', pass: true, at: '2026-01-01T00:00:00Z'}, checked,
  status: checked, deps, visibility: 'H', supersedes: null, retracted_by: null,
})

test('AND retraction propagates to unsupported and keeps history', () => {
  const s = emptyClaims()
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('b', 'lemma'))
  addClaim(s, claim('top', 'lemma', [{id: 'a', mode: 'and'}, {id: 'b', mode: 'and'}]))
  assert.equal(s.claims.find((c) => c.id === 'top')?.status, 'local')
  retract(s, 'a', 'h2', 'counterexample found')
  const top = s.claims.find((c) => c.id === 'top')!
  assert.equal(s.claims.find((c) => c.id === 'a')?.status, 'retracted')
  assert.equal(top.status, 'unsupported')
  assert.equal(s.claims.length, 3, 'retraction never deletes a claim')
  assert(s.events.some((e) => e.action === 'retract'))
  assert.equal(verifyClaimEvents(s).pass, true)
})

test('OR keeps an alternative path after one branch is retracted', () => {
  const s = emptyClaims()
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('b', 'lemma'))
  addClaim(s, claim('top', 'lemma', [{id: 'a', mode: 'or'}, {id: 'b', mode: 'or'}]))
  retract(s, 'a', 'h2', 'branch failed')
  const top = s.claims.find((c) => c.id === 'top')!
  assert.equal(top.status, 'local')
  assert.deepEqual(top.supported_by, ['b'])
  assert(alternativePaths(s, 'top').some((p) => p.includes('b')))
})

test('H depending on a retracted claim becomes needs_revision, not retracted', () => {
  const s = emptyClaims()
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('h1', 'H', [{id: 'a', mode: 'and'}]))
  retract(s, 'a', 'h3', 'obligation failed')
  const h = s.claims.find((c) => c.id === 'h1')!
  assert.equal(h.status, 'needs_revision')
  assert.equal(h.kind, 'H')
})

test('stale downstream status is detectable', () => {
  const s = emptyClaims()
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('top', 'lemma', [{id: 'a', mode: 'and'}]))
  retract(s, 'a', 'h2', 'bad lemma')
  assert.deepEqual(staleAfterRetraction(s), [])
  const top = s.claims.find((c) => c.id === 'top')!
  top.status = 'local'
  assert.deepEqual(staleAfterRetraction(s), ['top'])
})

test('unknown dependency and cycles are rejected', () => {
  const s = emptyClaims()
  assert.throws(() => addClaim(s, claim('x', 'lemma', [{id: 'missing', mode: 'and'}])))
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('b', 'lemma', [{id: 'a', mode: 'and'}]))
  // A forward edge back to b is rejected by the existing-dependency rule.
  assert.throws(() => addClaim(s, claim('c', 'lemma', [{id: 'c', mode: 'and'}])))
})

test('mixed AND/OR dependencies are rejected at evaluation', () => {
  const s = emptyClaims()
  addClaim(s, claim('a', 'lemma'))
  addClaim(s, claim('b', 'lemma'))
  const top = claim('top', 'lemma', [{id: 'a', mode: 'and'}, {id: 'b', mode: 'or'}])
  assert.throws(() => addClaim(s, top))
})

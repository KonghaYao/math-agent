import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { header, ids, joinProof, pre, validate } from '../../v6/src/contracts.ts'
import { sha } from '../../v6/src/store.ts'
import {
  leanVerifier, missingPremise, score,
  type Check, type Credit, type FinalVote, type Merge, type Solo
} from '../src/verify.ts'

const problem = 'import Std\ndef Claim : Prop := (3 : Nat) = 3\n'
const graph = validate({
  shared: '',
  parts: [
    { goal: '(1 : Nat) = 1', deps: [], scope: 'identity at one' },
    { goal: '(2 : Nat) = 2', deps: ['v6a'], scope: 'identity at two' },
    { goal: 'Claim', deps: ['v6b'], scope: 'identity at three' }
  ]
})
const moduleText = (id: string, term: string) => pre(graph) + header(graph, id) + ' ' + term + '\n'
const files = {
  v6a: moduleText('v6a', 'rfl'),
  v6b: moduleText('v6b', 'congrArg Nat.succ v6a'),
  v6c: moduleText('v6c', 'congrArg Nat.succ v6b')
}
const source = joinProof(graph, files)
const ok: Check = { pass: true, status: 'pass', diagnostic: '', digest: sha(source) }
const credits: Record<string, Credit> = Object.fromEntries(Object.entries(files).map(([id, s]) =>
  [id, { author: id === 'v6b' ? 'new' : 'old', digest: sha(s) }]))
credits.v6b.handoff = { ...credits.v6b }
const votes: FinalVote[] = [1, 2, 3].map(() => ({
  decision: 'ACCEPT',
  uses: { 'v6a->v6b': 'Successor applied to equality at one', 'v6b->v6c': 'Successor applied to equality at two' }
}))
const solo: Solo[] = [1, 2].map(() => ({
  status: 'PARTIAL', clean: true, checks: 3, gap: 'missing proof at three', compiled: false
}))
const cutDiagnostic = (id: string) =>
  'Candidate.lean:3:31: error(lean.unknownIdentifier): Unknown identifier `' + id + '`\n'
const merged: Merge = {
  ...ok, source,
  inputs: Object.fromEntries(Object.entries(files).map(([id, s]) => [id, sha(s)])),
  edges: [['v6a', 'v6b'], ['v6b', 'v6c']].map(([from, to]) => ({
    from, to, used: true, broken: true, inGraph: true,
    cutStatus: 'compile', diagnostic: cutDiagnostic(from)
  }))
}

test('precise missing-binder diagnostic only, not a generic unsuccessful cut', () => {
  const cut = { pass: false, status: 'compile', diagnostic: cutDiagnostic('v6a') }
  assert(missingPremise('v6a', cut))
  assert(missingPremise('v6a', { ...cut, diagnostic: cutDiagnostic('v6a.left') }))
  assert(!missingPremise('v6b', cut))
  for (const status of ['audit', 'timeout', 'toolchain', 'policy', 'pass']) {
    assert(!missingPremise('v6a', { ...cut, status }))
  }
  for (const diagnostic of ['unknown identifier `v6ab`', 'type mismatch at v6a', 'error: Unexpected end']) {
    assert(!missingPremise('v6a', { ...cut, diagnostic }))
  }
})

test('missing tools and malformed contracts cannot pass or trigger false cut evidence', () => {
  const v = leanVerifier(resolve('no-such-lean'))
  assert.equal(v.plan(problem, graph).status, 'toolchain')
  assert.equal(v.merge(problem, graph, files).status, 'toolchain')
  assert.equal(v.final(problem, source).status, 'toolchain')
  assert.equal(v.part(problem, graph, 'v6b', files.v6a).status, 'contract')
  assert.equal(v.part(problem, graph, 'v6a', files.v6a.replace('theorem', '/-\ntheorem')).status, 'contract')
})

test('only a live contributor with exact handoff hash receives transfer credit', () => {
  const result = score(merged, ok, votes, credits, solo, files)
  assert(result.team && result.cooperative && result.strict)
  assert.deepEqual(result.handoffs, ['v6b'])
  for (const handoff of [{ author: 'old', digest: credits.v6b.digest }, { author: 'new', digest: sha('earlier') }]) {
    const changed = { ...credits, v6b: { ...credits.v6b, handoff } }
    const stale = score(merged, ok, votes, changed, solo, files)
    assert(stale.cooperative)
    assert.deepEqual(stale.handoffs, [])
  }
  const unrelated = { ...files, v6a: files.v6a + '\n' }
  const altered = { ...credits, v6a: { ...credits.v6a, digest: sha(unrelated.v6a) } }
  assert(!score(merged, ok, votes, altered, solo, unrelated).cooperative)
  const singleAuthor = Object.fromEntries(ids.map(id => [id, { ...credits[id], author: 'same' }]))
  assert(!score(merged, ok, votes, singleAuthor, solo, files).cooperative)
})

test('discard evidence beyond a broken path and require three mathematical uses per edge', () => {
  for (const patch of [
    { used: false }, { inGraph: false }, { broken: false },
    { cutStatus: 'timeout' }, { diagnostic: cutDiagnostic('v6a') }
  ]) {
    const m = structuredClone(merged)
    Object.assign(m.edges[1], patch)
    const r = score(m, ok, votes, credits, solo, files)
    assert(r.team && !r.cooperative && !r.strict)
    assert.deepEqual(r.live, ['v6c'])
    assert.deepEqual(r.handoffs, [])
  }
  const partial = structuredClone(votes)
  partial[2].uses['v6b->v6c'] = ' '
  const result = score(merged, ok, partial, credits, solo, files)
  assert(result.team && !result.cooperative && !result.strict)
})

test('an unused replacement gets no credit even when another pair genuinely collaborates', () => {
  const changed = structuredClone(merged)
  changed.edges[0].broken = false
  const authors = structuredClone(credits)
  authors.v6a.author = 'helper'
  authors.v6a.handoff = { ...authors.v6a }
  const result = score(changed, ok, votes, authors, solo, files)
  assert(result.cooperative)
  assert.deepEqual(result.handoffs, ['v6b'])
})

test('no passing candidate on missing vote, adverse vote, replay error or stale digest', () => {
  const rejected = structuredClone(votes)
  rejected[1].decision = 'REJECT'
  for (const v of [rejected, votes.slice(1), [...votes, votes[0]]]) {
    assert(!score(merged, ok, v, credits, solo, files).team)
  }
  for (const final of [{ ...ok, pass: false }, { ...ok, status: 'timeout' }, { ...ok, digest: sha('old') }]) {
    assert(!score(merged, final, votes, credits, solo, files).team)
  }
})

test('two real incomplete solo attempts required, missing or unjudged work never suffices', () => {
  assert(!score(merged, ok, votes, credits, [solo[0]], files).strict)
  for (const patch of [
    { status: 'COMPLETE' }, { status: 'MISSING' }, { clean: false }, { compiled: true },
    { checks: 0 }, { checks: 0.5 }, { gap: ' ' }
  ] satisfies Partial<Solo>[]) {
    const r = score(merged, ok, votes, credits, [solo[0], { ...solo[1], ...patch }], files)
    assert(r.cooperative && !r.strict)
  }
})

const lean = process.env.LEAN || process.env.LEAN_BIN
const native = { skip: lean ? false : 'Set LEAN to an absolute Lean 4.24.0 executable' }

test('Lean: link P, P → Q, Q → Claim, ablate both binders and replay in a clean directory', native, () => {
  const v = leanVerifier(lean!)
  assert(v.plan(problem, graph).pass)
  for (const [id, file] of Object.entries(files)) assert(v.part(problem, graph, id, file).pass)
  const proof = v.merge(problem, graph, files)
  assert(proof.pass, proof.diagnostic)
  assert.equal(proof.source, source)
  assert.equal(proof.edges.length, 2)
  for (const e of proof.edges) assert(e.used && e.inGraph && e.broken, JSON.stringify(e))
  const final = v.final(problem, proof.source)
  assert(final.pass, final.diagnostic)
  assert(score(proof, final, votes, credits, solo, files).strict)
})

test('Lean: an unused binder invalidates the collaboration claim even if the theorem passes', native, () => {
  const v = leanVerifier(lean!)
  const changed = { ...files, v6c: moduleText('v6c', 'rfl') }
  const m = v.merge(problem, graph, changed)
  assert(m.pass, m.diagnostic)
  assert.equal(m.edges[1].cutStatus, 'pass')
  assert(!m.edges[1].used && !m.edges[1].broken)
  const authors = { ...credits, v6c: { author: 'old', digest: sha(changed.v6c) } }
  const r = score(m, v.final(problem, m.source), votes, authors, solo, changed)
  assert(r.team && !r.cooperative)
})

test('Lean: final requires the frozen proposition, no extra assumptions or imports', native, () => {
  const v = leanVerifier(lean!)
  for (const text of [
    'theorem solution : True := True.intro',
    'theorem solution (h : Claim) : Claim := h',
    'theorem solution : Claim := by sorry',
    'import Std\ntheorem solution : Claim := rfl'
  ]) assert(!v.final(problem, 'import Problem\n' + text + '\n').pass)
})

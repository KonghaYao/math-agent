import assert from 'node:assert/strict'
import test from 'node:test'
import { gate } from '../../v6/kernel/gate.ts'
import { probe } from '../../v6/src/contracts.ts'
import { assertApproval, closureHash, invalidated, plan, planHash, probePlan, proposalHash,
  type Approval, type Plan } from '../src/graph.ts'

function chain(): Plan {
  return plan({ shared: '', parts: [
    { goal: '0 = 0', deps: [], scope: 'base' },
    { goal: '1 = 1', deps: ['v6a'], scope: 'step' },
    { goal: 'Claim', deps: ['v6b'], scope: 'target' }
  ] })
}

function alternative(): Plan {
  const p = chain()
  p.parts[1].goal = '2 = 2'
  return p
}

function approved(): Approval {
  const proposal = { proposer: 'pat', evidence: 'case:trial:2', reason: 'incompatible range',
    bridge: 'Replace the second bound and keep the original target.' }
  return {
    ...proposal, digest: proposalHash(proposal, chain(), alternative()),
    blind: { actor: 'a', seq: 2, plan: 'First check the range independently.' },
    counter: { actor: 'a', seq: 3, finding: 'The stated range is too narrow.', alternative: null },
    judge: { actor: 'b', seq: 4, decision: 'approve', reason: 'The correction covers both endpoints.' }
  }
}

test('only three ordered DAGs keep both upstream modules reachable from Claim', () => {
  const accepted: number[] = []
  for (let mask = 0; mask < 8; mask++) {
    const p = chain()
    p.parts[1].deps = mask & 1 ? ['v6a'] : []
    p.parts[2].deps = [...(mask & 2 ? ['v6a'] : []), ...(mask & 4 ? ['v6b'] : [])]
    if (mask === 5 || mask === 6 || mask === 7) {
      const sealed = plan(p)
      accepted.push(mask)
      p.parts[2].deps.push('v6c')
      assert(!sealed.parts[2].deps.includes('v6c'))
      assert.throws(() => plan(p))
    } else assert.throws(() => plan(p))
  }
  assert.deepEqual(accepted, [5, 6, 7])
})

test('no silent renaming, goal drift, module references or declaration injection', () => {
  for (const update of [{ name: 'other' }, { prefix: 'zz_' }, { deps: ['v6c'] },
      { deps: ['v6a', 'v6a'] }, { goal: 'Claim' }, { goal: 'True\ntheorem result : True := by trivial' },
      { goal: 'v6b' }, { scope: [] }, { proof: 'by trivial' }]) {
    const p = chain()
    Object.assign(p.parts[1], update)
    assert.throws(() => plan(p))
  }
  const p = chain()
  p.parts[2].goal = 'True'
  assert.throws(() => plan(p))
  for (const shared of ['def x := Claim', 'def x := by decide', 'def x := 1\naxiom y : True',
      'def x := 1\ndef x := 2', 'def x := 0\n def y := True.intro', 'def x := 1 -- tail']) {
    assert.throws(() => plan({ ...chain(), shared }))
  }
  assert.equal(probePlan(chain()), probe(chain()))
})

test('an independent node survives a changed sibling, but no premise or environment drift', () => {
  const next = alternative()
  assert.deepEqual(invalidated(chain(), next), ['v6b', 'v6c'])
  assert.equal(closureHash(chain(), 'v6a'), closureHash(next, 'v6a'))
  assert.notEqual(closureHash(chain(), 'v6c'), closureHash(next, 'v6c'))
  next.parts[0].goal = '3 = 3'
  assert.deepEqual(invalidated(chain(), next), ['v6a', 'v6b', 'v6c'])
  const fork = chain()
  fork.parts[1].deps = []
  fork.parts[2].deps = ['v6a', 'v6b']
  assert.deepEqual(invalidated(chain(), fork), ['v6b', 'v6c'])
  const revised = structuredClone(fork)
  revised.parts[0].goal = '4 = 4'
  assert.deepEqual(invalidated(fork, revised), ['v6a', 'v6c'])
  assert.equal(closureHash(fork, 'v6b'), closureHash(revised, 'v6b'))
  revised.shared = 'def n : Nat := 4'
  assert.deepEqual(invalidated(fork, revised), ['v6a', 'v6b', 'v6c'])
  assert.notEqual(closureHash(fork, 'v6b'), closureHash(revised, 'v6b'))
})

test('scope and formatting cannot spend a revision or recycle an approval', () => {
  const before = chain()
  const cosmetic = chain()
  cosmetic.parts[1].scope = 'restated'
  cosmetic.parts[0].goal = '0=0'
  assert.notEqual(planHash(before), planHash(cosmetic))
  assert.deepEqual(invalidated(before, cosmetic), [])
  const a = approved()
  a.digest = proposalHash(a, before, cosmetic)
  assert.throws(() => assertApproval(a, before, cosmetic, []), /substantive/)
  cosmetic.parts[1].goal = '2 = 2'
  assert.throws(() => assertApproval(approved(), before, cosmetic, []), /digest/)
})

test('only a sealed, independent challenge and positive decision authorize the exact revision', () => {
  const check = (a: Approval) => assertApproval(a, chain(), alternative(), ['failed-author'])
  check(approved())
  const changes: Array<(a: Approval) => void> = [
    a => { a.reason = 'other' }, a => { a.evidence = '  ' }, a => { a.bridge = '' },
    a => { a.judge.actor = 'pat' }, a => { a.judge.actor = 'a' },
    a => { a.judge.actor = 'failed-author' }, a => { a.blind.plan = '' },
    a => { a.counter.actor = 'other' }, a => { a.counter.alternative = 'untried lemma' },
    a => { a.counter.seq = 2 }, a => { a.judge.seq = 1 }, a => { a.blind.seq = -1 },
    a => { a.judge.reason = '' }, a => { a.judge.decision = 'reject' }
  ]
  for (const change of changes) {
    const a = approved()
    change(a)
    assert.throws(() => check(a))
  }
})

test('the kernel plan probe admits predicates but rejects a proof disguised as data',
  { skip: !process.env.LEAN }, () => {
    const check = (shared: string) => gate('def Claim : Prop := True\n',
      probePlan({ ...chain(), shared }), [], process.env.LEAN!)
    const valid = check('def p (n : Nat) : Prop := n = n\ndef f {n : Nat} (m : Fin n) := m.val')
    assert(valid.pass, valid.diagnostic)
    for (const source of ['def hidden : True := True.intro', 'def hidden (P : Prop) (h : P) : P := h']) {
      const rejected = check(source)
      assert.equal(rejected.status, 'compile', rejected.diagnostic)
      assert.match(rejected.diagnostic, /application type mismatch/i)
    }
  })

import assert from 'node:assert/strict'
import test from 'node:test'
import { DependencyGraph, ReviewDesk } from '../../src/lab/fusion/review.ts'

const actor = (participant: string, context = participant) => ({ participant, context })
const task = { target: 'T', problem: 'public problem', constraints: 'frozen' }
const alice = actor('author'), bob = actor('reviewer'), eve = actor('judge')
const proposal = { action: 'terminate', scope: 'main' } as const
const plan = { feasibility: 'unknown', plan: 'check an alternative' }
const report = { diagnostic: 'private', missing: ['P'] }

function reviewed(d: ReviewDesk, request: Parameters<ReviewDesk['propose']>[2], alternative?: string) {
  const id = d.propose(alice, d.record(alice, 'blocked', report, 2), request)
  assert.deepEqual(d.blind(id, bob), task)
  d.seal(id, bob, plan)
  d.read(id, bob)
  d.counter(id, bob, { finding: 'checked', alternative })
  return id
}

test('D01 local stops, source and compiler errors, infrastructure stay distinct', () => {
  const events: {type: string, infrastructure?: unknown}[] = []
  const d = new ReviewDesk(task, event => events.push(event))
  const kinds = ['seat_stop','source_reject','compile_failure','gateway_timeout'] as const
  for (const kind of kinds) {
    const f = d.record(alice, kind, {}, 0)
    if (kind === 'gateway_timeout') assert.throws(() => d.propose(alice, f, proposal), /mathematical/)
  }
  assert.deepEqual(events.map(e => e.type), kinds)
  assert.deepEqual(events.map(e => e.infrastructure), [false,false,false,true])
  assert.equal(d.snapshot().state, 'active')
})

test('D02 evidence access follows sealing, approval and final review use participant identity', () => {
  const types: string[] = []
  const d = new ReviewDesk(task, e => types.push(e.type))
  const id = d.propose(alice, d.record(alice, 'blocked', report, 2), proposal)
  assert.equal(d.propose(alice, d.record(alice, 'blocked', report, 1), proposal), id)
  d.expose(actor('tainted'))
  assert.throws(() => d.blind(id, actor('alias','tainted')), /not blind/)
  assert.throws(() => d.blind(id, actor('author','fresh')), /not blind/)
  assert.deepEqual(d.blind(id, bob), task)
  assert.throws(() => d.read(id, bob), /sealed/)
  d.seal(id, bob, plan)
  assert.throws(() => d.read(id, actor('reviewer','new')), /sealed/)
  assert.equal(d.read(id, bob).diagnostic, 'private')
  assert.ok(types.indexOf('blind_seal') < types.indexOf('evidence_read'))
  assert.throws(() => d.decide(id, eve, 'approve', 'early'), /counter/)
  d.counter(id, bob, { finding: 'no path' })
  for (const who of ['author','reviewer']) {
    assert.throws(() => d.decide(id, actor(who,'new'), 'approve', 'self'), /independent/)
  }
  assert.throws(() => d.assertFinal(actor('reviewer','new')), /final/)
  assert.equal(d.snapshot().state, 'pending')
  assert.equal(d.decide(id, eve, 'approve', 'independent review'), 'terminated')
  assert.throws(() => d.decide(id, eve, 'approve', 'twice'), /pending/)
})

test('D02 prior exposure between assignment and sealing invalidates the blind plan', () => {
  const d = new ReviewDesk(task)
  const id = d.propose(alice, d.record(alice, 'blocked', report, 2), proposal)
  d.blind(id, bob)
  d.expose(bob)
  assert.throws(() => d.seal(id, bob, plan))
})

test('D03 conditional route, lower bound and research status are separate obligations', () => {
  let reverse = false, open = false
  const d = new ReviewDesk(task, undefined, {
    checkImplication: (from, to) => from === 'P' && to === 'T' ? 'forward' : reverse ? 'reverse' : undefined,
    researchStatus: () => open ? {status:'open',receipt:'independent'} : undefined
  })
  const id = reviewed(d, {...proposal, hardness:'P'})
  assert.equal(d.implication('P').route, 'forward')
  assert.deepEqual(d.implication('P').missing, ['T => P','research status'])
  assert.throws(() => d.decide(id, eve, 'approve', 'one way'), /hardness/)
  reverse = true
  assert.equal(d.implication('P').status, 'unknown')
  assert.throws(() => d.decide(id, eve, 'approve', 'status unknown'), /hardness/)
  open = true
  assert.equal(d.decide(id, eve, 'approve', 'checked'), 'terminated')
})

test('D04 only affected routes wake, AND/OR and cycles respect the original budget', () => {
  let valid = false
  const graph = new DependencyGraph(3, undefined, {
    verify: (_, __, content) => content.startsWith('checked'), allowed: (_, a) => a.participant === 'F', lease: () => valid
  })
  graph.add('A', 'both', ['X','Y'])
  graph.add('T', 'via-A', ['A'])
  graph.add('T', 'direct', ['Z'])
  graph.add('other', 'unrelated', ['U'])
  assert.throws(() => graph.add('X', 'loop', ['T']), /cycle/)
  assert.throws(() => graph.notify('X','proved','self-certified'), /unverified/)
  assert.deepEqual(graph.notify('X','proved','checked X').map(x => x.route), ['both','via-A'])
  assert.equal(graph.status('A'), 'waiting')
  graph.notify('Y','proved','checked Y')
  assert.equal(graph.status('T'), 'ready')
  graph.notify('Z','proved','checked Z')
  assert.deepEqual(graph.notify('X','withdrawn','checked withdrawal').map(x => x.route), ['both','via-A'])
  assert.equal(graph.status('A'), 'invalid')
  assert.equal(graph.status('T'), 'ready')
  assert.deepEqual(graph.notify('X','proved','checked X'), [])
  assert.equal(graph.status('A'), 'invalid')
  assert.throws(() => graph.dispatch('T', actor('F'), 1), /lease/)
  valid = true
  assert.throws(() => graph.dispatch('T', actor('I'), 1), /permission/)
  assert.equal(graph.dispatch('T', actor('F'), 2), 1)
  assert.throws(() => graph.dispatch('T', actor('F','alias'), 1), /already/)
  graph.notify('Z','changed','checked changed')
  assert.throws(() => graph.dispatch('T', actor('F'), 1), /unavailable/)
  graph.notify('Z','proved','checked new')
  assert.throws(() => graph.dispatch('T', actor('F'), 2), /budget/)
  assert.equal(graph.dispatch('T', actor('F'), 1), 0)
  assert.equal(graph.snapshot().remaining, 0)
})

test('D02 an alternative keeps the main line open; deciding does not dispatch', () => {
  const d = new ReviewDesk(task)
  const id = reviewed(d, proposal, 'another route')
  assert.throws(() => d.decide(id, eve, 'approve', 'ignoring alternative'), /untried/)
  assert.equal(d.decide(id, eve, 'reject', 'reassess'), 'active')
})

test('D04 suspension binds verified dependency versions; only changes there reopen once', () => {
  const graph = new DependencyGraph(2, undefined, {verify: () => true})
  graph.add('main', 'needs P', ['P'])
  const d = new ReviewDesk(task, undefined, {graph})
  const id = reviewed(d, {...proposal, action:'suspend'})
  assert.equal(d.decide(id, eve, 'approve', 'blocked on P'), 'suspended')
  graph.notify('Q', 'proved', 'irrelevant')
  assert.equal(d.wake(id), false)
  graph.notify('P', 'refuted', 'counterexample')
  assert.equal(d.wake(id), true)
  assert.equal(d.wake(id), false)
  assert.equal(d.snapshot().state, 'active')
  assert.throws(() => graph.dispatch('main', actor('F'), 1), /unavailable/)
  assert.equal(graph.snapshot().remaining, 2)
})

test('D04 an unverified missing dependency or a viable alternative prevents suspension', () => {
  const graph = new DependencyGraph(2, undefined, {verify: () => true})
  graph.add('main', 'other', ['Q'])
  const d = new ReviewDesk(task, undefined, {graph})
  const id = reviewed(d, {...proposal, action:'suspend'})
  assert.throws(() => d.decide(id, eve, 'approve', 'claimed P'), /dependency/)
  graph.add('main', 'needs P', ['P'])
  graph.notify('Q', 'proved', 'evidence')
  const other = new ReviewDesk(task, undefined, {graph})
  const id2 = reviewed(other, {...proposal, action:'suspend'})
  assert.throws(() => other.decide(id2, eve, 'approve', 'Q still works'), /dependency/)
})

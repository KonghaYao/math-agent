import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sha } from '../../v6/src/store.ts'
import { finalVotes, reviewBatch, type Ask } from '../src/reviews.ts'

const prefix = 'run.team.1.local'
const drafts = { v6a: 'draft A', v6b: 'draft B', 'v6b.alt': 'another draft B' }
const accept = ({id, digest}: any) => ({ id, digest, decision: 'ACCEPT', evidence: 'evidence for ' + id })
const single = (req: any) => ({ batch: req.batch, ...accept(req) })
const all = (req: any) => ({ batch: req.batch, votes: req.drafts.map(accept) })
const complete = ({ digest }: any) =>
  ({ digest, decision: 'ACCEPT', evidence: 'covers both directions', uses: { 'v6a->v6b': 'bounds the sum' } })

test('joint review follows all individual reads, includes objections and does not inherit votes', async () => {
  const seen: string[] = []
  const ask: Ask = async (key, actor, _, req: any) => {
    assert.equal(key, actor)
    seen.push(actor)
    if (key.endsWith('.joint')) {
      assert.deepEqual(seen, [...Object.keys(drafts).map(id => prefix + '.individual.' + id), prefix + '.joint'])
      assert.deepEqual(req.drafts, Object.entries(drafts).map(([id, source]) => ({ id, digest: sha(source), source })))
      assert.deepEqual(Object.keys(req).sort(), ['batch', 'drafts'])
      const joint = all(req)
      joint.votes.reverse()
      joint.votes[0].decision = 'REJECT'
      joint.votes[0].evidence = 'localized gap'
      return joint
    }
    assert.deepEqual(Object.keys(req).sort(), ['batch', 'digest', 'id', 'source'])
    const first = single(req)
    if (req.id === 'v6b') first.decision = 'REJECT'
    return first
  }
  const result = await reviewBatch(ask, prefix, drafts)
  assert(result.v6a.pass)
  assert(!result.v6b.pass)
  assert(!result['v6b.alt'].pass)
  assert.equal(JSON.parse(result.v6b.feedback).individual.decision, 'REJECT')
  assert.equal(JSON.parse(result['v6b.alt'].feedback).joint.evidence, 'localized gap')
})

test('even one draft receives independent joint review and a stage-specific receipt', async () => {
  const batches: string[] = []
  const ask: Ask = async (_, __, ___, req: any) => {
    batches.push(req.batch)
    return req.drafts ? all(req) : single(req)
  }
  for (const [key, source] of [['arm1', 'a'], ['arm2', 'a'], ['arm2', 'a\n']]) {
    const result = await reviewBatch(ask, key, {solution: source})
    assert(result.solution.pass)
  }
  assert.equal(batches.length, 6)
  for (const i of [0, 2, 4]) assert.equal(batches[i], batches[i + 1])
  assert.equal(new Set(batches).size, 3)
  await assert.rejects(reviewBatch(ask, prefix, {v6a:'a', solution:'b'}), /Mixed review stages/)
  await assert.rejects(reviewBatch(ask, prefix, {}), /Empty review batch/)
})

test('reject stale, duplicate, missing and unbound review receipts', async () => {
  for (const edit of [
    (v: any) => { v.votes[0].digest = sha('stale') },
    (v: any) => { v.batch = sha('stale') },
    (v: any) => { v.votes[1] = v.votes[0] },
    (v: any) => { v.votes.pop() },
    (v: any) => { v.votes[1].evidence = ' ' },
    (v: any) => { v.votes[1].decision = 'OK' }
  ]) {
    await assert.rejects(reviewBatch(async (_, __, ___, req: any) => {
      if (!req.drafts) return single(req)
      const joint = all(req)
      edit(joint)
      return joint
    }, prefix, drafts))
  }
  await assert.rejects(reviewBatch(async (_, __, ___, req: any) =>
    ({ ...single(req), digest: sha('other') }), prefix, drafts), /source mismatch/)
})

test('V is a prerequisite, R1 cannot stop R2, and no reviewer sees other findings', async () => {
  const seen: string[] = []
  const source = 'a locked solution'
  const votes = await finalVotes(async (key, actor, _, req: any) => {
    seen.push(key)
    assert.equal(key, actor)
    assert.deepEqual(req, { source, digest: sha(source) })
    return key.endsWith('.R1') ? { ...complete(req), decision:'REJECT' } : complete(req)
  }, 'final', source)
  assert.deepEqual(seen, ['final.V', 'final.R1', 'final.R2'])
  assert.deepEqual(votes.map(v => v.decision), ['ACCEPT', 'REJECT', 'ACCEPT'])
  assert.equal(votes[0].uses['v6a->v6b'], 'bounds the sum')
  const rejected = await finalVotes(async (key, _, __, req: any) => {
    assert.equal(key, 'arm.V')
    return { ...complete(req), decision:'REJECT', uses:{} }
  }, 'arm', source)
  assert.deepEqual(rejected, [{ decision:'REJECT', uses:{} }])
})

test('bind each final ballot to original bytes with concrete evidence and well-formed uses', async () => {
  for (const patch of [
    {digest: sha('changed')}, {decision: 'ACCEPTED'}, {evidence: ''},
    {uses: []}, {uses: {'v6b->v6a':'backwards'}}, {uses: {'v6a->v6b':'  '}}
  ]) {
    await assert.rejects(finalVotes(async (key, _, __, req: any) =>
      key.endsWith('.R2') ? { ...complete(req), ...patch } : complete(req), 'final', 'proof'))
  }
  const votes = await finalVotes(async (_, __, ___, req: any) =>
    ({ ...complete(req), uses:{} }), 'final', 'proof')
  assert.equal(votes.filter(v => v.decision === 'ACCEPT').length, 3)
})

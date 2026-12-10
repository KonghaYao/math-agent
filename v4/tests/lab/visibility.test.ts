import test from 'node:test'
import assert from 'node:assert/strict'
import {discover, emptyIndex, manifestFor, publish, retract, safeRel, verifyManifest, visible, type Artifact} from '../../src/lab/coop/materials.ts'
import {addDemand, emptyDemand, offer, respond, suggest} from '../../src/lab/coop/demand.ts'
import type {Seat} from '../../src/lab/coop/seats.ts'

const seat = (id: string, group: Seat['group']): Seat => ({id, group, slot: group === 'H' ? 4 : group === 'F' ? 2 : 3, role: 'research', visibility: group === 'H' ? 'H' : group === 'F' ? 'pool' : 'solo', turns: 1})
const artifact = (id: string, arm: string, visibility: Artifact['visibility'], status: Artifact['status'] = 'published'): Artifact => ({
  id, author: arm.toLowerCase() + '1', arm, kind: 'lemma', path: `materials/${id}.lean`, sha256: 'a'.repeat(64),
  visibility, status, created_at: '2026-01-01T00:00:00Z', summary: 'failed route ' + id, tags: ['failed'],
})
const caseFiles = [{path: 'case/Problem.lean', sha256: 'b'.repeat(64), visibility: 'public' as const, arm: 'public'}]

test('private, absolute and traversal paths fail closed', () => {
  assert.throws(() => safeRel('.archive/28/private/proof.lean'))
  assert.throws(() => safeRel('/etc/passwd'))
  assert.throws(() => safeRel('materials/../../private/x'))
  assert.throws(() => safeRel('C:/x'))
  assert.equal(safeRel('materials/a.lean'), 'materials/a.lean')
})

test('H material is invisible to F and S, visible to H and the verifier', () => {
  const index = emptyIndex()
  publish(index, artifact('h-lemma', 'H', 'H'))
  publish(index, artifact('public-lemma', 'H', 'public'))
  assert.equal(visible(index.artifacts[0], seat('f1', 'F')), false)
  assert.equal(visible(index.artifacts[0], seat('s1', 'S')), false)
  assert.equal(visible(index.artifacts[0], seat('h2', 'H')), true)
  assert.equal(visible(index.artifacts[0], seat('v1', 'V')), true)
  const f = manifestFor(seat('f1', 'F'), '.', caseFiles, index)
  assert.deepEqual(f.entries.map((e) => e.path), ['case/Problem.lean', 'materials/public-lemma.lean'])
  const h = manifestFor(seat('h1', 'H'), '.', caseFiles, index)
  assert(h.entries.some((e) => e.path === 'materials/h-lemma.lean'))
  assert.equal(verifyManifest(h, seat('h1', 'H')).pass, true)
})

test('abandoned failures stay discoverable; retracted material is not visible', () => {
  const index = emptyIndex()
  publish(index, artifact('failed', 'H', 'H', 'abandoned'))
  publish(index, artifact('bad', 'H', 'H'))
  retract(index, 'bad', 'h1')
  const h = seat('h2', 'H')
  assert.deepEqual(discover(index, h, 'failed').map((a) => a.id), ['failed'])
  assert.equal(discover(index, h).some((a) => a.id === 'bad'), false)
})

test('demand decline is recorded; suggestion is advisory; only the owner accepts', () => {
  const d = emptyDemand()
  const demand = addDemand(d, {seat: 'h1', arm: 'H', statement: 'need a bridge', purpose: 'connect P and Q', acceptable_weakening: 'weaker form is fine'})
  suggest(d, demand.id, ['artifact-1'])
  const supply = offer(d, {demand: demand.id, from: 'h2', note: 'I have a partial bridge'})
  assert.throws(() => respond(d, supply.id, 'h3', 'accepted'))
  const declined = respond(d, supply.id, 'h1', 'declined', 'wrong direction')
  assert.equal(declined.decision, 'declined')
  assert.equal(declined.reason, 'wrong direction')
  assert.equal(d.suggestions[0].forced, false)
  assert.equal(d.demands[0].status, 'declined')
})

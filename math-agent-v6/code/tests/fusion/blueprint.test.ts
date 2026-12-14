// Synthetic fixtures for protocol invariants. No Lean or Mini outcomes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { Blueprint, type BlueprintCheck } from '../../src/lab/fusion/blueprint.ts'

const cfg = { members: ['A', 'B'], prelude: 'import Problem', target: 'theorem solution : Claim' }
const graph = [
  { id: 'target', declaration: cfg.target, owner: 'A', depends: ['side', 'mid'] },
  { id: 'side', declaration: 'theorem left : True', owner: 'B', depends: [] },
  { id: 'mid', declaration: 'theorem middle : True', owner: 'B', depends: ['base'] },
  { id: 'base', declaration: 'theorem base : True', owner: 'A', depends: [] }
]
const revision = graph.map(n => n.id === 'base' ? { ...n, declaration: 'theorem base (h : True) : True' } : n)
const seal = { op: 'seal', goal: 'Claim', representation: 'Prop', statement: 'True', limits: 'left only' }
const propose = { op: 'propose', version: 0, peer: 'B', conflict: 'B requires a premise absent from A', bridge: 'mid', nodes: graph }
const revise = { op: 'revise', version: 1, nodes: revision, reason: 'add required hypothesis', evidence: 'diagnostic 1' }
const at = '2026-01-01T00:00:00Z'
const ok: BlueprintCheck = (_, kind) => ({ pass: true, evidence: 'fixture-' + kind })
function ready(check = ok) {
  const bp = new Blueprint(cfg, check)
  bp.apply('A', seal, at)
  bp.apply('B', { ...seal, statement: 'True → True', limits: 'requires h' }, at)
  return bp
}
function work(bp: Blueprint, version: number, reuse = false) {
  bp.apply('A', { op: 'draft', version }, at)
  for (const id of ['base', 'mid', 'side', 'target']) {
    const actor = graph.find(n => n.id === id)!.owner
    bp.apply(actor, { op: 'assign', id, version, decision: 'accept', reason: 'assigned' }, at)
    const action = id === 'side' && reuse ? { op: 'recheck' } : { op: 'fill', body: 'by\n  trivial' }
    assert.ok(bp.apply(actor, { ...action, id, version }, at).pass)
  }
}

test('P01 / H01 • seal before reveal and preserve both sources', () => {
  const bp = new Blueprint(cfg, ok)
  const before = bp.view('B')
  bp.apply('A', seal, at)
  assert.deepEqual(before, bp.view('B'))
  assert.throws(() => bp.view('I'))
  assert.throws(() => bp.apply('A', seal, at))
  assert.throws(() => bp.apply('A', propose, at))
  bp.apply('B', { ...seal, statement: 'True → True' }, at)
  bp.apply('A', propose, at)
  const v = bp.view('A')
  assert.deepEqual(v.current?.conflict.sources, v.plans.map(p => p.hash))
  assert.throws(() => bp.apply('A', revise, at))
  assert.throws(() => bp.apply('B', { ...revise, nodes: [...graph].reverse() }, at))
  bp.apply('B', revise, at)
  assert.equal(bp.view('B').coCreated, false)
  work(bp, 2)
  assert.equal(bp.view('B').coCreated, true)
  assert.equal(bp.view('B').current?.nodes.find(n => n.id === 'mid')?.proof?.check.evidence, 'fixture-local')
})

test('H02 • draft placeholders leave obligations open, fills cannot change declarations', () => {
  const bp = ready((s, kind) => {
    assert.equal(kind === 'draft', s.includes('sorry'))
    return { pass: kind === 'draft', evidence: 'synthetic' }
  })
  assert.throws(() => bp.apply('A', { ...propose, nodes: graph.map(n => n.id === 'base' ? { ...n, depends: ['mid'] } : n) }, at))
  assert.throws(() => bp.apply('A', { ...propose, nodes: graph.map(n => n.id === 'target' ? { ...n, declaration: 'theorem solution : True' } : n) }, at))
  bp.apply('A', propose, at)
  const version = 1, id = 'base'
  bp.apply('A', { op: 'draft', version }, at)
  assert.equal(bp.view('A').open.length, 4)
  assert.throws(() => bp.apply('A', { op: 'assemble', version }, at))
  const fill = { op: 'fill', id, version, body: 'by trivial' }
  for (const decision of ['reject', 'question', 'accept']) {
    bp.apply('A', { op: 'assign', id, version, decision, reason: 'hypothesis' }, at)
    if (decision !== 'accept') assert.throws(() => bp.apply('A', fill, at))
  }
  assert.throws(() => bp.apply('B', fill, at))
  assert.throws(() => bp.apply('A', { ...fill, declaration: 'theorem base : False' }, at))
  assert.throws(() => bp.apply('A', { ...fill, pass: true }, at))
  for (const body of ['by sorry', 'by admit', 'by trivial\naxiom x : False', 'by trivial\ntheorem other : True := by trivial']) {
    assert.throws(() => bp.apply('A', { ...fill, body }, at))
  }
  assert.equal(bp.apply('A', fill, at).pass, false)
  assert.ok(bp.view('A').open.includes(id))
})

test('H03 • invalidate transitively, bind reuse to a fresh check, replay exact bytes', () => {
  const bp = ready()
  bp.apply('A', propose, at)
  work(bp, 1)
  assert.equal(bp.view('A').coCreated, false)
  bp.apply('B', revise, at)
  const v = bp.view('B')
  assert.deepEqual(v.current?.invalidated, ['base', 'mid', 'target'])
  assert.equal(v.open.length, 4)
  assert.deepEqual(v.current?.nodes.filter(n => n.candidate).map(n => n.id), ['side'])
  assert.throws(() => bp.apply('A', { op: 'fill', id: 'base', version: 1, body: 'by trivial' }, at), /stale/)
  work(bp, 2, true)
  const action = { op: 'assemble', version: 2 }
  const result = bp.apply('A', action, at)
  assert.ok(result.lean && !result.lean.includes('sorry'))
  assert.equal(result.hash, createHash('sha256').update(result.lean).digest('hex'))
  const snap = bp.snapshot()
  const restored = new Blueprint(cfg, ok, JSON.parse(JSON.stringify(snap)))
  assert.deepEqual(restored.apply('B', action, at), result)
  snap.log.at(-1)!.checks[0]!.hash = 'tampered'
  assert.throws(() => new Blueprint(cfg, ok, snap), /source mismatch/)
  restored.apply('A', { ...revise, version: 2, environment: 'def extra := True' }, at)
  assert.equal(restored.view('B').current?.invalidated.length, 4)
})

test('H02 / H03 • failed local replay reopens affected chain, failed final yields no candidate', () => {
  let fail = 'none'
  const bp = ready((_, kind) => ({ pass: kind !== fail, evidence: 'fixture' }))
  bp.apply('A', propose, at)
  work(bp, 1)
  for (fail of ['final', 'local']) {
    const result = bp.apply('A', { op: 'assemble', version: 1 }, at)
    assert.equal(result.pass, false)
    assert.equal(result.lean, undefined)
  }
  assert.deepEqual(bp.view('A').open, ['base', 'mid', 'target'])
})

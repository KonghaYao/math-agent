// Synthetic proposition, checked by real Lean. No Mini run or research data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Blueprint } from '../../src/lab/fusion/blueprint.ts'
import { makeDecisionGate, makeLeanCheck, screen } from '../../src/lab/fusion/lean.ts'

test('H01–H03 • Lean checks the revised bridge, every local dependency and the frozen final theorem', {
  skip: process.env.LEAN ? false : 'set LEAN to a Lean 4.24.0 executable'
}, t => {
  const problemDir = mkdtempSync(join(process.cwd(), 'fusion-blueprint-'))
  t.after(() => rmSync(problemDir, { recursive: true, force: true }))
  writeFileSync(join(problemDir, 'Problem.lean'),
    'def Claim := ∀ p q : Prop, p ∧ q → q ∧ p\ndef Counterexample := ¬ Claim\n')
  writeFileSync(join(problemDir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  const opts = { problemDir, workDir: join(problemDir, 'checks'), lean: process.env.LEAN ?? 'lean' }
  const check = makeLeanCheck({ ...opts, screen, gate: makeDecisionGate(opts) })
  const target = 'theorem solution : Claim'
  const bp = new Blueprint({ members: ['A', 'B'], prelude: 'import Problem', target }, check)
  const at = '2026-01-01T00:00:00Z'
  const act = (actor: string, input: unknown) => {
    const out = bp.apply(actor, input, at)
    assert.ok(out.pass, out.evidence)
    return out
  }
  act('A', { op: 'seal', goal: 'q', statement: 'p ∧ q → q', representation: 'projection', limits: 'drops p' })
  act('B', { op: 'seal', goal: 'Claim', statement: 'p ∧ q → q ∧ p', representation: 'pair', limits: 'requires both fields' })
  const bridge = { id: 'swap', declaration: 'theorem swapped (p q : Prop) (h : p ∧ q) : q', owner: 'A', depends: [] }
  const solution = { id: 'target', declaration: target, owner: 'B', depends: ['swap'] }
  act('A', { op: 'propose', version: 0, peer: 'B', conflict: 'A discards p required by B', bridge: 'swap', nodes: [bridge, solution] })
  const initial = act('B', { op: 'draft', version: 1 })
  assert.deepEqual(JSON.parse(initial.evidence).holes, ['swapped', 'solution'])
  assert.equal(bp.view('B').open.length, 2)
  act('B', { op: 'revise', version: 1, reason: 'retain p', evidence: 'the projected q alone does not supply the second conjunct',
    nodes: [{ ...bridge, declaration: bridge.declaration + ' ∧ p' }, solution] })
  assert.throws(() => bp.apply('A', { op: 'fill', version: 1, id: 'swap', body: 'by exact h.right' }, at), /stale/)
  const version = 2
  act('B', { op: 'draft', version })
  for (const { owner, id } of [bridge, solution]) {
    act(owner, { op: 'assign', version, id, decision: 'accept', reason: 'revised type supplies both fields' })
  }
  const fill = { op: 'fill', id: 'swap', version }
  const failure = bp.apply('A', { ...fill, body: 'by exact h.right' }, at)
  assert.equal(failure.pass, false)
  assert.match(failure.evidence, /compile_failed/)
  assert.equal(bp.view('A').coCreated, false)
  act('A', { ...fill, body: 'by\n  exact ⟨h.right, h.left⟩' })
  assert.equal(bp.view('B').coCreated, true)
  act('B', { op: 'fill', version, id: 'target', body: 'by exact swapped' })
  const result = act('B', { op: 'assemble', version })
  const audit = JSON.parse(result.evidence)
  assert.equal(audit.sourceSha256, result.hash)
  assert.equal(audit.branch, 'claim')
  assert.deepEqual(audit.axioms, [])
  assert.deepEqual(bp.snapshot().log.at(-1)?.checks.map(c => c.kind), ['local', 'local', 'final'])
})

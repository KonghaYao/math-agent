import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gate } from './gate.ts'

const lean = process.env.LEAN_BIN || './lean'
const problem = `import Std
def Claim : Prop := True
theorem publicHelper : True := True.intro
`
function run(body: string, targets = ['solution'], p = problem) {
  return gate(p, 'import Problem\n' + body + '\n', targets, lean)
}
function accept(body: string, targets = ['solution'], p = problem) {
  const result = run(body, targets, p)
  assert.equal(result.pass, true, result.status + ' ' + result.diagnostic)
  assert.equal(result.status, 'pass')
  assert.match(result.version, /4\.24\.0/)
  return result
}
const final = 'theorem solution : Claim := True.intro'

test('transitive value graph traverses helpers, omits unused and imported constants', () => {
  const r = accept(`
-- The name of the following declaration in a comment is not a dependency.
theorem unused : True := by trivial
theorem firstProof : True := publicHelper
theorem secondProof : True := firstProof
theorem solution : Claim := by
  classical
  exact secondProof`)
  assert.deepEqual(r.reachable, ['solution', 'secondProof', 'firstProof'])
  assert.deepEqual(r.edges, [['solution','secondProof'], ['secondProof','firstProof']])
  assert.deepEqual(r.paths.firstProof, ['solution','secondProof','firstProof'])
  assert.deepEqual(r.axioms, [])
})
test('only references in values count, even for local definitions', () => {
  const r = accept(`
theorem marker : True := publicHelper
def Tag (_h : True) : Prop := True
theorem marked : Tag marker := True.intro
theorem solution : Claim := marked`)
  assert.deepEqual(r.reachable, ['solution', 'marked'])
})
test('explicit application and binder use are separate evidence', () => {
  const r = accept(`
theorem v6a : (∀ n : Nat, n ≤ n + 1) := by intro n; omega
theorem v6b : True := True.intro
theorem v6c (v6a : ∀ n : Nat, n ≤ n + 1) (v6b : True) : Claim := v6b
theorem solution : Claim := v6c v6a v6b`)
  assert.deepEqual(r.usedArgs.v6c, [false, true])
  assert.deepEqual(new Set(r.reachable), new Set(['solution', 'v6a', 'v6b', 'v6c', 'v6a._proof_1']))
  assert.deepEqual(r.paths['v6a._proof_1'], ['solution', 'v6a', 'v6a._proof_1'])
})
test('de Bruijn indices exclude uses in later binder domains', () => {
  const r = accept(`
theorem carry (n : Nat) (h : n = n) (a : True) : True := a
theorem swap (a : True) (b : True) : True ∧ True := ⟨b, a⟩`, ['carry', 'swap'])
  assert.deepEqual(r.usedArgs.carry, [false, false, true])
  assert.deepEqual(r.usedArgs.swap, [true, true])
})
test('ordinary mathematical syntax, noncomputable def, classical, tactics and permitted axioms', () => {
  const r = accept(`
noncomputable def pick (p : Prop) (h : Nonempty p) : p := Classical.choice h
theorem helper₁ : ∀ n : Nat, n + 0 = n := by
  intro n
  simp
theorem helper₂ : 4 ≤ 9 := by decide
theorem helper₃ (p : Prop) : p ∨ ¬ p := by
  classical
  exact Classical.em p
theorem solution : Claim := pick True ⟨True.intro⟩`, ['solution', 'helper₁', 'helper₂', 'helper₃'])
  assert.ok(r.axioms.includes('Classical.choice'))
  assert.ok(r.reachable.includes('pick'))
})
test('empty targets check full local file and require no solution', () => {
  const r = accept('def val : Nat := 4', [])
  assert.deepEqual(r.reachable, [])
  assert.equal(run('theorem bad : False := True.intro', []).status, 'compile')
})
test('no theorem or local environment leaks across invocations', () => {
  accept('theorem fresh : True := True.intro', ['fresh'])
  assert.equal(run('theorem solution : Claim := fresh').status, 'compile')
  assert.equal(run('', ['publicHelper']).status, 'target')
  assert.equal(run('def helper : True := True.intro', ['helper']).status, 'target')
})
test('failure to match exact final declaration', () => {
  for (const bad of [
    'theorem other : Claim := True.intro',
    'theorem solution : True := True.intro',
    'theorem solution (p : True) : Claim := p',
    'theorem solution : (Claim) := True.intro',
    'def solution : Claim := True.intro',
    'theorem solution : Claim := False.elim (by assumption)'
  ]) assert.equal(run(bad).pass, false, bad)
  assert.equal(run('def Claim : Prop := True\n' + final, ['solution'], 'import Std\n').status, 'target')
})
test('no extra imports, commands, options, declaration tricks or placeholders', () => {
  for (const bad of [
    'import Std', 'import Problem', 'open Classical', 'namespace Hidden',
    '#check True', '#exit', 'set_option pp.all true', 'axiom escape : True',
    'theorem exploit : True := by sorry', 'theorem exploit : True := by admit',
    'theorem exploit : True := sorryAx True false',
    'theorem exploit : True := by native_decide', 'theorem exploit : True := by decide +native',
    'theorem exploit : True := by run_tac skip',
    'theorem exploit : True := by_elab pure True.intro',
    'unsafe def bad : Nat := 0', 'private def bad : Nat := 0', 'abbrev bad := 4',
    'def Foo.bar : Nat := 0', 'def «bad» : Nat := 0', '  def indented : Nat := 1',
    '@[simp] theorem exploit : True := True.intro',
    'macro "test" : term => `(True)', 'syntax "test" : term',
    'theorem exploit : True := by set_option maxHeartbeats 0 in trivial'
  ]) {
    const r = run(bad + '\n' + final)
    assert.equal(r.pass, false, bad)
    assert.ok(['policy','compile'].includes(r.status), JSON.stringify(r))
  }
  for (const bad of ['prelude\nimport Problem\n', 'import Std\n', '']) {
    const r = gate(problem, bad + final, ['solution'], lean)
    assert.equal(r.status, 'policy')
  }
})
test('indirect non-standard axioms rejected even through a neutral imported name and unused code', () => {
  const contaminated = problem + 'axiom extra : True\ntheorem benign : True := extra\n'
  for (const body of [
    'theorem solution : Claim := benign',
    'theorem hidden : True := benign\n' + final
  ]) {
    const r = run(body, ['solution'], contaminated)
    assert.equal(r.status, 'axiom', r.diagnostic)
    assert.ok(r.axioms.includes('extra'))
    assert.ok(!r.reachable.includes('benign'))
  }
  const r = run('theorem hidden : True := benign', [], contaminated)
  assert.equal(r.status, 'axiom')
})
test('toolchain failures fail closed', () => {
  assert.equal(gate(problem, 'import Problem\n' + final, [], 'missing-lean').status, 'toolchain')
})

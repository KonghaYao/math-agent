import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { makeDecisionGate, makeLeanCheck, screen } from '../../src/lab/fusion/lean.ts'

const problemDir = join(dirname(process.argv[1]!), '../../fixtures/fusion-connectivity/public')
const read = (file: string) => readFileSync(join(problemDir, file), 'utf8')

test('connectivity public inputs identify a reconstruction and contain only definitions and task', () => {
  assert.deepEqual(readdirSync(problemDir).sort(), ['Problem.lean','TASK.md','lean-toolchain'])
  assert.equal(read('lean-toolchain').trim(),'leanprover/lean4:v4.24.0')
  assert.match(read('TASK.md'),/reconstructs the public statement/)
  const problem = read('Problem.lean')
  assert.doesNotMatch(problem,/\b(?:theorem|lemma|solution|example|sorry|admit|axiom|import|unsafe|noncomputable)\b|#/)
  assert.deepEqual([...problem.matchAll(/^(?:def|abbrev) (\w+)/gm)].map(m => m[1]),
    ['Vertex','Edge','Joins','Path','Valid','Choices','Linked','Count','Claim','Counterexample'])
})

test('Lean checks the reconstructed graph semantics and mutually exclusive result types',
  {skip: process.env.LEAN ? false : 'set LEAN to Lean 4.24.0'}, t => {
  const workDir = mkdtempSync(join(process.cwd(),'.graph-test-'))
  t.after(() => rmSync(workDir,{recursive:true,force:true}))
  const opts = {problemDir, workDir, lean:process.env.LEAN!}
  const check = makeLeanCheck({...opts,screen,gate:makeDecisionGate(opts)})
  const probe = `import Problem

example : Valid (n := 3) [(0,1), (1,2)] := by unfold Valid; decide
example : ¬ Valid (n := 3) [(0,1)] := by unfold Valid; decide
example : ¬ Valid (n := 2) [(0,1), (0,1)] := by unfold Valid; decide
example : ¬ Valid (n := 2) [(0,1), (1,0)] := by unfold Valid; decide
example : ¬ Valid (n := 1) [(0,0)] := by unfold Valid; decide
example : Joins (n := 2) [(0,1)] 1 0 = true := by decide
example : (Choices (n := 3) [(0,1), (1,2)]).length = 16 := by decide
example : Linked (n := 2) [] [(0,1)] (fun x => x == 0) 0 1 true = true := by decide
example : Linked (n := 2) [] [(0,1)] (fun x => x == 1) 0 1 true = false := by decide
example : Count (n := 2) [(0,1)] (fun _ => false) 0 1 false = 2 := by decide
example : Count (n := 2) [(0,1)] (fun _ => false) 0 1 true = 0 := by decide
example : Claim → Counterexample → False := by
  intro claim witness
  obtain ⟨n, E, T, u, v, valid, lt⟩ := witness
  exact Nat.not_lt_of_ge (claim n E valid T u v) lt
`
  const result = check(probe,'local')
  assert.ok(result.pass,result.evidence)
  assert.equal(check(probe,'final').pass,false)
})

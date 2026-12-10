// Self-contained regression suite. No real case directory or check budget is used.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as fs from 'node:fs'
import {spawnSync} from 'node:child_process'
import {join,resolve} from 'node:path'
import {verify} from '../../src/tools/check.ts'

const lean=process.env.LEAN??resolve(import.meta.dirname,'../../../tmp/lean-4.24.0-linux/bin/lean')
const hasLean=fs.existsSync(lean)
const problem='namespace Case99\ndef Target : Prop := True\nend Case99\n'
const source='import Problem\n'
const good=source+`/- nested /- sorry -/ comment -/
set_option maxHeartbeats 500000
namespace Test
inductive Flag where
  | yes
theorem helper : Flag.yes = Flag.yes := rfl
end Test
theorem solution : True := by
  have h := Test.helper
  exact (fun _ : Test.Flag.yes = Test.Flag.yes => True.intro) h
`
test('checker regression',{skip:hasLean?false:'Lean 4.24.0 not installed'},()=>{
const prev=process.cwd()
const scratch=resolve(import.meta.dirname,'../../../tmp')
const base=fs.mkdtempSync(join(fs.existsSync(scratch)?scratch:import.meta.dirname,'checker-test-'))
try{
  fs.mkdirSync(join(base,'99'))
  process.chdir(join(base,'99'))
  for(const dir of ['public','private','trial'])fs.mkdirSync(dir)
  fs.writeFileSync('public/Problem.lean',problem)
  fs.writeFileSync('private/target.sha',createHash('sha256').update(problem).digest('hex'))
  const r=verify(good)
  assert.ok(r.pass,JSON.stringify(r))
  assert.equal(r.graph[0].first,9)
  assert.ok(r.graph.some(n=>n.name==='Test.helper'&&n.first===7))
  assert.ok(r.graph.some(n=>n.name==='Test.Flag'))
  for(const n of r.graph) for(const d of n.deps) assert.ok(r.graph.some(x=>x.name===d))
  assert.ok(verify(good,'Test.helper').pass)
  const tainted=verify(source+'theorem helper : True := Lean.trustCompiler\ntheorem solution : True := helper')
  assert.equal(tainted.pass,false)
  assert.match(tainted.steps.at(-1)!.text,/forbidden axiom Lean.trustCompiler/)
  for(const bad of [
    'import Lean\ntheorem solution : True := trivial',
    'axiom solution : True',
    'theorem solution : True := by sorry',
    'theorem solution : True := by admit',
    'theorem solution : True := by decide +native',
    'theorem solution : True := by run_tac pure ()',
    'set_option debug.skipKernelTC true',
    'set_option maxHeartbeats 0',
    'set_option maxRecDepth 10001',
    'run_cmd pure ()',
    'def solution : True := trivial',
    'theorem solution : True ∧ True := ⟨trivial,trivial⟩',
    'theorem solution : True := by exact False.elim',
    'theorem other : True := trivial',
    'theorem solution : True := by exact of_decide_eq_true rfl\n#eval 1',
    'theorem solution : True := by exact (by exact «sorryAx» True false)',
    'theorem solution : True := by exact (by exact Lean.ofReduceBool _ _ rfl)'
  ])assert.equal(verify(source+bad).pass,false,bad)
  assert.equal(verify(good,'Case99.Target').pass,false)
  assert.equal(verify(good,'Test.helper\nrun_cmd').pass,false)
  assert.equal(verify('theorem solution : True := trivial').pass,false)
  fs.writeFileSync('trial/Work.lean',source+'axiom solution : True')
  const cli=()=>spawnSync(process.execPath,[join(import.meta.dirname,'../../src/tools/check.ts'),'trial'])
  for(let i=1;i<=4;i++){
    assert.equal(cli().status,1)
    assert.equal(fs.readFileSync('trial/checks/'+i+'/Work.lean','utf8'),source+'axiom solution : True')
    assert.equal(JSON.parse(fs.readFileSync('trial/checks/'+i+'/result.json','utf8')).pass,false)
    fs.chmodSync('trial/checks/'+i,0o755)
  }
  assert.equal(cli().status,2)
  fs.appendFileSync('public/Problem.lean','\n')
  assert.match(verify(good).rejected??'',/digest mismatch/)
  console.log('Checker regression tests passed')
}finally{
  process.chdir(prev)
  fs.rmSync(base,{recursive:true,force:true})
}
})

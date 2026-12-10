import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {screen,sha} from '../../src/verify/common.ts'
const here=import.meta.dirname,src=path.resolve(here,'../../src/verify')
const lean=process.env.LEAN ?? path.resolve(here,'../../../tmp/lean-4.24.0-linux/bin/lean')
const hasLean=fs.existsSync(lean)
const target='def Target : Prop := ∀ n : Nat, n = n\n'
const sol='import Problem\nprivate theorem helper (n : Nat) : n = n := rfl\ntheorem solution : Target := helper\n'
function setup(t:any){
  const d=fs.mkdtempSync(path.join(here,'test-temp-'))
  t.after(()=>{
    function unlock(dir:string){fs.chmodSync(dir,0o755);for(const x of fs.readdirSync(dir,{withFileTypes:true}))if(x.isDirectory())unlock(path.join(dir,x.name))}
    unlock(d);fs.rmSync(d,{recursive:true,force:true})
  })
  const put=(f:string,c:string)=>fs.writeFileSync(path.join(d,f),c)
  put('Problem.lean',target);put('Solution.lean',sol);put('lean-toolchain','leanprover/lean4:v4.24.0\n')
  const call=(name:string,...args:string[])=>spawnSync(process.execPath,[path.join(src,name+'.ts'),...args],{cwd:d,encoding:'utf8',env:{...process.env,PROBLEM_SHA256:sha(target)}})
  const grade=(o='out')=>call('grade','.','Solution.lean',o)
  const check=()=>call('check','.')
  const read=(f:string)=>JSON.parse(fs.readFileSync(path.join(d,f),'utf8'))
  return {d,put,grade,check,read}
}

test('final syntax subset excludes placeholders, extra imports, unsafe commands and unsupported options',()=>{
  for(const extra of ['sorry','admit','axiom fake : Target','import Lean','#check True','run_cmd pure ()','native_decide','set_option maxHeartbeats 0','set_option pp.all true','/- unterminated','attribute [simp] helper']){
    assert.throws(()=>screen(sol+extra,true),undefined as any,extra)
  }
  screen('/- sorry /- nested -/ -/\n'+sol+'-- #check ignored\nset_option maxHeartbeats 900000',true)
})
test('compilation archive preserves incomplete draft, failed revision and diagnostics',{skip: hasLean ? false : 'Lean 4.24.0 not installed'},t=>{
  const x=setup(t)
  x.put('Solution.lean','import Problem\n#check Target\ntheorem partialResult : True := by sorry\n')
  const ok=x.check()
  assert.equal(ok.status,0,ok.stderr+ok.stdout)
  assert.equal(x.read('checks/1/result.json').kind,'draft-compilation-only')
  x.put('Solution.lean','import Problem\ntheorem t : False := by exact True.intro\n')
  assert.equal(x.check().status,1)
  const r=x.read('checks/2/result.json')
  assert.equal(r.pass,false)
  assert.match(r.steps.at(-1).stdout,/error/i)
  assert.match(fs.readFileSync(path.join(x.d,'checks/1/Solution.lean'),'utf8'),/partialResult/)
})
test('clean grade records proof graph and rejects reuse of old receipt directory',{skip: hasLean ? false : 'Lean 4.24.0 not installed'},t=>{
  const x=setup(t)
  x.put('Problem.olean','junk')
  const ok=x.grade()
  assert.equal(ok.status,0,ok.stderr+ok.stdout)
  const r=x.read('out/grade.json')
  assert.equal(r.pass,true);assert.equal(r.hashes['Problem.lean'],sha(target));assert.deepEqual(r.audit.axioms,[])
  assert.ok(r.audit.graph.some((n:any)=>n.name.endsWith('.helper')))
  assert.equal(x.grade().status,2)
})
test('compiled but weakened theorem fails kernel target comparison',{skip: hasLean ? false : 'Lean 4.24.0 not installed'},t=>{
  const x=setup(t)
  x.put('Solution.lean','import Problem\ntheorem solution : True := True.intro\n')
  assert.equal(x.grade().status,1)
  const r=x.read('out/grade.json')
  assert.equal(r.pass,false);assert.match(r.steps.at(-1).stdout,/does not prove/)
})
test('definition with matching type cannot impersonate theorem',{skip: hasLean ? false : 'Lean 4.24.0 not installed'},t=>{
  const x=setup(t);x.put('Solution.lean',sol.replace('theorem solution','def solution'))
  assert.equal(x.grade().status,1)
  assert.match(x.read('out/grade.json').steps.at(-1).stdout,/must be a theorem/)
})
test('public replacement, forbidden assumptions, missing proof and compiler mismatch fail closed',t=>{
  const x=setup(t)
  x.put('Problem.lean','def Target : Prop := True')
  assert.equal(x.grade().status,1)
  assert.match(x.read('out/grade.json').reason,/digest mismatch/)
  x.put('Problem.lean',target);x.put('Solution.lean','import Problem\naxiom fake : Target\ntheorem solution : Target := fake\n')
  assert.equal(x.grade('ax').status,1)
  assert.match(x.read('ax/grade.json').reason,/axiom/)
  x.put('Solution.lean','import Problem\ntheorem solution : Target := by sorry\n')
  assert.equal(x.grade('missing').status,1)
  assert.match(x.read('missing/grade.json').reason,/sorry/)
  x.put('Solution.lean',sol);x.put('lean-toolchain','leanprover/lean4:v4.23.0')
  assert.equal(x.grade('tool').status,1)
  assert.match(x.read('tool/grade.json').reason,/4.24.0/)
})

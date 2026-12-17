import {test, type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, readFileSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {runResearch} from '../../src/lab/fusion/workflow.ts'
import type {Ask, Packet} from '../../src/lab/fusion/mini.ts'

const dir=fileURLToPath(new URL('../../fixtures/fusion-smoke/public/',import.meta.url))
const plan=(s:string)=>({action:'PLAN',plan:{goal:'test',statement:s,representation:s,limits:'unknown'}})
const fragment='import Problem\ntheorem firstSwap (a b : Nat) : a+b=b+a := Nat.add_comm a b\n'
const solution='import Problem\ntheorem solution : Claim := Nat.add_comm\n'
const live={skip:process.env.LEAN?false:'requires Lean 4.24.0'}
async function scenario(t:TestContext,roster:string[],turns:number,ask:Ask,arm:'A'|'B'='B',budget=50){
  const out=mkdtempSync(join(tmpdir(),'test-fusion-'))
  t.after(()=>rmSync(out,{force:true,recursive:true}))
  const events:{name:string,data:unknown}[]=[]
  const result=await runResearch({out,problemDir:dir,lean:process.env.LEAN||'lean',arm,
    task:readFileSync(join(dir,'TASK.md'),'utf8'),problem:readFileSync(join(dir,'Problem.lean'),'utf8'),
    model:'test',seed:'test',budget,roster,turns,forkTurns:0,concurrency:3,
    ask,emit:(name,data)=>events.push({name,data:structuredClone(data)})})
  return {out,result,events}
}

test('workflow: fail closed when one H plan is incomplete, independent seats stay isolated',async t=>{
  const {result}=await scenario(t,['s1','i1','h1','h2'],2,async (s,n,p)=>{
    assert(!p.plans && !p.boards)
    if(n===1){
      assert(!p.materials && !p.problem)
      return s==='h2'?{action:'MORE'}:plan(s)
    }
    if(s==='h1')assert.deepEqual(p.materials,[])
    else assert(['s1','i1'].includes(s)&&!p.materials)
    return {action:'STOP'}
  })
  assert.equal(result.outcome.pass,false)
  assert.equal(result.outcome.replay,'not_run')
})

test('workflow: visible next wave only, exact Lean reuse required, pool rejected',live,async t=>{
  const {result}=await scenario(t,['s1','f1','h1','h2'],3,async (s,n,p)=>{
    if(n===1)return plan(s)
    if(s==='s1')assert(!p.materials&&!p.plans)
    if(s.startsWith('h'))assert(p.plans && p.boards)
    if(n===2){
      if(s==='f1')return {action:'PUBLISH',lean:fragment,publish:{visibility:'public'}}
      if(s==='h2')return {action:'PUBLISH',checks:[],lean:'private draft',publish:{visibility:'pool'}}
      if(s==='h1')assert.deepEqual(p.materials,[])
    }
    if(s==='h1'&&n===3){
      const visible=p.materials as Packet[]
      assert.deepEqual(visible.map(m=>m.body),[fragment])
      return {action:'MORE',checks:[fragment,fragment+'theorem nextSwap (a b : Nat) : a+b=b+a := firstSwap a b\n']}
    }
    return {action:'MORE'}
  })
  assert.equal(result.material.objects,1)
  assert.equal(result.material.authorized,4) // policy permits f2 and all three H seats
  assert.equal(result.material.delivered,2) // only h1 + h2 are active
  assert.equal(result.material.checkedReuse,1)
  assert.equal(result.handoffs.length,1)
  assert.equal(result.handoffs[0].to,'h1')
})

test('workflow: blind plan precedes evidence and independent verdict, personal stop is scoped',async t=>{
  const visits:string[]=[]
  const {result,events}=await scenario(t,['s1','f1'],3,async (s,n,p)=>{
    visits.push(s+'/'+n)
    if(s==='blind-1'&&n===1){
      assert(!JSON.stringify(p).includes('secret obstacle'))
      return {feasibility:'uncertain',plan:'investigate'}
    }
    if(s==='blind-1'){
      assert.equal((p.report as Packet).attempts,'secret obstacle')
      return {finding:'exhausted',alternative:null}
    }
    if(s==='judge-1')return {decision:'approve',reason:'confirmed'}
    if(n===1)return plan(s)
    if(s==='f1')return {action:'MORE',failure:{attempts:'secret obstacle'},closure:{action:'terminate'}}
    assert(!JSON.stringify(p).includes('secret obstacle'))
    return {action:'MORE'}
  })
  assert(!visits.includes('f1/3')&&visits.includes('s1/3'))
  assert.equal(result.decisions.f1.state,'terminated')
  assert.deepEqual(events.map(e=>e.name).filter(x=>['blind_seal','evidence_read','decision'].includes(x)),
    ['blind_seal','evidence_read','decision'])
})

test('workflow: whole proof, three blind votes, final replay and immutable choice',live,async t=>{
  const reviews:string[]=[]
  const {out,result}=await scenario(t,['s1','i1'],2,async (s,n,p)=>{
    if(s==='s1'||s==='i1')return n===1?plan(s):{action:'SUBMIT',submit:{solution}}
    assert.equal(p.source,solution)
    assert(!JSON.stringify(p).includes('judgment-'))
    reviews.push(s)
    return {decision:'ACCEPT',reason:'judgment-'+s}
  },'A')
  assert.equal(result.submissions,2)
  assert.deepEqual(reviews,['v1','r1','r2'])
  assert.equal(result.outcome.pass,true)
  assert.equal(result.outcome.replay,'pass')
  assert.equal(readFileSync(join(out,'Solution.lean'),'utf8'),solution)
})

test('workflow: insufficient budget ends cleanly without a partial wave',async t=>{
  const calls:string[]=[]
  const {events,result}=await scenario(t,['s1'],2,async (s,n)=>{
    calls.push(s+'/'+n)
    return plan(s)
  },'B',1)
  assert.deepEqual(calls,['s1/1'])
  assert.equal(result.outcome.pass,false)
  assert(events.some(e=>e.name==='budget_exhausted'))
})

test('workflow: one malformed decision cannot end another seat',async t=>{
  const seen:string[]=[]
  const {events}=await scenario(t,['s1','i1'],3,async (s,n)=>{
    seen.push(s+'/'+n)
    if(n===1)return plan(s)
    return s==='i1'?{_invalidReply:'invalid_json'}:{action:'MORE'}
  })
  assert(seen.includes('s1/3')&&!seen.includes('i1/3'))
  assert.equal(events.filter(e=>e.name==='invalid_reply').length,1)
})

test('workflow: verified repair wakes the waiting recipient only after the exact declaration passes',live,async t=>{
  const seen:number[]=[]
  const {result,events}=await scenario(t,['f1','h1'],6,async (s,n)=>{
    if(s==='blind-1')return n===1?{feasibility:'unknown',plan:'inspect'}:{finding:'missing',alternative:null}
    if(s==='judge-1')return {decision:'approve',reason:'waiting for named input'}
    if(n===1)return plan(s)
    if(s==='f1'&&[2,4,5].includes(n))return {action:'PUBLISH',publish:{visibility:'public'},
      lean:n===2?fragment.replace('Nat.add_comm a b','rfl'):n===4?'import Problem\ntheorem firstSwap : True := by trivial\n':fragment}
    if(s==='h1'){
      seen.push(n)
      if(n===3)return {action:'MORE',failure:{missing:['artifact-f1-2']},closure:{action:'suspend'}}
    }
    return {action:'MORE'}
  })
  assert.equal(result.decisions.h1.state,'active')
  assert.deepEqual(seen,[2,3,6])
  assert.equal(events.filter(e=>e.name==='dispatch').length,1)
})

import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {test,type TestContext} from 'node:test'
import {joinProof} from '../../v6/src/contracts.ts'
import {sha} from '../../v6/src/store.ts'
import {Trial,digest,type Config,type Transport} from '../src/runtime.ts'
import {run} from '../src/research.ts'
import {leanVerifier,type Verifier} from '../src/verify.ts'
import type {Packet,Receipt} from '../src/mini.ts'

const task={problem:'import Std\ndef Claim : Prop := (3 : Nat) = 3\n',taskSha:sha('task'),toolchainSha:sha('pin')}
const graph=(n=2)=>({shared:'',parts:[
  {goal:'(1 : Nat) = 1',scope:'initial identity',deps:[]},
  {goal:'('+n+' : Nat) = '+n,scope:'second identity',deps:['v6a']},
  {goal:'Claim',scope:'root',deps:['v6b']}
]})
const ok={pass:true,status:'pass',diagnostic:''}
const check=(s:string)=>s.includes('False')?{pass:false,status:'compile',diagnostic:'first draft mismatch'}:ok
const fake:Verifier={
  plan:()=>ok,part:(_t,_p,_id,s)=>check(s),final:(_p,s)=>check(s),
  merge:(_t,p,files)=>({...ok,source:joinProof(p,files),edges:p.parts.flatMap(d=>d.deps.map(from=>({
    from,to:d.name,used:true,broken:true,inGraph:true,diagnostic:"Unknown identifier '"+from+"'"
  })))})
}
type Mode='handoff'|'revise'|'alternative'|'decline'|'reject'|'unobserved'|'duplicate'|'helper-only'|'wrong-vote'
function scripted(mode:Mode,k:string,body:any):unknown {
  const {payload:d}=body
  if(k.includes('.try.')&&mode==='helper-only')return {source:'import Problem\ntheorem helper : True := False\n-- theorem solution : Claim := ...',status:'PARTIAL',gap:'helper only',retry:false}
  if(k.includes('.try.'))return {source:'import Problem\ntheorem solution : Claim := by exact False\n',
    gap:'SOLO_PRIVATE',status:mode==='unobserved'?'COMPLETE':'PARTIAL',retry:false}
  if(k==='T.initial')return graph()
  if(k.includes('.summary.'))return {brief:'Treat hypotheses as conditional.'}
  if(k.includes('.write.')){
    const {target:id,preamble,header}=d.bindings
    let term=id==='v6a'?'rfl':id==='v6b'?'congrArg Nat.succ v6a':'congrArg Nat.succ v6b'
    let request='STOP'
    if(k.startsWith('T.r1.')&&id==='v6a'&&k.endsWith('.0')){term='by exact False';request='SELF'}
    if(k.startsWith('T.r1.')&&id==='v6b'){term='by exact False';request='TRANSFER'}
    if(k.startsWith('T.r2.')&&id==='v6b'&&(mode==='revise'||mode==='alternative')){
      term='by exact False.intro'; request='REPLAN'
    }
    if(k.startsWith('T.r2.')&&id==='v6b'&&mode==='duplicate'){term='by  exact False   -- original file'}
    if(k.startsWith('T.r3.')&&id==='v6b')term='congrArg (fun x : Nat => x+3) v6a'
    if(k.startsWith('T.r3.')&&id==='v6c')term='congrArg Nat.pred v6b'
    return {source:preamble+header+' '+term+'\n',request,gap:request==='STOP'?'':'typed identity missing'}
  }
  if(k.includes('.individual.'))return {batch:d.batch,id:d.id,digest:d.digest,decision:'ACCEPT',evidence:'draft read'}
  if(k.endsWith('.joint'))return {batch:d.batch,votes:d.drafts.map((x:any)=>({
    id:x.id,digest:x.digest,decision:'ACCEPT',evidence:'batch read'
  }))}
  if(k.endsWith('.advisor'))return {mode:'check-boundaries'}
  if(k.endsWith('.accept'))return {accept:mode!=='decline'}
  if(k.endsWith('.proposal'))return {plan:graph(4),reason:'alternative bridge',bridge:'use predecessor'}
  if(k.endsWith('.blind')){assert.deepEqual(Object.keys(d),['p']);return {plan:'independent old route'}}
  if(k.endsWith('.challenge'))return {digest:d.digest,finding:'verified scope',alternative:mode==='alternative'?'another path':null}
  if(k.endsWith('.decision'))return {digest:d.digest,decision:'approve',reason:'valid change'}
  if(k.includes('.final.')){
    assert.deepEqual(Object.keys(d),['digest','source'])
    return {digest:mode==='wrong-vote'?sha('different'):d.digest,decision:mode==='reject'?'REJECT':'ACCEPT',
      evidence:'original statement checked',uses:{'v6a->v6b':'first equality mapped by a function','v6b->v6c':'applied second equality'}}
  }
  assert.fail('Unexpected packet '+k)
}
function fixture(ctx:TestContext,mode:Mode,kernel=fake,overrides:Partial<Config>={}){
  const dir=mkdtempSync(join(process.cwd(),'.v7-test-'))
  ctx.after(()=>rmSync(dir,{recursive:true,force:true}))
  const c={model:'offline',filesUrl:'http://127.0.0.1:7070/mcp',caseId:'test',rounds:3,
    selfRepairs:1,handoffs:1,replans:1,requests:60,systemChecks:40,probes:12,
    concurrency:3,armMs:600000,requestMs:240000,reviewMs:300000,stopAt:Date.now()+1200000,...overrides}
  const log:Packet[]=[],receipts=new Map<string,Receipt>()
  const transport:Transport={
    async send(_dir,p){
      log.push(p)
      if(p.key.startsWith('T.'))assert(!p.prompt.includes('SOLO_PRIVATE'))
      const r={key:p.key,actor:p.actor,session:'unique-'+p.key,inputId:p.key,digest:digest(p),
        text:JSON.stringify(scripted(mode,p.key,JSON.parse(p.prompt))),receivedAt:Date.now(),turn:p.key}
      receipts.set(p.key,r);return r
    },
    verify(_dir,p){const r=receipts.get(p.key)!;assert.equal(r.digest,digest(p));return r}
  }
  return {log,trial:(replay=false)=>new Trial(dir,c,task,kernel,transport,replay)}
}
test('L1 then L2: keep accepted units, replace exactly B, lock and replay without sending',async t=>{
  const f=fixture(t,'handoff')
  const r=f.trial()
  const result=await run(r)
  assert(result.strict&&result.team&&result.cooperative)
  assert.deepEqual('handoffs' in result&&result.handoffs,['v6b'])
  assert.equal(f.log.filter(p=>p.key.includes('.write.')).length,5)
  assert.equal(result.charges.T.probes,5)
  assert.deepEqual(result.counts,{selfRepairs:1,acceptedHandoffs:1,revisions:0,rounds:2})
  assert.equal(f.log.filter(p=>p.key.startsWith('T.r2.')&&p.key.includes('.write.')).length,1)
  const n=f.log.length
  assert.deepEqual(await run(f.trial(true)),result)
  assert.equal(f.log.length,n)
  await assert.rejects(run(f.trial()),/sealed/)
})
test('L3: sealed counter-plan precedes evidence; changed B invalidates C, A rechecked, no false handoff credit',async t=>{
  const f=fixture(t,'revise')
  const r=f.trial()
  const result=await run(r)
  assert(result.team&&result.strict)
  assert.deepEqual('handoffs' in result&&result.handoffs,[])
  assert(r.get('T.r2.p0.revision.commit')&&r.get('T.r3.p1.v6a.reuse.check'))
  assert(f.log.some(p=>p.key==='T.r3.p1.v6c.write.0'))
  assert.deepEqual(await run(f.trial(true)),result)
})
test('refusal, unchanged replacement, viable alternative and final veto do not reopen or pass',async t=>{
  for(const m of ['decline','duplicate','alternative','reject'] as const) {
    const f=fixture(t,m)
    const result=await run(f.trial())
    assert(!result.team&&!result.strict,m)
    assert(!f.log.some(p=>p.key.startsWith('T.r3.')))
    if(m==='reject')assert(!f.log.some(p=>p.key.endsWith('.R1')))
  }
})
test('a malformed control is never counted as a valid unsolved case',async t=>{
  const result=await run(fixture(t,'unobserved').trial())
  assert(result.cooperative&&!result.strict)
})
test('a broken helper without a real target does not establish solo failure',async t=>{
  const result=await run(fixture(t,'helper-only').trial())
  assert(result.team&&!result.strict)
})
test('wrong hash cannot produce a terminal outcome',async t=>{
  const trial=fixture(t,'wrong-vote').trial()
  await assert.rejects(run(trial),/source mismatch/)
  assert(trial.get('T.lock')&&!trial.get('result'))
})
test('budget exhaustion in a parallel batch is final and replayable',async t=>{
  const f=fixture(t,'handoff',fake,{requests:2})
  const result=await run(f.trial())
  assert(!result.team)
  assert.deepEqual(await run(f.trial(true)),result)
})
test('real Lean: scripted research roles exercise all three loops and exact final audit',
  {skip:!process.env.LEAN},async t=>{
    const f=fixture(t,'revise',leanVerifier(process.env.LEAN!))
    const result=await run(f.trial())
    assert(result.team&&result.cooperative&&result.strict)
    assert.deepEqual(await run(f.trial(true)),result)
  })

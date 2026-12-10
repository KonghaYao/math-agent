import {test} from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {send,offline,caseId,diagnostics,roster,infrastructure} from '../../src/mini/cli.ts'
import {audit} from '../../src/mini/src/live.ts'
import {fixture} from './swarm-fixture.ts'
const read=(p:string)=>fs.readFileSync(p,'utf8')
async function setup(t:any,answer=JSON.stringify({lean:'invalid fixture',notes:'synthetic'})){
 const dir=fs.mkdtempSync(path.resolve('mini-fixture-')),f=await fixture(()=>answer)
 t.after(()=>{f.close();fs.rmSync(dir,{recursive:true,force:true})})
 Object.assign(process.env,{MINI_CASE:'26',MINI_BUILD:'fixture',MINI_MODEL:'fixture',PERI_SWARM_API_KEY:'fixture-placeholder',PERI_SWARM_BASE_URL:f.url})
 return {dir,f}
}
function local(file:string,...args:string[]){
 const env={...process.env};delete env.PERI_SWARM_API_KEY
 return spawnSync(process.execPath,[path.resolve(import.meta.dirname,'../../src/mini',file),...args],{env,encoding:'utf8'})
}
test('14 isolated solver sessions, six independent briefers, boundaries and complete offline replay',async t=>{
 const {dir,f}=await setup(t)
 process.env.MINI_CASE='25';assert.throws(caseId);process.env.MINI_CASE='26'
 for(const r of ['a','a5','c3','d3','b4','g4','brief-c1'])await assert.rejects(send(dir,r,1,''))
 assert.equal(roster.length,14)
 for(const r of roster){
  if(/^[ac]/.test(r))await assert.rejects(send(dir,r,1,'foreign'))
  if(/^[bg]/.test(r)){
   await assert.rejects(send(dir,r,1,''))
   await send(dir,'brief-'+r,1,'private history')
  }
  await send(dir,r.toUpperCase(),1,/^[bg]/.test(r)?'approved '+r:r.startsWith('d')?'admitted':'')
  const p=read(dir+'/native/'+r+'/in/000001/prompt.json')
  assert.equal(JSON.parse(p).problem,read(path.resolve(import.meta.dirname,'../../fixtures/mini/26/public/Problem.lean')))
  assert(!p.includes('private history'))
 }
 await assert.rejects(send(dir,'a1',2,'diagnostic'))
 const before=f.calls.length
 await send(dir,'d1',1,'admitted')
 await assert.rejects(send(dir,'d1',1,'changed'))
 assert.equal(offline(dir).records.length,20)
 assert.equal(f.calls.length,before)
 assert.equal((await audit(dir)).sessionCount,20)
 assert.notEqual(local('replay.ts',dir).status,0)
 for(const r of roster){
  const run=local('score.ts',dir,r,'1')
  assert.equal(run.status,1,run.stderr);assert.match(run.stdout,/"checked":false/)
 }
 const replay=local('replay.ts',dir)
 assert.equal(replay.status,0,replay.stderr)
 assert.equal(JSON.parse(replay.stdout).rows.length,14)
 fs.appendFileSync(dir+'/scores/g1/000001/diagnostics.txt','changed')
 assert.notEqual(local('replay.ts',dir).status,0)
 fs.appendFileSync(dir+'/native/d1/out/000001/Work.lean','changed')
 assert.throws(()=>offline(dir))
})
test('repair binds exact same-seat compiler details and session, stops after success',async t=>{
 const lean=process.env.LEAN?'import Problem\ntheorem solution : Case26.Target := missingFixtureProof':'invalid fixture'
 const {dir}=await setup(t,JSON.stringify({lean,notes:'synthetic'}))
 const receipt=await send(dir,'C1',1,'')
 const p=dir+'/scores/c1/000001'
 await assert.rejects(send(dir,'c1',2,'foreign'))
 const run=local('score.ts',dir,'C1','1')
 assert.equal(run.status,1,run.stderr);assert.match(run.stdout,/"checked":false/)
 const msg=read(p+'/diagnostics.txt'),result=read(p+'/result.json')
 if(process.env.LEAN){assert.match(msg,/Submission failed/);assert.match(msg,/missingFixtureProof/)}
 assert.equal(infrastructure({...JSON.parse(result),steps:[{exit:-1}]}),true)
 await assert.rejects(send(dir,'c1',2,msg+'changed'))
 fs.writeFileSync(p+'/result.json',JSON.stringify({...JSON.parse(result),pass:true}))
 await assert.rejects(send(dir,'c1',2,msg))
 fs.writeFileSync(p+'/result.json',result)
 assert.equal((await send(dir,'c1',2,msg)).session,receipt.session)
 await assert.rejects(send(dir,'c1',5,msg))
 assert.equal(offline(dir).records[0].steps.length,2)
 assert.equal((await audit(dir)).turnCount,2)
 fs.appendFileSync(p+'/diagnostics.txt','changed')
 assert.throws(()=>offline(dir))
})
test('summary never masks compiler diagnostics',()=>{
 assert.equal(diagnostics({pass:false,rejected:'summary',steps:[{exit:1,text:'exact detail'}]}),'summary\nexact detail')
})
test('fenced JSON solver answer is parsed',async t=>{
 const answer='```json\n'+JSON.stringify({lean:'import Problem\n',notes:'fenced'})+'\n```'
 const {dir}=await setup(t,answer)
 await send(dir,'c1',1,'')
 const out=dir+'/native/c1/out/000001'
 assert.equal(read(out+'/Work.lean'),'import Problem\n')
 assert.equal(read(out+'/notes.md'),'fenced')
})
test('solver JSON extracted from surrounding prose',async t=>{
 const answer='Result follows:\n'+JSON.stringify({lean:'import Problem\n',notes:'prose'})+'\nEnd.'
 const {dir}=await setup(t,answer)
 await send(dir,'c1',1,'')
 const out=dir+'/native/c1/out/000001'
 assert.equal(read(out+'/Work.lean'),'import Problem\n')
 assert.equal(read(out+'/notes.md'),'prose')
})
test('malformed answer retained, archive rejected',async t=>{
 const {dir}=await setup(t,'malformed')
 await assert.rejects(send(dir,'a1',1,''))
 assert.equal(read(dir+'/native/a1/out/000001/answer.txt'),'malformed')
 assert.throws(()=>offline(dir))
})

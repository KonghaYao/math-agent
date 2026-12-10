import {test,type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {turn,verifyTurn} from '../../src/mini/src/transport.ts'
import {fixture} from './swarm-fixture.ts'
async function setup(t:TestContext){
 const d=fs.mkdtempSync(path.resolve('wire-fixture-')),f=await fixture()
 process.env.PERI_SWARM_BASE_URL=f.url
 process.env.PERI_SWARM_API_KEY='fixture-placeholder'
 t.after(()=>{fs.rmSync(d,{recursive:true,force:true});f.close()})
 const run=(k='a',input='first',dir=d)=>turn(dir,k,'fixture-model',input)
 return {...f,d,run}
}
test('wire fixture only: SDK, contract, delayed turn, pagination, isolation and offline binding',async t=>{
 const f=await setup(t);f.fault.pending=1
 const a=await f.run(),b=await f.run('b','next'),c=await f.run('a','first',f.d+'/other')
 assert.equal(a.text,'answer first');assert.equal(b.text,'answer next')
 assert.equal(a.session,b.session);assert.notEqual(a.turn,b.turn);assert.notEqual(a.session,c.session)
 const n=f.calls.length
 assert.deepEqual(await f.run(),a)
 await assert.rejects(f.run('a','different'),/different input/)
 delete process.env.PERI_SWARM_API_KEY
 assert.deepEqual(verifyTurn(f.d,'b','fixture-model','next'),b)
 assert.equal(f.calls.length,n)
 const p=f.d+'/steps/000001/proof.json',body=fs.readFileSync(p,'utf8')
 assert.doesNotMatch(body,/fixture-private-thought|fixture-placeholder/)
 fs.writeFileSync(p,body.replace('answer first','forged'))
 assert.throws(()=>verifyTurn(f.d,'b','fixture-model','next'),/digest mismatch/)
})
test('wire fixture only: commentary before final answer is accepted',async t=>{
 const f=await setup(t);f.fault.commentary=true
 const a=await f.run()
 assert.equal(a.text,'answer first')
 assert.equal(verifyTurn(f.d,'a','fixture-model','first').text,'answer first')
 const items=[...f.sessions.values()][0].items
 const tool=items.find((i:any)=>i.type==='message'&&i.role==='assistant'&&i.content.some((b:any)=>b.type==='tool_use'))
 assert.equal(tool.content.length,4)
 const user=items.find((i:any)=>i.type==='message'&&i.role==='user')
 assert.deepEqual(user.content.map((b:any)=>b.type),['text','input_text'])
 const final=items.find((i:any)=>i.phase==='final_answer')
 assert.deepEqual(final.content.map((b:any)=>b.type),['reasoning','output_text'])
})
test('wire fixture only: reject two output_text blocks in final answer',async t=>{
 const f=await setup(t);f.fault.doubleOutput=true
 await assert.rejects(f.run(),/missing final answer/)
})
test('wire fixture only: final answer is selected by phase, not position',async t=>{
 const f=await setup(t);f.fault.commentaryAfter=true
 const a=await f.run()
 assert.equal(a.text,'answer first')
})
test('wire fixture only: reject a turn without a final answer',async t=>{
 const f=await setup(t);f.fault.noAnswer=true
 await assert.rejects(f.run(),/expected one user and one final_answer assistant; got user=1 assistant=0 final=0/)
})
test('wire fixture only: reject two final answers',async t=>{
 const f=await setup(t);f.fault.doubleFinal=true
 await assert.rejects(f.run(),/got user=1 assistant=2 final=2/)
})
test('wire fixture only: dropped creation and ack reuse identity without adding a turn',async t=>{
 const f=await setup(t);f.fault.dropCreate=true;f.fault.dropAck=true
 await assert.rejects(f.run(),/uncertain/)
 await assert.rejects(f.run(),/uncertain/)
 await assert.rejects(f.run('b','next'),/pending/)
 assert.equal((await f.run()).text,'answer first')
 assert.equal(f.sessions.size,1);assert.equal([...f.sessions.values()][0].turns.size,1)
 assert.equal(f.calls.filter(p=>p.endsWith('/events')).length,2)
})
for(const flag of ['wrongContract','badTurn','wrongUser','cancel'] as const){
 test('wire fixture only: reject '+flag,async t=>{
  const f=await setup(t);f.fault[flag]=true
  await assert.rejects(f.run(),/swarm:/)
  assert.throws(()=>verifyTurn(f.d,'a','fixture-model','first'))
 })
}
test('wire fixture only: reject remote URL or absent project credential before dispatch',async t=>{
 const f=await setup(t)
 process.env.PERI_SWARM_BASE_URL='https://example.org/v1'
 await assert.rejects(f.run(),/loopback/)
 process.env.PERI_SWARM_BASE_URL=f.url;delete process.env.PERI_SWARM_API_KEY
 await assert.rejects(f.run(),/missing PERI_SWARM_API_KEY/)
 assert.equal(f.calls.length,0)
})

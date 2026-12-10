import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {replay} from '../../src/runtime/replay.ts'
const source=import.meta.dirname+'/../../fixtures/runtime/smoke'
test('archived Mini echo: one two-turn route and six identical simultaneous prompts',()=>{
 assert.deepEqual(replay(source),{verified:true,mode:'offline archived projections only',sessions:7,turns:8,wires:8})
})
for(const [name,damage] of [
 ['host answer changes',(p:string)=>fs.appendFileSync(p+'/runs/echo/01/response.txt','!')],
 ['a pending seat is omitted from native state',(p:string)=>fs.cpSync(p+'/runs/echo',p+'/runs/missing',{recursive:true})],
 ['different wire id replaces a receipt',(p:string)=>{const f=p+'/runs/echo/01/receipt.json';fs.writeFileSync(f,JSON.stringify({...JSON.parse(fs.readFileSync(f,'utf8')),wire:'other'}))}],
 ['a recorded proof is overwritten',(p:string)=>fs.writeFileSync(p+'/mini/native/echo/gateway/steps/000001/proof.json','{}')],
 ['prior history is removed from the live projection',(p:string)=>{const f=p+'/runs/echo/02/live.json',j=JSON.parse(fs.readFileSync(f,'utf8'));j.sessions[0].turns.shift();fs.writeFileSync(f,JSON.stringify(j))}]
] as const)test('fails closed if '+name,t=>{
 const tmp=fs.mkdtempSync(import.meta.dirname+'/test-'),root=tmp+'/smoke'
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
 fs.cpSync(source,root,{recursive:true});damage(root);assert.throws(()=>replay(root))
})
import {requireCurrentWire} from '../../src/runtime/recovery.ts'
test('a pending file surviving a relay restart is never treated as a live request',()=>{
 const prior=new Set(['old'])
 assert.throws(()=>requireCurrentWire('old',prior,false),/quarantine/)
 assert.doesNotThrow(()=>requireCurrentWire('old',prior,true)) // transport and native checks still apply
 assert.doesNotThrow(()=>requireCurrentWire('fresh',prior,false))
})

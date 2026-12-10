// Offline consistency validation only. No inference, DB, keys or network required.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {verifyTurn} from '../mini/src/transport.ts'
const read=(p:string)=>fs.readFileSync(p,'utf8'),json=(p:string)=>JSON.parse(read(p))
const dirs=(p:string)=>fs.readdirSync(p,{withFileTypes:true}).filter(x=>x.isDirectory()).map(x=>x.name).sort()
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
export function replay(root:string){
 const native=root+'/mini/native',model='codex-host'
 const lost=new Set<string>(),sessions=new Set<string>(),turns=new Set<string>(),wires=new Set<string>(),nonces=new Set<string>()
 const seats=dirs(native)
 assert.ok(seats.length,'no recorded seats')
 assert.deepEqual(dirs(root+'/runs').filter(s=>dirs(root+'/runs/'+s).some(n=>/^\d\d$/.test(n)&&fs.existsSync(root+'/runs/'+s+'/'+n+'/request.txt'))),seats,'pending or unexpected seat')
 for(const seat of seats){
  const base=root+'/runs/'+seat,p=native+'/'+seat,g=p+'/gateway'
  // If a stream was interrupted, verify both archives and the explicit route change.
  const recovery=root+'/recovery/'+seat
  let route=seat
  if(fs.existsSync(recovery+'/plan.json')){
   const plan=json(recovery+'/plan.json'),result=json(recovery+'/result.json')
   route=plan.alias
   assert.equal(plan.seat,seat);assert.equal(result.seat,seat);assert.equal(result.alias,route)
   assert.notEqual(route,seat);assert.equal(result.requestAndResponseUnchanged,true)
   const original=recovery+'/original',old=recovery+'/native/gateway'
   const w=json(original+'/wire.json'),sub=json(recovery+'/wire-submission.json')
   assert.equal(w.id,plan.wire);assert.equal(w.session,plan.originalSession)
   assert.equal(json(old+'/session.json').id,w.session)
   assert.equal(sub.session,w.session);assert.equal(sub.requestSha256,w.requestSha256)
   const oldRequest=json(old+'/steps/000001/request.json')
   assert.equal(oldRequest.input,JSON.stringify({opaque:json(original+'/intent.json').nonce,payload:read(original+'/request.txt')}))
   assert.equal(json(old+'/steps/000001/ack.json').value.inputId,oldRequest.inputId)
   assert.equal(sub.answerSha256,hash(JSON.stringify({answer:read(original+'/response.txt')})))
   assert.equal(hash(read(original+'/request.txt')),plan.requestSha256)
   assert.equal(hash(read(original+'/response.txt')),plan.responseSha256)
   for(const f of ['request.txt','response.txt','host.txt'])assert.equal(read(original+'/'+f),read(base+'/01/'+f))
   assert.equal(result.replacementSession,json(g+'/session.json').id)
   assert.notEqual(result.replacementSession,w.session)
   assert.ok(!sessions.has(w.session));lost.add(w.session)
  }
  const rounds=dirs(base).filter(n=>/^\d\d$/.test(n)&&fs.existsSync(base+'/'+n+'/request.txt'))
  assert.equal(rounds.length,dirs(g+'/steps').length)
  assert.equal(rounds.length,dirs(p+'/out').length)
  assert.ok(rounds.length,'missing round')
  const id=json(g+'/session.json').id
  assert.ok(!sessions.has(id));sessions.add(id)
  const previous:string[]=[]
  for(const [i,n] of rounds.entries()){
   assert.equal(Number(n),i+1)
   const d=base+'/'+n,k=n.padStart(6,'0'),step=g+'/steps/'+k
   const raw=read(d+'/request.txt'),answer=read(d+'/response.txt'),intent=json(d+'/intent.json')
   assert.ok(answer.trim()&&raw.trim())
   assert.ok(!nonces.has(intent.nonce));nonces.add(intent.nonce)
   assert.equal(intent.requestSha256,hash(raw));assert.equal(read(d+'/ready.txt'),raw)
   const input=JSON.stringify({opaque:intent.nonce,payload:raw}),output=JSON.stringify({answer})
   const v=verifyTurn(g,k,model,input)
   assert.equal(v.session,id);assert.equal(v.text,output)
   assert.ok(!turns.has(v.turn));turns.add(v.turn);previous.push(v.turn)
   const r=json(d+'/receipt.json'),w=json(d+'/wire.json'),live=json(d+'/live.json'),a=json(step+'/ack.json'),proof=json(step+'/proof.json')
   assert.deepEqual(json(p+'/out/'+k+'/summary.json'),{key:k,session:id,turn:v.turn,input:hash(input),answer:hash(output)})
   assert.equal(r.verified,true);assert.equal(r.status,'completed');assert.equal(r.seat,route);assert.equal(r.model,model)
   assert.equal(r.backend,'peri-swarm --mini 7eee4a7e')
   assert.equal(r.host,fs.existsSync(d+'/host.txt')?read(d+'/host.txt').trim():'route/'+path.basename(path.resolve(root))+'/'+seat)
   assert.equal(r.requested,intent.at);assert.equal(r.accepted,a.at);assert.equal(r.pending,w.pending)
   assert.equal(r.completed,proof.terminal.at);assert.equal(r.verifiedAt,live.at);assert.equal(r.liveGets,live.gets)
   assert.ok(Number.isFinite(Date.parse(r.submitted))&&Number.isFinite(Date.parse(r.sent)))
   assert.equal(r.session,id);assert.equal(r.turn,v.turn);assert.equal(r.inputId,json(step+'/request.json').inputId)
   assert.equal(r.requestSha256,hash(raw));assert.equal(r.responseSha256,hash(answer))
   assert.equal(r.inputSha256,hash(input));assert.equal(r.outputSha256,hash(output));assert.equal(r.proofDigest,proof.digest)
   assert.equal(w.session,id);assert.equal(w.model,model);assert.equal(w.id,r.wire);assert.equal(w.toolCount,0)
   assert.match(w.requestSha256,/^[a-f0-9]{64}$/)
   assert.ok(!wires.has(w.id));wires.add(w.id)
   assert.equal(live.verified,true);assert.equal(live.method,'GET');assert.equal(live.sessionCount,1);assert.equal(live.turnCount,i+1)
   assert.equal(live.sessions[0].session,id);assert.deepEqual(live.sessions[0].turns,previous)
  }
 }
 for(const id of lost)assert.ok(!sessions.has(id))
 return {...(lost.size?{interruptedAdditionalSessions:lost.size}:{}),verified:true,mode:'offline archived projections only',sessions:sessions.size,turns:turns.size,wires:wires.size}
}
if(import.meta.main){
 if(!process.argv[2])throw Error('node src/runtime/replay.ts CASE [CASE ...]')
 for(const root of process.argv.slice(2))console.log(JSON.stringify({root,...replay(root)}))
}

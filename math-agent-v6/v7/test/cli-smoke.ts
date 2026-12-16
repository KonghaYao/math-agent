// Voluntary local integration check. Fabricated roles, loopback HTTP, real v4 transport and Lean.
import {createServer,type ServerResponse} from 'node:http'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {join,resolve,isAbsolute} from 'node:path'
import {writeFileSync,appendFileSync,mkdirSync,mkdtempSync,existsSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'

const place=import.meta.dirname
const lean=process.env.LEAN??''
assert(isAbsolute(lean),'set LEAN to the pinned executable')
const source=resolve(place,'../../code/scripts/fusion-v7.ts')
const scratch=mkdtempSync(join(tmpdir(),'v7-synthetic-'))
const folder=join(scratch,'case')
const publicDir=join(folder,'public')
const out=join(scratch,'run')
const mode=process.argv[2]??'revise'
assert(['revise','handoff'].includes(mode))
const sessions=new Map()
const fakeKey='synthetic-no-real-model-'+randomUUID()
mkdirSync(publicDir,{recursive:true})
function log(s:unknown) {
  console.log(s)
  appendFileSync(join(scratch,'trace.log'),String(s)+'\n')
}
const issue=(code:number,value:unknown,out:ServerResponse) => {
  out.writeHead(code,{'x-peri-swarm-contract':'1','content-type':'application/json'})
  out.end(JSON.stringify(value))
}
const graph=(n=2)=>({shared:'',parts:[
  {goal:'(1 : Nat) = 1',scope:'initial identity',deps:[]},
  {goal:'('+n+' : Nat) = '+n,scope:'second identity',deps:['v6a']},
  {goal:'Claim',scope:'root',deps:['v6b']}
]})
function scripted(text:string){
  const {protocol,role:r,instruction:i,payload:d}=JSON.parse(text)
  assert.equal(protocol,'math-v7')
  log('packet '+r+' | '+i.slice(0,50))
  if (r.startsWith('T.'))assert(!text.includes('SOLO_PRIVATE'))
  if (r==='S.author'||r==='S2.author')return {source:'import Problem\ntheorem solution : Claim := by exact False\n',
    gap:'SOLO_PRIVATE',status:'PARTIAL',retry:false}
  if(r==='T.designer')return graph()
  if(r.includes('.summarizer.'))return {brief:'Treat hypotheses as conditional.'}
  if(r.startsWith('T.receiver.')&&i.includes('Accept this'))return {accept:true}
  if(r.startsWith('T.author.')||r.startsWith('T.receiver.')){
    const {target:id,preamble,header}=d.bindings
    let term=id==='v6a'?'rfl':id==='v6b'?'congrArg Nat.succ v6a':'congrArg Nat.succ v6b'
    let request='STOP'
    if(r==='T.author.v6a' && d.history===null){term='by exact False';request='SELF'}
    if(r==='T.author.v6b'){term='by exact False';request='TRANSFER'}
    if(r.startsWith('T.receiver.')&&mode==='revise'){term='by exact False.intro'; request='REPLAN'}
    if(r==='T.author.p1.v6b')term='congrArg (fun x : Nat => x+3) v6a'
    if(r==='T.author.p1.v6c')term='congrArg Nat.pred v6b'
    return {source:preamble+header+' '+term+'\n',request,gap:request==='STOP'?'':'typed identity missing'}
  }
  if(r.includes('.individual.'))return {batch:d.batch,id:d.id,digest:d.digest,decision:'ACCEPT',evidence:'synthetic draft'}
  if(r.endsWith('.joint'))return {batch:d.batch,votes:d.drafts.map((x:{id:string,digest:string})=>({
    id:x.id,digest:x.digest,decision:'ACCEPT',evidence:'synthetic batch'
  }))}
  if(r.endsWith('.advisor'))return {mode:'check-boundaries'}
  if(r.endsWith('.researcher'))return {plan:graph(4),reason:'alternative bridge',bridge:'use predecessor'}
  if(r.endsWith('.blind')&&!d.digest){assert.deepEqual(Object.keys(d),['p']);return {plan:'independent old route'}}
  if(r.endsWith('.blind')&&d.digest)return {digest:d.digest,finding:'verified scope',alternative:null}
  if(r.endsWith('.judge'))return {digest:d.digest,decision:'approve',reason:'valid change'}
  if(r.includes('.final.')){
    assert.deepEqual(Object.keys(d),['digest','source'])
    return {digest:d.digest,decision:'ACCEPT',evidence:'synthetic review',
      uses:{'v6a->v6b':'first equality mapped by a function','v6b->v6c':'applied second equality'}}
  }
  assert.fail('Unexpected packet '+r)
}
let requests=0
const server=createServer(async(req,res)=>{
  try{
    requests++
    const url=new URL(req.url!,'http://127.0.0.1')
    assert.equal(req.headers.authorization,'Bearer '+fakeKey)
    assert.equal(req.headers['x-peri-swarm-expect'],'1')
    const bytes=[]
    for await(const chunk of req)bytes.push(chunk)
    const body=bytes.length?JSON.parse(Buffer.concat(bytes).toString()):null
    const [,api,agents,root,id,action,turnID]=url.pathname.split('/')
    assert(api==='v1'&&agents==='agents'&&root==='sessions')
    if(!id){
      assert(req.method==='POST')
      const sid=body.logicalId
      assert(!sessions.has(sid))
      assert.deepEqual(body,{logicalId:sid,environment:{type:'none'},agent:{model:'synthetic-smoke',tools:[{
        type:'mcp',server_label:'case_files',transport:{type:'http',server_url:base+'/mcp'},
        allowed_tools:['read_text_file','list_directory'],require_approval:'never',defer_loading:false}]}})
      const s={id:sid,logicalId:sid,object:'agent.session',rootSessionId:'fake-'+randomUUID(),
        agent:{id:'root',model:body.agent.model,tools:body.agent.tools},environment:body.environment,
        sandbox:null,vault_ids:[],status:'idle',lastItemSeq:0}
      sessions.set(sid,{s})
      return issue(201,{...s,created:true},res)
    }
    assert(sessions.has(id))
    const curr=sessions.get(id),s=curr.s
    if(!action)return issue(200,s,res)
    if(action==='events'){
      assert(req.method==='POST')
      assert(req.headers['idempotency-key']===body.inputId)
      assert(!curr.turn)
      const text=JSON.stringify(scripted(body.text))
      const token='turn_input_'+body.inputId
      const contents=[
        {id:'itim_input_'+body.inputId,role:'user',text:body.text,phase:null,inputId:body.inputId},
        {id:'c-'+body.inputId,role:'assistant',text:'Synthetic draft only',phase:'commentary'},
        {id:'f-'+body.inputId,role:'assistant',text,phase:'final_answer'}
      ]
      curr.items=contents.map((x,i)=>({seq:i+1,itemId:x.id,kind:'message',source:{agentId:'root'},
        payload:{role:x.role,text:x.text,inputId:x.inputId,complete:true}}))
      curr.data=contents.map(x=>({type:'message',role:x.role,id:x.id,status:'completed',turn_id:token,phase:x.phase,
        content:[{type:x.role==='user'?'input_text':'output_text',text:x.text}]}))
      curr.turn={id:token,object:'agent.session.turn',session_id:id,agent_id:'root',subagent_id:null,
        status:'completed',completed_at:Date.now(),error:null,usage:{calls:1,model_calls:1,total_tokens:1,coverage:'complete'}}
      s.lastItemSeq=3
      return issue(202,{accepted:true,inputId:body.inputId,mode:'turn',disposition:'inserted',lastItemSeq:1},res)
    }
    if(action==='turns'){
      assert(turnID===curr.turn.id)
      return issue(200,curr.turn,res)
    }
    if(action==='items'){
      return issue(200,{items:curr.items,data:curr.data,logicalId:id,order:'asc',lastItemSeq:3,hasMore:false,nextCursor:null},res)
    }
    assert.fail('unknown call '+action)
  }catch(e){log(e);issue(500,{message:'invalid synthetic request'},res)}
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
const address=server.address()
assert(address&&typeof address!=='string')
const base='http://127.0.0.1:'+address.port
log('Synthetic server '+base+' at '+scratch)
writeFileSync(join(publicDir,'Problem.lean'),'import Std\ndef Claim : Prop := (3 : Nat) = 3\n')
writeFileSync(join(publicDir,'TASK.md'),'CLI smoke test only. Prove the equality (3 : Nat) = 3.\n')
writeFileSync(join(publicDir,'lean-toolchain'),'leanprover/lean4:v4.24.0\n')
const plan={model:'synthetic-smoke',filesUrl:base+'/mcp',caseId:'test',rounds:3,
    selfRepairs:1,handoffs:1,replans:1,requests:60,systemChecks:40,probes:12,
    concurrency:3,armMs:600000,requestMs:240000,reviewMs:300000,stopAt:Date.now()+1200000}
writeFileSync(join(folder,'PLAN.json'),JSON.stringify(plan))
async function cli(mode:string,...args:string[]) {
 const started=Date.now()
 const env={PATH:process.env.PATH,HOME:scratch,TMPDIR:scratch,LANG:'C.UTF-8',LEAN:lean}
 if(mode==='start')Object.assign(env,{PERI_SWARM_BASE_URL:base+'/v1',PERI_SWARM_API_KEY:fakeKey})
 const active=spawn(process.execPath,[source,mode,...args],{cwd:scratch,env})
 let stdout='',stderr=''
 active.stdout.on('data',v=>stdout+=v)
 active.stderr.on('data',v=>stderr+=v)
 const [status]=await once(active,'close')
 writeFileSync(join(scratch,mode+'.out'),stdout)
 writeFileSync(join(scratch,mode+'.err'),stderr)
 log(mode+' status='+status+' elapsed='+((Date.now()-started)/1000)+'s HTTP='+requests+' sessions='+sessions.size)
 if(status)log(stderr)
 assert.equal(status,0)
 return JSON.parse(stdout)
}
try{
  assert(existsSync(source))
  const start=await cli('start',folder,out)
  log(JSON.stringify(start.report))
  const tally=requests
  server.close()
  const status=await cli('status',out)
  assert(status.sealed)
  assert.equal(status.pending.length,0)
  log(JSON.stringify(status))
  const replay=await cli('replay',folder,out)
  assert.deepEqual(replay,start)
  assert.equal(requests,tally)
  assert(start.report.team&&start.report.cooperative&&start.report.strict)
  assert.deepEqual(start.report.counts,{selfRepairs:1,acceptedHandoffs:1,revisions:mode==='revise'?1:0,rounds:mode==='revise'?3:2})
  assert.deepEqual(start.report.handoffs,mode==='revise'?[]:['v6b'])
  log('CLI synthetic PASS; no real Mini deployment or LLM involved; no network during replay.')
}finally{
 server.close()
}

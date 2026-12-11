// One private directory per packet. The only remote operations are public contract-v1 HTTP calls.
import fs from 'node:fs'
import {createHash,randomUUID} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import OpenAI from 'openai'

type Result={session:string,turn:string,text:string}
type Json=Record<string,any>
export interface TurnOptions{filesUrl?:string,timeoutMs?:number,deadlineMs?:number}
function check(x:unknown,msg:string):asserts x{if(!x)throw Error('swarm: '+msg)}
const hash=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'))
const exists=fs.existsSync
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const seq=(x:unknown)=>Number.isSafeInteger(x)&&Number(x)>=0
// Config profile aliases resolve to provider models inside the gateway. The
// session projection reports the resolved model, not the alias. Keep the
// expected projection explicit so an unrelated model still fails the drift
// check (the mappings are the documented profile table, not a wildcard).
const PROFILE_MODELS:Record<string,string[]>={fable:['gpt-6-astra'],opus:['gpt-6.1-sol'],sonnet:['deepseek-v4-flash'],haiku:['deepseek-v4-flash']}
const aliasResolved=(alias:string,actual:unknown)=>typeof actual==='string'&&(PROFILE_MODELS[alias]??[]).includes(actual)
const now=()=>new Date().toISOString()
function save(p:string,x:unknown){
 const tmp=p+'.'+randomUUID()+'.part'
 fs.writeFileSync(tmp,JSON.stringify(x,null,2)+'\n',{flag:'wx',mode:0o600,flush:true})
 try{fs.linkSync(tmp,p)}finally{fs.unlinkSync(tmp)}
 const handle=fs.openSync(p.slice(0,p.lastIndexOf('/')),'r')
 try{fs.fsyncSync(handle)}finally{fs.closeSync(handle)}
}
function base(value:string|undefined){
 check(value&&/^http:\/\/(127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/v1\/?$/.test(value),'expected literal loopback HTTP /v1 URL with port')
 return new URL(value).href.replace(/\/$/,'')
}
function client(url:string,timeoutMs=30000){
 const apiKey=process.env.PERI_SWARM_API_KEY
 check(apiKey?.trim(),'missing PERI_SWARM_API_KEY')
 return new OpenAI({baseURL:url,apiKey,adminAPIKey:null,organization:null,project:null,webhookSecret:null,
  maxRetries:0,timeout:timeoutMs,logLevel:'off',fetchOptions:{redirect:'error'},
  defaultHeaders:{'OpenAI-Beta':'agents=v1','x-peri-swarm-expect':'1'}})
}
async function call(c:OpenAI,path:string,body?:Json,key?:string,allow404=false):Promise<Json>{
 let res:Response
 try{
  res=await (body?c.post(path,{body,headers:key?{'Idempotency-Key':key}:{}}):c.get(path)).asResponse()
 }catch(e:any){
  if(allow404&&e.status===404&&e.headers?.get('x-peri-swarm-contract')==='1')return {code:404}
  // SDK errors may contain response text and untrusted headers.
  throw Error('swarm: '+path.split('?')[0]+' '+(Number.isInteger(e.status)?'HTTP '+e.status:'transport uncertain'))
 }
 const contract=res.headers.get('x-peri-swarm-contract')
 check(contract==='1','missing or unexpected contract')
 let value
 try{value=await res.json()}catch{throw Error('swarm: unreadable response')}
 return {at:now(),contract,code:res.status,value}
}
const filesUrl=(override?:string)=>{
 const value=override?.trim()||process.env.PERI_MCP_FILES_URL?.trim()
 if(!value)return ''
 let url:URL
 try{url=new URL(value)}catch{throw Error('swarm: invalid MCP files URL')}
 check(url.protocol==='http:'||url.protocol==='https:','MCP files URL must be http(s)')
 check(!url.username&&!url.password&&!url.hash,'MCP files URL must not carry credentials or a fragment')
 return url.href
}
// The external file MCP, declared on session create. No sandbox and no
// workspace tools: the only tool surface here is this read-only server.
export function filesTools(opts:TurnOptions={}):Json[]{
 const url=filesUrl(opts.filesUrl)
 if(!url)return []
 return [{type:'mcp',server_label:'case_files',transport:{type:'http',server_url:url},require_approval:'never',
  allowed_tools:['read_text_file','list_directory'],defer_loading:false}]
}
const bodyFor=(s:Json,opts:TurnOptions)=>({logicalId:s.id,agent:{model:s.model,tools:filesTools(opts)},environment:{type:'none'}})
function sessionProjection(p:Json){
 const v=p.value
 return {at:p.at,code:p.code,contract:p.contract,value:{
  id:v.id,logicalId:v.logicalId,object:v.object,rootSessionId:v.rootSessionId,status:v.status,lastItemSeq:v.lastItemSeq,
  agent:{id:v.agent?.id,model:v.agent?.model,toolCount:v.agent?.toolCount??v.agent?.tools?.length??0},environment:v.environment,
  sandboxAbsent:v.sandbox===null,noVaults:Array.isArray(v.vault_ids)&&v.vault_ids.length===0,created:v.created}}
}
function session(s:Json,p:Json,created:boolean,opts:TurnOptions={}){
 const v=p.value
 check(p.contract==='1'&&(created?[200,201].includes(p.code)&&v.created===(p.code===201):p.code===200),'session response')
 check(v.object==='agent.session'&&v.id===s.id&&v.logicalId===s.id&&typeof v.rootSessionId==='string'&&v.rootSessionId,'session identity')
 const expectedTools=filesTools(opts).length
 // The current gateway omits the tool list from the session projection, so
 // 0 and the declared count are both accepted. An echoed list must match.
 if(Array.isArray(v.agent?.tools))check(v.agent.tools.length===expectedTools,'session tool declaration drift')
 const toolCount=v.agent?.toolCount??0
 check(toolCount===0||toolCount===expectedTools,'session tool count drift')
 const actual=v.agent?.model
 check((actual===s.model||aliasResolved(s.model,actual))&&(v.agent?.id ?? 'root')==='root'&&v.environment?.type==='none'&&v.sandboxAbsent&&v.noVaults,'session configuration drift')
 check(v.status==='idle'&&seq(v.lastItemSeq)&&(!created||v.lastItemSeq===0),'session not idle or unexpectedly populated')
 return v
}
function accepted(req:Json,a:Json){
 const v=a.value
 check(a.code===202&&a.contract==='1'&&v.inputId===req.inputId&&v.accepted===true&&['inserted','existing'].includes(v.disposition)&&v.mode==='turn'&&seq(v.lastItemSeq),'invalid acceptance')
}
function terminal(s:Json,req:Json,t:Json){
 const v=t.value
 check(t.code===200&&t.contract==='1'&&v.object==='agent.session.turn'&&v.id==='turn_input_'+req.inputId&&v.session_id===s.id&&v.agent_id==='root'&&v.subagent_id===null,'turn identity')
 check(v.status==='completed'&&Number.isFinite(v.completed_at)&&v.error===null,'turn did not complete')
}
function pageProjection(p:Json){
 const v=p.value
 // Do not persist thought payloads, reasoning summaries, tool arguments or
 // tool output. Tool items keep only their identity and sequence.
 const kinds=['message','thought','tool_call','tool_result']
 const rows=v.items.map((r:Json)=>{
  check(kinds.includes(r.kind)&&r.source?.agentId==='root'&&!r.truncated&&!r.payload?.recovered,'unexpected tool, origin, truncation or recovered item')
  const m=r.payload
  return {seq:r.seq,id:r.itemId,kind:r.kind,...(r.kind==='message'?{role:m.role,text:m.text,inputId:m.inputId,complete:m.complete}:{})}
 })
 // Only user/assistant messages are projected; function calls, their outputs
 // and reasoning stay out of the persisted message list.
 const messages=v.data.filter((m:Json)=>m.type==='message'&&(m.role==='user'||m.role==='assistant')).map((m:Json)=>{
  return {id:m.id,role:m.role,turn_id:m.turn_id,status:m.status,phase:m.phase,content:m.content}
 })
 return {at:p.at,code:p.code,contract:p.contract,logicalId:v.logicalId,order:v.order,last:v.lastItemSeq,more:v.hasMore,next:v.nextCursor,rows,messages}
}
function validate(s:Json,created:Json,req:Json,ack:Json,p:Json,prev:number,opts:TurnOptions={}):Result{
 accepted(req,ack);terminal(s,req,p.terminal)
 const final=session(s,p.final,false,opts)
 check(final.rootSessionId===created.value.rootSessionId&&final.lastItemSeq>=ack.value.lastItemSeq,'session drift or stale watermark')
 let cursor=prev
 const messages:Json[]=[],raw:Json[]=[]
 check(Array.isArray(p.pages)&&p.pages.length,'missing items')
 for(const [i,b] of p.pages.entries()){
  check(b.contract==='1'&&b.code===200&&b.logicalId===s.id&&b.order==='asc'&&b.last===final.lastItemSeq,'item page identity or watermark')
  check(b.rows.length>0,'empty item page')
  for(const row of b.rows){
   check(row.seq===++cursor&&typeof row.id==='string'&&row.id&&['thought','message','tool_call','tool_result'].includes(row.kind),'item gap or duplicate')
   if(row.kind==='message'&&(row.role==='user'||row.role==='assistant'))raw.push(row)
  }
  messages.push(...b.messages)
  check(b.more===(i<p.pages.length-1)&&b.next===(b.more?cursor:null),'pagination mismatch')
 }
 check(cursor===final.lastItemSeq,'item gap or watermark')
 const users=messages.filter(m=>m.role==='user'),assistants=messages.filter(m=>m.role==='assistant'),finals=assistants.filter(m=>m.phase==='final_answer')
 check(users.length===1&&finals.length===1,`expected one user and one final_answer assistant; got user=${users.length} assistant=${assistants.length} final=${finals.length}`)
 const [u]=users,[a]=finals,t=p.terminal.value.id
 check(messages.every(m=>m.turn_id===t),'message not bound to turn')
 check(u.status==='completed'&&a.status==='completed','message not bound to completed turn')
 const inputs=Array.isArray(u.content)?u.content.filter((b:Json)=>b?.type==='input_text'):[]
 check(u.role==='user'&&u.id==='itim_input_'+req.inputId&&inputs.length===1&&inputs[0].text===req.input,'wrong user input')
 const outputs=Array.isArray(a.content)?a.content.filter((b:Json)=>b?.type==='output_text'):[]
 check(a.role==='assistant'&&a.id!==u.id&&a.phase==='final_answer'&&outputs.length===1,'missing final answer')
 const text=outputs[0].text
 check(typeof text==='string'&&text.trim(),'empty assistant answer')
 const projected=new Map(messages.map(m=>[m.id,m])),rawById=new Map(raw.map(r=>[r.id,r]))
 check(raw.length===messages.length&&rawById.size===raw.length&&raw.every(r=>projected.has(r.id)&&projected.get(r.id)?.role===r.role),'raw/projected message mismatch')
 const ru=rawById.get(u.id),ra=rawById.get(a.id)
 check(ru?.role==='user'&&ru.inputId===req.inputId&&ru.text===req.input&&ra?.role==='assistant'&&ra.complete===true&&ra.text===text,'raw/projected message mismatch')
 return {session:s.id,turn:t,text}
}
function scan(dir:string,key:string,model:string,input:string,opts:TurnOptions={}){
 check(typeof key==='string'&&key.trim()&&typeof model==='string'&&model.trim()&&typeof input==='string'&&input.trim(),'empty binding')
 const s=read(dir+'/session.json'),created=read(dir+'/created.json')
 check(s.id?.startsWith('math-')&&uuid.test(s.id.slice(5))&&s.model===model&&base(s.base)===s.base,'session intent')
 session(s,created,true,opts)
 const root=dir+'/steps',names=exists(root)?fs.readdirSync(root).sort():[]
 let prev=0,head=hash([s,created]),result:Result|undefined
 const keys=new Set(),inputs=new Set()
 for(let i=0;i<=names.length;i++){
  const name=String(i+1).padStart(6,'0'),d=root+'/'+name
  if(i===names.length)return {s,created,prev,head,d,result}
  check(names[i]===name,'non-contiguous steps')
  const last=i===names.length-1
  if(!exists(d+'/request.json')){
   check(last&&fs.readdirSync(d).every(x=>x.endsWith('.part')),'lost request')
   return {s,created,prev,head,d,result}
  }
  const r=read(d+'/request.json')
  check(r.previous===head&&uuid.test(r.inputId)&&!inputs.has(r.inputId)&&!keys.has(r.key),'step binding or duplicate')
  keys.add(r.key);inputs.add(r.inputId)
  if(r.key===key)check(r.input===input,'step key already bound to different input')
  if(!exists(d+'/proof.json')){
   check(last&&(r.key===key||result),'finish pending step first')
   return {s,created,prev,head,d,result}
  }
  const a=read(d+'/ack.json'),proof=read(d+'/proof.json'),{digest,...p}=proof
  check(digest===hash([r,a,p]),'proof digest mismatch')
  const verified=validate(s,created,r,a,p,prev,opts)
  if(r.key===key)result=verified
  head=digest;prev=p.final.value.lastItemSeq
 }
 throw Error('unreachable')
}
export function verifyTurn(dir:string,key:string,model:string,input:string,opts:TurnOptions={}):Result{
 const {result}=scan(dir,key,model,input,opts)
 check(result,'missing completed turn')
 return result
}
export async function turn(dir:string,key:string,model:string,input:string,opts:TurnOptions={}):Promise<Result>{
 const url=base(process.env.PERI_SWARM_BASE_URL),c=client(url,opts.timeoutMs??30000)
 check(key?.trim()&&model?.trim()&&input?.trim(),'empty binding')
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const intent=dir+'/session.json',opened=dir+'/created.json'
 if(!exists(intent)){
  check(!exists(opened)&&!exists(dir+'/steps'),'lost session intent')
  save(intent,{id:'math-'+randomUUID(),model,base:url,at:now()})
 }
 const s=read(intent)
 check(s.base===url&&s.model===model&&/^math-/.test(s.id)&&uuid.test(s.id.slice(5)),'session intent drift')
 const path='/agents/sessions/'+s.id
 if(!exists(opened)){
  check(!exists(dir+'/steps'),'lost session creation record')
  const openedSession=sessionProjection(await call(c,'/agents/sessions',bodyFor(s,opts)))
  session(s,openedSession,true,opts);save(opened,openedSession)
 }
 const {created,prev,head,d,result}=scan(dir,key,model,input,opts)
 if(result)return result
 fs.mkdirSync(d,{recursive:true,mode:0o700})
 const request=d+'/request.json',receipt=d+'/ack.json'
 if(!exists(request))save(request,{previous:head,key,inputId:randomUUID(),input,at:now()})
 const r=read(request)
 check(r.previous===head&&r.key===key&&r.input===input,'concurrent writer')
 if(!exists(receipt)){
  const before=sessionProjection(await call(c,path))
  check(before.value.rootSessionId===created.value.rootSessionId,'root session changed')
  // A lost POST response may leave exactly this input active. The stable UUID is the recovery key.
  check(['idle','in_progress'].includes(before.value.status),'session unavailable')
  session(s,{...before,value:{...before.value,status:'idle'}},false,opts)
  if(before.value.lastItemSeq!==prev||before.value.status!=='idle'){
   const first=await call(c,path+'/items?order=asc&limit=1&afterSeq='+prev)
   const row=first.value?.items?.[0]
   check(row?.itemId==='itim_input_'+r.inputId&&row.payload?.text===input,'unexpected intervening input')
  }
  const a=await call(c,path+'/events',{inputId:r.inputId,text:input},r.inputId)
  accepted(r,a);save(receipt,a)
 }
 const a=read(receipt);accepted(r,a)
 const deadline=Date.now()+(opts.deadlineMs??30*60*1000)
 let t:Json,final:Json
 for(;;){
  check(Date.now()<deadline,'poll timeout, resume the same key')
  const raw=await call(c,path+'/turns/turn_input_'+r.inputId,undefined,undefined,true)
  if(raw.code===404||['queued','in_progress'].includes(raw.value?.status)){await wait(500);continue}
  check(raw.value?.status==='completed','terminal failure or approval required')
  t=raw;terminal(s,r,t)
  final=sessionProjection(await call(c,path))
  if(final.value.status==='in_progress'){await wait(300);continue}
  session(s,final,false,opts);break
 }
 const pages:Json[]=[]
 let cursor=prev
 for(;;){
  check(pages.length<256,'page limit')
  const b=pageProjection(await call(c,path+'/items?order=asc&limit=50&afterSeq='+cursor))
  pages.push(b)
  if(!b.more)break
  check(seq(b.next)&&b.next>cursor,'non-advancing cursor');cursor=b.next
 }
 const proof={terminal:t,final,pages}
 validate(s,created,r,a,proof,prev)
 save(d+'/proof.json',{...proof,digest:hash([r,a,proof])})
 return verifyTurn(dir,key,model,input,opts)
}

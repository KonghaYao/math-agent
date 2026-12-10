// Read only the completed archive's named sessions. Never create, attach, resume,
// send input, or enumerate another user's sessions. Never print prompt/answer text.
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import OpenAI from 'openai'
import {verifyTurn,filesTools} from './transport.ts'

type J=Record<string,any>
const json=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'))
const sha=(s:string)=>createHash('sha256').update(s).digest('hex')
const plain=(x:unknown)=>JSON.parse(JSON.stringify(x))
class Mismatch extends Error {}
function check(x:unknown,label:string):asserts x{if(!x)throw new Mismatch(label)}
function same(a:unknown,b:unknown,label:string){check(isDeepStrictEqual(a,b),label)}
function endpoint(s:string|undefined){
 check(s&&/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/v1\/?$/.test(s),'loopback endpoint required')
 return new URL(s).href.replace(/\/$/,'')
}
export async function audit(run:string){
 const baseURL=endpoint(process.env.PERI_SWARM_BASE_URL),apiKey=process.env.PERI_SWARM_API_KEY
 check(apiKey?.trim(),'missing deployment credential')
 const sdk=new OpenAI({baseURL,apiKey,adminAPIKey:null,organization:null,project:null,webhookSecret:null,
  logLevel:'off',timeout:30000,maxRetries:0,fetchOptions:{redirect:'error'},
  defaultHeaders:{'OpenAI-Beta':'agents=v1','x-peri-swarm-expect':'1'}})
 let gets=0
 async function get(url:string):Promise<J>{
  gets++
  const r=await sdk.get(url).asResponse()
  check(r.status===200&&r.headers.get('x-peri-swarm-contract')==='1','GET status or contract mismatch')
  return await r.json() as J
 }
 const ids=fs.readdirSync(run+'/native').sort()
 check(ids.length>0&&ids.every(x=>/^[a-z0-9._-]+$/i.test(x)),'invalid packet index')
 const sessionIds=new Set<string>(),roots=new Set<string>(),turnIds=new Set<string>()
 const sessions=[]
 const expectedTools=filesTools().length
 let itemCount=0,messageCount=0
 for(const id of ids){
  const dir=run+'/native/'+id,g=dir+'/gateway',s=json(g+'/session.json'),route={id,session:s.id,model:s.model,steps:fs.readdirSync(dir+'/out').sort().map(n=>json(dir+'/out/'+n+'/summary.json'))}
  check(endpoint(s.base)===baseURL&&route.id===id&&route.session===s.id&&route.model===s.model,'session route mismatch')
  check(/^math-[a-f0-9-]{36}$/.test(s.id)&&!sessionIds.has(s.id),'invalid or reused session')
  sessionIds.add(s.id)
  const root=json(g+'/created.json').value.rootSessionId
  check(typeof root==='string'&&root&&!roots.has(root),'invalid or reused root')
  roots.add(root)
  const terminal=new Map<string,J>(),rows:J[]=[],messages:J[]=[]
  const steps=fs.readdirSync(g+'/steps').sort()
  check(steps.length>0&&steps.length===route.steps.length,'incomplete packet')
  for(const [i,n] of steps.entries()){
   const d=g+'/steps/'+n,req=json(d+'/request.json'),p=json(d+'/proof.json')
   const v=verifyTurn(g,req.key,s.model,req.input),step=route.steps[i]
   check(v.session===s.id&&!turnIds.has(v.turn)&&v.turn===step.turn&&req.key===step.key,'turn binding mismatch')
   check(sha(req.input)===step.input&&sha(v.text)===step.answer,'packet text digest mismatch')
   turnIds.add(v.turn);terminal.set(v.turn,p.terminal.value)
   for(const b of p.pages){rows.push(...b.rows);messages.push(...b.messages)}
  }
  const turns=[...terminal.keys()]
  const prefix='/agents/sessions/'+s.id
  async function snapshot(){
   const v=await get(prefix)
   check(v.object==='agent.session'&&v.id===s.id&&v.logicalId===s.id&&v.rootSessionId===root,'live session identity mismatch')
   const toolCount=v.agent?.toolCount??v.agent?.tools?.length??0
   check(v.status==='idle'&&(v.agent?.id ?? 'root')==='root'&&v.agent.model===s.model&&(toolCount===0||toolCount===expectedTools),'live session state or model mismatch')
   check(v.environment?.type==='none'&&v.sandbox===null&&Array.isArray(v.vault_ids)&&!v.vault_ids.length,'live resources changed')
   check(v.lastItemSeq===rows.length,'live item count mismatch')
  }
  await snapshot()
  const seen=new Set<string>()
  let after=''
  for(;;){
   const page=await get(prefix+'/turns?order=asc&limit=50'+(after?'&after='+encodeURIComponent(after):''))
   check(page.object==='list'&&Array.isArray(page.data)&&typeof page.has_more==='boolean','malformed turn page')
   for(const t of page.data){
    check(terminal.has(t.id)&&!seen.has(t.id),'extra or duplicate live turn')
    same(t,terminal.get(t.id),'live turn list changed')
    same(await get(prefix+'/turns/'+encodeURIComponent(t.id)),terminal.get(t.id),'live turn detail changed')
    seen.add(t.id)
   }
   if(!page.has_more)break
   check(page.data.length&&page.nextCursor===page.data.at(-1).id,'bad turn cursor')
   after=page.nextCursor
  }
  check(seen.size===terminal.size,'missing live turn')
  let cursor=0,mi=0
  for(;;){
   const b=await get(prefix+'/items?order=asc&limit=50&afterSeq='+cursor)
   check(b.object==='list'&&b.logicalId===s.id&&b.order==='asc'&&b.lastItemSeq===rows.length&&typeof b.hasMore==='boolean'&&b.hasMore===b.has_more,'live item page mismatch')
   check(Array.isArray(b.items)&&b.items.length>0&&Array.isArray(b.data),'empty live page')
   for(const r of b.items){
    check(r.id===r.itemId&&r.source?.agentId==='root'&&r.truncated===false&&!r.payload?.recovered&&['message','thought','tool_call','tool_result'].includes(r.kind),'live origin, truncation or item kind mismatch')
    const m=r.payload
    same(plain({seq:r.seq,id:r.itemId,kind:r.kind,...(r.kind==='message'?{role:m.role,text:m.text,inputId:m.inputId,complete:m.complete}:{})}),rows[cursor++],'live native item changed')
   }
   for(const m of b.data){
    if(m.type==='reasoning'||m.type==='function_call'||m.type==='function_call_output')continue
    check(m.type==='message'&&(m.role==='user'||m.role==='assistant'),'unexpected live item type')
    same(plain({id:m.id,role:m.role,turn_id:m.turn_id,status:m.status,phase:m.phase,content:m.content}),messages[mi++],'live projected message changed')
   }
   if(!b.hasMore){check(b.nextCursor===null,'unexpected trailing cursor');break}
   check(b.nextCursor===cursor&&cursor<rows.length,'bad item cursor')
  }
  check(cursor===rows.length&&mi===messages.length,'missing live items')
  await snapshot()
  itemCount+=cursor;messageCount+=mi
  sessions.push({packet:id,session:s.id,turns,items:cursor,messages:mi})
 }
 return {verified:true,at:new Date().toISOString(),method:'GET',gets,scope:'Archived sessions only. All turns and stored item projections, including exact user and assistant text. Thought payloads excluded. Restart independently documented by operator.',
  sessionCount:sessionIds.size,turnCount:turnIds.size,itemCount,messageCount,sessions}
}

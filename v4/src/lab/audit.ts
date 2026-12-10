// Offline replay, Node 24, from 27/. Install Mini's vendored SDK first.
// node ../lab/audit.ts --partial --cache ../../tmp/cache27   (while runs are active)
// node ../lab/audit.ts --sealed                            (fresh final replay)
// Plain mode expects complete local receipts. Sealed mode additionally checks both
// saved GET audits against local identities and counts. Neither mode contacts Mini.
// A cache is trusted local scratch outside research/. Omit it for independent replay.
// Peak counts half-open [ack receipt, terminal receipt) intervals, not CPU activity.
// Host names and request hashes are operator records, not independent attestations.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {basename,dirname,join,relative,resolve,sep} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {parseArgs} from 'node:util'
import {verify} from '../tools/check.ts'
import {verifyTurn} from '../mini/src/transport.ts'

type Report=ReturnType<typeof verify>
type Job={path:string,source:string,result:Report}
type Row={id:string,n:number,agent:string,session:string,turn:string,accepted:string,terminal:string,wire:string,coverage:string,bytes:number}
const here=import.meta.dirname,exists=fs.existsSync
const read=(p:string)=>fs.readFileSync(p,'utf8')
const json=(p:string)=>JSON.parse(read(p))
const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
const hash=(p:string)=>sha(fs.readFileSync(p))
const names=(p:string)=>exists(p)?fs.readdirSync(p).sort():[]
const stable=({at,...rest}:Report)=>rest
const stamp=(s:string)=>{assert.equal(new Date(s).toISOString(),s);return s}
function unique(set:Set<string>,s:string){
 assert(typeof s==='string'&&s.trim()&&!set.has(s),'missing or duplicate identity '+s)
 set.add(s)
}
function write(p:string,s:string){
 const tmp=p+'.'+randomUUID()+'.part'
 fs.writeFileSync(tmp,s,{flag:'wx',mode:0o600})
 fs.renameSync(tmp,p)
}
function external(p:string){
 let a=resolve(p)
 while(!exists(a))a=dirname(a)
 const dest=resolve(fs.realpathSync(a),relative(a,resolve(p)))
 for(const root of [join(here,'../..'),process.cwd()]){
  const r=relative(fs.realpathSync(root),dest)
  assert(r==='..'||r.startsWith('..'+sep),'cache must be outside research and the case')
 }
 fs.mkdirSync(dest,{recursive:true})
 return dest
}
function replay(job:Job):Promise<Omit<Report,'at'>>{
 return new Promise((ok,fail)=>{
  const w=new Worker(import.meta.filename,{workerData:job})
  let result:Omit<Report,'at'>|undefined
  w.once('message',v=>{result=v})
  w.once('error',fail)
  w.once('exit',code=>code===0&&result?ok(result):fail(Error('checker worker failed '+job.path)))
 })
}
function live(path:string,id:string,session:string,turns:string[],items:number,messages:number){
 const {at,...v}=json(path)
 stamp(at)
 assert(v.verified===true&&v.method==='GET',path)
 assert.deepEqual([v.sessionCount,v.turnCount,v.itemCount,v.messageCount],[1,turns.length,items,messages],path)
 assert.deepEqual(v.sessions,[{packet:id,session,turns,items,messages}],path)
 return v
}
async function main(){
 const {values:{partial=false,sealed=false,cache:dir,help}}=parseArgs({options:{
  partial:{type:'boolean'},sealed:{type:'boolean'},cache:{type:'string'},help:{type:'boolean'}
 }})
 if(help){console.log('From 27/: node ../lab/audit.ts [--partial | --sealed] [--cache EXTERNAL_DIR]');return}
 assert(!(partial&&sealed),'choose either --partial or --sealed')
 assert.equal(basename(process.cwd()),'27','run from 27/')
 const cache=dir?external(dir):''
 const target=hash('public/Problem.lean')
 assert.equal(read('private/target.sha').trim(),target)
 const lean=resolve(process.env.LEAN||join(here,'../../../tmp/lean-4.24.0-linux/bin/lean'))
 const version=execFileSync(lean,['--version'],{encoding:'utf8'}).trim()
 assert.match(version,/version 4\.24\.0[,)]/)
 const tools=Object.fromEntries(['../tools/check.ts','../verify/Audit.lean','../mini/src/transport.ts','audit.ts'].map(p=>[p,hash(join(here,p))]))
 const fingerprint={target,version,binary:hash(lean),tools,case:27}
 const rows:Row[]=[],pending:string[]=[],jobs:Job[]=[]
 const sessions=new Set<string>(),roots=new Set<string>(),turns=new Set<string>(),wires=new Set<string>()
 const seen=new Set<string>(),coverage=new Map<string,number>()
 function incomplete(path:string){
  assert(partial,'incomplete archive '+path)
  pending.push(path)
 }
 const ids=names('native-runs')
 assert(ids.length||partial,'empty native archive')
 for(const f of names('packets').filter(f=>f.endsWith('.json')))if(!ids.includes(f.slice(0,-5)))incomplete('packets/'+f)
 for(const id of ids){
  assert(/^[a-zA-Z0-9_.-]+$/.test(id))
  const d='native-runs/'+id,p=d+'/native/'+id,g=p+'/gateway',steps=names(g+'/steps')
  if(!steps.length){incomplete(d);continue}
  const packet='packets/'+id+'.json',a=json(packet),meta=json(d+'/deployment.json')
  assert.equal(meta.build,"7eee4a7e --mini")
  assert.deepEqual([meta.variant,meta.case,meta.model,meta.packet],['Mini','27','codex-host',hash(packet)],d)
  assert.equal(sha(a.problem),target)
  assert.equal(a.rules,read('public/TASK.md'))
  assert(['local','whole','text'].includes(a.mode)&&steps.length<=a.limit,d)
  if(a.mode==='text')assert.equal(steps.length,1)
  assert.deepEqual(names(d+'/native'),[id])
  if(!partial){
   assert.deepEqual(names(p+'/in'),steps)
   assert.deepEqual(names(p+'/out'),steps)
   assert.deepEqual(names(d+'/host'),steps.map(n=>Number(n)+'.json').sort())
  }
  let items=0,messages=0,session=''
  let last:Report|undefined,feedback=''
  const local:string[]=[]
  for(const [i,key] of steps.entries()){
   const n=i+1,s=g+'/steps/'+key,out=p+'/out/'+key,host=d+'/host/'+n+'.json'
   assert.equal(key,String(n).padStart(6,'0'))
   if(!exists(s+'/proof.json')||!exists(host)||!exists(out+'/summary.json')){
    assert.equal(n,steps.length,'incomplete earlier turn '+s)
    incomplete(s);break
   }
   const input=read(p+'/in/'+key+'/prompt.json'),h=json(host),proof=json(s+'/proof.json')
   const {format,...sent}=JSON.parse(input)
   assert(typeof format==='string'&&format.length)
   assert.deepEqual(sent,{case:'27',id,n,...(n===1?a:{feedback})},s+' packet or feedback mismatch')
   assert(!last?.pass,s+' continued after pass')
   assert.equal(json(s+'/request.json').key,key)
   const v=verifyTurn(g,key,'codex-host',input)
   session=v.session
   if(!i){unique(sessions,session);unique(roots,json(g+'/created.json').value.rootSessionId)}
   unique(turns,v.turn);local.push(v.turn)
   assert.equal(h.session,session)
   assert(typeof h.agent==='string'&&h.agent.trim(),host)
   assert.match(h.request,/^[0-9a-f]{64}$/)
   stamp(h.at)
   assert.equal(hash(out+'/answer.txt'),sha(v.text))
   assert.equal(h.answer,sha(v.text))
   const summary=json(out+'/summary.json')
   for(const [k,x] of Object.entries({key,session,turn:v.turn,input:sha(input),answer:h.answer}))assert.equal(summary[k],x,out+' '+k)
   const u=proof.terminal.value.usage,wire='chatcmpl-'+h.uuid
   unique(wires,wire)
   assert.equal(u.request_id,wire)
   assert.deepEqual(u.request_ids,[wire])
   assert.equal(u.model,'codex-host')
   assert.equal(u.model_calls,1)
   assert(typeof u.coverage==='string'&&u.coverage)
   coverage.set(u.coverage,(coverage.get(u.coverage)||0)+1)
   for(const page of proof.pages){items+=page.rows.length;messages+=page.messages.length}
   const accepted=stamp(json(s+'/ack.json').at),terminal=stamp(proof.terminal.at)
   assert(accepted<=terminal,s+' inverted receipts')
   rows.push({id,n,agent:h.agent,session,turn:v.turn,accepted,terminal,wire,coverage:u.coverage,bytes:Buffer.byteLength(input)})
   const path='work/'+id+'/checks/'+n
   if(a.mode==='text'){
    const notes='work/'+id+'/notes.md'
    if(exists(notes))assert.equal(hash(notes),h.answer)
    else incomplete(notes)
    continue
   }
   const answer=JSON.parse(v.text)
   seen.add(path)
   if(!['Work.lean','result.json','notes.md'].every(f=>exists(join(path,f)))){incomplete(path);continue}
   const result:Report=json(path+'/result.json'),source=read(path+'/Work.lean')
   assert.equal(result.source,hash(path+'/Work.lean'),path)
   assert.equal(result.target,target,path)
   assert.equal(typeof result.lemma,'string')
   stamp(result.at)
   assert(typeof answer.lemma==='string'&&answer.lemma)
   assert.equal(a.mode==='whole'||answer.lemma==='solution'?'':answer.lemma,result.lemma,path+' lemma')
   assert.equal(answer?.lean,source,path+' source')
   assert.equal(answer?.notes,read(path+'/notes.md'),path+' notes')
   for(const f of ['Work.lean','notes.md'])if(exists(join(out,f)))assert.equal(hash(join(out,f)),hash(join(path,f)))
   assert(!result.steps.some(x=>x.exit<0)&&(!result.steps.length||result.steps[0].exit===0),path+' infrastructure failure')
   jobs.push({path,source,result})
   last=result
   feedback=[result.rejected,...result.steps.filter(x=>x.exit).map(x=>x.text)].join('\n')
  }
  if(!partial&&last)for(const f of ['Work.lean','notes.md'])
   assert.equal(hash('work/'+id+'/'+f),hash('work/'+id+'/checks/'+steps.length+'/'+f))
  if(sealed)assert.deepEqual(live(d+'/live.json',id,session,local,items,messages),live(d+'/live-again.json',id,session,local,items,messages),d)
 }
 for(const id of names('work'))for(const n of names('work/'+id+'/checks')){
  const path='work/'+id+'/checks/'+n
  if(!seen.has(path))incomplete(path)
 }
 const events=new Map<string,number>()
 for(const r of rows)for(const [at,delta] of [[r.accepted,1],[r.terminal,-1]] as const)events.set(at,(events.get(at)||0)+delta)
 let active=0,peak=0,peakAt:string|null=null
 for(const at of [...events.keys()].sort()){
  active+=events.get(at)!
  if(active>peak){peak=active;peakAt=at}
 }
 if(sealed){
  const wires=json('wire.json')
  assert.equal(wires.length,rows.length)
  const seenKeys=new Set<string>()
  for(const w of wires){
   unique(seenKeys,w.id+'/'+w.n)
   const row=rows.find(r=>r.id===w.id&&r.n===w.n)
   assert(row)
   const h=json('native-runs/'+w.id+'/host/'+w.n+'.json')
   for(const k of ['uuid','session','agent','request','answer'])assert.equal(w[k],h[k],k)
   assert.equal(row.wire,'chatcmpl-'+w.uuid)
   assert.equal(w.restored,!!h.restoredFrom)
   stamp(w.submitted)
  }
 }
 let cursor=0,cached=0,replayed=0
 async function consume(){
  while(cursor<jobs.length){
   const job=jobs[cursor++],expected=stable(job.result)
   const file=join(cache,sha(JSON.stringify([fingerprint,expected]))+'.json')
   if(cache&&exists(file)){
    assert.deepEqual(json(file),expected,job.path+' cached result differs')
    cached++
   }else{
    const actual=await replay(job)
    assert.deepEqual(actual,expected,job.path+' replay differs')
    if(cache)write(file,JSON.stringify(actual))
    replayed++
   }
  }
 }
 await Promise.all([consume(),consume(),consume()])
 const passed=jobs.filter(j=>j.result.pass)
 const report={ok:true,at:new Date().toISOString(),partial,sealed,pending,...fingerprint,sessions:sessions.size,
  turns:rows.length,hosts:new Set(rows.map(r=>r.agent)).size,peak,peakAt,modelCalls:rows.length,
  coverage:Object.fromEntries(coverage),checks:jobs.length,passed:passed.length,replayed,cached,
  fullPass:passed.filter(j=>!j.result.lemma).map(j=>j.path),lemmaPass:passed.filter(j=>j.result.lemma).map(j=>j.path)}
 const columns:(keyof Row)[]=['id','n','agent','session','turn','accepted','terminal','wire','coverage','bytes']
 const csv=(v:string|number)=>/[",\r\n]/.test(String(v))?'"'+String(v).replaceAll('"','""')+'"':String(v)
 write('turns.csv',[columns.join(','),...rows.map(r=>columns.map(k=>csv(r[k])).join(','))].join('\n')+'\n')
 write('audit.json',JSON.stringify({...report,rows},null,2)+'\n')
 console.log(JSON.stringify(report))
}
if(isMainThread)main().catch(e=>{console.error(e);process.exitCode=1})
else parentPort!.postMessage(stable(verify(workerData.source,workerData.result.lemma)))

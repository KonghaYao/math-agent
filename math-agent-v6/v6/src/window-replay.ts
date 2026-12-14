import {init,raw,read,hash,sha,pins,events,issue,collect,writeBound,checkpins,keep,put} from './store.ts'
import {worker,solo,review} from './protocol.ts'
import {ids,validate,probe} from './contracts.ts'
import {assignment,single,grade,team} from './engine.ts'
import {gate} from '../kernel/gate.ts'
import {direct,voteOK} from './replay.ts'
import {existsSync,readdirSync,statSync} from 'node:fs'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
const [action,g]=process.argv.slice(2)
const {dir,meta,task,problem}=init('L')
const load=(f:string)=>read(dir+'/'+f+'.json')
const has=(f:string)=>existsSync(dir+'/'+f+'.json')
const save=(f:string,x:any)=>writeBound(dir,f+'.json',x)
const box=(i:string)=>'box/'+i+'/'
const req=(i:string)=>load(box(i)+'request')
const reply=(i:string)=>load(box(i)+'response')
const plan=load('plan')
const eq=assert.deepStrictEqual
checkpins(load('kernel'))
eq(plan,validate(reply(has('planner2')?'planner2':'planner')))
const solos=['solo','retest'],all=[...solos,...ids]
const group=(k:string)=>{assert(['S','T'].includes(k));return k==='S'?solos:ids}
const templates=ids.map(i=>assignment(plan,i))
const files=['src/window.ts','src/engine.ts','src/check.ts','src/replay.ts','docs/LATENCY.md']
const trials=(i:string)=>{
  const d=dir+'/'+box(i)+'trials'
  if(!existsSync(d))return []
  return readdirSync(d).sort().map(b=>{
    const path=d+'/'+b+'/'
    return {x:read(path+'input.json'),y:read(path+'output.json'),digest:hash(path+'input.json')}
  })
}
const memo=' Time-limited experiment. All solvers have the exact same interface plan. The team must follow its assigned template. An individual solving the entire problem may freely choose a different route. Write the best complete Lean source you can to scratch.lean in your own directory BEFORE cutoff (epoch milliseconds). Budget 210 seconds from group dispatch INCLUDING startup. Check time by Date.now(). No coding or compiler use after cutoff. A source already written in full before cutoff may be submitted as is with a JSON progress report within 90 further seconds. Deliver response.json even if partial. Do not wait for the deadline once finished.'
function envelope(i:string,start:number){
  const isSolo=solos.includes(i)
  return {problem,task,contract:(isSolo?solo:worker)+memo,cutoff:start+210000,templates,plan,...(isSolo?{}:assignment(plan,i)),limit:isSolo?18:6,command:'node src/check.ts L '+i+' scratch.lean'}
}
if(action==='start'){
  save('window',pins(files))
  if(g==='T')assert(has('frozenS'))
  assert(!has('start'+g))
  const start=Date.now()
  save('start'+g,{start})
  for(const i of group(g))issue(dir,i,envelope(i,start),5)
  console.log('cutoff',new Date(start+210000).toISOString())
  await delay(Math.max(0,start+210000-Date.now()+25))
  for(const i of group(g)){
    const cutoff=req(i).cutoff
    const snap:any={}
    for(const name of ['scratch.lean','response.json']){
      const f=dir+'/'+box(i)+name
      if(!existsSync(f))continue
      const at=statSync(f).mtimeMs
      if(at>cutoff)continue
      const text=raw(f)
      eq(at,statSync(f).mtimeMs)
      snap[name]={at,text,digest:sha(text)}
    }
    save('at/'+i,snap)
  }
  save('stop'+g,{at:Date.now()})
}
function sourceOptions(i:string){
  const snap=load('at/'+i),r=reply(i),q=req(i)
  const list:any[]=[]
  const maybe=(text:string,at:number,origin:string)=>{
    if(typeof text!=='string'||!text||list.some(v=>v.source===text))return
    assert(at<=q.cutoff&&at>=q.sent-10)
    list.push({source:text,at,origin,digest:sha(text)})
  }
  if(snap['response.json']){
    eq(snap['response.json'].text,raw(dir+'/'+box(i)+'response.json'))
    maybe(r.source,snap['response.json'].at,'response')
  }
  if(snap['scratch.lean'])maybe(snap['scratch.lean'].text,snap['scratch.lean'].at,'snapshot')
  for(const {x} of trials(i).reverse())if(x.at<=q.cutoff)maybe(x.source,x.at,'trial'+x.num)
  const prefer=list.find(x=>x.source===r.source)
  if(prefer)list.unshift(...list.splice(list.indexOf(prefer),1))
  const target=solos.includes(i)?/\btheorem\s+solution\b/:new RegExp('theorem\\s+'+i+'\\b')
  const full=list.filter(x=>target.test(x.source))
  const choice=full[0]??list[0]??{source:'',digest:sha(''),origin:'none',at:q.sent}
  return {choice,others:full.slice(1)}
}
if(action!=='start')checkpins(load('window'))
if(action==='freeze'){
  assert(has('stop'+g))
  const set:any={}
  for(const i of group(g)){
    const r=collect(dir,i)
    assert(r&&typeof r.source==='string'&&['PARTIAL','COMPLETE'].includes(r.status))
    set[i]=sourceOptions(i).choice
  }
  save('frozen'+g,set)
}
function assess(){
  const S=load('frozenS'),T=load('frozenT')
  const singles:any={}
  for(const i of solos){
    const {choice,others}=sourceOptions(i)
    eq(choice,S[i])
    const v=single(problem,{...reply(i),source:choice.source})
    const alternatives=others.map(x=>grade(problem,x.source,'solution'))
    singles[i]={v,alternatives}
  }
  for(const i of ids)eq(sourceOptions(i).choice,T[i])
  return {singles,team:team(problem,plan,T)}
}
if(action==='grade'){
  const x=assess()
  save('evaluation',x)
  console.log(solos.map(i=>x.singles[i].v.status),ids.map(i=>x.team.parts[i].status),x.team.link.status)
}
function bundles(){
  const x=load('evaluation')
  const docs:any={}
  for(const i of solos)if(x.singles[i].v.pass)docs[i]=load('frozenS')[i].source
  if(x.team.link.kernel?.pass)docs.team=x.team.link.source
  const candidates=Object.entries(docs).map(([i,s]:any)=>({digest:sha(s),source:s})).sort((a,b)=>a.digest.localeCompare(b.digest)).filter((a,i,l)=>!i||l[i-1].digest!==a.digest)
  return {docs,candidates}
}
if(action==='review'){
  const {candidates}=bundles()
  save('candidates',candidates.map(c=>c.digest))
  if(candidates.length)for(const i of [1,2,3])issue(dir,'review'+i,{task,problem,contract:review,candidates})
}
if(action==='votes'){
  const votes:any={}
  if(load('candidates').length)for(const i of [1,2,3]){
    const seat='review'+i
    votes[seat]=collect(dir,seat)?.votes??[]
  }
  save('votes',votes)
}
if(['seal','quick','replay'].includes(action)){
  const quick=action==='quick'
  const log=events(dir),m=Object.fromEntries(log.map(e=>[e.id,e]))
  eq(log.length,Object.keys(m).length)
  for(const e of log)if(e.type==='reply')checkpins(e.payload.manifest)
  const roles:any={},marks:any={}
  assert(load('startT').start>=m['seal/frozenS.json'].at)
  for(const k of ['S','T']){
    const {start}=load('start'+k)
    assert(load('stop'+k).at>=start+210000)
    const snap=load('frozen'+k)
    for(const i of group(k)){
      const q=req(i),r=reply(i),a=m['reply/'+i].payload
      eq(a.status,'delivered')
      eq(q,{id:meta.run+'/'+i,deadline:q.sent+300000,sent:q.sent,...envelope(i,start)})
      eq(q.id,r.id)
      assert(q.sent>=start&&q.sent<q.cutoff&&a.at>=q.sent-10&&a.at<=start+300000+50)
      for(const v of Object.values(load('at/'+i)) as any){
        assert(v.at<=q.cutoff&&v.at>=q.sent-10);eq(v.digest,sha(v.text))
      }
      const ts=trials(i)
      assert(ts.length<=q.limit)
      const states=[]
      for(const [j,{x,y,digest}] of ts.entries()){
        eq(x.id,q.id);eq(x.request,hash(dir+'/'+box(i)+'request.json'));eq(x.problem,sha(problem))
        eq(x.digest,sha(x.source));eq(y.input,digest);eq(x.num,j+1);eq(y.num,x.num);eq(y.left,q.limit-x.num)
        assert(x.at>=q.sent&&x.at<=q.cutoff&&x.at<=y.at)
        states.push(y.status==='infrastructure'||/ETIMEDOUT|SIGKILL/.test(y.diagnostic)?'failure':y.status)
      }
      const {choice}=sourceOptions(i)
      eq(snap[i],choice)
      const report=typeof r.summary==='string'&&r.summary.trim().length>0&&['COMPLETE','PARTIAL'].includes(r.status)&&(r.status==='COMPLETE'||!!r.gap?.trim())
      marks[i]=!!(report&&choice.source.length&&ts.length&&!states.includes('failure')&&choice.source===r.source)
      roles[i]={checks:ts.length,limit:q.limit,seconds:(Math.round(choice.at)-start)/1000,bytes:Buffer.byteLength(choice.source),origin:choice.origin,reportAt:(Math.round(a.at)-start)/1000,states}
    }
  }
  const evaluation=load('evaluation')
  if(!quick){
    assert(gate(problem,probe(plan),[],process.env.LEAN!).pass)
    const clean=(x:any)=>JSON.parse(JSON.stringify(x,(k,v)=>['version','diagnostic'].includes(k)?undefined:v))
    eq(clean(assess()),clean(evaluation))
  }
  const {docs,candidates}=bundles(),votes=load('votes')
  const digests=candidates.map(c=>c.digest)
  eq(digests,load('candidates'))
  if(digests.length)for(const i of [1,2,3]){
    const seat='review'+i
    eq(req(seat).candidates,candidates);eq(req(seat).problem,problem);eq(req(seat).task,task)
    eq(votes[seat],reply(seat).votes)
    eq(m['reply/'+seat].payload.status,'delivered')
  }
  const pass:any={}
  for(const [i,s] of Object.entries(docs) as any){
    if(!quick)direct(problem,s)
    pass[i]=voteOK(votes,digests,sha(s))
    if(pass[i]){
      const d='proofs/L/'+i+'/'
      if(action==='seal'){keep(d+'Problem.lean',problem);keep(d+'Solution.lean',s)}
      else {eq(raw(d+'Problem.lean'),problem);eq(raw(d+'Solution.lean'),s)}
    }
  }
  const noSingle=solos.every(i=>{
    const {v,alternatives}=evaluation.singles[i]
    return marks[i]&&v.observed&&!v.pass&&alternatives.every((w:any)=>['compile','target'].includes(w.status))
  })
  const cooperative=!!pass.team&&evaluation.team.link.pass&&ids.every(i=>marks[i])
  const result={name:'L',head:log.at(-1).digest,seconds:210,roles,marks,pass,noSingle,cooperative,teamChecks:ids.reduce((n,i)=>n+roles[i].checks,0),modules:ids.filter(i=>evaluation.team.parts[i].pass),latencyWin:cooperative&&noSingle}
  if(action==='seal')put('results/L.json',result)
  else eq(read('results/L.json'),result)
  console.log(JSON.stringify(result))
}

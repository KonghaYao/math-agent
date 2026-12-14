// Supplemental resource scaling. This run never writes to runs/F or changes its score.
import {read,init,collect,issue,events,writeBound,checkpins,pins,sha,hash,keep,put} from './store.ts'
import {ids} from './contracts.ts'
import {assignment,grade,combine,single} from './engine.ts'
import {direct,voteOK} from './replay.ts'
import {worker,solo,review} from './protocol.ts'
import {existsSync,readdirSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const [action,rs,...args]=process.argv.slice(2)
const {dir:parent,problem,task}=init('F')
const dir='runs/FX',eq=assert.deepStrictEqual
const root=(s:string)=>read(parent+'/'+s+'.json')
const plan=root('plan')
const get=(s:string)=>read(dir+'/'+s+'.json')
const save=(s:string,x:any)=>writeBound(dir,s+'.json',x)
const has=(s:string)=>existsSync(dir+'/'+s+'.json')
const command=(seat:string)=>'node src/check.ts FX '+seat+' scratch.lean'
const box=(seat:string)=>'box/'+seat+'/'
const req=(seat:string)=>get(box(seat)+'request')
const r=Number(rs)
const round=(n:number)=>n?get('round'+n):{...root('team'),left:36}
const tag=(n:number,id:string)=>'r'+n+id.slice(-1)
const answer=(seat:string)=>get(box(seat)+'response')
const size=(n:number)=>round(n-1).link.failed.length
const limits=(n:number)=>{
  const x=round(n-1)
  assert([1,2,3].includes(n)&&!x.link.pass&&x.link.failed.length&&x.left>0)
  return Object.fromEntries(x.link.failed.map((id:string,i:number)=>[id,n===1?10:Math.min(15,Math.floor(x.left/size(n))+(i<x.left%size(n)?1:0))]))
}
const checks=(seat:string)=>{
  const d=dir+'/'+box(seat)+'trials'
  return existsSync(d)?readdirSync(d).length:0
}
function compile(prev:any,selected:any){
  const state=structuredClone(prev)
  for(const [id,seat] of Object.entries(selected) as any){
    const src=answer(seat).source
    assert(typeof src==='string'&&!prev.parts[id].pass)
    state.authors[id]=seat
    state.files[id]=src
    state.parts[id]=grade(problem,src,id,plan)
    state.left-=checks(seat)
  }
  assert(state.left>=0)
  state.link=combine(problem,plan,state.files,state.authors,state.parts)
  return state
}
if(action==='open'){
  assert(!root('team').link.pass&&root('team').link.failed.length&&!has('freeze'))
  save('freeze',{run:randomUUID(),at:Date.now(),pins:pins(['docs/SCALE.md','src/scale.ts','src/check.ts',parent+'/team.json',parent+'/plan.json',parent+'/initial.json',parent+'/solo.json',parent+'/retest.json']),budget:36})
}
const meta=get('freeze')
checkpins(meta.pins)
for(const e of events(dir)){
  if(e.type==='seal')eq(e.payload.digest,hash(dir+'/'+e.payload.key))
  if(e.type==='reply')checkpins(e.payload.manifest)
}
if(action==='send'){
  const x=round(r-1),caps=limits(r)
  for(const id of args.length?args:x.link.failed){
    const seat=tag(r,id)
    assert(caps[id]>0)
    const prior=r===1?[root('initial'),root('team')]:[x]
    const history=prior.map(s=>({source:s.files[id],diagnostic:s.parts[id].diagnostic})).filter((s,i,a)=>!i||s.source!==a[i-1].source)
    issue(dir,seat,{problem,task,contract:worker,...assignment(plan,id),history,limit:caps[id],command:command(seat)},15)
  }
}
if(action==='close'){
  const caps=limits(r),selected:any={}
  for(const id of Object.keys(caps)){
    const seat=tag(r,id)
    assert(collect(dir,seat)&&checks(seat)<=caps[id])
    selected[id]=seat
  }
  const x=compile(round(r-1),selected)
  save('round'+r,x)
  console.log(x.link.status,x.link.failed,'remaining',x.left)
}
if(action==='extend'){
  assert(round(r).link.pass&&!root('solo').pass&&!root('retest').pass)
  const seat='continue'
  issue(dir,seat,{problem,task,contract:solo,history:root('box/solo/response'),limit:36,command:command(seat)},30)
}
if(action==='baseline'){
  const reply=collect(dir,'continue')
  const v=single(problem,reply)
  save('baseline',v);console.log(v.status)
}
if(action==='review'){
  const x=round(r)
  assert(x.link.pass||r===3||x.left===0)
  const candidates:any[]=[]
  if(x.link.kernel?.pass)candidates.push({digest:sha(x.link.source),source:x.link.source})
  if(x.link.pass&&!root('solo').pass&&!root('retest').pass){
    const b=get('baseline')
    if(b.pass&&!candidates.some(c=>c.digest===b.digest))candidates.push({digest:b.digest,source:answer('continue').source})
  }
  save('final',{round:r,digests:candidates.map(x=>x.digest)})
  if(candidates.length)for(const i of [1,2,3])issue(dir,'review'+i,{contract:review,problem,task,candidates})
}
if(action==='votes'){
  const votes:any={}
  if(get('final').digests.length)for(const i of [1,2,3]){
    const seat='review'+i
    votes[seat]=collect(dir,seat)?.votes??[]
  }
  save('votes',votes)
}
if(['replay','seal','quick'].includes(action)){
  const quick=action==='quick',final=get('final')
  const all=events(dir)
  const log=Object.fromEntries(all.map(e=>[e.id,e]))
  eq(all.length,Object.keys(log).length)
  const roles:any={}
  for(const seat of readdirSync(dir+'/box').sort()){
    const q=req(seat),receipt=log['reply/'+seat].payload
    const res=answer(seat)
    eq(q.id,meta.run+'/'+seat);eq(q.id,res.id)
    eq(receipt.status,'delivered')
    assert(receipt.at<=q.deadline&&receipt.at>=q.sent-10)
    eq(q.problem,problem);eq(q.task,task)
    eq(q.deadline-q.sent,(seat==='continue'?30:seat.startsWith('review')?10:15)*60000)
    const n=checks(seat)
    assert(n<=(q.limit||0))
    for(let j=1;j<=n;j++){
      const f=dir+'/'+box(seat)+'trials/'+String(j).padStart(2,'0')+'/'
      const x=read(f+'input.json'),y=read(f+'output.json')
      eq(x.num,j);eq(y.num,j);eq(y.left,q.limit-j);eq(x.request,hash(dir+'/'+box(seat)+'request.json'))
      eq(y.input,hash(f+'input.json'));eq(x.id,q.id);eq(x.digest,sha(x.source));eq(x.problem,sha(problem))
      assert(x.at>=q.sent&&x.at<=y.at&&y.at<=receipt.at+10)
    }
    roles[seat]={checks:n,seconds:Math.round((receipt.at-q.sent)/1000),limit:q.limit||0,bytes:Buffer.byteLength(JSON.stringify(res))}
  }
  for(let j=1;j<=final.round;j++){
    const prev=round(j-1),next=round(j),selected:any={},caps=limits(j)
    for(const id of prev.link.failed){
      const seat=tag(j,id),q=req(seat)
      eq(q.limit,caps[id]);eq(q.contract,worker)
      const prior=j===1?[root('initial'),root('team')]:[prev]
      const history=prior.map(s=>({source:s.files[id],diagnostic:s.parts[id].diagnostic})).filter((s,i,a)=>!i||s.source!==a[i-1].source)
      eq(q,{id:q.id,sent:q.sent,deadline:q.deadline,task,problem,contract:worker,...assignment(plan,id),limit:caps[id],history,command:command(seat)})
      if(j>1)assert(q.sent>=log['seal/round'+(j-1)+'.json'].at)
      selected[id]=seat
      eq(next.files[id],answer(seat).source)
    }
    for(const id of ids.filter(i=>prev.parts[i].pass)){
      eq(prev.files[id],next.files[id]);eq(prev.authors[id],next.authors[id])
    }
    if(!quick){
      const stable=(x:any)=>JSON.parse(JSON.stringify(x,(k,v)=>['version','diagnostic'].includes(k)?undefined:v))
      eq(stable(compile(prev,selected)),stable(next))
    }
  }
  const x=round(final.round)
  const votes=get('votes')
  const candidates:any[]=[]
  const baseline=has('baseline')?get('baseline'):null
  if(x.link.kernel?.pass)candidates.push({digest:sha(x.link.source),source:x.link.source})
  if(x.link.pass&&!root('solo').pass&&!root('retest').pass){
    eq(req('continue').history,root('box/solo/response'));eq(req('continue').limit,36)
    eq(req('continue').contract,solo)
    if(!quick)eq(single(problem,answer('continue')).pass,baseline.pass)
    if(baseline.pass&&!candidates.some(c=>c.digest===baseline.digest))candidates.push({digest:baseline.digest,source:answer('continue').source})
  }
  eq(candidates.map(c=>c.digest),final.digests)
  if(candidates.length)for(const seat of ['review1','review2','review3']){
    eq(req(seat).candidates,candidates);eq(votes[seat],answer(seat).votes)
  }
  for(const c of candidates)if(!quick)direct(problem,c.source)
  const accepted=(id:string,s:string)=>{
    if(!voteOK(votes,final.digests,sha(s)))return false
    const d='proofs/FX/'+id+'/'
    if(action==='seal'){keep(d+'Solution.lean',s);keep(d+'Problem.lean',problem)}
    else eq(hash(d+'Solution.lean'),sha(s))
    return true
  }
  const team=!!x.link.pass&&accepted('team',x.link.source)
  const continued=baseline?.pass?accepted('continue',answer('continue').source):false
  const result={head:all.at(-1).digest,roles,team,continued,modules:ids.filter(i=>x.parts[i].pass),extra:36-x.left,round:final.round}
  if(action==='seal')put('results/FX.json',result)
  else eq(read('results/FX.json'),result)
  console.log(result)
}

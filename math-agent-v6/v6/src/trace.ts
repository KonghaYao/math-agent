// Read-only provenance reconstruction from sealed messages. Uses original
// recorded deadlines, never filesystem extraction times from a zip.
import {init,events,read,hash,sha,checkpins,raw} from './store.ts'
import {worker,solo,plan,review} from './protocol.ts'
import {validate,ids} from './contracts.ts'
import {assignment} from './engine.ts'
import {existsSync,readdirSync,statSync} from 'node:fs'
import assert from 'node:assert/strict'

export const eq=assert.deepStrictEqual
export function trace(name:string,final=true){
  const {dir,meta,task,problem}=init(name)
  const log=events(dir)
  const by=Object.fromEntries(log.map(x=>[x.id,x]))
  eq(log.length,Object.keys(by).length)
  let last=meta.at
  for(const row of log){assert(row.at>=last);last=row.at}
  const load=(f:string)=>{
    assert(by['seal/'+f+'.json'],'Missing seal '+f)
    return read(dir+'/'+f+'.json')
  }
  eq(meta.name,name)
  eq(load('freeze'),meta)
  eq(meta.caps,{solo:18,retest:18,v6a:5,v6b:5,v6c:5,repair:3})
  for(const f of ['local','kernel','controller'])checkpins(load(f))
  const P=load('plan')
  const roles:any={},replies:any={}
  const seats=readdirSync(dir+'/box').sort()
  for(const seat of seats){
    const base=dir+'/box/'+seat
    const req=load('box/'+seat+'/request')
    eq(req.id,meta.run+'/'+seat)
    eq(req.problem,problem);eq(req.task,task)
    const mode=ids.includes(seat)?'draft':seat.startsWith('review')?'review':seat.startsWith('planner')?'planner':seat
    const limit=meta.caps[seat]||0
    const command=limit?{limit,command:'node src/check.ts '+name+' '+seat+' scratch.lean'}:{}
    eq(req.limit??0,limit)
    const expected=(opts:any)=>eq(req,{id:req.id,sent:req.sent,deadline:req.deadline,task,problem,...command,...opts})
    assert(meta.at<=req.sent)
    eq(req.deadline-req.sent,(['draft','solo','retest'].includes(mode)?15:10)*60000)
    if(mode==='draft'){
      expected({contract:worker,...assignment(P,seat)})
      assert(by['seal/solo.json'].at<=req.sent&&by['seal/plan.json'].at<=req.sent)
    } else if(mode==='solo'||mode==='retest'){
      expected({contract:solo})
      if(mode==='retest'&&name!=='F')assert(by['seal/team.json'].at<=req.sent&&load('team').link.pass&&!load('solo').pass)
    } else if(seat==='planner')expected({contract:plan})
    else if(mode==='review'){
      expected({contract:review,candidates:req.candidates})
      eq(req.candidates.map((x:any)=>{eq(x.digest,sha(x.source));return x.digest}),load('candidates'))
      assert(by['seal/team.json'].at<=req.sent)
    } else if(seat==='repair'){
      const x=load('initial')
      assert(by['seal/initial.json'].at<=req.sent&&x.link.failed.length>0)
      eq(req.failed,x.link.failed)
      eq(req.units,ids.map(i=>({...assignment(P,i),source:x.files[i],diagnostic:x.parts[i].diagnostic,passed:x.parts[i].pass,gap:read(dir+'/box/'+i+'/response.json').gap||''})))
    } else if(seat==='planner2')expected({contract:plan,prior:read(dir+'/box/planner/response.json'),diagnostic:load('planner').diagnostic})
    else throw Error('Unexpected seat '+seat)
    const event=by['reply/'+seat]
    if(!event&&!final)continue
    assert(event,'No reply '+seat)
    const r=event.payload
    checkpins(r.manifest)
    eq(Object.keys(r.manifest),readdirSync(base,{recursive:true,encoding:'utf8'}).sort().map(f=>base+'/'+f).filter(f=>statSync(f).isFile()&&!f.endsWith('/scratch.lean')))
    assert(r.status==='delivered'&&r.at>=req.sent-10&&r.at<=req.deadline&&r.at<=event.at+10,'Unobserved or late response '+seat)
    const res=read(base+'/response.json')
    eq(res.id,req.id);replies[seat]=res
    const d=base+'/trials'
    const trials=existsSync(d)?readdirSync(d).sort():[]
    assert(trials.length<=limit)
    let ms=0,prev=req.sent
    const states:any[]=[]
    for(const [j,n] of trials.entries()){
      eq(n,String(j+1).padStart(2,'0'))
      const path=d+'/'+n+'/'
      const x=read(path+'input.json'),y=read(path+'output.json')
      eq(x.id,req.id);eq(x.problem,sha(problem));eq(x.digest,sha(x.source))
      eq(x.request,hash(base+'/request.json'));eq(y.input,hash(path+'input.json'))
      eq(x.num,j+1);eq(y.num,j+1);eq(y.left,limit-j-1)
      assert(x.at>=prev&&x.at<=y.at&&y.at<=r.at+10,'Timing anomaly '+seat+' '+n)
      prev=y.at;ms+=y.elapsed
      states.push({status:y.status,bytes:Buffer.byteLength(x.source),type:/ETIMEDOUT|SIGKILL/.test(y.diagnostic)?'timeout':y.status})
    }
    roles[seat]={sent:req.sent,at:Math.round(r.at),seconds:Math.round((r.at-req.sent)/1000),bytes:statSync(base+'/response.json').size,limit,checks:trials.length,ms,states}
  }
  eq(P,validate(replies.planner2??replies.planner))
  if(final){
    if(name==='F'){checkpins(load('front'));assert(by['reply/solo'].at<=roles.retest.sent)}
    for(const seat of ['solo','planner',...ids])assert(roles[seat])
    eq(!!roles.repair,load('initial').link.failed.length>0)
    const sum=ids.concat('repair').reduce((v,i)=>v+(roles[i]?.checks||0),0)
    assert(sum<=18)
  }
  return {dir,meta,task,problem,load,roles,replies,plan:P,head:log.at(-1).digest}
}

// Static, self-contained report. No third-party scripts, fonts or network calls.
import {read,raw,sha} from '../src/store.ts'
import {ids} from '../src/contracts.ts'
import {existsSync,writeFileSync} from 'node:fs'
import {trace} from '../src/trace.ts'
const data:any={}
for(const n of ['A','C','G','F']){
  if(!existsSync('results/'+n+'.json'))continue
  const s=read('results/'+n+'.json')
  const {plan,problem,task,load,replies}=trace(n)
  const t=load('team')
  const e:any={plan,problem,task,s,votes:load('votes'),modules:{},cuts:t.link.cuts||[],files:{},failure:t.link.status,reason:t.link.kernel?.diagnostic}
  const src=(id:string,source:string,k:any,gap='')=>{
    e.files[id]={source,digest:sha(source),axioms:k?.axioms||[],ok:!!s[id],gap,status:k?.status,bytes:Buffer.byteLength(source),count:k?.reachable?.length}
  }
  for(const id of ['solo','retest'].filter(i=>s.roles[i]))src(id,replies[id].source,load(id),replies[id].gap)
  if(t.link.source)src('team',t.link.source,t.link.kernel)
  for(const id of ids)e.modules[id]={author:t.authors[id],ok:t.parts[id].pass,source:t.files[id],diagnostic:t.parts[id].diagnostic,gap:replies[id]?.gap}
  if(n==='F'&&existsSync('results/FX.json')){
    const x=read('results/FX.json'),a=read('runs/FX/round'+x.round+'.json')
    const votes=read('runs/FX/votes.json')
    e.extra={s:x,modules:{},cuts:a.link.cuts||[],votes}
    for(const id of ids)e.extra.modules[id]={author:a.authors[id],ok:a.parts[id].pass,source:a.files[id],diagnostic:a.parts[id].diagnostic}
    if(a.link.source){
      src('plus',a.link.source,a.link.kernel)
      e.files.plus.ok=x.team
    }
    if(existsSync('runs/FX/baseline.json')){
      const b=read('runs/FX/box/continue/response.json')
      src('cont',b.source,read('runs/FX/baseline.json'),b.gap)
      e.files.cont.ok=x.continued
    }
  }
  data[n]=e
}
if(existsSync('results/L.json')){
  const at=(f:string)=>read('runs/L/'+f+'.json')
  const k=at('evaluation')
  const s=read('results/L.json')
  const t=k.team
  const load=(f:string)=>raw('cases/L/public/'+f)
  const e:any={plan:at('plan'),task:load('TASK.md'),problem:load('Problem.lean'),votes:at('votes'),modules:{},files:{},cuts:t.link.cuts||[],failure:t.link.status}
  e.s={...s,solo:!!s.pass.solo,retest:!!s.pass.retest,team:!!s.pass.team,initialModules:s.modules,problem:sha(e.problem)}
  for(const id of ids)e.modules[id]={author:t.authors[id],ok:t.parts[id].pass,source:t.files[id],diagnostic:t.parts[id].diagnostic,gap:at('box/'+id+'/response').gap}
  const slots=at('frozenS')
  for(const id of ['solo','retest','team']){
    if(id==='team'&&!t.link.source)continue
    const source=id==='team'?t.link.source:slots[id].source
    const v=id==='team'?t.link.kernel:k.singles[id].v
    e.files[id]={source,digest:sha(source),ok:e.s[id],bytes:Buffer.byteLength(source),status:v.status,count:v.reachable?.length,axioms:v.axioms||[],gap:id==='team'?'':at('box/'+id+'/response').gap}
  }
  data.L=e
}
if(data.F&&existsSync('results/timing.json'))data.F.timing=read('results/timing.json')

const json=JSON.stringify(data).replaceAll('<','\\u003c')
const html=raw('report/template.html').replace('@@DATA@@',()=>json)
writeFileSync('../Math-Agent-v6.html',html)

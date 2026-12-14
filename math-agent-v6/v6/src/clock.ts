// Descriptive prospective time windows, separate from the fixed-budget score.
import {trace,eq} from './trace.ts'
import {ids} from './contracts.ts'
import {read,put,sha,events} from './store.ts'
import {grade} from './engine.ts'

export function timing(write:boolean){
  const {dir,problem,load,roles,replies}=trace('F')
  const s=read('results/F.json')
  const log=events(dir)
  const planEnd=log.find(r=>r.id==='seal/plan.json').at
  const design=planEnd-roles.planner.sent
  function ready(id:string,source:string){
    const role=roles[id],at=[role.at]
    for(let i=1;i<=role.checks;i++){
      const base=dir+'/box/'+id+'/trials/'+String(i).padStart(2,'0')+'/'
      const x=read(base+'input.json'),y=read(base+'output.json')
      if(y.status==='compiled'&&x.source===source)at.push(y.at)
    }
    return Math.min(...at)
  }
  const early:any={}
  for(const k of ['solo','retest']){
    early[k]=[]
    const r=roles[k]
    for(let i=1;i<=r.checks;i++){
      const base=dir+'/box/'+k+'/trials/'+String(i).padStart(2,'0')+'/'
      const x=read(base+'input.json'),y=read(base+'output.json')
      if(y.status!=='compiled'||x.source===replies[k].source||!/\bsolution\b/.test(x.source))continue
      const v=grade(problem,x.source,'solution')
      early[k].push({at:y.at-r.sent,digest:x.digest,pass:v.pass,status:v.status})
    }
  }
  const parts=load('team')
  const last=Math.max(...ids.map(i=>ready(parts.authors[i],parts.files[i])))
  const start=Math.min(...ids.map(i=>roles[i].sent))
  const ms={solo:s.solo?ready('solo',replies.solo.source)-roles.solo.sent:null,
    retest:s.retest?ready('retest',replies.retest.source)-roles.retest.sent:null,
    team:s.cooperative?design+last-start:null}
  const windows=[180,240,300,420,900].map(sec=>{
    const by=(x:number|null)=>x!==null&&x<=sec*1000
    const censored=(id:string)=>early[id].some((v:any)=>v.at<=sec*1000&&(v.pass||['timeout','audit','toolchain'].includes(v.status)))
    const solo=by(ms.solo),retest=by(ms.retest),team=by(ms.team)
    return {sec,solo,retest,team,teamOnly:team&&!solo&&!retest&&s.soloObserved&&s.retestObserved&&!censored('solo')&&!censored('retest')}
  })
  const record={design,ms,early,windows}
  if(write)put('results/timing.json',record)
  else eq(record,read('results/timing.json'))
  return record
}
if(import.meta.main)console.log(timing(process.argv.includes('--seal')))

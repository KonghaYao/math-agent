import {init,read,raw,issue,collect,writeBound,pins,checkpins,keep,sha,record} from './store.ts'
import {worker,common,syntax,review} from './protocol.ts'
import {ids} from './contracts.ts'
import {assignment,single,team} from './engine.ts'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'

const [action,name,...args]=process.argv.slice(2)
const {dir,meta,task,problem}=init(name)
const get=(f:string)=>read(dir+'/'+f+'.json')
const save=(f:string,x:any)=>writeBound(dir,f+'.json',x)
const has=(f:string)=>existsSync(dir+'/'+f+'.json')
const req=(seat:string)=>({limit:meta.caps[seat],command:'node src/check.ts '+name+' '+seat+' scratch.lean'})
checkpins(get('kernel'));checkpins(get('local'))
save('controller',pins(['src/engine.ts','src/lab.ts']))
const plan=get('plan')
const drafts=()=>Object.fromEntries(ids.map(id=>[id,collect(dir,id)]))
const delivered=(seat:string)=>get('box/'+seat+'/response')
const finish=(x:any)=>{
  save('team',x)
  console.log(name,'TEAM',x.link.status,x.link.contributors??x.link.failed)
}
switch(action){
 case 'single':{
   const seat=args[0]||'solo'
   assert(['solo','retest'].includes(seat))
   if(seat==='retest')assert(get('team').link.pass&&!get('solo').pass&&get('solo').observed)
   const r=collect(dir,seat)
   const v=single(problem,r)
   save(seat,v)
   console.log(name,seat,v.status,v.observed,String(v.diagnostic??'').slice(0,230))
   break
 }
 case 'send':
   assert(has('solo'))
   for(const id of args.length?args:ids){
     assert(ids.includes(id))
     issue(dir,id,{task,problem,contract:worker,...assignment(plan,id),...req(id)},15)
   }
   break
 case 'parts':{
   const x=team(problem,plan,drafts())
   save('initial',x)
   console.log(name,Object.fromEntries(ids.map(i=>[i,x.parts[i].status])),x.link.status)
   if(!x.link.failed.length)finish(x)
   break
 }
 case 'repair':{
   const x=get('initial')
   assert(x.link.failed.length&&!has('team'))
   const contract=common+' You are the sole integration repair author. Repair only the failed units. Preserve every contract, preamble and header exactly. Your output must stand alone per module, with no helpers from any other. Keep the main theorem last, exactly once. Use only helpers with the assigned prefix. No theorem solution. You have three total compiler runs. Try to close the entire proof. Return {id,replacements:{"v6a":"full source string including preamble and header",...},summary:"progress",gap:"any remaining gaps"}. Include only the keys of failed units in replacements. '+syntax
   issue(dir,'repair',{task,problem,contract,...req('repair'),failed:x.link.failed,units:ids.map(i=>({...assignment(plan,i),source:x.files[i],diagnostic:x.parts[i].diagnostic,passed:x.parts[i].pass,gap:delivered(i).gap||''}))})
   break
 }
 case 'patched':{
   const r=collect(dir,'repair')
   const x=get('initial')
   assert(x.link.failed.length)
   const patch=r?.replacements
   const valid=patch&&typeof patch==='object'&&Object.keys(patch).every(i=>x.link.failed.includes(i)&&typeof patch[i]==='string')
   save('patch',{valid:!!valid,replacements:valid?patch:{}})
   finish(team(problem,plan,drafts(),valid?patch:{}))
   break
 }
 case 'review':{
   const team=get('team').link,s=get('solo')
   const byDigest=new Map<string,string>()
   if(s.pass)byDigest.set(s.digest,delivered('solo').source)
   if(team.kernel?.pass)byDigest.set(team.kernel.digest,team.source)
   if(team.pass&&!s.pass&&s.observed){
     const r=get('retest')
     if(r.pass)byDigest.set(r.digest,delivered('retest').source)
   }
   const candidates=[...byDigest].sort().map(([digest,source])=>({digest,source}))
   assert(candidates.every(c=>c.digest===sha(c.source)))
   save('candidates',candidates.map(x=>x.digest))
   if(candidates.length)for(const i of args.length?args:['1','2','3']){
     assert(['1','2','3'].includes(i))
     issue(dir,'review'+i,{task,problem,contract:review,candidates})
   }
   break
 }
 case 'votes':{
   const digests=get('candidates')
   const votes:any={}
   if(digests.length)for(const seat of ['review1','review2','review3']){
     const r=collect(dir,seat)
     const valid=Array.isArray(r?.votes)&&r.votes.length===digests.length&&digests.every((d:string)=>r.votes.filter((v:any)=>v.digest===d&&['ACCEPT','REJECT'].includes(v.decision)&&v.evidence?.trim()).length===1)
     votes[seat]=valid?r.votes:[]
   }
   save('votes',votes)
   break
 }
 default:throw Error('single | send | parts | repair | patched | review | votes')
}

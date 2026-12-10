// Conservative alerts only. Keep the isolated control in a separate partition.
import fs from 'node:fs'
import {json,read,dirs,fmt,sha} from '../tools/record.ts'
const alerts:any[]=[],history=new Map<string,any[]>(),timeline:any[]=[]
for(const id of dirs('work')){
 const p='work/'+id
 if(!fs.existsSync(p+'/end.txt'))continue
 const packet=json('packets/'+id+'.json'),attempts=[]
 for(const n of dirs(p+'/checks').sort((a,b)=>+a-+b)){
  const dir=p+'/checks/'+n,t=json(dir+'/result.json')
  const lines=read(dir+'/Work.lean').split('\n')
  const diagnostics=t.steps.filter((s:any)=>s.exit).map((s:any)=>s.text).join('\n')
  const found=[...diagnostics.matchAll(/^Submission\.lean:(\d+):\d+: error(?:\([^)]*\))?: (.*)$/gm)]
  const kind=t.pass?'accepted':t.steps.some((s:any)=>s.exit)?(t.rejected||'inspect failed step'):'screen or setup'
  attempts.push({n,kind,errors:found.length,first:found[0]?.[2]||diagnostics.trim().slice(0,220)||t.rejected||'',rejected:t.rejected,dir})
  for(const [,line,message] of found){
   const code=lines[+line-1]?.trim()
   if(!code||code.length<8)continue
   const key=sha(JSON.stringify([id==='solo',code,message]))
   const prev=history.get(key)||[]
   if(!prev.some(x=>x.dir===dir))prev.push({id,dir,line:+line,message,code})
   history.set(key,prev)
  }
 }
 timeline.push({id,stage:packet.stage,start:read(p+'/start.txt').trim(),end:read(p+'/end.txt').trim(),attempts})
}
for(const [key,hits] of history)if(hits.length>1)alerts.push({key,hits})
timeline.sort((a,b)=>a.start.localeCompare(b.start))
fs.writeFileSync('feedback.json',fmt({rule:'Same source line and first error line in distinct drafts. Review the full goals before calling it duplicate work. Retrospective only. No automatic suppression or redistribution.',timeline,alerts}))

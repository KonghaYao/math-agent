// Separate possible exposure after an edit from exact retained paths in the checked proof.
import fs from 'node:fs'
import {json,read,fmt,sha,dirs} from '../tools/record.ts'
import {validate} from './guard.ts'
// Claim-level exposure is a recheck list, not a causal claim. A changed claim
// reaches every node that depends on it through an AND or OR edge.
export function downstreamClaims(claims:Array<{id:string,deps?:Array<{id:string,mode?:string}>}>,changed:string[]):string[]{
 const reached=new Set<string>()
 for(let pass=true;pass;){
  pass=false
  for(const c of claims){
   if(reached.has(c.id)||changed.includes(c.id))continue
   if((c.deps??[]).some(d=>changed.includes(d.id)||reached.has(d.id))){reached.add(c.id);pass=true}
  }
 }
 return Array.from(reached)
}

if(process.argv[1]===import.meta.filename){
const ids=dirs('work'),inputs=new Map(ids.map(i=>[i,validate(i).sources]))
function downstream(files:string[]){
 const reached=new Set<string>()
 for(let changed=true;changed;){
  changed=false
  for(const [i,s] of inputs)if(!reached.has(i)&&s.some(f=>files.includes(f)||reached.has(f.split('/')[1]))){reached.add(i);changed=true}
 }
 return Array.from(reached)
}
const exposure=[...new Set([...inputs.values()].flat())].map(file=>({file,direct:ids.filter(i=>inputs.get(i)!.includes(file)),reviewIfChanged:downstream([file])}))
const latest=ids.flatMap(id=>{
 if(!fs.existsSync("work/"+id+"/end.txt"))return []
 const d='work/'+id+'/checks/',n=dirs(d).sort((a,b)=>+b-+a)[0]
 if(!n)return []
 const t=json(d+n+'/result.json')
 if(!t.pass)return []
 return [{id,root:t.lemma||'solution',whole:!t.lemma,graph:t.graph,lines:read(d+n+'/Work.lean').split('\n')}]
})
function fingerprint(s:any,n:any){
 if(!n?.first||!n.last||n.name.includes('._'))return null
 const raw=s.lines.slice(n.first-1,n.last).join('\n')
 return raw.trim().length>40?sha(raw):null
}
const solutions=latest.filter(s=>s.whole).map(s=>{
 const g=new Map<string,any>(s.graph.map((n:any)=>[n.name,n]))
 const paths=new Map<string,string[]>([[s.root,[s.root]]])
 for(const [k,p] of paths)for(const d of g.get(k)?.deps||[])if(!paths.has(d))paths.set(d,[...p,d])
 const reachable=latest.filter(v=>downstream(['work/'+v.id+'/Work.lean','work/'+v.id+'/notes.md']).includes(s.id)).map(v=>{
  const matches=v.graph.flatMap((n:any)=>{
   const f=fingerprint(v,n)
   if(!paths.has(n.name)||!f||f!==fingerprint(s,g.get(n.name)))return []
   return [{name:n.name,hash:f,path:paths.get(n.name)}]
  })
  return {id:v.id,root:v.root,rootNamePath:paths.get(v.root)||null,exactRoot:matches.some((x:any)=>x.name===v.root),matches}
 })
 return {id:s.id,reachable}
})
fs.writeFileSync('impact.json',fmt({scope:'Exposure is a conservative recheck list. Same name alone may collide. Exact means same name and byte-identical source span reachable from the target. Shared prefixes can match many authors. Edits can hide real reuse. No claim of authorship, necessity or causal gain.',exposure,solutions}))
}

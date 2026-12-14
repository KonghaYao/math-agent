// Supplemental, unconditional second baseline. Does not modify primary dispatch.
import {init,read,issue,collect,writeBound,pins,checkpins,sha} from './store.ts'
import {review} from './protocol.ts'
import {single} from './engine.ts'
import assert from 'node:assert/strict'
const [action,name]=process.argv.slice(2)
assert(name==='F')
const {dir,task,problem}=init(name)
const get=(f:string)=>read(dir+'/'+f+'.json')
const save=(f:string,x:any)=>writeBound(dir,f+'.json',x)
checkpins(get('kernel'));checkpins(get('local'));checkpins(get('controller'))
save('front',pins(['src/front.ts','docs/FRONTIER.md']))
if(action==='single'){
  get('solo')
  const v=single(problem,collect(dir,'retest'))
  save('retest',v)
  console.log(name,'retest',v.status,v.observed)
}else if(action==='review'){
  const t=get('team').link
  const byDigest=new Map<string,string>()
  for(const s of ['solo','retest']){
    const x=get(s)
    if(x.pass)byDigest.set(x.digest,get('box/'+s+'/response').source)
  }
  if(t.kernel?.pass)byDigest.set(t.kernel.digest,t.source)
  const candidates=[...byDigest].sort().map(([digest,source])=>({digest,source}))
  assert(candidates.every(c=>c.digest===sha(c.source)))
  save('candidates',candidates.map(x=>x.digest))
  if(candidates.length)for(const i of [1,2,3])issue(dir,'review'+i,{task,problem,contract:review,candidates})
}else throw Error('single | review')

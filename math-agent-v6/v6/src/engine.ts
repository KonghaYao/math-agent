import {gate} from '../kernel/gate.ts'
import {body,ids,part,pre,header,joinProof} from './contracts.ts'
import type {Plan} from './contracts.ts'
import {sha} from './store.ts'
import assert from 'node:assert/strict'

export function assignment(p:Plan,id:string){
  assert(ids.includes(id))
  return {target:id,preamble:pre(p),header:header(p,id),scope:part(p,id).scope,helperPrefix:part(p,id).prefix}
}
export function grade(problem:string,s:string,target:string,plan?:Plan){
  const source=typeof s==='string'?s:''
  const base={target,digest:sha(source),bytes:Buffer.byteLength(source)}
  if(plan)try{body(plan,target,source)}catch(e){
    return {...base,pass:false,status:'contract',diagnostic:String(e)}
  }
  const g=gate(problem,source,[target],process.env.LEAN!)
  return {...base,...g}
}
export function single(problem:string,r:any){
  if(!r||typeof r.source!=='string'||!['COMPLETE','PARTIAL'].includes(r.status)||
    (r.status==='PARTIAL'&&!(r.gap?.trim()&&r.summary?.trim())))return {pass:false,observed:false,status:'invalid'}
  const verdict=grade(problem,r.source,'solution')
  const observed=!['problem','toolchain','timeout','audit','policy','axiom'].includes(verdict.status)
  return {...verdict,observed}
}
export function combine(problem:string,p:Plan,files:Record<string,string>,authors:Record<string,string>,parts:any){
  const failed=ids.filter(i=>!parts[i].pass)
  if(failed.length)return {pass:false,status:'incomplete',failed}
  const source=joinProof(p,files)
  const kernel=grade(problem,source,'solution')
  if(!kernel.pass || !('usedArgs' in kernel))return {pass:false,status:'link',source,kernel,failed}
  const cuts=[]
  for(const c of p.parts){
    for(const [i,d] of c.deps.entries()){
      const removed=joinProof(p,files,[d,c.name])
      const cut=grade(problem,removed,c.name)
      const used=kernel.usedArgs[c.name]?.[i]===true && parts[c.name].usedArgs[c.name]?.[i]===true
      const inGraph=[d,c.name].every(n=>kernel.reachable.includes(n))
      cuts.push({from:d,to:c.name,used,inGraph,broken:cut.status==='compile',cut})
    }
  }
  const live=new Set(['v6c'])
  for(const edge of cuts.slice().reverse()){
    if(edge.used&&edge.inGraph&&edge.broken&&live.has(edge.to))live.add(edge.from)
  }
  const contributors=Array.from(new Set(Array.from(live).map(i=>authors[i])))
  const pass=contributors.length>=2
  return {pass,status:pass?'collaboration':'unsubstantiated',source,kernel,cuts,contributors,failed}
}
export function team(problem:string,p:Plan,replies:any,replacements:any={}){
  const files:any={},authors:any={},parts:any={}
  for(const id of ids){
    const patched=Object.hasOwn(replacements,id)
    authors[id]=patched?'repair':id
    const s=patched?replacements[id]:replies[id]?.source
    files[id]=typeof s==='string'?s:''
    parts[id]=grade(problem,files[id],id,p)
  }
  return {parts,authors,files,link:combine(problem,p,files,authors,parts)}
}

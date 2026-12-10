// Alternative derivations are OR. All premises within an edge are AND.
// The graph is a planning view. Only the frozen-target kernel check closes a case.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {json,hash,write,fmt} from '../tools/record.ts'
export type Edge={id:string,goal:string,needs:string[],author:string,reason:string,source?:string,prior?:string,retired?:string}
export function evaluate(edges:Edge[],check:(e:Edge)=>'draft'|'conditional'|'local'|'whole',root='target'){
 const byId=new Map<string,Edge>(),byGoal=new Map<string,Edge[]>(),status=new Map<string,string>()
 for(const e of edges){
  assert(e.id&&e.author&&e.goal&&e.reason&&!byId.has(e.id),'missing or duplicate edge')
  assert(!e.needs.includes(e.goal)&&new Set(e.needs).size===e.needs.length,'circular or duplicate premise')
  if(e.prior)assert(byId.get(e.prior)?.goal===e.goal,'revision must reference earlier route to same goal')
  const s=check(e);if(s==='whole')assert(e.goal===root&&!e.needs.length)
  if(s==='local')assert(e.goal!==root&&!e.needs.length)
  if(s==='conditional')assert(e.needs.length)
  byId.set(e.id,e);status.set(e.id,s)
  if(!e.retired)byGoal.set(e.goal,[...(byGoal.get(e.goal)||[]),e])
 }
 const visiting=new Set<string>(),memo=new Map<string,any>()
 function visit(g:string):any{
  assert(!visiting.has(g),'cycle at '+g)
  if(memo.has(g))return memo.get(g)
  visiting.add(g)
  const choices=(byGoal.get(g)||[]).map(e=>{
   const children=e.needs.map(visit),s=status.get(e.id)
   const ready=children.every(c=>c.closed)
   return {id:e.id,status:s,needs:e.needs,closed:s==='whole'||s==='local',readyToCompose:s==='conditional'&&ready,
    inputsAvailable:s!=="draft"&&children.every(c=>c.available),missing:children.filter(c=>!c.closed).map(c=>c.goal),draft:s==='draft'}
  })
  const v={goal:g,available:choices.some(e=>e.inputsAvailable),closed:choices.some(e=>e.closed),choices}
  visiting.delete(g);memo.set(g,v);return v
 }
 const target=visit(root);for(const g of byGoal.keys())visit(g)
 return {solved:target.closed,goals:[...memo.values()],retired:edges.filter(e=>e.retired)}
}

// Claim-level retraction view over the same AND/OR graph. `retract` never
// removes an edge: it marks the route retired and keeps the history available
// to downstream analysis. AND consumers of a retired goal become unsupported;
// an alternative non-retired route to the same goal keeps the answer open.
export function retract(edges:Edge[],id:string,reason='retracted'):Edge[]{
 const found=edges.find(e=>e.id===id)
 if(!found)throw Error('unknown edge '+id)
 return edges.map(e=>e.id===id?{...e,retired:reason}:e)
}

export function downstreamEdges(edges:Edge[],id:string):Edge[]{
 const seed=edges.find(e=>e.id===id)
 if(!seed)throw Error('unknown edge '+id)
 const goals=new Set([seed.goal]),out=new Set<string>()
 for(let changed=true;changed;){
  changed=false
  for(const e of edges){
   if(out.has(e.id)||e.id===id)continue
   if(e.needs.some(g=>goals.has(g))){out.add(e.id);goals.add(e.goal);changed=true}
  }
 }
 return edges.filter(e=>out.has(e.id))
}

export function alternateRoutes(edges:Edge[],goal:string):Edge[]{
 return edges.filter(e=>e.goal===goal&&!e.retired)
}

export function unsupported(edges:Edge[],retracted:string[]):Edge[]{
 const dead=new Set(retracted.map(id=>edges.find(e=>e.id===id)?.goal).filter((g):g is string=>Boolean(g)))
 const out:string[]=[]
 for(const e of edges){
  if(e.retired||!e.needs.some(g=>dead.has(g)))continue
  const alternatives=alternateRoutes(edges,e.goal).filter(x=>x.id!==e.id)
  if(!alternatives.some(x=>x.needs.every(g=>!dead.has(g))))out.push(e.id)
 }
 return edges.filter(e=>out.includes(e.id))
}
if(import.meta.filename===process.argv[1]){
 const edges:Edge[]=json(process.argv[2]),evidence:any[]=[]
 const out=evaluate(edges,e=>{
  if(!e.source)return 'draft'
  assert(/^work\/[a-z0-9-]+\/checks\/[0-9]+$/.test(e.source))
  const t=json(e.source+'/result.json')
  assert(t.pass&&t.source===hash(e.source+'/Work.lean')&&t.target===hash('public/Problem.lean'))
  evidence.push({edge:e.id,root:t.lemma||'solution',source:t.source,graphSize:t.graph.length})
  return t.lemma?(e.needs.length?'conditional':'local'):'whole'
 })
 fs.writeFileSync(process.argv[3],fmt({...out,evidence,scope:'available means a candidate chain of supplied inputs, without checking composition. missing lists goals without standalone closure. Human or agent labels describe the proposed interfaces. Only exact kernel acceptance closes target. Local results may still have stated mathematical hypotheses.'}))
}

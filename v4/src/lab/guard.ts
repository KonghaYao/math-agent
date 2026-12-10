import assert from 'node:assert/strict'
import fs from 'node:fs'
import {json,read,sha,hash,dirs,fmt} from '../tools/record.ts'
import {safeRel} from './coop/materials.ts'
export function allowed(f:string){
 return /^work\/(?!solo\/)[a-z0-9-]+\/(?:Work\.lean|notes\.md|checks\/[0-9]+\/(?:result\.json|Work\.lean|notes\.md))$/.test(f)
}
export function validate(id:string){
 const p=json('packets/'+id+'.json')
 assert.equal(sha(p.problem),read('private/target.sha').trim())
 assert.equal(p.rules,read('public/TASK.md'))
 const sources=Object.keys(p.material)
 if(['north','south','solo','scout'].includes(id))assert.equal(sources.length,0)
 for(const f of sources){
  assert(allowed(f),'not an approved source: '+f)
  assert.equal(hash(f),sha(p.material[f]),'changed evidence '+f)
  const end='work/'+f.split('/')[1]+'/end.txt',start='work/'+id+'/start.txt'
  assert(fs.existsSync(end),'source not sealed')
  if(fs.existsSync(start))assert(Date.parse(read(end).trim())<=Date.parse(read(start).trim()),'late handoff '+f)
 }
 return {id,sources,packet:hash('packets/'+id+'.json')}
}

// Claim-level extension. A claim carries an artifact path and a visibility.
// The check is fail-closed: private paths, unknown visibility and cross-arm
// claims are rejected before any artifact is read.
export interface ClaimSource {
 id:string,author:string,arm:string,kind:string,statement:string,artifact:string,
 visibility:'public'|'H'|'verifier'|'review',deps?:string[]
}
export function claimVisible(claim:ClaimSource,seat:{id:string,group:string},arm=seat.group):boolean{
 if(claim.visibility==='public')return true
 if(claim.visibility==='verifier')return seat.group==='V'
 if(claim.visibility==='H')return (seat.group==='H'||seat.group==='V')&&claim.arm==='H'
 return seat.group==='R'&&claim.arm===arm
}
export function validateClaim(claim:ClaimSource,seat:{id:string,group:string},arm=seat.group){
 assert(claim.id&&claim.author&&claim.kind&&claim.statement.trim(),'malformed claim')
 safeRel(claim.artifact)
 assert(claimVisible(claim,seat,arm),'claim is not visible to '+seat.id)
 if(claim.visibility!=='public')assert.equal(claim.arm,seat.group==='V'?'H':claim.arm,'cross-arm claim')
 return {id:claim.id,visibility:claim.visibility,artifact:claim.artifact,deps:claim.deps??[]}
}
if(process.argv[1]===import.meta.filename){
 const edges=fs.readdirSync('packets').filter(f=>f.endsWith('.json')).map(f=>validate(f.slice(0,-5)))
 const seen=new Set<string>(),stack=new Set<string>()
 function visit(i:string){
  assert(!stack.has(i),'cycle in delivery graph')
  if(seen.has(i))return
  stack.add(i)
  const edge=edges.find(x=>x.id===i);assert(edge)
  for(const f of edge.sources)visit(f.split('/')[1])
  stack.delete(i);seen.add(i)
 }
 for(const e of edges)visit(e.id)
 fs.writeFileSync('deliveries.json',fmt(edges))
}

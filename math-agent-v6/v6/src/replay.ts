import {existsSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {trace,eq} from './trace.ts'
import {ids,probe,joinProof} from './contracts.ts'
import {single,team,grade} from './engine.ts'
import {gate} from '../kernel/gate.ts'
import {sha,read,raw,keep,put,events} from './store.ts'

export function voteOK(votes:any,digests:string[],digest:string){
  return ['review1','review2','review3'].every(id=>{
    const v=votes[id]
    return Array.isArray(v)&&v.length===digests.length&&digests.every(d=>v.filter(x=>x.digest===d&&x.evidence?.trim()&&['ACCEPT','REJECT'].includes(x.decision)).length===1)&&v.find(x=>x.digest===digest)?.decision==='ACCEPT'
  })
}
function stable(x:any){return JSON.parse(JSON.stringify(x,(k,v)=>k==='diagnostic'||k==='version'?undefined:v))}
function compare(x:any,y:any){eq(stable(x),stable(y))}
export function direct(problem:string,source:string){
  const tmp=mkdtempSync(resolve('.clean-'))
  const lean=process.env.LEAN!
  try{
    writeFileSync(tmp+'/Problem.lean',problem)
    writeFileSync(tmp+'/Solution.lean',source)
    for(const args of [['-j1','-o','Problem.olean','Problem.lean'],['-j1','Solution.lean']]){
      const r=spawnSync(lean,args,{cwd:tmp,timeout:120000,env:{LEAN_PATH:tmp,HOME:tmp,TMPDIR:tmp,PATH:process.env.PATH,LANG:'C.UTF-8'},encoding:'utf8'})
      assert.equal(r.status,0,String(r.error??r.stdout+r.stderr))
    }
    return true
  }finally{rmSync(tmp,{recursive:true,force:true})}
}
export function replay(name:string,write:boolean,quick:boolean){
  const t=trace(name)
  const {problem,load,roles,replies,plan,dir}=t
  const checks:any={}
  const solutions:any={}
  if(!quick)assert(gate(problem,probe(plan),[],process.env.LEAN!).pass)
  for(const id of ['solo','retest'].filter(id=>roles[id])){
    const x=load(id)
    if(!quick)compare(x,single(problem,replies[id]))
    checks[id]=x
    if(x.pass)solutions[id]=replies[id].source
  }
  const initial=load('initial'),final=load('team')
  const originals=Object.fromEntries(ids.map(i=>[i,replies[i].source]))
  eq(initial.files,originals)
  const patch=roles.repair?replies.repair.replacements:{}
  if(roles.repair){
    const ok=!!patch&&typeof patch==='object'&&Object.keys(patch).every(id=>initial.link.failed.includes(id)&&typeof patch[id]==='string')
    eq(load('patch'),{valid:ok,replacements:ok?patch:{}})
  }
  const deltas=roles.repair?load('patch').replacements:{}
  eq(final.files,{...originals,...deltas})
  if(!quick){
    const first=team(problem,plan,replies)
    compare(initial,first)
    compare(final,roles.repair?team(problem,plan,replies,deltas):first)
  }
  if(final.link.kernel?.pass){
    eq(final.link.source,joinProof(plan,final.files))
    checks.team=final.link.kernel;solutions.team=final.link.source
  }
  const digests=[...new Set(Object.values(solutions).map((s:any)=>sha(s)))].sort()
  eq(load('candidates'),digests)
  const votes=load('votes')
  if(digests.length)for(const seat of ['review1','review2','review3'])eq(votes[seat],replies[seat].votes)
  const passes:any={}
  for(const [id,source] of Object.entries(solutions) as any){
    const digest=sha(source)
    eq(digest,checks[id].digest)
    const accepted=voteOK(votes,digests,digest)
    if(!quick)direct(problem,source)
    passes[id]=accepted
    const p='proofs/'+name+'/'+id+'/Solution.lean'
    if(write&&accepted){
      keep(p,source)
      keep(p.slice(0,-13)+'Problem.lean',problem)
    }else if(accepted)eq(raw(p),source)
  }
  if(final.link.pass&&!checks.solo.pass&&checks.solo.observed)assert(roles.retest)
  const obs=(key:string)=>{
    const v=checks[key]
    if(!v||!v.observed||!roles[key].checks)return false
    if(!v.pass&&(roles[key].states.some((x:any)=>['timeout','infrastructure'].includes(x.type))||replies[key].status!=='PARTIAL'))return false
    return v.pass?!!passes[key]:true
  }
  const cooperative=!!passes.team&&final.link.pass
  const solo=!!passes.solo
  const strict=cooperative&&obs('solo')&&obs('retest')&&!solo&&!passes.retest
  const score={name,head:t.head,problem:sha(problem),roles,solo,team:!!passes.team,cooperative,strict,
    soloObserved:obs('solo'),retestObserved:obs('retest'),retest:roles.retest?!!passes.retest:null,
    teamChecks:ids.concat('repair').reduce((s,i)=>s+(roles[i]?.checks||0),0),
    modules:ids.filter(i=>final.parts[i].pass),initialModules:ids.filter(i=>initial.parts[i].pass),
    authors:final.link.contributors||[],claims:Object.fromEntries(Object.entries(solutions).map(([id,s]:any)=>[id,sha(s)]))}
  if(write)put('results/'+name+'.json',score)
  else eq(read('results/'+name+'.json'),score)
  console.log(name,JSON.stringify({solo,team:score.team,modules:score.modules,cooperative,strict,checks:score.teamChecks}),quick?'integrity only':'kernel + fresh lean')
  return score
}
if(import.meta.main){
  const args=process.argv.slice(2)
  if(args.includes('--seal'))assert(!args.includes('--quick'))
  const cases=args.filter(s=>!s.startsWith('-'))
  for(const name of cases.length?cases:['A','C','G','F'])replay(name,args.includes('--seal'),args.includes('--quick'))
}

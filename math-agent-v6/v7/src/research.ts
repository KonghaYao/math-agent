// Solve on a fixed graph, hand off a precise gap, or authorize a new graph.
// No operator-supplied proof, tactic, success bit or mathematical route.
import assert from 'node:assert/strict'
import {ids, pre, header, part} from '../../v6/src/contracts.ts'
import {syntax} from '../../v6/src/protocol.ts'
import {sha} from '../../v6/src/store.ts'
import {assertApproval, closureHash, invalidated, plan, planHash, proposalHash, type Plan} from './graph.ts'
import {digest, Trial, Limit, usage, type Arm} from './runtime.ts'
import {reviewBatch, finalVotes} from './reviews.ts'
import {score, type Solo, type Check, type Credit, type Merge} from './verify.ts'

class Declined extends Error {}
type Request = 'SELF'|'TRANSFER'|'REPLAN'|'STOP'
type Draft = {id:string,source:string,author:string,check:Check,request:Request,gap:string,handoff:boolean}
type Candidate = {merged:Merge,credits:Record<string,Credit>,files:Record<string,string>}
type Control = Solo & {accepted:boolean}
const nonempty=(x:unknown):x is string=>typeof x==='string'&&!!x.trim()&&x.isWellFormed()
// A helper-only compiler error is not evidence of attempting Claim.
// Conservative: absent/ambiguous targets remain unobserved.
function targeted(s:string) {
  if(s.includes('/-')||s.includes('"'))return false
  const code=s.replace(/--[^\n]*/g,'')
  return /^import Problem[ \t]*\r?\n/.test(code)&&
    /^theorem[ \t]+solution\s*:\s*Claim\s*:=\s*\S/m.test(code)&&
    [...code.matchAll(/^theorem[ \t]+solution\b/gm)].length===1
}
const design='Propose three closed obligations in order v6a, v6b, v6c. Last goal exactly Claim. '+
  'List earlier dependencies by name; both earlier nodes must feed Claim. Supply no tactics or solution. '+
  'Return {shared:"",parts:[{goal:"Lean proposition",scope:"goal only",deps:[]},...]}.'
const submission=' Return {source:"complete Lean file",gap:"specific first gap or empty",'+
  'request:"SELF"|"TRANSFER"|"REPLAN"|"STOP"}. SELF requests another local check, TRANSFER authorizes '+
  'handing your unresolved obligation and attempt to a fresh researcher, REPLAN flags a contract conflict. '+
  'You may decline collaboration. A passing file is sealed. '+syntax

function safe(c:Check) {
  if(!['pass','compile','contract','target','policy','axiom'].includes(c.status))
    throw Error('Operational check failure; inspect original evidence: '+c.status)
  assert(c.pass===(c.status==='pass'),'contradictory gate')
  return c
}

async function parallel<T>(promises:Promise<T>[]) {
  const settled=await Promise.allSettled(promises)
  // An operational failure must not be hidden by a concurrent budget stop.
  for(const r of settled)if(r.status==='rejected'&&!(r.reason instanceof Limit)&&!(r.reason instanceof Declined))throw r.reason
  return settled.map(r=>{if(r.status==='rejected')throw r.reason;return r.value})
}

async function control(t:Trial,arm:'S'|'S2'):Promise<Control> {
  let previous:unknown=null, checks=0, gap='', source='', compiled=false, clean=true
  try {
    for(let i=1;i<=t.c.probes;i++){
      const key=arm+'.try.'+i
      const result=await t.ask(arm)(key,arm+'.author',
        'Prove the original theorem solution : Claim. Work alone. Return {source:"complete Lean file",'+
        'status:"COMPLETE"|"PARTIAL",gap:"precise remaining gap",retry:true|false}. '+syntax,
        {previous,remaining:t.c.probes-i+1})
      assert(nonempty(result.source)&&typeof result.retry==='boolean'&&
        ['PARTIAL','COMPLETE'].includes(result.status),'bad solo response')
      const view:Check=t.check(key+'.probe',arm,'probes',result.source,
        ()=>t.kernel.final(t.task.problem,result.source))
      checks++
      if(view.pass){compiled=true;source=result.source;break}
      clean=clean&&targeted(result.source)&&view.status==='compile'&&result.status==='PARTIAL'&&nonempty(result.gap)
      gap=nonempty(result.gap)?result.gap:''
      if(!result.retry||view.status!=='compile')break
      previous={source:result.source,gap,diagnostic:view.diagnostic}
    }
  }catch(e){if(!(e instanceof Limit))throw e;clean=false}
  const observation:Solo={status:compiled?'COMPLETE':clean&&gap&&checks?'PARTIAL':'MISSING',
    checks,gap,compiled,clean}
  t.note(arm+'.lock',{observation,digest:sha(source)})
  let accepted=false
  if(compiled)try{
    const final=t.check(arm+'.gate',arm,'finalGate',source,()=>t.kernel.final(t.task.problem,source))
    const votes=await finalVotes(t.ask(arm,true),arm+'.final',source)
    accepted=final.pass&&votes.length===3&&votes.every(v=>v.decision==='ACCEPT')
  }catch(e){if(!(e instanceof Limit))throw e}
  t.note(arm+'.outcome',{...observation,accepted})
  return {...observation,accepted}
}

async function attempt(t:Trial,round:string,p:Plan,id:string,actor:string,
    previous:Draft|undefined,brief:string,carry:boolean):Promise<Draft> {
  const key=round+'.'+id
  const bindings={plan:planHash(p),closure:closureHash(p,id),target:id,header:header(p,id),
    preamble:pre(p),helperPrefix:part(p,id).prefix,scope:part(p,id).scope}
  // Only a genuinely open kernel obligation can earn new handoff credit.
  const handoff=!!previous&&(previous.author!==actor?!previous.check.pass:previous.handoff)
  if(carry&&previous){
    assert.equal(previous.author,actor)
    const check=safe(t.check(key+'.reuse','T','systemChecks',[bindings,previous.source],
      ()=>t.kernel.part(t.task.problem,p,id,previous.source)))
    return {...previous,check}
  }
  if(previous&&previous.author!==actor){
    assert.equal(previous.request,'TRANSFER','transfer requires consent')
    const decision=await t.ask('T')(key+'.accept',actor,
      'Accept this exact unresolved assignment or decline. Return {accept:true|false}.',
      {bindings,gap:previous.gap})
    assert(typeof decision.accept==='boolean')
    if(!decision.accept){t.note(key+'.declined',{actor,id});throw new Declined(id)}
    t.note(key+'.assignment',{bindings,from:previous.author,to:actor,source:sha(previous.source)})
  }
  let history:unknown=previous?{source:previous.source,gap:previous.gap,diagnostic:previous.check.diagnostic}:null
  for(let n=0;;n++){
    const step=key+'.write.'+n
    const answer=await t.ask('T')(step,actor,
      'Prove only this obligation. Keep the exact preamble and header, use the given helper prefix. '+
      'Premises are parameters. Choose your own method. Do not output theorem solution.'+submission,
      {bindings,brief,history,remainingSelfRepairs:t.c.selfRepairs-n})
    assert(nonempty(answer.source)&&typeof answer.gap==='string'&&
      ['SELF','TRANSFER','REPLAN','STOP'].includes(answer.request),'malformed draft')
    if(previous&&previous.author!==actor){
      const tokens=(s:string)=>s.replace(/--[^\n]*/g,'').replace(/\s+/g,'')
      if(tokens(previous.source)===tokens(answer.source)){
        t.note(step+'.unchanged',{id,actor});throw new Declined(id)
      }
    }
    const check=safe(t.check(step+'.probe','T','probes',[bindings,answer.source],
      ()=>t.kernel.part(t.task.problem,p,id,answer.source)))
    if(!check.pass)assert(nonempty(answer.gap),'specific gap required')
    if(check.pass||answer.request!=='SELF'||n>=t.c.selfRepairs)
      return {id,author:actor,check,source:answer.source,gap:answer.gap,request:answer.request,handoff}
    history={source:answer.source,gap:answer.gap,diagnostic:check.diagnostic}
  }
}

async function revision(t:Trial,round:string,p:Plan,report:unknown,authors:string[],required:string[]=[]) {
  const key=round+'.revision',ask=t.ask('T')
  const proposal=await ask(key+'.proposal',key+'.researcher',design+
    ' For a revision wrap the plan as {plan,reason,bridge}. Explain the precise conflict and how to recover Claim.'+
    ' You may return {decline:true}.',{p,report})
  if(proposal.decline===true)return
  const next=plan(proposal.plan),stale=invalidated(p,next)
  if(!stale.length||required.some(id=>!stale.includes(id))){
    t.note(key+'.inapplicable',{stale,required});return
  }
  const details={proposer:key+'.researcher',evidence:digest(report),reason:proposal.reason,bridge:proposal.bridge}
  const hash=proposalHash(details,p,next)
  t.note(key+'.proposed',{next,details,hash})
  const actor=key+'.blind'
  const b=await ask(key+'.blind',actor,'Plan an independent attempt under the existing contracts. Return {plan:"..."}.',{p})
  assert(nonempty(b.plan))
  const blind={actor,plan:b.plan,seq:t.note(key+'.sealed',{actor,plan:b.plan}).seq}
  const c=await ask(key+'.challenge',actor,'Challenge the proposal against your sealed approach. '+
    'Return {digest,finding,alternative:null or a specific untried path}.',
    {digest:hash,blind,p,next,report,details})
  assert(c.digest===hash&&nonempty(c.finding)&&(c.alternative===null||nonempty(c.alternative)))
  const counter={actor,finding:c.finding,alternative:c.alternative,
    seq:t.note(key+'.challenged',{hash,c}).seq}
  const j=await ask(key+'.decision',key+'.judge','Independently decide this exact revision. Reject insufficient evidence or a viable alternative. '+
    'Return {digest,decision:"approve"|"reject",reason}.',{digest:hash,blind,counter,p,next,report,details})
  assert(j.digest===hash&&nonempty(j.reason)&&['approve','reject'].includes(j.decision))
  const judge={actor:key+'.judge',decision:j.decision,reason:j.reason,
    seq:t.note(key+'.decided',{hash,j}).seq}
  if(j.decision==='reject'||counter.alternative!==null)return
  const approval={...details,digest:hash,blind,counter,judge}
  assertApproval(approval,p,next,authors)
  const checked=safe(t.check(key+'.type','T','systemChecks',next,()=>t.kernel.plan(t.task.problem,next)))
  if(!checked.pass)return
  // One writer, one immutable commit. No descendant can survive a changed premise.
  t.note(key+'.commit',{before:planHash(p),after:planHash(next),approval,stale,next})
  return {next,stale}
}

async function team(t:Trial):Promise<Candidate|undefined> {
  const ask=t.ask('T')
  let p=plan(await ask('T.initial','T.designer',design,{}))
  const validity=safe(t.check('T.initial.type','T','systemChecks',p,()=>t.kernel.plan(t.task.problem,p)))
  if(!validity.pass){
    if(!t.c.selfRepairs)return
    p=plan(await ask('T.initial.correct','T.designer',design+' Correct this uncommitted interface only.',
      {p,diagnostic:validity.diagnostic}))
    if(!safe(t.check('T.initial.recheck','T','systemChecks',p,()=>t.kernel.plan(t.task.problem,p))).pass)return
  }
  t.note('T.plan',{p,hash:planHash(p)})
  let reassignments=0,revisions=0
  const owners=Object.fromEntries(ids.map(id=>[id,'T.author.'+id]))
  const work:Record<string,Draft>={}
  const ledger=new Set<string>()
  let instructions='standard'
  const processHistory:unknown[]=[]
  for(let n=1;n<=t.c.rounds;n++){
    const round='T.r'+n+'.p'+revisions
    const dispatch=ids.map(id=>({id,actor:owners[id],prior:work[id],carry:ledger.has(id)}))
    t.note(round+'.open',{hash:planHash(p),dispatch:dispatch.map(d=>[d.id,d.actor,d.carry]),instructions})
    // Each seat gets an independent reading of authorized, already sealed materials.
    const allocation=await parallel(dispatch.map(async d=>{
      if(d.carry)return ''
      const brief=await ask(round+'.summary.'+d.id,round+'.summarizer.'+d.id,
        'Summarize relevant evidence for this one author. Suggestions are optional. '+
        'Distinguish conditional lemmas from proved premises. Return {brief:"..."}.',
        {goal:part(p,d.id),instructions,priorConditionalCandidates:[...ledger].map(id=>part(p,id)),ownPrior:d.prior?.gap??null})
      assert(nonempty(brief.brief))
      return brief.brief as string
    }))
    const drafts=await parallel(dispatch.map((d,i)=>attempt(t,round,p,d.id,d.actor,d.prior,allocation[i],d.carry)))
    const files=Object.fromEntries(drafts.map(d=>[d.id,d.source]))
    t.note(round+'.sealed',{plan:planHash(p),drafts})
    const verdicts=await reviewBatch(ask,round+'.local',files)
    ledger.clear()
    for(const d of drafts){
      const v=verdicts[d.id]
      if(d.check.pass&&v.pass)ledger.add(d.id)
      work[d.id]={...d,gap:v.pass?d.gap:JSON.stringify([d.gap,v.feedback])}
    }
    const missing=ids.filter(id=>!ledger.has(id))
    const snapshot={plan:planHash(p),verified:[...ledger].map(id=>({id,closure:closureHash(p,id),sha:sha(files[id])})),
      gaps:missing.map(id=>({id,author:work[id].author,gap:work[id].gap,request:work[id].request,
        digest:sha(files[id]),status:work[id].check.status,diagnostic:work[id].check.diagnostic})),verdicts}
    t.note(round+'.commit',snapshot)
    if(!missing.length){
      const units=4+p.parts.reduce((n,node)=>n+node.deps.length,0)
      const merged=t.check(round+'.merge','T','systemChecks',[p,files],()=>t.kernel.merge(t.task.problem,p,files),units)
      if(!merged.pass){
        t.note(round+'.blocked',{stage:'merge',status:merged.status})
        // No missing assignment exists. Never silently turn a linker failure into a handoff.
        throw Error('Merge failed; reconcile the frozen inputs and implementation before continuing')
      }
      const review=await reviewBatch(ask,round+'.whole',{solution:merged.source})
      t.note(round+'.whole.verdict',review)
      if(review.solution.pass){
        const credits:Record<string,Credit>={}
        for(const d of drafts){
          const author={author:d.author,digest:sha(d.source)}
          credits[d.id]=d.handoff?{...author,handoff:author}:author
        }
        return {merged,credits,files}
      }
      // In the fixed three-module protocol a whole-draft objection cannot
      // silently reopen a local proof. A new reviewed plan is required.
      if(n>=t.c.rounds||revisions>=t.c.replans)return
      const change=await revision(t,round,p,{snapshot,whole:review.solution.feedback},Object.values(owners))
      if(!change)return
      revisions++
      p=change.next
      for(const id of change.stale){delete work[id];ledger.delete(id);owners[id]='T.author.p'+revisions+'.'+id}
      continue
    }
    if(n>=t.c.rounds)return
    processHistory.push({round:n,failed:missing.length,checks:drafts.map(d=>d.check.status),
      reviews:ids.map(id=>verdicts[id].pass)})
    const advisory=await ask(round+'.advisor',round+'.advisor',
      'Advise on process only. No mathematical direction or tactics. Return {mode:"standard"|"check-boundaries"|"justify-steps"}.',
      {processHistory,previous:instructions,remainingRounds:t.c.rounds-n})
    assert(['standard','check-boundaries','justify-steps'].includes(advisory.mode))
    instructions=advisory.mode
    if(missing.some(id=>work[id].request==='REPLAN')){
      if(revisions>=t.c.replans)return
      const change=await revision(t,round,p,snapshot,Object.values(owners),missing.filter(id=>work[id].request==='REPLAN'))
      if(!change)return
      revisions++
      p=change.next
      for(const id of change.stale){delete work[id];ledger.delete(id);owners[id]='T.author.p'+revisions+'.'+id}
    }
    for(const id of missing){
      const old=work[id]
      if(!old)continue
      if(old.request==='TRANSFER'){
        if(reassignments>=t.c.handoffs)return
        owners[id]='T.receiver.'+(++reassignments)+'.'+id
      }else if(old.request!=='SELF')return
    }
  }
}

async function terminal(t:Trial,candidate:Candidate|undefined,controls:Control[]){
  const arm='T'
  const source=candidate?.merged.source??''
  t.note(arm+'.lock',{digest:sha(source),selected:!!candidate})
  if(!candidate)return {team:false,cooperative:false,strict:false,reason:'unresolved'}
  const final=t.check(arm+'.gate',arm,'finalGate',source,()=>t.kernel.final(t.task.problem,source))
  const votes=await finalVotes(t.ask(arm,true),arm+'.final',source)
  return score(candidate.merged,final,votes,candidate.credits,controls,candidate.files)
}

// This is also the replay interpreter. No response or proof may be injected
// through the CLI. An archived response is checked against its full request.
export async function run(t:Trial) {
  const rows=t.rows()
  if(t.replay)assert(rows.at(-1)?.key==='result','cannot replay an unsealed run as a result')
  else assert(!t.get('result'),'sealed run')
  t.verifyInputs()
  t.note('freeze',{version:7,config:t.c,problem:sha(t.task.problem),task:t.task.taskSha,toolchain:t.task.toolchainSha})
  const controls=[await control(t,'S'),await control(t,'S2')]
  // No control answer, elapsed time or success flag enters a research packet.
  assert(t.get('S.lock')&&t.get('S2.lock'))
  let selected:Candidate|undefined
  try {selected=await team(t)}catch(e){if(!(e instanceof Limit)&&!(e instanceof Declined))throw e}
  let result
  try {result=await terminal(t,selected,controls)}catch(e){
    if(!(e instanceof Limit))throw e
    result={team:false,cooperative:false,strict:false,reason:'unjudged'}
  }
  t.verifyInputs()
  const charges=Object.fromEntries((['S','S2','T'] as Arm[]).map(a=>[a,usage(t.rows(),a)]))
  const log=t.rows()
  const counts={selfRepairs:0,acceptedHandoffs:0,revisions:0,rounds:0}
  for(const {key} of log){
    if(/\.write\.[1-9]\d*\.answer$/.test(key))counts.selfRepairs++
    if(key.endsWith('.assignment'))counts.acceptedHandoffs++
    if(key.endsWith('.revision.commit'))counts.revisions++
    if(key.endsWith('.open'))counts.rounds++
  }
  const report={...result,counts,controls:controls.map(({status,accepted,checks,clean})=>({status,accepted,checks,clean})),
    charges,digest:selected?sha(selected.merged.source):null}
  if(t.replay)assert(rows.every(r=>r.key==='result'||t.seen.has(r.key)),'unconsumed journal event')
  t.note('result',report)
  return report
}

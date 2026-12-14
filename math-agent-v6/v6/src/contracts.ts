import assert from 'node:assert/strict'
export const ids=['v6a','v6b','v6c']
export type Part={name:string,goal:string,deps:string[],scope:string,prefix:string}
export type Plan={shared:string,parts:Part[]}
export function validate(raw:any):Plan{
  assert(typeof raw.shared==='string'&&Array.isArray(raw.parts)&&raw.parts.length===3)
  const shared=raw.shared.trim()
  if(shared)assert(/^(?:noncomputable )?def /.test(shared)&&!/(^|\s)(theorem|axiom|example|lemma)\s/.test(shared))
  const parts:Part[]=raw.parts.map((r:any,i:number)=>{
    assert(typeof r.goal==='string'&&r.goal.trim().length&&Array.isArray(r.deps)&&r.scope?.trim())
    assert(r.deps.every((v:string)=>ids.slice(0,i).includes(v))&&new Set(r.deps).size===r.deps.length)
    const goal=r.goal.trim()
    assert(i===2?goal==='Claim':!/(^|\W)(Claim|v6a|v6b|v6c)(\W|$)/.test(goal))
    assert(!/--|\/-/.test(goal))
    return {name:ids[i],goal,deps:r.deps,scope:r.scope,prefix:['aa_','bb_','cc_'][i]}
  })
  const refs=parts.flatMap(p=>p.deps)
  assert(refs.includes('v6a')&&refs.includes('v6b'),'a disconnected component')
  return {shared,parts}
}
export const pre=(p:Plan)=>'import Problem\n\n'+(p.shared?p.shared+'\n\n':'')
export const part=(p:Plan,id:string)=>p.parts.find(x=>x.name===id)!
export function header(p:Plan,id:string){
  const a=part(p,id)
  return 'theorem '+a.name+a.deps.map(x=>' ('+x+' : ('+part(p,x).goal+'))').join('')+' : '+(a.goal==='Claim'?'Claim':'('+a.goal+')')+' :='
}
export function probe(p:Plan){
  return pre(p)+p.parts.map(r=>'def probe_'+r.name+' : Prop := ('+r.goal+')').join('\n')+'\n'
}
export function body(p:Plan,id:string,s:string){
  assert(s.startsWith(pre(p)),'expected the exact preamble')
  const text=s.slice(pre(p).length)
  const h=header(p,id)
  const i=text.indexOf(h)
  assert(i>=0&&i===text.lastIndexOf(h)&&(i===0||text[i-1]==='\n'),'expected exact header '+h)
  const locals=text.slice(0,i)
  for(const m of locals.matchAll(/(?:^|\n)(?:noncomputable )?(?:theorem|def|lemma)\s+(\S+)/g))assert(m[1].startsWith(part(p,id).prefix),'helper name '+m[1])
  assert(!/\n(?:noncomputable )?(?:def|theorem|lemma)\s/.test(text.slice(i+h.length)),'main result must be last')
  return text.trimEnd()
}
export function apply(p:Plan,id:string):string{
  const xs=part(p,id).deps
  return xs.length?'(@'+id+' '+xs.map(x=>apply(p,x)).join(' ')+')':'(@'+id+')'
}
export function joinProof(p:Plan,files:Record<string,string>,cut?:[string,string]){
  const q=structuredClone(p)
  if(cut)part(q,cut[1]).deps=part(q,cut[1]).deps.filter(x=>x!==cut[0])
  // Remove the premise from the isolated consumer. Use only its own file
  // for ablation: no global declaration may shadow a removed parameter.
  if(cut)return pre(q)+body(p,cut[1],files[cut[1]]).replace(header(p,cut[1]),()=>header(q,cut[1]))+'\n'
  return pre(p)+ids.map(i=>body(p,i,files[i])).join('\n\n')+'\n\ntheorem solution : Claim := '+apply(p,'v6c')+'\n'
}

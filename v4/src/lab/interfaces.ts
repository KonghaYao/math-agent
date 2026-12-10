// Re-elaborate each accepted source independently and expose its actual signature.
// Never present a named local theorem as a proof of the frozen target.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {dirs,hash,json,read,fmt,sha} from '../tools/record.ts'
const l=path.resolve(process.env.LEAN||'../../tmp/lean-4.24.0-linux/bin/lean'),catalog:any[]=[]
const tmp=fs.mkdtempSync(path.resolve('../../tmp/interfaces-'))
const run=(...a:string[])=>execFileSync(l,['-j1','-t0',...a],{cwd:tmp,encoding:'utf8',env:{PATH:process.env.PATH,LEAN_PATH:tmp},timeout:240000})
try{
 fs.copyFileSync('public/Problem.lean',tmp+'/Problem.lean');run('-o','Problem.olean','Problem.lean')
 for(const id of dirs('work')){
  const n=dirs('work/'+id+'/checks').sort((a,b)=>+a-+b).at(-1)
  if(!n)continue
  const d='work/'+id+'/checks/'+n,r=json(d+'/result.json')
  if(!r.pass)continue
  assert.equal(r.source,hash(d+'/Work.lean'));assert.equal(r.target,hash('public/Problem.lean'))
  const name=r.lemma||'solution';assert(/^[\p{L}_][\p{L}\p{N}_'.]*$/u.test(name))
  fs.copyFileSync(d+'/Work.lean',tmp+'/Submission.lean')
  run('-o','Submission.olean','Submission.lean')
  fs.writeFileSync(tmp+'/Print.lean','import Submission\nset_option pp.fullNames true\n#check '+name+'\n#print axioms '+name+'\n')
  const signature=run('Print.lean')
  const nodes=new Map<string,any>(r.graph.map((v:any)=>[v.name,v])),paths=new Map([[name,[name]]])
  for(const [k,chain] of paths)for(const dep of nodes.get(k).deps)if(!paths.has(dep))paths.set(dep,[...chain,dep])
  const body=read(d+'/Work.lean').split('\n'),matches=[]
  for(const f of Object.keys(json('packets/'+id+'.json').material)){
   if(!/^work\/[a-z0-9-]+\/Work.lean$/.test(f))continue
   const other=f.split('/')[1],j=dirs('work/'+other+'/checks').sort((a,b)=>+a-+b).at(-1),v=json('work/'+other+'/checks/'+j+'/result.json')
   const src=read(f).split('\n'),hits=[]
   for(const a of v.graph){
    const b=nodes.get(a.name)
    if(!a.first||!b?.first||a.name.includes('._'))continue
    const snippet=src.slice(a.first-1,a.last).join('\n')
    if(snippet.trim().length>40&&snippet===body.slice(b.first-1,b.last).join('\n'))hits.push({name:a.name,sha:sha(snippet),path:paths.get(a.name)})
   }
   matches.push({other,hits})
  }
  catalog.push({id,name,whole:!r.lemma,source:r.source,signature,reachable:nodes.size,matches})
 }
 fs.writeFileSync('interfaces.json',fmt(catalog))
}finally{fs.rmSync(tmp,{recursive:true,force:true})}

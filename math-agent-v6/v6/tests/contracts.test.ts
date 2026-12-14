import {test} from 'node:test'
import assert from 'node:assert/strict'
import {body,joinProof,pre,header,ids,validate} from '../src/contracts.ts'
import {voteOK} from '../src/replay.ts'
import {team} from '../src/engine.ts'
import {events,record,keep} from '../src/store.ts'
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs'
const p=validate({shared:'',parts:[{goal:'True',deps:[],scope:'a'},{goal:'True',deps:['v6a'],scope:'b'},{goal:'Claim',deps:['v6b'],scope:'c'}]})
const proof=(id:string,term:string)=>pre(p)+header(p,id)+' '+term+'\n'
const files=Object.fromEntries(ids.map((id,i)=>[id,proof(id,i?ids[i-1]:'True.intro')]))
test('typed join and isolated ablation',()=>{
  assert(joinProof(p,files).includes('(@v6c (@v6b (@v6a)))'))
  const cut=joinProof(p,files,['v6b','v6c'])
  assert.equal(cut,'import Problem\n\ntheorem v6c : Claim := v6b\n')
})
test('reject disconnected, cyclic or extra contracts',()=>{
  for(const [idx,deps] of [[1,[]],[0,['v6b']],[1,['v6a','v6a']]] as const){
    const q=structuredClone(p)
    q.parts[idx].deps=[...deps]
    assert.throws(()=>validate(q))
  }
  assert.throws(()=>body(p,'v6b',files.v6b.replace('v6b','wrong')))
  assert.throws(()=>body(p,'v6a',files.v6a+'theorem unbound : True := by trivial'))
})
test('three distinct reviewers with digest-bound complete ballots',()=>{
 const v:any={};const keys=['H','J']
 for(const i of [1,2,3])v['review'+i]=keys.map(digest=>({digest,decision:'ACCEPT',evidence:'reason'}))
 assert(voteOK(v,keys,'H'))
 v.review3[0].decision='REJECT';assert(!voteOK(v,keys,'H'));assert(voteOK(v,keys,'J'))
 v.review3[0].digest='J';assert(!voteOK(v,keys,'J'))
 delete v.review3;assert(!voteOK(v,keys,'J'))
})
test('immutable payload and history corruption',()=>{
 const dir=mkdtempSync('.test-')
 try{
  keep(dir+'/a','abc');assert.throws(()=>keep(dir+'/a','def'))
  record(dir,'seal',{key:'a'});record(dir,'seal',{key:'b'})
  assert.equal(events(dir).length,2)
  const f=dir+'/events.jsonl'
  writeFileSync(f,readFileSync(f,'utf8').replace('seal/a','seal/c'))
  assert.throws(()=>events(dir))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('only the wrapper applies a premise: no collaboration credit',{skip:!process.env.LEAN},()=>{
 const replies=Object.fromEntries(ids.map(id=>[id,{source:proof(id,'True.intro')}]))
 const x=team('import Std\ndef Claim : Prop := True\n',p,replies)
 assert(x.link.kernel?.pass)
 assert.equal(x.link.status,'unsubstantiated')
 assert(x.link.cuts?.every(e=>!e.broken&&!e.used))
})
test('needed conditional proofs: both deletions fail',{skip:!process.env.LEAN},()=>{
 const replies=Object.fromEntries(ids.map(id=>[id,{source:files[id]}]))
 const x=team('import Std\ndef Claim : Prop := True\n',p,replies)
 assert(x.link.pass);assert.equal(x.link.contributors?.length,3)
})

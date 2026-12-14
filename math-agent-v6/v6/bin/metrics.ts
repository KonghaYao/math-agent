// Tabular, machine-readable observations. Times are role-local unless noted.
import {existsSync,writeFileSync,readdirSync} from 'node:fs'
import {read,raw,hash,sha,events} from '../src/store.ts'
const rows:any[]=[['case','seat','trial','budget','input_ms','output_ms','duration_ms','status','source_bytes','source_sha256','equal_final_source']]
const roles:any[]=[['case','seat','request_sha256','response_sha256','elapsed_ms','response_bytes','checks','declared_limit','familiarity']]
const sols:any[]=[['case','group','solution_sha256','solution_bytes','theorem_declarations','votes','standard_axioms','used_and_broken_edges']]
for(const k of ['A','C','G','F','L']){
  const d='runs/'+k+'/'
  const log=events(d.slice(0,-1))
  for(const evt of log.filter(e=>e.type==='reply'&&e.payload.status==='delivered')){
    const id=evt.payload.key,b=d+'box/'+id+'/',q=read(b+'request.json'),r=read(b+'response.json')
    const ts=existsSync(b+'trials')?readdirSync(b+'trials').sort():[]
    roles.push([k,id,hash(b+'request.json'),hash(b+'response.json'),Math.round(evt.payload.at-q.sent),Buffer.byteLength(raw(b+'response.json')),ts.length,q.limit||0,r.familiarity||''])
    for(const j of ts){
      const f=b+'trials/'+j+'/',x=read(f+'input.json'),y=read(f+'output.json')
      rows.push([k,id,x.num,q.limit,x.at-q.sent,y.at-q.sent,y.elapsed,y.status,Buffer.byteLength(x.source),x.digest,Number(x.source===r.source)])
    }
  }
  if(!existsSync('results/'+k+'.json')) continue
  for(const id of readdirSync('proofs/'+k).sort()){
    const s=raw('proofs/'+k+'/'+id+'/Solution.lean')
    const g=(p:string)=>read(d+p+'.json')
    const team=k==='L'?g('evaluation').team:g('team')
    const v=id==='team'?team.link.kernel:k==='L'?g('evaluation').singles[id].v:g(id)
    const votes=Object.values(g('votes')).filter((l:any)=>l.some((r:any)=>r.digest===sha(s)&&r.decision==='ACCEPT')).length
    sols.push([k,id,sha(s),Buffer.byteLength(s),(s.match(/^theorem /gm)||[]).length,votes,v.axioms.join('|'),id==='team'?team.link.cuts.filter((c:any)=>c.used&&c.broken&&c.inGraph).length:0])
  }
}
for(const [p,a] of Object.entries({trials:rows,seats:roles,solutions:sols})){
  const body=a.map(r=>r.join(',')).join('\n')+'\n'
  const path='results/'+p+'.csv'
  if(process.argv.includes('--check')){
    if(raw(path)!==body)throw Error('CSV mismatch '+p)
  }else writeFileSync(path,body)
  console.log(p,a.length-1)
}

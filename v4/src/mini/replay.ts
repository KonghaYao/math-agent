// Offline final score reconciliation. Run only on trusted code in a credential-free sandbox.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {caseId,diagnostics,infrastructure,offline,roster,solver} from './cli.ts'
import {verify} from '../tools/check.ts'
assert(process.argv.length===3&&!process.env.PERI_SWARM_API_KEY,'node replay.ts ARCHIVE, without gateway credentials')
const dir=path.resolve(process.argv[2])
const {records}=offline(dir)
const solvers=records.filter(r=>solver(r.role))
assert.deepEqual(solvers.map(r=>r.role).sort(),[...roster].sort(),'expected 14 solver archives')
assert.deepEqual(fs.readdirSync(dir+'/scores').sort(),[...roster].sort())
for(const r of roster.filter(r=>/^[bg]/.test(r)))assert(records.some(x=>x.role==='brief-'+r),'missing independent briefer for '+r)
const read=(p:string)=>fs.readFileSync(p,'utf8')
assert.equal(read(dir+'/native/d1/in/000001/material.txt'),read(dir+'/native/d2/in/000001/material.txt'),'full packets differ')
process.chdir(path.resolve(import.meta.dirname,'../../fixtures/mini/'+caseId()))
const rows=solvers.map(({role,steps})=>{
 const root=dir+'/scores/'+role
 assert.deepEqual(fs.readdirSync(root).sort(),steps.map(s=>s.key))
 const flags=steps.map((step,i)=>{
  const p=root+'/'+step.key
  const {at,receipt,...saved}=JSON.parse(read(p+'/result.json'))
  assert.equal(typeof at,'string')
  assert.deepEqual(receipt,step)
  const {at:now,...fresh}=verify(read(dir+'/native/'+role+'/out/'+step.key+'/Work.lean'))
  assert(!infrastructure(fresh),'infrastructure failure')
  assert.deepEqual(saved,fresh)
  assert.equal(read(p+'/diagnostics.txt'),diagnostics(fresh))
  assert(!fresh.pass||i===steps.length-1)
  return fresh.pass
 })
 return {role,checks:flags.length,first:flags[0],pass:flags.at(-1)}
})
console.log(JSON.stringify({scope:'14 solver archives and Lean results only. Review early stops, permissions, packet provenance, adoption and deployment independently.',rows},null,2))

import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {resolve} from 'node:path'
import {json,dirs,read,write,hash} from '../tools/record.ts'
import assert from 'node:assert/strict'
const [stage,planner,...ids]=process.argv.slice(2)
const path='work/'+planner+'/notes.md',plan=json(path)
assert.equal(plan.roles.length,ids.length)
const run=resolve(import.meta.dirname,'run.ts')
assert(fs.existsSync(run),'relay-era lab/run.ts is archived; pack dispatch is not part of v4 core')
for(const [i,id] of ids.entries()){
 const packet=json('packets/'+planner+'.json')
 const sources=Object.keys(packet.material).filter(p=>!p.includes('solo'))
 execFileSync(process.execPath,[run,'pack',id,stage,'local','8','You are role '+(i+1)+' in the supplied researcher plan. '+plan.roles[i]+' Prove your assigned obligations and use a root covering all of them. Preserve common definitions. Report exact remaining hypotheses and any proposed interface revisions. No outside material.',path,...sources])
}

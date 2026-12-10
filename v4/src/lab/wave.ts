import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {resolve} from 'node:path'
import {json,read,hash} from '../tools/record.ts'
import assert from 'node:assert/strict'
const plan=json('work/architect/notes.md')
assert(plan.roles.length>=6&&plan.roles.length<=10)
const run=resolve(import.meta.dirname,'run.ts')
assert(fs.existsSync(run),'relay-era lab/run.ts is archived; pack dispatch is not part of v4 core')
for(const [j,r] of plan.roles.entries()){
 const src=['work/architect/notes.md','work/cross/notes.md','work/planner/notes.md',...['m1','m2','m3','m4','m5','combine'].flatMap(i=>['work/'+i+'/Work.lean','work/'+i+'/notes.md'])]
 execFileSync(process.execPath,[run,'pack','s'+(j+1),'recursive','local','10',
 'Implement role '+(j+1)+' of the research architect plan. '+(typeof r==='string'?r:JSON.stringify(r))+' Read independent cross-review and use its corrections if needed. Preserve common interfaces. If a statement is false or prefix fails, notify operator promptly with a concrete repair. Expose a named root and document open hypotheses. No outside material.',...src])
}

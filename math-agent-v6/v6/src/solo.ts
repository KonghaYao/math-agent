import {init,issue,pins,writeBound} from './store.ts'
import {solo} from './protocol.ts'
import assert from 'node:assert/strict'
const [name,role='solo']=process.argv.slice(2)
assert(['solo','retest'].includes(role))
const {dir,meta,task,problem}=init(name)
writeBound(dir,'local.json',pins(['src/check.ts','src/solo.ts']))
issue(dir,role,{contract:solo,problem,task,limit:meta.caps[role],command:'node src/check.ts '+name+' '+role+' scratch.lean'},15)

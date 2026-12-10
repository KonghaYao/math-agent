// Invoke only on reviewed, trusted submissions in a credential-free environment.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {caseId,seat,solver,diagnostics,infrastructure} from './cli.ts'
import {verify} from '../tools/check.ts'
import {offline} from './cli.ts'
const [dir,name,n]=process.argv.slice(2)
const role=seat(name||'')
assert(dir&&solver(role)&&/^[1-4]$/.test(n))
const item=offline(dir).records.find(x=>x.role===role)?.steps[Number(n)-1]
assert(item)
const key=n.padStart(6,'0')
const source=fs.readFileSync(path.join(dir,'native',role,'out',key,'Work.lean'),'utf8')
const out=path.resolve(dir,'scores',role,key)
assert(!fs.existsSync(out),'already scored; archive must remain immutable')
assert(!process.env.PERI_SWARM_API_KEY,'remove credentials before scoring')
process.chdir(path.resolve(import.meta.dirname,'../../fixtures/mini/'+caseId()))
const result=verify(source)
const feedback=diagnostics(result)
fs.mkdirSync(path.dirname(out),{recursive:true,mode:0o700})
fs.mkdirSync(out,{mode:0o700})
fs.writeFileSync(out+'/result.json',JSON.stringify({...result,receipt:item},null,2)+'\n',{flag:'wx',mode:0o600})
fs.writeFileSync(out+'/diagnostics.txt',feedback,{flag:'wx',mode:0o600})
console.log(JSON.stringify({infrastructure:infrastructure(result),checked:result.pass,source:result.source,out}))
process.exitCode=infrastructure(result)?2:result.pass?0:1

import assert from 'node:assert/strict'
import {issue,init,collect,writeBound,pins,checkpins,read} from './store.ts'
import {gate} from '../kernel/gate.ts'
import {plan as contract} from './protocol.ts'
import {validate,probe} from './contracts.ts'
const [name,role='planner']=process.argv.slice(2)
assert(['planner','planner2'].includes(role))
const {dir,task,problem}=init(name)
writeBound(dir,'kernel.json',pins(['kernel/Audit.lean','kernel/Main.lean','kernel/gate.ts','src/plan.ts']))
if(role==='planner2') assert(!read(dir+'/planner.json').pass)
const answer=collect(dir,role)
let verdict:any,p
try {p=validate(answer);verdict=gate(problem,probe(p),[],process.env.LEAN!)}
catch(e){verdict={pass:false,status:'schema',diagnostic:String(e)}}
if(['audit','toolchain','timeout','problem'].includes(verdict.status))throw Error(JSON.stringify(verdict))
writeBound(dir,role+'.json',verdict)
if(verdict.pass)writeBound(dir,'plan.json',p)
else if(role==='planner')issue(dir,'planner2',{contract,problem,task,prior:answer,diagnostic:verdict.diagnostic})
console.log(name,role,verdict.status,verdict.diagnostic)

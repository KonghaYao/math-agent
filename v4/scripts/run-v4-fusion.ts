import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { Journal } from '../src/lab/fusion/journal.ts'
import { mini, read, save, sha } from '../src/lab/fusion/mini.ts'
import { relay } from '../src/lab/fusion/relay.ts'
import { runResearch, seats } from '../src/lab/fusion/workflow.ts'

const {values:v}=parseArgs({options:{
  case:{type:'string'}, out:{type:'string'}, arm:{type:'string'}, model:{type:'string'},
  seats:{type:'string'},turns:{type:'string'},fork:{type:'string'},concurrency:{type:'string'},
  budget:{type:'string'},minutes:{type:'string'},relay:{type:'boolean'},resume:{type:'boolean'},
  pin:{type:'string'},'local-only':{type:'boolean'}
}})
assert(v.out && v.case && v['local-only'],'--case <public directory> --out <new run> --local-only required. Use only a Mini gateway with a local-only model provider.')
process.umask(0o077)
const out=path.resolve(v.out),problemDir=path.resolve(v.case)
assert(out!==problemDir && !out.startsWith(problemDir+path.sep),'output cannot be under public inputs')
const files=['TASK.md','Problem.lean','lean-toolchain']
const [task,problem,pin]=files.map(n=>{
  const f=path.join(problemDir,n)
  assert(lstatSync(f).isFile(),'expected a regular public file')
  return readFileSync(f,'utf8')
})
assert(pin.trim()==='leanprover/lean4:v4.24.0','unsupported toolchain')
const problemSha=sha(problem), taskSha=sha(task)
assert(!v.pin||v.pin===problemSha,'wrong public problem digest')
const configFile=path.join(out,'config.json')
const arm=v.arm??'B',roster=v.seats?.split(',')??seats,model=v.model??'sonnet'
const turns=Number(v.turns??4), forkTurns=Number(v.fork??4),concurrency=Number(v.concurrency??3)
const budget=Number(v.budget??(roster.length*turns+3*forkTurns+6))
const minutes=Number(v.minutes??90)
assert(arm==='A'||arm==='B')
assert(roster.length && new Set(roster).size===roster.length && roster.every(x=>seats.includes(x)))
assert([turns,forkTurns,concurrency,budget,minutes].every(Number.isSafeInteger) && turns>=2 &&
  (forkTurns===0||forkTurns>=3) && concurrency>=1 && concurrency<=6 && minutes>0 && budget>0)
const settings={arm,model,roster,turns,forkTurns,concurrency,budget,minutes,problemSha,taskSha,toolchainSha:sha(pin),relay:!!v.relay}
const previous=v.resume?read(configFile):null
if(previous){
  for(const [k,val] of Object.entries(settings))assert.deepEqual(previous[k],val,'resume changed '+k)
  assert(!existsSync(path.join(out,'result.json')),'completed run already exists')
}else{
  assert(!existsSync(out)||readdirSync(out).length===0,'use a fresh output or --resume')
  mkdirSync(out,{recursive:true,mode:0o700})
}
const config=previous??{...settings,run:randomUUID(),seed:randomUUID(),deadline:Date.now()+minutes*60000,turnMs:900000}
if(!previous)save(configFile,config)
assert(config.deadline>Date.now(),'case deadline expired')
const journal=new Journal(path.join(out,'journal.sqlite'),config.run,budget,{ttlMs:180000})
const emit=(kind:string,data:unknown)=>{journal.event(kind,data)}
const server=v.relay?relay(out,path.join(out,'mailbox'),model):null
try {
  const old=journal.load<{fingerprint:string}>()
  const fingerprint=sha(JSON.stringify(config))
  if(previous)assert.equal(old?.fingerprint,fingerprint,'invalid run binding')
  else journal.save({fingerprint})
  if(server)await new Promise<void>((resolve,reject)=>{
    server.once('error',reject)
    server.listen(25740,'127.0.0.1',resolve)
  })
  const ask=mini(out,journal,model,config.deadline,config.turnMs)
  const result=await runResearch({...settings,arm,problemDir,out,lean:process.env.LEAN??'lean',task,problem,seed:config.seed,ask,emit})
  const report={...result,remaining:journal.remaining(),completedAt:new Date().toISOString()}
  emit('completed',{outcome:result.outcome,remaining:report.remaining})
  save(path.join(out,'result.json'),report)
  console.log(JSON.stringify({run:config.run,pass:result.outcome.pass,reason:result.outcome.reason,checks:result.checks,compiled:result.compiled,submissions:result.submissions}))
} catch(e) {
  emit('interrupted',{name:e instanceof Error?e.name:'Error',at:new Date().toISOString()})
  throw e
} finally {
  server?.closeAllConnections();server?.close()
  journal.close()
}

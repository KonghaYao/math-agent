// V7 is an additive research protocol. The legacy entry points remain intact.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,readFileSync,realpathSync} from 'node:fs'
import {join,resolve,relative,isAbsolute} from 'node:path'
import {hash,put,read,sha} from '../../v6/src/store.ts'
import {verifyBase} from '../../v7/src/base.ts'
import {leanVerifier} from '../../v7/src/verify.ts'
import {config,readTask,Trial,usage,mini,withLease} from '../../v7/src/runtime.ts'
import {history} from '../../v7/src/journal.ts'
import {run} from '../../v7/src/research.ts'

const root=resolve(import.meta.dirname,'../..')
const [command='base',...args]=process.argv.slice(2)

function disjoint(dir:string,other:string) {
  const rel=relative(other,dir)
  assert(isAbsolute(rel)||rel==='..'||rel.startsWith('../'),'work and input trees must be disjoint')
}

function reviewRecovery(file:string,head:string) {
  const evidence=read(file)
  const {investigation,challenge}=evidence
  for(const record of [investigation,challenge]){
    assert.equal(record.head,head,'recovery must be bound to this journal head')
    assert(typeof record.actor==='string'&&record.actor.trim()&&record.actor.trim()===record.actor)
    assert(typeof record.reason==='string'&&record.reason.trim()&&record.sameKey===true)
  }
  assert.notEqual(investigation.actor,challenge.actor,'independent counter-review required')
  return evidence
}

async function main(){
  if(command==='base'){
    assert(!args.length||(args.length===1&&args[0]==='--strict'))
    console.log(JSON.stringify(verifyBase(root,args.length===1),null,2))
    return
  }
  if(command==='status'){
    assert(args.length===1)
    const rows=history<ReturnType<Trial['rows']>[number]['event']>(args[0])
    assert(rows.length,'no such trial')
    console.log(JSON.stringify({head:rows.at(-1)!.digest,events:rows.length,
      sealed:rows.at(-1)!.key==='result',
      debits:{S:usage(rows,'S'),S2:usage(rows,'S2'),T:usage(rows,'T')},
      pending:rows.filter(row=>row.event.kind==='reserve'&&!rows.some(other=>
        [row.key.replace(/\.reserve$/,'.answer'),row.key.replace(/\.reserve$/,'.check')].includes(other.key))).map(x=>x.key)
    },null,2))
    return
  }
  assert(['start','resume','replay'].includes(command)&&args.length===(command==='resume'?3:2),
    'Expected base [--strict], status RUN, start CASE RUN, resume CASE RUN INVESTIGATION.json, or replay CASE RUN')
  const source=verifyBase(root)
  if(source.absent.length)console.error('GitHub source mode. Unavailable parent archives:',source.absent)
  const caseDir=realpathSync(args[0]),publicDir=join(caseDir,'public')
  assert.equal(realpathSync(publicDir),publicDir,'public directory may not be a link')
  const planFile=join(caseDir,'PLAN.json')
  const raw=readFileSync(planFile),settings=config(JSON.parse(raw.toString()))
  const task=readTask(publicDir)
  const lean=process.env.LEAN
  assert(lean&&isAbsolute(lean),'set LEAN to the absolute path to Lean 4.24.0')
  const replay=command==='replay'
  const fresh=command==='start'
  if(fresh){
    assert(settings.stopAt>Date.now(),'expired run plan')
    assert(!existsSync(args[1]),'start requires a fresh output directory')
    const proposed=resolve(args[1])
    disjoint(proposed,caseDir);disjoint(caseDir,proposed)
    mkdirSync(proposed,{mode:0o700})
  }
  const dir=realpathSync(args[1])
  disjoint(dir,caseDir);disjoint(caseDir,dir)
  const bindings={plan:sha(raw),release:hash(join(root,'SHA256SUMS')),
    kernel:hash(lean),problem:sha(task.problem),toolchain:task.toolchainSha,task:task.taskSha}
  const verifyInputs=()=>{
    assert.deepEqual(readTask(publicDir),task,'mutated public files')
    assert.equal(hash(planFile),bindings.plan,'changed plan bytes')
  }
  const go=async()=>{
    const trial=new Trial(dir,settings,task,leanVerifier(lean),mini,replay,verifyInputs)
    const old=trial.rows()
    if(!fresh){
      assert.deepEqual(read(join(dir,'binding.json')),bindings,'runtime or release drift')
      if(!replay){
        assert(old.length&&!trial.get('result'),'not an open run')
        const head=old.at(-1)!.digest
        put(join(dir,'recovery',head+'.json'),reviewRecovery(args[2],head))
      }
    }else put(join(dir,'binding.json'),bindings)
    try{
      const report=await run(trial)
      const audit={report,head:trial.rows().at(-1)!.digest,bindings}
      if(replay){
        const projection=join(dir,'result.json')
        if(existsSync(projection))assert.deepEqual(read(projection),audit,'result drift')
        else console.error('Missing projection. Recomputed from the sealed journal without dispatch.')
      }else put(join(dir,'result.json'),audit)
      console.log(JSON.stringify(audit,null,2))
    }finally{await trial.idle()}
  }
  if(replay)await go()
  else await withLease(dir,go)
}
await main()

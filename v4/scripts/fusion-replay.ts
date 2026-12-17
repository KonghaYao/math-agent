// Deterministic offline replay. Never starts Mini, creates model calls or writes into the evidence directory.
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync,realpathSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {read,sha,verify,parseDecision} from '../src/lab/fusion/mini.ts'
import {runResearch} from '../src/lab/fusion/workflow.ts'
import {ledger,callsFor} from './fusion-report.ts'

const [directory,fixture,...extra]=process.argv.slice(2)
assert(directory && fixture && !extra.length,'usage: node scripts/fusion-replay.ts OUT PUBLIC')
const root=realpathSync(directory),problemDir=resolve(fixture)
const raw=(name:string)=>readFileSync(join(problemDir,name),'utf8')
const config=read(join(root,'config.json'))
const task=raw('TASK.md'),problem=raw('Problem.lean')
assert.equal(sha(task),config.taskSha)
assert.equal(sha(problem),config.problemSha)
assert.equal(sha(raw('lean-toolchain')),config.toolchainSha)
const events=ledger(root,config)
const calls=callsFor(root,config,events)
assert(calls.length && calls.every(x=>x.settled && !x.issue && x.turn),'missing or unsettled receipt')
const expected=read(join(root,'result.json'))
const saved=events.find(e=>e.action==='save')?.data as {fingerprint:string}
assert.equal(saved.fingerprint,sha(JSON.stringify(config)),'config differs from journal')
const last=events.at(-1)!
assert.equal(last.kind,'completed')
assert.equal(last.remaining,expected.remaining)
assert.deepEqual((last.data as {outcome:unknown}).outcome,expected.outcome)
const used=new Set<string>(), checked=new Map<string,string>()
for (const e of events) {
  if(e.kind!=='check')continue
  const data=e.data as {check:string,evidence:unknown}
  checked.set(data.check,JSON.stringify(data.evidence))
}
const out=mkdtempSync(join(tmpdir(),'fusion-replay-'))
try {
  const replay=await runResearch({...config,problemDir,out,task,problem,lean:process.env.LEAN||'lean',
    async ask(seat:string,round:number,p:Record<string,unknown>){
      const key=seat+'/'+round
      assert(!used.has(key)&&calls.some(c=>c.seat===seat&&c.round===round),'unexpected request '+key)
      const file=join(root,'native',key)
      const b=read(join(file,'request.json'))
      assert.equal(sha(JSON.stringify({...p,packet_id:b.inputId})),sha(b.input),'input mismatch '+key)
      used.add(key)
      return parseDecision(verify(read(join(file,'proof.json')),b).answer)
    },
    emit(kind:string,value:unknown){
      if(kind!=='check')return
      const data=value as {check:string,evidence:unknown}
      assert.equal(JSON.stringify(data.evidence),checked.get(data.check),'different Lean diagnostic '+data.check)
      checked.delete(data.check)
    }
  })
  assert.equal(used.size,calls.length)
  assert.equal(checked.size,0)
  const {remaining,completedAt,...reference}=expected
  assert.deepEqual(JSON.parse(JSON.stringify(replay)),reference,'result did not reproduce')
  if(replay.outcome.hash)assert.equal(sha(readFileSync(join(root,'Solution.lean'))),replay.outcome.hash)
  console.log(JSON.stringify({run:config.run,mode:'offline',verified:calls.length,checks:replay.checks,
    reproduced:true,outcome:replay.outcome}))
} finally {rmSync(out,{recursive:true,force:true})}

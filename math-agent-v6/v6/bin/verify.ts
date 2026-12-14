import {spawnSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {raw,sha,hash} from '../src/store.ts'
import assert from 'node:assert/strict'
const quick=process.argv.includes('--quick')
assert(quick||process.env.LEAN?.startsWith('/'),'Set LEAN to the full binary path, or use --quick.')
if(existsSync('SHA256SUMS')){
  const paths=raw('SHA256SUMS').trimEnd().split('\n')
  for(const row of paths){
    const a=row.slice(0,64),p=row.slice(66)
    assert.match(a,/^[0-9a-f]{64}$/)
    assert(!p.split('/').includes('..')&&!p.startsWith('/'))
    assert.equal(hash(p),a,p)
  }
  console.log(paths.length+' archived files checked')
}
const base=raw('records/v5-Base.lean')
assert.equal(sha(base+raw('records/v5-target.lean')),'fb4e73952eee67b34c4b8bc1a939339f25f1be4907cfc18abac0a2aacf70b4e2')
assert(raw('cases/G/public/Problem.lean').startsWith(base))
for(const f of ['protocol','extension','frontier','scale','latency']){
  const [digest,p]=raw('records/'+f+'.sha256').trim().split(/ +/)
  assert.equal(hash(p),digest,p)
}
const run=(...args:string[])=>{
  const r=spawnSync(process.execPath,args,{stdio:'inherit'})
  assert.equal(r.status,0,args.join(' '))
}
run('src/replay.ts',...quick?['--quick']:[])
if(!quick)run('src/clock.ts')
if(existsSync('results/FX.json'))run('src/scale.ts',quick?'quick':'replay')
const frozenWindow=raw('src/window.ts')
const repaired=frozenWindow.replace('function candidates(i:string)','function sourceOptions(i:string)').replaceAll('candidates(i)','sourceOptions(i)')
assert.equal(raw('src/window-replay.ts'),repaired,'The replay patch must only rename the shadowed helper.')
run('src/window-replay.ts',quick?'quick':'replay')
run('bin/metrics.ts','--check')
console.log(quick?'Integrity checked. Lean was not run.':'All archived verdicts reproduced.')

import test from 'node:test'
import assert from 'node:assert/strict'
import { runFork, type ForkOptions } from '../../src/lab/fusion/fork.ts'
import { materialDigest } from '../../src/lab/fusion/materials.ts'

function fixture() {
  const calls: {seat:string,round:number,packet:Record<string,unknown>}[] = []
  const events: {name:string,data:unknown}[] = []
  const opts: ForkOptions = {
    receiver:'h2', task:'Find a proof', problem:'example : True := by sorry', turns:4,
    controlled:{id:'handoff.lean',scope:'public',author:'f1',body:'theorem useful : True := by\n  trivial'},
    history:[{id:'baseline',scope:'private',author:'h2',body:'my initial notes'}],
    prior:[], seed:'repeatable',
    emit(name,data){events.push({name,data})},
    ask:async(seat,round,packet)=>{
      assert.equal(events[0]?.name,'fork.freeze')
      calls.push({seat,round,packet})
      if (round === 1) return {PLAN:'my notes for '+seat}
      if (round === 2) return {checks:['bad',{lean:'good'},'good']}
      if (round === 3) return {lean:'local'}
      return {submit:{solution:'full proof'}}
    },
    check(source,kind){return {pass:source !== 'bad', evidence:kind+'-'+source}}
  }
  return {opts,calls,events}
}

test('fork isolates seats, starts each cohort together, and presents only authorized bytes', async () => {
  const {opts,calls,events} = fixture()
  const ask = opts.ask
  let active = 0, peak = 0
  opts.ask = async (...args) => {
    active++
    peak = Math.max(peak,active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    return ask(...args)
  }
  const result = await runFork(opts)
  assert.equal(peak,3)
  assert.equal(calls.length,12)
  assert.equal(result.invalidated,false)
  assert.equal(result.blocked,false)
  assert.equal(result.candidates.length,3)
  assert.equal(events.filter(e=>e.name==='fork.after').length,12)
  assert.deepEqual(Object.values(result.branches).map(b=>b.seat).sort(),['x1','x2','x3'])
  for (const [branch,stats] of Object.entries(result.branches)) {
    assert.deepEqual([stats.checks,stats.passed,stats.rounds],[4,3,4])
    assert.deepEqual(stats.candidates,[materialDigest('full proof')])
    for (const {packet,round} of calls.filter(c=>c.seat===stats.seat)) {
      const release = branch === 'A' || (branch === 'B' && round >= 3)
      assert.deepEqual(packet.files,release ? {'input.lean':opts.controlled.body} : {})
      assert.deepEqual(packet.history,['my initial notes'])
      assert.equal('branch' in packet,false)
      assert.equal('seed' in packet,false)
      assert.equal((packet.feedback as string[]).length,round-1)
      if (round>1) {
        const text = JSON.stringify(packet.feedback)
        assert.ok(text.includes('my notes for '+stats.seat))
        for (const other of Object.values(result.branches)) {
          if (other.seat !== stats.seat) assert.ok(!text.includes('my notes for '+other.seat))
        }
      }
    }
  }
  const retry = fixture()
  const replay = await runFork(retry.opts)
  assert.deepEqual(result,replay)
  assert.deepEqual(calls,retry.calls)
})

test('fork blocks bad baselines before dispatch and quarantines a changed request after dispatch', async () => {
  for (const kind of ['public','history','scope','other']) {
    const {opts,calls} = fixture()
    if (kind==='public') opts.problem += opts.controlled.body
    if (kind==='history') opts.history[0]!.body += opts.controlled.body
    if (kind==='scope') opts.controlled.scope='private'
    if (kind==='other') opts.prior.push({...opts.controlled,id:'other',body:'initial notes'})
    const result = await runFork(opts)
    assert.equal(result.blocked,true)
    assert.equal(calls.length,0)
  }
  const {opts,calls,events} = fixture()
  const ask = opts.ask
  opts.ask = async (seat,round,packet) => {
    if (seat==='x1' && round===3) packet.dashboard=opts.controlled.body
    return ask(seat,round,packet)
  }
  const result = await runFork(opts)
  assert.equal(result.invalidated,true)
  assert.deepEqual(result.candidates,[])
  assert.equal(calls.length,9)
  assert.equal(events.at(-1)?.name,'fork.quarantine')
  assert.ok(result.reasons.includes('packet-changed'))
})

test('fork interruptions remain infrastructure failures and a failed final check produces no candidate', async () => {
  const {opts,events} = fixture()
  const ask = opts.ask
  opts.ask = async (seat,round,packet) => {
    if (seat==='x2' && round===2) throw Error('transport failed')
    return ask(seat,round,packet)
  }
  await assert.rejects(runFork(opts),/transport failed/)
  assert.equal(events.at(-1)?.name,'fork.interrupted')
  const clean = fixture()
  clean.opts.check=(_,kind)=>({pass:kind!=='final',evidence:'checked'})
  assert.deepEqual((await runFork(clean.opts)).candidates,[])
})

test('fork rejects escaped material in hidden-arm feedback but permits the released recipient to reuse it', async () => {
  for (const leak of [false,true]) {
    const {opts,calls} = fixture()
    const ask = opts.ask
    opts.ask = async (seat,round,packet) => {
      if (round===1 && (leak || 'input.lean' in (packet.files as object))) {
        calls.push({seat,round,packet})
        return {PLAN:opts.controlled.body}
      }
      return ask(seat,round,packet)
    }
    const result = await runFork(opts)
    assert.equal(result.blocked,leak)
    assert.equal(calls.length,leak ? 3 : 12)
  }
})

test('fork rejects a checker diagnostic containing an unrelated private source', async () => {
  const {opts,calls} = fixture()
  const secret = 'theorem third_party_secret : True := by\n  trivial'
  opts.prior.push({id:'third-party',author:'h1',scope:'private',body:secret})
  opts.check = () => ({pass:false,evidence:secret})
  const result = await runFork(opts)
  assert.equal(result.blocked,true)
  assert.equal(calls.length,6)
  assert.ok(result.reasons.includes('other-shared-source'))
})

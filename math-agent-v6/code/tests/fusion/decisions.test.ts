import assert from 'node:assert/strict'
import test from 'node:test'
import { challenge, redispatch } from '../../src/lab/fusion/decisions.ts'
import { DependencyGraph, ReviewDesk } from '../../src/lab/fusion/review.ts'
import type { Ask, Packet } from '../../src/lab/fusion/mini.ts'

const author = {participant:'F', context:'author-instance'}
const plan = {feasibility:'uncertain', plan:'independent plan'}
const finding = {finding:'blocked', alternative:null}
const approval = {decision:'approve', reason:'exhausted'}
function fixture(replies: (Packet | Error)[] = [plan, finding, approval]) {
  const events: string[] = []
  const calls: {seat:string, round:number, packet:Packet}[] = []
  const desk = new ReviewDesk({problem:'public', target:'T', constraints:'fixed'}, e => events.push(e.type))
  const failureId = desk.record(author, 'blocked', {diagnostic:'secret diagnostic'}, 3)
  const ask: Ask = async (seat, round, packet) => {
    calls.push({seat, round, packet})
    const reply = replies.shift()
    if (!reply || reply instanceof Error) throw reply
    return reply
  }
  const options = {desk, ask, actor:author, failureId, serial:7, emit:(name:string) => events.push(name),
    request:{action:'terminate' as const, scope:'main'}}
  return {events, calls, options}
}

test('D02 challenge seals before disclosure, isolates judgment and deduplicates', async () => {
  const {calls, events, options} = fixture()
  const result = await challenge(options)
  assert.equal(result.state, 'terminated')
  assert.deepEqual(await challenge({...options, serial:8}), result)
  assert.deepEqual(calls.map(x => [x.seat,x.round]), [['blind-7',1],['blind-7',2],['judge-7',1]])
  const first = calls[0]!.packet
  assert.deepEqual(Object.keys(first).sort(), ['constraints','instruction','problem','target'])
  assert.doesNotMatch(JSON.stringify(first), /secret|terminate/)
  assert.deepEqual(calls[1]!.packet.plan, plan)
  assert.match(JSON.stringify(calls[1]!.packet.report), /secret diagnostic/)
  assert.deepEqual(events, ['blocked','proposal','blind_start','blind_seal','evidence_read','counter','decision'])
  assert.throws(() => options.desk.assertFinal({participant:'blind-7',context:'new'}))
})

test('D02 malformed responses, missing approvals, outages and self-approval leave the main line pending', async () => {
  for (const replies of [
    [{...plan, pass:true}], [plan, {finding:'no field'}], [plan, finding, {...approval, approved:true}],
    [plan, finding, {decision:'unsure',reason:'unclear'}], [plan, finding, new Error('offline')]
  ]) {
    const {options, events} = fixture(replies)
    assert.equal((await challenge(options)).state, 'pending')
    assert.equal(events.at(-1), 'challenge_incomplete')
    assert(!events.includes('decision'))
    if (!events.includes('blind_seal')) assert(!events.includes('evidence_read'))
  }
  const {options, calls} = fixture()
  assert.equal((await challenge({...options,actor:{participant:'judge-7',context:'other'}})).state, 'pending')
  assert.equal(calls.length, 2)
})

test('D03 reviewer votes cannot replace missing implication or external status', async () => {
  const {options, calls} = fixture()
  const out = await challenge({...options, request:{...options.request,hardness:'P'}})
  assert.equal(out.state, 'pending')
  assert.deepEqual(calls.at(-1)?.packet.checks, {
    conditional:false, lowerBound:false, status:'unknown', missing:['T => P','research status']
  })
})

test('D04 controller example dispatches once for each eligible wake under the original cap', () => {
  const graph = new DependencyGraph(1, undefined, {
    verify: (_, __, content) => content === 'checked',
    allowed: (_, a) => a.participant === 'F', lease: () => true
  })
  graph.add('T','via P',['P'])
  const scheduled: string[] = []
  const handle = () => {
    for (const {target} of graph.notify('P','proved','checked')) {
      if (redispatch(graph, target, author, 1, () => {})) scheduled.push(target)
    }
  }
  handle()
  handle()
  assert.deepEqual(scheduled, ['T'])
  assert.equal(redispatch(graph,'T',author,1,() => {}), false)
  assert.equal(graph.snapshot().remaining, 0)
})

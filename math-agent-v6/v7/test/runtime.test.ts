import assert from 'node:assert/strict'
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {test, type TestContext} from 'node:test'
import type {Packet, Receipt} from '../src/mini.ts'
import {config, digest, Limit, readTask, reserve, Trial, usage, withLease,
        type Config, type Transport} from '../src/runtime.ts'
import type {Verifier} from '../src/verify.ts'

// These protocol tests do not launch Mini, read credentials or run Lean.
const unavailable = (): never => assert.fail('unexpected kernel execution')
const kernel: Verifier = {plan:unavailable, part:unavailable, merge:unavailable, final:unavailable}

function fixture(t: TestContext, overrides: Partial<Config> = {}) {
  const root = mkdtempSync(join(process.cwd(), '.v7-runtime-'))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  const dir = join(root, 'trial'), pub = join(root, 'public')
  mkdirSync(pub)
  writeFileSync(join(pub, 'TASK.md'), 'Show the target.\n')
  writeFileSync(join(pub, 'Problem.lean'), 'def Claim : Prop := True\n')
  writeFileSync(join(pub, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  const task = readTask(pub)
  const c = config({
    caseId:'runtime', model:'offline', filesUrl:'http://127.0.0.1:7099/mcp',
    requests:4, probes:1, systemChecks:2, concurrency:2,
    rounds:3, selfRepairs:1, handoffs:1, replans:1,
    requestMs:10000, reviewMs:20000, armMs:60000, stopAt:Date.now() + 120000,
    ...overrides
  })
  const sent: Packet[] = [], proof = new Map<string, Receipt>()
  const transport: Transport = {
    async send(_dir, packet) {
      sent.push({...packet})
      const {key, actor} = packet
      const record = {
        key, actor, session:'session-' + key, turn:'turn-' + key,
        inputId:'input-' + key, digest:digest(packet),
        receivedAt:Date.now(), text:JSON.stringify({answer:key})
      }
      proof.set(key, record)
      return {...record}
    },
    verify(_dir, {key}) {
      const receipt = proof.get(key)
      assert(receipt, 'missing proof')
      return {...receipt}
    }
  }
  function open(replay = false) {
    return new Trial(dir, c, task, kernel, transport, replay,
      () => assert.deepEqual(readTask(pub), task, 'task drift'))
  }
  return {dir, pub, c, transport, sent, proof, open}
}

test('runtime: one reservation wins under concurrent pressure; ledgers stay arm-local', async t => {
  const {dir, c, open, sent} = fixture(t, {requests:1})
  const trial = open(), ask = trial.ask('T')
  const outcomes = await Promise.allSettled(['T.a','T.b'].map(k => ask(k, k, 'work', {})))
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  assert(outcomes.some(r => r.status === 'rejected' && r.reason instanceof Limit))
  assert.equal(sent.length, 1)
  assert.equal(usage(trial.rows(), 'T').requests, 1)
  reserve(dir, c, 'S.a', 'S', 'requests', 'independent')
  assert.equal(usage(trial.rows(), 'S').requests, 1)
  assert.throws(() => reserve(dir, c, 'T.pair', 'T', 'probes', 'x', 2), Limit)
  assert.equal(usage(trial.rows(), 'T').probes, 0)
  await withLease(dir, async () => {
    await assert.rejects(withLease(dir, async () => assert.fail()), /locked/)
  })
  assert.equal(await withLease(dir, async () => 7), 7)
})

test('runtime: unresolved delivery keeps its debit and the original deadline across restart', async t => {
  const {open, transport, sent} = fixture(t, {requests:1})
  const send = transport.send
  transport.send = async (_root, packet) => {
    sent.push({...packet})
    throw Error('unresolved delivery')
  }
  await assert.rejects(open().ask('T')('T.a', 'T.a', 'work', {}), /unresolved delivery/)
  const resumed = open()
  assert.equal(usage(resumed.rows(), 'T').requests, 1)
  assert(!resumed.get('T.a.answer'))
  transport.send = send
  await assert.rejects(resumed.ask('T')('T.a', 'T.a', 'changed', {}))
  assert.equal(sent.length, 1)
  assert.deepEqual(await resumed.ask('T')('T.a', 'T.a', 'work', {}), {answer:'T.a'})
  assert.deepEqual(sent[1], sent[0])
  await assert.rejects(resumed.ask('T')('T.b', 'T.b', 'work', {}), Limit)
  assert.equal(usage(resumed.rows(), 'T').requests, 1)
})

test('runtime: restart and replay require matching receipts and never send a completed request', async t => {
  const {open, proof, sent} = fixture(t)
  const ask = (r: Trial) => r.ask('T')('T.a', 'T.a', 'work', {id:1})
  const original = await ask(open())
  assert.deepEqual(await ask(open()), original)
  assert.deepEqual(await ask(open(true)), original)
  proof.get('T.a')!.text = '{}'
  await assert.rejects(ask(open(true)), /receipt drift/)
  assert.equal(sent.length, 1)
  assert.equal(usage(open().rows(), 'T').requests, 1)
})

test('runtime: a lock rejects new research and confines the final reserves to their stage', t => {
  const {dir, c, open} = fixture(t)
  assert.throws(() => reserve(dir, c, 'T.pre', 'T', 'finalGate', 'x'))
  open().note('T.lock', {digest:'locked'})
  for (const cost of ['requests','probes','systemChecks'] as const)
    assert.throws(() => reserve(dir, c, 'T.'+cost, 'T', cost, 'x'))
  reserve(dir, c, 'T.final', 'T', 'finalGate', 'x')
  assert.throws(() => reserve(dir, c, 'T.more', 'T', 'finalGate', 'x'), Limit)
  open().note('result', {closed:true})
  assert.throws(() => reserve(dir, c, 'T.vote', 'T', 'finalReview', 'x'), /sealed/)
  assert.throws(() => open().note('extra', {}), /sealed/)
})

test('runtime: an unconfirmed research reservation cannot redispatch after selection', async t => {
  const {open, transport, sent} = fixture(t)
  const ask = () => open().ask('T')('T.a', 'T.a', 'work', {})
  const send = transport.send
  transport.send = async () => { throw Error('connection lost') }
  await assert.rejects(ask(), /connection lost/)
  open().note('T.lock', {digest:'locked'})
  transport.send = send
  await assert.rejects(ask())
  assert.equal(sent.length, 0)
  assert(!open().get('T.a.answer'))
})

test('runtime: detect frozen input drift both before reservation and while awaiting delivery', async t => {
  const {open, pub, sent, transport} = fixture(t)
  const filename = join(pub, 'Problem.lean')
  writeFileSync(filename, 'def Claim : Prop := False\n')
  await assert.rejects(open().ask('T')('T.a', 'T.a', 'work', {}), /task drift/)
  assert.equal(open().rows().length, 0)
  writeFileSync(filename, 'def Claim : Prop := True\n')
  const send = transport.send
  transport.send = async (...args) => {
    const receipt = await send(...args)
    writeFileSync(join(pub, 'TASK.md'), 'edited')
    return receipt
  }
  await assert.rejects(open().ask('T')('T.b', 'T.b', 'work', {}), /task drift/)
  assert.equal(sent.length, 1)
  assert.equal(usage(open().rows(), 'T').requests, 1)
  assert(!open().get('T.b.answer'))
  writeFileSync(join(pub, 'lean-toolchain'), 'leanprover/lean4:v4.23.0')
  assert.throws(() => readTask(pub), /4\.24\.0/)
  writeFileSync(join(pub, 'other.md'), 'extra')
  assert.throws(() => readTask(pub), /public triple/)
})

test('runtime: reject cross-arm roles, unconfirmed receipts and shared Mini sessions', async t => {
  const {open, transport, sent, proof} = fixture(t)
  const ask = open().ask('T')
  await assert.rejects(ask('T.a', 'S.a', 'work', {}), /cross-arm/)
  assert.equal(sent.length, 0)
  const send = transport.send
  transport.send = async (...args) => ({...await send(...args), digest:'tampered'})
  await assert.rejects(ask('T.fake', 'T.fake', 'work', {}), /unconfirmed receipt/)
  assert(!open().get('T.fake.answer'))
  transport.send = send
  await ask('T.original', 'T.original', 'work', {})
  transport.send = async (...args) => {
    const r = await send(...args)
    r.session = proof.get('T.original')!.session
    proof.set(r.key, r)
    return r
  }
  await assert.rejects(ask('T.clone', 'T.clone', 'work', {}), /reused root session/)
  assert(!open().get('T.clone.answer'))
})

test('runtime: resume reuses a charged probe, replay rechecks it and refuses a changed verdict', t => {
  const {open} = fixture(t)
  const source = 'same source'
  const ok = {pass:true, status:'pass', diagnostic:''}
  const step = (r:Trial, run:() => typeof ok) => r.check('T.step', 'T', 'probes', source, run)
  assert.deepEqual(step(open(), () => ok), ok)
  assert.deepEqual(step(open(), unavailable), ok)
  assert.throws(() => open().check('T.step', 'T', 'probes', 'changed', unavailable), /conflict/)
  assert.equal(usage(open().rows(), 'T').probes, 1)
  assert.deepEqual(step(open(true), () => ({...ok, diagnostic:'different absolute path'})), ok)
  assert.throws(() => step(open(true), () => ({...ok, pass:false, status:'compile'})), /drift/)
})

test('runtime: later reservations cannot reset the absolute or per-arm deadline', t => {
  const start = Date.now()
  let now = start
  t.mock.method(Date, 'now', () => now)
  const {dir, c, open} = fixture(t, {requestMs:50, armMs:100, stopAt:start+150})
  reserve(dir, c, 'T.1', 'T', 'requests', 'a')
  now = start + 90
  const second = reserve(dir, c, 'T.2', 'T', 'requests', 'b')
  assert(second.event.kind === 'reserve')
  assert.equal(second.event.until, start+100)
  now = start + 100
  assert.throws(() => reserve(dir, c, 'T.3', 'T', 'requests', 'c'), Limit)
  now = start + 150
  assert.throws(() => reserve(dir, c, 'S.1', 'S', 'requests', 'd'), Limit)
  assert.equal(usage(open().rows(), 'T').requests, 2)
  assert.equal(usage(open().rows(), 'S').requests, 0)
})

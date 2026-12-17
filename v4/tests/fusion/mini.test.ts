import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { Journal } from '../../src/lab/fusion/journal.ts'
import { mini, parseDecision, read, save, sha, verify } from '../../src/lab/fusion/mini.ts'

const packet = { problem: 'fixture' }
const answer = { done: true }
type Fault = 'lost_ack' | 'lost_read' | 'items_lag_once' | 'items_lag' | 'commentary' | 'commentary_only' | 'none'

// Only HTTP is simulated. The SDK, journal, receipt verifier and disk recovery
// are real. These synthetic replies are not Mini measurements.
function fixture(t: TestContext, fault: Fault, output = JSON.stringify(answer)) {
  const dir = mkdtempSync(join(process.cwd(), '.mini-test-'))
  const base = 'http://127.0.0.1:8989/v1'
  const root = '/v1/agents/sessions'
  const model = 'fixture-model'
  const folder = join(dir, 'native', 'h1', '1')
  const intent = join(folder, 'request.json')
  const proof = join(folder, 'proof.json')
  const reread = join(folder, 'reread.jsonl')
  const original = { PERI_SWARM_API_KEY: process.env.PERI_SWARM_API_KEY,
    PERI_SWARM_BASE_URL: process.env.PERI_SWARM_BASE_URL }
  process.env.PERI_SWARM_BASE_URL = base
  process.env.PERI_SWARM_API_KEY = 'synthetic'
  t.after(() => {
    for (const [key,value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    rmSync(dir, {recursive:true,force:true})
  })
  const calls: {method:string, path:string, key:string|null}[] = []
  const reply = (value:unknown,status=200) => Response.json(value, {status, headers:{'x-peri-swarm-contract':'1'}})
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request, init?: RequestInit) => {
    const req = new Request(url,init)
    const path = new URL(req.url).pathname
    const key = req.headers.get('idempotency-key')
    calls.push({method:req.method,path,key})
    const b = read(intent)
    const session = {id:b.session,logicalId:b.session,agent:{model,tools:[]},environment:{type:'none'}}
    const turn = 'turn_input_'+b.inputId
    const route = root+'/'+b.session
    if (path === root && req.method === 'POST') {
      assert.equal(JSON.parse(await req.text()).logicalId,b.session)
      return reply(session,201)
    }
    if (path === route+'/events' && req.method === 'POST') {
      assert.equal(key,b.inputId)
      assert.equal(JSON.parse(await req.text()).events[0].input[0].content[0].text,b.input)
      if (fault === 'lost_ack') {
        fault='none'
        throw Error('simulated lost ACK')
      }
      return reply({accepted:true,inputId:b.inputId,mode:'turn'},202)
    }
    assert.equal(req.method,'GET')
    if (fault === 'lost_read') {
      fault='none'
      throw Error('simulated interruption after ACK')
    }
    if (path === route) return reply(session)
    if (path === route+'/turns/'+turn) return reply({id:turn,session_id:b.session,status:'completed'})
    if (path === route+'/items') {
      const common = {type:'message',turn_id:turn,status:'completed'}
      const user = {...common,role:'user',content:[{type:'input_text',text:b.input}]}
      const commentary = {...common,role:'assistant',phase:'commentary',content:[{type:'output_text',text:'interim'}]}
      const final = {...common,role:'assistant',phase:'final_answer',content:[{type:'output_text',text:output}]}
      if (fault === 'items_lag_once' || fault === 'items_lag') {
        if (fault === 'items_lag_once') fault = 'none'
        return reply({logicalId:b.session,has_more:false,data:[user]})
      }
      if (fault === 'commentary_only') return reply({logicalId:b.session,has_more:false,data:[user,commentary]})
      if (fault === 'commentary') return reply({logicalId:b.session,has_more:false,data:[user,commentary,final]})
      return reply({logicalId:b.session,has_more:false,data:[user,final]})
    }
    throw Error('unexpected fixture call')
  })
  function open() { return new Journal(join(dir,'events.db'),'run',1) }
  async function run(deadline = Date.now()+10000) {
    const j = open()
    try { return await mini(dir,j,model,deadline)('h1',1,packet) }
    finally { j.close() }
  }
  return {calls,intent,proof,reread,open,run}
}

test('parseDecision accepts exactly one object and rejects malformed or non-object JSON', () => {
  assert.deepEqual(parseDecision('  {"a":[1,null]}  '), {a:[1,null]})
  for (const value of ['', 'not JSON', '{} {}', '[]', 'null', 'true', '"text"', '3']) {
    assert.deepEqual(parseDecision(value), {_invalidReply:'invalid_json'})
  }
})

test('R01 invalid JSON settles once and replays the same failure without releasing the lease', async t => {
  const output = 'Here is my answer: {"done":true}'
  const f = fixture(t,'none',output)
  assert.deepEqual(await f.run(), {_invalidReply:'invalid_json'})
  const n = f.calls.length
  assert.deepEqual(await f.run(), {_invalidReply:'invalid_json'})
  assert.equal(f.calls.length,n)
  const receipt = verify(read(f.proof))
  assert.equal(receipt.answer,output)
  const j = f.open()
  try {
    assert.equal(j.remaining(),0)
    const events = j.events()
    assert.deepEqual(events.filter(e=>e.action==='settle').map(e=>e.data), [receipt])
    assert(!events.some(e=>e.action==='release'||e.action==='rejected'))
  } finally { j.close() }
})

test('R01 accepted request resumes with GET only and then replays locally without a second debit', async t => {
  const f = fixture(t, 'lost_read')
  await assert.rejects(f.run())
  const n = f.calls.length
  assert.deepEqual(f.calls.map(x=>x.method), ['POST','POST','GET'])
  assert.deepEqual(await f.run(), answer)
  assert.deepEqual(f.calls.slice(n).map(x=>x.method), ['GET','GET','GET','GET'])
  const count = f.calls.length
  assert.deepEqual(await f.run(),answer)
  assert.equal(f.calls.length,count)
  const j = f.open()
  assert.equal(j.remaining(),0)
  assert.equal(j.events().filter(e=>e.action==='settle').length,1)
  j.close()
})

test('R01 missing ACK retries the events POST with the very same key, session and packet', async t => {
  const f = fixture(t,'lost_ack')
  await assert.rejects(f.run())
  const original = read(f.intent)
  assert.deepEqual(await f.run(),answer)
  assert.deepEqual(read(f.intent),original)
  const posts = f.calls.filter(x=>x.method==='POST')
  assert.equal(posts.length,3)
  assert.equal(posts[1]!.key,original.inputId)
  assert.deepEqual(posts[1],posts[2])
  assert.deepEqual(read(f.proof).binding,original)
})

test('R01 a rewritten intent cannot switch the session after interruption', async t => {
  const f = fixture(t,'lost_read')
  await assert.rejects(f.run())
  const original = read(f.intent)
  const n = f.calls.length
  save(f.intent,{...original,session:'math-11111111-1111-4111-8111-111111111111'})
  await assert.rejects(f.run(),/intent differs/)
  assert.equal(f.calls.length,n)
  save(f.intent,original)
  assert.deepEqual(await f.run(),answer)
})

test('R01 reject altered proof metadata, inconsistent API reread or mismatched native identities', async t => {
  const f = fixture(t,'none')
  await f.run()
  const p = read(f.proof)
  assert.equal(verify(p).answer,JSON.stringify(answer))
  assert.throws(() => verify({...p,digest:'other'}), /changed receipt/)
  const altered = (change: (copy: typeof p)=>void) => {
    const copy = structuredClone(p)
    delete copy.digest
    change(copy)
    return {...copy,digest:sha(JSON.stringify(copy))}
  }
  for (const bad of [
    altered(c=>{ c.ack.value.inputId = 'other' }),
    altered(c=>{ c.session.value.agent.model = 'other' }),
    altered(c=>{ c.reread.value.usage = { total_tokens: 1 } }),
    altered(c=>{ c.items[0].value.logicalId = 'other' }),
    altered(c=>{ c.terminal.value.session_id = 'other' }),
    altered(c=>{ c.items[0].value.data[0].content[0].text = 'other' }),
    altered(c=>{ c.items[0].value.data[1].turn_id = 'other' })
  ]) assert.throws(() => verify(bad))
  const n = f.calls.length
  save(f.proof, altered(c=>{ c.ack.at='changed' }))
  await assert.rejects(f.run(),/acknowledgement changed/)
  save(f.proof, altered(c=>{ c.items[0].at='changed' }))
  await assert.rejects(f.run(),/settled proof changed/)
  assert.equal(f.calls.length,n)
})

function rereads(file: string) {
  return readFileSync(file,'utf8').trim().split('\n').map(line => JSON.parse(line))
}

test('R01 a completed turn with a late assistant projection rereads the same turn and succeeds', async t => {
  const f = fixture(t,'items_lag_once')
  assert.deepEqual(await f.run(Date.now()+60000),answer)
  assert.equal(verify(read(f.proof)).answer,JSON.stringify(answer))
  const rows = rereads(f.reread)
  assert.equal(rows.length,1)
  assert.deepEqual(Object.keys(rows[0]).sort(),['at','attempt','finalCount','itemCount','roles'])
  assert.equal(typeof rows[0].at,'string')
  assert.equal(rows[0].attempt,1)
  assert.deepEqual(rows[0].roles,['user','assistant'])
  assert.equal(rows[0].finalCount,1)
  assert.equal(rows[0].itemCount,2)
  assert.equal(f.calls.filter(x=>x.path.endsWith('/items')).length,2)
  assert.equal(f.calls.filter(x=>x.method==='POST'&&x.path.endsWith('/events')).length,1)
})

test('R01 a completed turn without an assistant message fails after five bounded rereads', async t => {
  const f = fixture(t,'items_lag')
  await assert.rejects(f.run(Date.now()+60000),(error: Error) => {
    assert.match(error.message,/without a final_answer assistant message after 5 rereads/)
    assert.match(error.message,/roles=\["user"\]/)
    assert.match(error.message,/finalCount=0/)
    assert.match(error.message,/itemCount=1/)
    return true
  })
  const rows = rereads(f.reread)
  assert.equal(rows.length,5)
  assert.deepEqual(rows.map(row=>row.attempt),[1,2,3,4,5])
  for (const row of rows) {
    assert.deepEqual(row.roles,['user'])
    assert.equal(row.finalCount,0)
    assert.equal(row.itemCount,1)
  }
  assert.equal(f.calls.filter(x=>x.path.endsWith('/items')).length,6)
  assert.equal(f.calls.filter(x=>x.method==='POST'&&x.path.endsWith('/events')).length,1)
  assert(existsSync(f.intent))
  assert.equal(existsSync(f.proof),false)
})

test('R01 commentary before the final_answer is accepted, ignored for the answer and never rereads', async t => {
  const f = fixture(t,'commentary')
  assert.deepEqual(await f.run(),answer)
  const p = read(f.proof)
  assert.equal(verify(p).answer,JSON.stringify(answer))
  const messages: Record<string,any>[] = p.items.flatMap((page:{value:{data:Record<string,any>[]}}) =>
    page.value.data.filter((m:Record<string,any>)=>m.type==='message'))
  assert.deepEqual(messages.map(m=>m.role),['user','assistant','assistant'])
  assert.deepEqual(messages.map(m=>m.phase),[undefined,'commentary','final_answer'])
  assert.equal(existsSync(f.reread),false)
  assert.equal(f.calls.filter(x=>x.path.endsWith('/items')).length,1)
  assert.equal(f.calls.filter(x=>x.method==='POST'&&x.path.endsWith('/events')).length,1)
})

test('R01 commentary without a final_answer fails after five bounded rereads', async t => {
  const f = fixture(t,'commentary_only')
  await assert.rejects(f.run(Date.now()+60000),(error: Error) => {
    assert.match(error.message,/without a final_answer assistant message after 5 rereads/)
    assert.match(error.message,/roles=\["user","assistant"\]/)
    assert.match(error.message,/finalCount=0/)
    assert.match(error.message,/itemCount=2/)
    return true
  })
  const rows = rereads(f.reread)
  assert.equal(rows.length,5)
  assert.deepEqual(rows.map(row=>row.attempt),[1,2,3,4,5])
  for (const row of rows) {
    assert.deepEqual(row.roles,['user','assistant'])
    assert.equal(row.finalCount,0)
    assert.equal(row.itemCount,2)
  }
  assert.equal(f.calls.filter(x=>x.path.endsWith('/items')).length,6)
  assert.equal(f.calls.filter(x=>x.method==='POST'&&x.path.endsWith('/events')).length,1)
  assert(existsSync(f.intent))
  assert.equal(existsSync(f.proof),false)
})

test('R01 a completed turn with both messages never writes the reread journal', async t => {
  const f = fixture(t,'none')
  assert.deepEqual(await f.run(),answer)
  assert.equal(existsSync(f.reread),false)
  assert.equal(f.calls.filter(x=>x.path.endsWith('/items')).length,1)
  assert.equal(f.calls.filter(x=>x.method==='POST'&&x.path.endsWith('/events')).length,1)
})

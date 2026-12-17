import OpenAI from 'openai'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, linkSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import type { Journal } from './journal.ts'

export const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
export function save(file: string, data: unknown) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true })
  renameSync(tmp, file)
}
// A late writer cannot replace the current owner's native receipt.
function publishOnce(file: string, data: unknown) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600, flush: true })
  try { linkSync(tmp, file) }
  finally { unlinkSync(tmp) }
}
export const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'))
export type Packet = Record<string, unknown>
export type Ask = (seat: string, round: number, packet: Packet) => Promise<Packet>
// Invalid model output is a completed, billable turn. Keep its raw receipt.
export function parseDecision(answer: string): Packet {
  try {
    const value = JSON.parse(answer)
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value
  } catch { /* reject malformed JSON without retrying the turn */ }
  return { _invalidReply: 'invalid_json' }
}
export function loopback(value: string) {
  assert(/^http:\/\/(127\.0\.0\.1|\[::1\]):[1-9][0-9]{0,4}\/v1\/?$/.test(value), 'literal local Mini origin required')
  return new URL(value).href.replace(/\/$/, '')
}
type Binding = { session: string, inputId: string, model: string, input: string, url: string }
type Response = { http: number, contract: string | null, value: Record<string, any>, at: string }
type Proof = { binding: Binding, created: Response, ack: Response, terminal: Response, session: Response,
  reread: Response, items: Response[], digest?: string }
const hash = (x: unknown) => sha(JSON.stringify(x))
function contract(r: Response, status = [200]) {
  assert(r.contract === '1' && status.includes(r.http), 'unexpected Mini response')
}
type Checkpoint = { binding: Binding, created?: Response, ack?: Response, proofDigest?: string }
function binding(b: Binding) {
  loopback(b.url)
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
  assert(b.session.startsWith('math-') && uuid.test(b.session.slice(5)), 'invalid Mini session')
  assert(uuid.test(b.inputId), 'invalid Mini input identity')
  assert(typeof b.model === 'string' && b.model.trim())
  assert.equal(JSON.parse(b.input).packet_id,b.inputId,'packet identity mismatch')
}
function sessionIdentity(r: Response, b: Binding, status = [200]) {
  contract(r,status)
  assert.equal(r.value.id, b.session)
  if (r.value.logicalId !== undefined) assert.equal(r.value.logicalId,b.session)
  assert.equal(r.value.environment?.type, 'none')
  assert.equal(r.value.agent?.model ?? r.value.model, b.model)
  if (r.value.agent?.tools !== undefined) assert.deepEqual(r.value.agent.tools,[])
}
function accepted(ack: Response, b: Binding) {
  contract(ack,[202])
  assert(ack.value.accepted === true && ack.value.inputId === b.inputId && ack.value.mode === 'turn',
    'wrong Mini acknowledgement')
}
function turnIdentity(r: Response, b: Binding) {
  contract(r)
  assert.equal(r.value.id,'turn_input_' + b.inputId)
  assert.equal(r.value.session_id,b.session)
}
function messagesOf(items: Response[], b: Binding) {
  return items.flatMap((p,i) => {
    contract(p)
    if (p.value.logicalId !== undefined) assert.equal(p.value.logicalId,b.session)
    assert.equal(p.value.has_more, i < items.length-1)
    assert(Array.isArray(p.value.data))
    return p.value.data.filter((m: any) => m.type === 'message')
  })
}
// A completed turn is one user input, at least one assistant message and
// exactly one assistant message carrying the final answer. Earlier assistant
// messages are commentary and never contribute to the answer text.
function answerShape(messages: any[]) {
  const users = messages.filter(m => m.role === 'user')
  const assistants = messages.filter(m => m.role === 'assistant')
  const finals = assistants.filter(m => m.phase === 'final_answer')
  return { users, assistants, finals, roles: messages.map(m => m.role),
    complete: users.length === 1 && assistants.length >= 1 && finals.length === 1 }
}
export function verify(proof: Proof, expected?: Binding) {
  const { digest, ...data } = proof
  assert.equal(digest, hash(data), 'changed receipt')
  const { binding: b, created, ack, terminal, session, reread, items } = data
  if (expected) assert.deepEqual(b, expected)
  binding(b)
  sessionIdentity(created,b,[200,201])
  sessionIdentity(session,b)
  accepted(ack,b)
  const turn = 'turn_input_' + b.inputId
  for (const r of [terminal, reread]) {
    turnIdentity(r,b)
    assert.equal(r.value.status,'completed')
    assert(r.value.error == null, 'Mini turn contains an error')
  }
  assert.deepEqual(terminal.value, reread.value, 'inconsistent turn reread')
  const messages = messagesOf(items,b)
  const shape = answerShape(messages)
  assert(shape.complete, 'Mini turn lacks one user, one final_answer assistant or any assistant message '+
    `(user=${shape.users.length}, assistant=${shape.assistants.length}, final=${shape.finals.length})`)
  assert(messages.every(m => m.turn_id === turn && m.status === 'completed'))
  const content = (m: any, type: string) => {
    assert(Array.isArray(m.content) && m.content.every((x: any) => x.type === type && typeof x.text === 'string'))
    return m.content.map((x: any) => x.text).join('')
  }
  assert.equal(content(shape.users[0],'input_text'),b.input)
  const answer = content(shape.finals[0],'output_text')
  assert(answer.trim(), 'missing final answer')
  return { session:b.session, turn, answer, usage:terminal.value.usage ?? null }
}

export function mini(out: string, journal: Journal, model: string, deadline: number, turnMs = 900000): Ask {
  const url = loopback(process.env.PERI_SWARM_BASE_URL ?? '')
  const key = process.env.PERI_SWARM_API_KEY
  assert(key && model, 'set the local Mini key and model')
  const client = new OpenAI({apiKey:key,baseURL:url,adminAPIKey:null,project:null,organization:null,
    webhookSecret:null,logLevel:'off',maxRetries:0,timeout:30000,fetchOptions:{redirect:'error'},
    defaultHeaders:{'OpenAI-Beta':'agents=v1','x-peri-swarm-expect':'1'}})
  return async (seat, round, packet) => {
    assert(/^[a-z0-9_-]+$/i.test(seat) && Number.isSafeInteger(round) && round > 0)
    const dir = path.join(out,'native',seat,String(round))
    const intent = path.join(dir,'request.json'), proofPath = path.join(dir,'proof.json')
    const lease = journal.claim({seat, round, input:packet, path:dir, key:seat+'/'+round})
    let stale: unknown
    const timer = setInterval(() => { try { journal.heartbeat(lease) } catch (e) { stale = e } }, 10000)
    const until = Math.min(Date.now()+turnMs, deadline)
    const request = async (route:string, body?:unknown, headers?:Record<string,string>):Promise<Response> => {
      if(stale)throw stale
      // Revalidate the epoch immediately before each external operation.
      journal.heartbeat(lease)
      const ms = until-Date.now()
      assert(ms>0, 'Mini deadline reached')
      const opt = { timeout:Math.min(30000,ms), headers }
      const res = await (body === undefined ? client.get(route,opt) : client.post(route,{body,...opt})).asResponse()
      const row = {at:new Date().toISOString(), http:res.status, contract:res.headers.get('x-peri-swarm-contract'), value:await res.json() as Record<string,any>}
      contract(row,[200,201,202])
      return row
    }
    try {
      // Persist identifiers before the first POST. A process that died before
      // publishing the intent can recover its original identifiers from SQLite.
      const saved = lease.checkpoint as Checkpoint | Binding | null
      let checkpoint: Checkpoint
      if (!saved) {
        assert(lease.status !== 'done' && !existsSync(intent) && !existsSync(proofPath),
          'native files without a matching checkpoint')
        const inputId = randomUUID()
        checkpoint = { binding: {inputId,session:'math-'+randomUUID(),model,url,
          input:JSON.stringify({...packet,packet_id:inputId})} }
        journal.checkpoint(lease,checkpoint)
      } else checkpoint = 'binding' in saved ? saved : { binding: saved }
      const b = checkpoint.binding
      binding(b)
      assert.equal(b.url,url)
      assert.equal(b.model,model)
      assert.equal(b.input,JSON.stringify({...packet,packet_id:b.inputId}),'input changed')
      if (!existsSync(intent)) {
        assert(lease.status !== 'done' && !checkpoint.created && !checkpoint.ack && !existsSync(proofPath),
          'missing persisted intent')
        publishOnce(intent,b)
      }
      assert.deepEqual(read(intent),b,'intent differs from checkpoint')
      let {created,ack} = checkpoint
      if (created) sessionIdentity(created,b,[200,201])
      if (ack) accepted(ack,b)
      if (!existsSync(proofPath)) {
        assert(lease.status !== 'done' && !checkpoint.proofDigest,'missing proof')
        const root='/agents/sessions', route=root+'/'+encodeURIComponent(b.session)
        if (!created) {
          // Earlier checkpoint formats stored an ACK without a creation record.
          // Re-read the same session in that case, never create it again.
          created = ack ? await request(route) :
            await request(root,{logicalId:b.session,agent:{model,tools:[]},environment:{type:'none'}})
          sessionIdentity(created,b,ack ? [200] : [200,201])
          journal.checkpoint(lease,{binding:b,created,ack})
        }
        if (!ack) {
          ack = await request(route+'/events',{events:[{type:'agent.session.input.message',input:[
            {type:'message',role:'user',content:[{type:'input_text',text:b.input}]}]}]}, {'Idempotency-Key':b.inputId})
          accepted(ack,b)
          journal.checkpoint(lease,{binding:b,created,ack})
        }
        const target=route+'/turns/turn_input_'+b.inputId
        let terminal=await request(target)
        turnIdentity(terminal,b)
        while(['queued','in_progress','waiting'].includes(terminal.value.status)) {
          await delay(350)
          terminal=await request(target)
          turnIdentity(terminal,b)
        }
        if(terminal.value.status!=='completed'){
          journal.heartbeat(lease)
          save(path.join(dir,'failed.json'),terminal)
          throw Error('Mini turn '+terminal.value.status)
        }
        const session=await request(route)
        sessionIdentity(session,b)
        const readItems=async()=>{
          const pages:Response[]=[]
          let after=''
          for (;;) {
            const page=await request(route+'/items?order=asc&limit=100'+after)
            pages.push(page)
            if(!page.value.has_more)break
            const id=page.value.data?.at(-1)?.id
            assert(id && pages.length<100,'bad pagination')
            after='&after='+encodeURIComponent(id)
          }
          return pages
        }
        let items=await readItems(), reread=await request(target)
        const itemCount=()=>items.reduce((n,p)=>n+p.value.data.length,0)
        const projection=()=>{
          const shape=answerShape(messagesOf(items,b))
          return {complete:shape.complete,roles:shape.roles,finalCount:shape.finals.length,itemCount:itemCount()}
        }
        for(let attempt=1;attempt<=5 && !projection().complete;attempt++){
          await delay(5000)
          items=await readItems()
          reread=await request(target)
          const {roles,finalCount,itemCount:count}=projection()
          appendFileSync(path.join(dir,'reread.jsonl'),
            JSON.stringify({at:new Date().toISOString(),attempt,roles,finalCount,itemCount:count})+'\n',
            {mode:0o600})
        }
        const final=projection()
        if(!final.complete)throw Error('Mini turn completed without a final_answer assistant message after 5 rereads '+
          `(roles=${JSON.stringify(final.roles)}, finalCount=${final.finalCount}, itemCount=${final.itemCount})`)
        const data={binding:b,created,ack,terminal,session,reread,items}
        const proof={...data,digest:hash(data)}
        verify(proof,b)
        journal.heartbeat(lease)
        publishOnce(proofPath,proof)
      }
      const proof: Proof = read(proofPath)
      assert(ack,'proof without an acknowledged request')
      assert.deepEqual(proof.ack,ack,'receipt acknowledgement changed')
      if (created) assert.deepEqual(proof.created,created,'session creation changed')
      if (checkpoint.proofDigest) assert.equal(proof.digest,checkpoint.proofDigest,'settled proof changed')
      assert.deepEqual(read(intent),b,'intent changed during request')
      const receipt=verify(proof,b)
      if(lease.status!=='done') {
        journal.checkpoint(lease,{binding:b,created:proof.created,ack,proofDigest:proof.digest})
        journal.settle(lease,receipt)
      } else assert.deepEqual(lease.result,receipt)
      return parseDecision(receipt.answer)
    } catch(error) {
      if(lease.status!=='done') {
        try { journal.release(lease, error instanceof Error ? error.name : 'Mini operation failed') } catch { /* settled or fenced */ }
      }
      throw error
    } finally { clearInterval(timer) }
  }
}

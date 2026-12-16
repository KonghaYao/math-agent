// A single frozen role request per private Mini root session. Only v4 speaks HTTP.
import assert from 'node:assert/strict'
import {existsSync, lstatSync, mkdirSync, readdirSync} from 'node:fs'
import {createRequire} from 'node:module'
import {join, resolve} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {isMainThread, parentPort, Worker, workerData} from 'node:worker_threads'
import {put, read, sha} from '../../v6/src/store.ts'

export type Packet = {key:string, actor:string, prompt:string, deadline:number}
export type Options = {model:string, filesUrl:string}
export type Usage = {
  calls:number|null, model_calls:number|null, total_tokens:number|null,
  coverage:'complete'|'partial'|'none'|'unknown'
}
export type Receipt = {
  key:string, actor:string, session:string, turn:string, text:string,
  inputId:string, digest:string, receivedAt:number, usage?:Usage, rootSessionId?:string
}

// Only the turn aggregate is counted. Child usage is already rolled up.
// Never export provider request IDs or interpret absent counters as zero.
function aggregate(raw:unknown):Usage {
  const u = raw && typeof raw === 'object' ? raw as Record<string,unknown> : {}
  const count = (v:unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null
  const calls = count(u.calls), model_calls = count(u.model_calls)
  const total_tokens = u.coverage === 'none' ? null : count(u.total_tokens)
  const coverage = u.coverage === 'complete' && model_calls !== null && calls === model_calls
    && total_tokens !== null ? 'complete' : u.coverage === 'partial' || u.coverage === 'none'
    ? u.coverage : 'unknown'
  return {calls,model_calls,coverage,total_tokens}
}

// Resolve the SDK in the existing v4 project only when using Mini.
const require = createRequire(import.meta.url)
function transport(): typeof import('../../../v4/src/mini/src/transport.ts') {
  return require('../../../v4/src/mini/src/transport.ts')
}

function bind(dir:string, p:Packet, o:Options) {
  for (const s of [dir,p.key,p.actor,p.prompt,o.model,o.filesUrl]) {
    assert(typeof s === 'string' && s.trim() && s.isWellFormed() && !s.includes('\0'), 'invalid Mini input')
  }
  assert(Number.isSafeInteger(p.deadline) && p.deadline > 0, 'invalid Mini deadline')
  // No inherited tools, credentials, query strings, remote or ambiguous hosts.
  assert(/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}(?:\/[a-zA-Z0-9._~-]*)*$/.test(o.filesUrl)
    && [o.filesUrl,o.filesUrl+'/'].includes(new URL(o.filesUrl).href), 'expected canonical loopback MCP files URL')
  const folder = resolve(dir,sha(p.key))
  const key = sha(JSON.stringify(['v7',p.key,p.actor,p.prompt,p.deadline,o.model,o.filesUrl]))
  return {folder, key, proof:join(folder,'steps/000001/proof.json')}
}

// Never let v4's multi-turn support accept an additional step in a v7 packet.
function checkScope(folder:string, key:string, prompt:string) {
  assert(lstatSync(folder).isDirectory(), 'invalid packet directory')
  const steps = join(folder,'steps')
  if (existsSync(steps)) {
    assert(lstatSync(steps).isDirectory() && readdirSync(steps).every(n => n === '000001'), 'extra Mini step')
    const step = join(steps,'000001')
    if (existsSync(step)) assert(lstatSync(step).isDirectory(), 'invalid Mini step')
    const path = join(step,'request.json')
    if (existsSync(path)) {
      const request = read(path)
      assert(request.key === key && request.input === prompt, 'frozen Mini request drift')
    }
  }
}

// Offline verification requires neither the API key nor a running Mini.
export function verifyReceipt(dir:string, packet:Packet, options:Options):Receipt {
  const {folder,key,proof} = bind(dir,packet,options)
  checkScope(folder,key,packet.prompt)
  const binding = read(join(folder,'binding.json'))
  const session = read(join(folder,'session.json'))
  assert(binding.key === key && binding.base === session.base, 'Mini binding mismatch')
  const result = transport().verifyTurn(folder,key,options.model,packet.prompt,{filesUrl:options.filesUrl})
  const step = join(folder,'steps/000001')
  const request = read(join(step,'request.json')), evidence = read(proof)
  const moments = [session,read(join(folder,'created.json')),request,read(join(step,'ack.json')),
    evidence.terminal,evidence.final,...evidence.pages]
  let receivedAt = 0
  for (const item of moments) {
    const at = Date.parse(item.at)
    assert(Number.isSafeInteger(at) && at >= receivedAt && at <= packet.deadline, 'late or inconsistent Mini receipt')
    receivedAt = at
  }
  return {key:packet.key,actor:packet.actor,...result,inputId:request.inputId,digest:evidence.digest,receivedAt,
    rootSessionId:evidence.final.value.rootSessionId,usage:aggregate(evidence.terminal.value.usage)}
}

// Isolate the per-seat MCP URL, including v4's ambient fallback during its
// final validation. No global process.env edits, even with concurrent seats.
type Job = {folder:string, key:string, packet:Packet, options:Options}
async function run(job:Job) {
  const {folder,key,packet,options} = job
  const client = transport()
  assert.equal(process.env.PERI_MCP_FILES_URL,options.filesUrl)
  assert.deepEqual(client.filesTools(options),[{
    type:'mcp',server_label:'case_files',transport:{type:'http',server_url:new URL(options.filesUrl).href},
    require_approval:'never',allowed_tools:['read_text_file','list_directory'],defer_loading:false
  }],'Mini tool policy drift')
  const remaining = packet.deadline - Date.now()
  assert(remaining > 0, 'Mini deadline reached')
  await client.turn(folder,key,options.model,packet.prompt,{
    filesUrl:options.filesUrl,timeoutMs:Math.min(30000,remaining),deadlineMs:remaining
  })
}

if (!isMainThread && workerData?.kind === 'math-agent-v7:mini-turn') {
  run(workerData.job).then(() => parentPort!.postMessage('complete'), error => {
    // Only propagate known, already sanitized diagnostics from the transport.
    const msg = error instanceof Error ? error.message : ''
    parentPort!.postMessage(msg.startsWith('swarm: ') ? msg : 'Mini transport uncertain')
  })
}

function execute(job:Job, base:string, apiKey:string) {
  const ms = job.packet.deadline - Date.now()
  assert(ms > 0 && ms <= 2_147_483_647, 'Mini deadline outside active window')
  return new Promise<void>((done,fail) => {
    const worker = new Worker(new URL(import.meta.url), {
      execArgv:[],workerData:{kind:'math-agent-v7:mini-turn',job},
      env:{PERI_SWARM_BASE_URL:base,PERI_SWARM_API_KEY:apiKey,PERI_MCP_FILES_URL:job.options.filesUrl}
    })
    let status = 'Mini transport uncertain'
    const timeout = setTimeout(() => {
      status = 'Mini deadline reached, reconcile original key'
      void worker.terminate()
    },ms)
    worker.once('message', message => {status = message})
    worker.once('error', () => {status = 'Mini worker failed, reconcile original key'})
    worker.once('exit', code => {
      clearTimeout(timeout)
      if (code === 0 && status === 'complete') done()
      else fail(Error(status === 'complete' ? 'Mini transport uncertain' : status))
    })
  })
}

// The caller reserves the budget before delivery. A timeout or crash is
// unresolved even if this local lock is released. Reconcile the SAME key.
export async function deliver(dir:string, packet:Packet, options:Options):Promise<Receipt> {
  const p = structuredClone(packet), o = {model:options.model,filesUrl:options.filesUrl}
  const {folder,key,proof} = bind(dir,p,o)
  mkdirSync(folder,{recursive:true,mode:0o700})
  checkScope(folder,key,p.prompt)
  const lease = new DatabaseSync(join(folder,'writer.sqlite'))
  try {
    // One cross-process writer per packet. The OS releases the lock on crash.
    lease.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE')
    if (existsSync(proof)) return verifyReceipt(dir,p,o)
    assert(p.deadline > Date.now(), 'expired Mini packet')
    const base = process.env.PERI_SWARM_BASE_URL, apiKey = process.env.PERI_SWARM_API_KEY
    assert(base && /^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/v1\/?$/.test(base), 'invalid Mini URL')
    assert(apiKey && apiKey.trim(), 'missing PERI_SWARM_API_KEY')
    const binding = join(folder,'binding.json')
    if (!existsSync(binding)) {
      assert(!existsSync(join(folder,'session.json')) && !existsSync(join(folder,'steps')), 'lost Mini binding')
    }
    put(binding,{key,base:new URL(base).href.replace(/\/$/,'')})
    await execute({folder,key,packet:p,options:o},base,apiKey)
    return verifyReceipt(dir,p,o)
  } finally {
    lease.close()
  }
}

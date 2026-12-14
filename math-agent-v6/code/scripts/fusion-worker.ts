// node scripts/fusion-worker.ts OUT SEAT -- /absolute/path/to/trusted/local-agent [args]
// Operator-side adapter for --relay. The operator supplies a trusted local program.
// A fresh process, cwd and environment are NOT an OS sandbox or network isolation.
// One newline-terminated JSON object goes to stdin. Return one JSON object on stdout.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  accessSync, closeSync, constants as fs, fstatSync, linkSync, lstatSync,
  mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync,
  unlinkSync, writeFileSync, writeSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'

const maxRequest = 8_000_000
const maxReply = 1024 * 1024
const maxTurn = 900_000
const hash = (s:string) => createHash('sha256').update(s).digest('hex')
const utf8 = (b:Buffer) => new TextDecoder('utf-8',{fatal:true}).decode(b)
const usage = 'Usage: node scripts/fusion-worker.ts OUT SEAT -- /absolute/path/to/trusted/local-agent [args]'

function present(p:string, dir=false) {
  const s = lstatSync(p,{throwIfNoEntry:false})
  if (!s) return false
  assert((dir ? s.isDirectory() : s.isFile()) && realpathSync(p) === p, 'unsafe path or symlink')
  return true
}

function text(p:string, limit=maxRequest) {
  assert(present(p),'missing file')
  const fd = openSync(p,fs.O_RDONLY | fs.O_NOFOLLOW | fs.O_NONBLOCK)
  try {
    const s = fstatSync(fd)
    assert(s.isFile() && s.size <= limit, 'invalid file or size limit')
    const buf = readFileSync(fd)
    assert(buf.length <= limit, 'size limit')
    return utf8(buf)
  } finally { closeSync(fd) }
}

function object(s:string) {
  const obj = JSON.parse(s, (_, v) => {
    if (typeof v === 'number') assert(Number.isFinite(v),'invalid number')
    return v
  })
  assert(obj && typeof obj === 'object' && !Array.isArray(obj),'single JSON object required')
  return obj
}

function publish(file:string, data:string) {
  const temp = file+'.'+randomUUID()
  writeFileSync(temp,data,{flag:'wx',mode:0o600,flush:true})
  try { linkSync(temp,file) } // Unlike rename, link fails if the destination exists.
  finally { unlinkSync(temp) }
}

type Job = { slot:string, round:number, id:string, session:string, input:string, epoch:number, until:number }
type Run = { run:string, model:string, deadline:number, turnMs:number, roster:string[], forkTurns:number }

// Read only this seat/turn's current lease and ACK. A mailbox file by itself
// grants no right to start a process. A new epoch needs a new admission check.
function pending(out:string, seat:string, round:number, cfg:Run): Job | null {
  const key = seat+'/'+round
  const slot = join(out,'mailbox',key), native = join(out,'native',key)
  if (!present(slot,true) || present(join(slot,'reply.json')) || !present(join(slot,'request.json'))) return null
  assert(present(native,true),'missing native turn')
  if (present(join(native,'proof.json')) || present(join(native,'failed.json'))) return null
  const b = object(text(join(native,'request.json'),maxRequest*2))
  const packet = object(text(join(slot,'request.json')))
  const {packet_id:id,...body} = packet
  const input = JSON.stringify(packet)
  assert(typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id) && id === b.inputId && b.input === input &&
    b.model === cfg.model && /^math-[0-9a-f-]{36}$/.test(b.session), 'unbound mailbox request')
  const url = new URL(b.url)
  assert(url.protocol === 'http:' && ['127.0.0.1','[::1]'].includes(url.hostname) &&
    !url.username && !url.password && !url.search && !url.hash && url.pathname === '/v1', 'nonlocal Mini')
  const traffic = join(out,'mailbox','traffic.jsonl')
  if (!present(traffic)) return null
  let bound = false
  for (const line of text(traffic,32*1024*1024).split('\n')) {
    if (!line.includes(id)) continue
    const d = object(line).data
    if (d?.id === id) bound = d.type === 'bound' && d.slot === key
  }
  if (!bound) return null
  const file = join(out,'journal.sqlite')
  assert(present(file),'missing journal')
  // Rollback journals can disappear at any moment as the controller commits.
  for (const suffix of ['-wal','-shm','-journal']) {
    const s = lstatSync(file+suffix,{throwIfNoEntry:false})
    assert(!s || s.isFile(),'unsafe SQLite sidecar')
  }
  const db = new DatabaseSync(file,{readOnly:true})
  try {
    db.exec('PRAGMA busy_timeout=2000')
    const rows = db.prepare(`
      SELECT body,digest FROM entries WHERE id IN (
        SELECT max(id) FROM entries WHERE key=? AND action IN ('claim','resume','checkpoint','heartbeat','release','settle')
        UNION SELECT max(id) FROM entries WHERE key=? AND action='checkpoint'
      ) ORDER BY id DESC
    `).all(key,key).map(r => {
      assert(typeof r.body === 'string' && hash(r.body) === r.digest, 'journal digest mismatch')
      return object(r.body)
    })
    const latest = rows[0], checkpoint = rows.find(e=>e.action==='checkpoint')
    if (!latest || !checkpoint?.data?.ack || ['release','settle'].includes(latest.action)) return null
    const lease = latest.lease
    const {binding,ack,proofDigest} = checkpoint.data
    assert(latest.run === cfg.run && checkpoint.run === cfg.run && lease.seat === seat &&
      lease.round === round && lease.key === key && lease.path === native &&
      lease.inputHash === hash(JSON.stringify(body)) && JSON.stringify(binding) === JSON.stringify(b),
      'wrong journal identity')
    assert(ack.http === 202 && ack.contract === '1' && ack.value.accepted === true &&
      ack.value.inputId === id && ack.value.mode === 'turn','invalid ACK')
    const start = Date.parse(ack.at)
    assert(start <= Date.now(),'invalid acknowledgement time')
    const until = Math.min(cfg.deadline,start+Math.min(cfg.turnMs,maxTurn))
    if (proofDigest || !(Date.now()<lease.expiresAt && Date.now()<until)) return null
    return {slot,round,id,session:b.session,input,epoch:lease.epoch,until}
  } finally { db.close() }
}

async function invoke(job:Job, exe:string, args:string[], stopped:()=>boolean, started:(pid:number)=>void) {
  const parent = resolve(tmpdir())
  assert(present(parent,true),'set TMPDIR to a writable directory')
  const cwd = mkdtempSync(join(parent,'fusion-agent-'))
  try {
    assert(present(exe),'missing local executable')
    const child = spawn(exe,args,{cwd,detached:true,shell:false,stdio:'pipe',
      env:{HOME:cwd,TMPDIR:cwd,LANG:'C.UTF-8',PATH:'/usr/bin:/bin'}})
    const chunks:Buffer[] = []
    let size=0, errSize=0, failure:Error|undefined
    function kill() {
      if (child.pid) try { process.kill(-child.pid,'SIGKILL') } catch { /* already exited */ }
    }
    function abort(reason:string) {
      failure ??= new Error(reason)
      kill()
    }
    const done = new Promise<void>((resolve,reject)=>{
      child.on('error',()=>abort('local program could not start'))
      child.stdin.on('error',()=>abort('program stdin closed'))
      child.stdout.on('data',(chunk:Buffer)=>{
        size += chunk.length
        if (size>maxReply) abort('stdout limit exceeded')
        else chunks.push(chunk)
      })
      child.stderr.on('data',(chunk:Buffer)=>{
        if ((errSize+=chunk.length)>65536) abort('stderr limit exceeded')
      })
      child.once('close',code=>{
        if (failure) reject(failure)
        else if (code !== 0) reject(Error('local program failed'))
        else resolve()
      })
    })
    const timer = setInterval(()=>{
      try {
        if (Date.now()>=job.until) abort('turn timeout')
        else if (stopped()) abort('run stopped')
      } catch { abort('unsafe run state') }
    },100)
    try {
      try {
        if (child.pid) started(child.pid)
        child.stdin.end(job.input+'\n')
      } catch { abort('process audit or input failed') }
      await done
      assert(Date.now()<job.until,'turn timeout')
      return JSON.stringify(object(utf8(Buffer.concat(chunks))))
    } finally {
      clearInterval(timer)
      kill()
    }
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}

export async function worker(root:string, seat:string, exe:string, args:string[] = []) {
  assert(root && /^[a-z][a-z0-9_-]*$/.test(seat) && exe && isAbsolute(exe),usage)
  assert(present(exe),'missing local executable')
  accessSync(exe,fs.X_OK)
  const out = resolve(root), config = join(out,'config.json'), result = join(out,'result.json')
  const startup = Date.now()+60000
  while (!present(out,true) || !present(config)) {
    assert(Date.now()<startup,'worker startup timeout')
    await delay(150)
  }
  const raw = text(config)
  const cfg = object(raw)
  assert(cfg.relay === true && cfg.run && cfg.model && Number.isSafeInteger(cfg.deadline) &&
    Number.isSafeInteger(cfg.turnMs) && cfg.turnMs > 0, 'expected a local relay run')
  assert((/^(s1|[if][12]|h[123])$/.test(seat) && cfg.roster.includes(seat)) ||
    (cfg.forkTurns>0 && /^x[123]$/.test(seat)) || /^(v1|r[12]|(blind|judge)-[0-9]+)$/.test(seat),
    'seat not authorized')
  const box = join(out,'mailbox'), dir = join(box,seat)
  let interrupted = false
  const halt = () => { interrupted=true }
  const stopped = () => interrupted || present(result)
  process.on('SIGINT',halt)
  process.on('SIGTERM',halt)
  try {
    while (!stopped()) {
      assert(Date.now()<cfg.deadline,'worker deadline exceeded')
      if (present(box,true) && present(dir,true)) {
        const rounds = readdirSync(dir).filter(s=>/^[1-9][0-9]*$/.test(s)).map(Number).sort((a,b)=>a-b)
        for (const round of rounds) {
          assert(Number.isSafeInteger(round),'invalid round')
          if (stopped()) return
          const job = pending(out,seat,round,cfg)
          if (!job) continue
          const lock = join(job.slot,'.worker.lock')
          const log = join(job.slot,'worker.jsonl')
          // Fail closed on a competing worker. A crashed process leaves its
          // lock for the operator to inspect before a deliberate restart.
          writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600})
          try {
            if (present(log)) assert(lstatSync(log).nlink === 1,'unsafe process log')
            const audit = (event:string, fields:object) => {
              present(log)
              const fd = openSync(log,fs.O_CREAT|fs.O_WRONLY|fs.O_APPEND|fs.O_NOFOLLOW,0o600)
              try {
                const s = fstatSync(fd)
                assert(s.isFile() && s.nlink === 1,'unsafe process log')
                const row = {at:new Date().toISOString(),event,seat,round,id:job.id,session:job.session,
                  epoch:job.epoch,workerPid:process.pid,...fields}
                writeSync(fd,JSON.stringify(row)+'\n')
              } finally { closeSync(fd) }
            }
            const valid = () => {
              assert(text(config)===raw,'configuration changed')
              const current = pending(out,seat,round,cfg)
              return current && current.id===job.id && current.epoch===job.epoch && current.input===job.input
            }
            if (stopped() || !valid()) continue
            const reply = await invoke(job,exe,args,stopped,pid=>audit('start',{pid,requestSha:hash(job.input)}))
            if (stopped()) return
            assert(valid(),'request no longer pending')
            publish(join(job.slot,'reply.json'),reply+'\n')
            audit('published',{replySha:hash(reply)})
          } catch (error) {
            if (stopped()) return
            throw error
          } finally { unlinkSync(lock) }
        }
      }
      await delay(150)
    }
  } finally {
    process.off('SIGINT',halt)
    process.off('SIGTERM',halt)
  }
}

if (import.meta.main) {
  const [out,seat,separator,exe,...args] = process.argv.slice(2)
  if (separator !== '--') { console.error(usage); process.exitCode=2 }
  else worker(out,seat,exe,args).catch(()=>{
    // Never print packet contents, backend diagnostics, arguments or credentials.
    console.error('Worker stopped. Check the local relay, seat, paths, pending request and process limits.')
    process.exitCode=1
  })
}

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync,
  symlinkSync, writeFileSync
} from 'node:fs'
import { dirname, join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Journal } from '../../src/lab/fusion/journal.ts'

// Synthetic journal/relay records and stdin/stdout programs. No model is used.
function fixture(t:TestContext, turnMs=15000) {
  const tmp = mkdtempSync(join(process.cwd(),'.worker-test-'))
  const root = join(tmp,'out')
  const file = (...p:string[])=>join(root,...p)
  const put = (p:string,value:unknown)=>{
    mkdirSync(dirname(p),{recursive:true})
    writeFileSync(p,JSON.stringify(value))
  }
  const cfg = {relay:true,run:randomUUID(),model:'fixture',roster:['h1','h2'],forkTurns:0,
    deadline:Date.now()+30000,turnMs}
  put(file('config.json'),cfg)
  const j = new Journal(file('journal.sqlite'),cfg.run,10)
  t.after(()=>{ j.close(); rmSync(tmp,{recursive:true,force:true}) })
  const finish = ()=>put(file('result.json'),{pass:false})
  function add(round=1,seat='h1') {
    const native = file('native',seat,String(round))
    const slot = file('mailbox',seat,String(round))
    const key = seat+'/'+round
    const input = {seat,round,task:'private-'+seat}
    const token = j.claim({seat,round,key,input,path:native})
    const id = randomUUID(), packet = {...input,packet_id:id}
    const b = {session:'math-'+randomUUID(),inputId:id,url:'http://127.0.0.1:25738/v1',
      model:cfg.model,input:JSON.stringify(packet)}
    const ack = {http:202,contract:'1',at:new Date().toISOString(),value:{accepted:true,inputId:id,mode:'turn'}}
    put(join(native,'request.json'),b)
    const request = join(slot,'request.json')
    put(request,packet)
    j.checkpoint(token,{binding:b,ack})
    function event(type='bound') {
      appendFileSync(file('mailbox','traffic.jsonl'),JSON.stringify({data:{id,type,slot:key}})+'\n')
    }
    return {id,request,reply:join(slot,'reply.json'),audit:join(slot,'worker.jsonl'),event,
      revoke:()=>j.release(token,'test interruption')}
  }
  function run(script:string,seat='h1',exe=process.execPath) {
    const cli = join(dirname(t.filePath!),'../../scripts/fusion-worker.ts')
    const child = spawn(process.execPath,[cli,root,seat,'--',exe,'-e',script,'$(exit 99)'],{
      env:{TMPDIR:tmp,PERI_SWARM_API_KEY:'secret',OPENAI_API_KEY:'secret',EXTRA_SECRET:'secret'},
      stdio:['ignore','pipe','pipe'],timeout:8000
    })
    let output=''
    child.stdout.on('data',chunk=>output+=chunk)
    child.stderr.on('data',chunk=>output+=chunk)
    t.after(()=>{if(child.exitCode===null)child.kill()})
    return new Promise<number|null>((resolve,reject)=>{
      child.on('error',reject)
      child.on('close',code=>{
        if (/secret|private-|backend detail/.test(output)) reject(Error('worker leaked data'))
        else resolve(code)
      })
    })
  }
  return {tmp,add,run,finish,file,put}
}

async function waitFor(file:string) {
  for (let i=0;i<150;i++) {
    if (existsSync(file)) return
    await delay(25)
  }
  assert.fail('worker did not publish '+file)
}

const echo = `
  const fs = require('node:fs');
  const raw = fs.readFileSync(0,'utf8');
  const request = JSON.parse(raw);
  if (raw !== JSON.stringify(request)+'\\n' || request.task!=='private-h1') process.exit(3);
  if (process.argv[1]!=='$(exit 99)' || Object.keys(process.env).some(k=>/SECRET|KEY/.test(k))) process.exit(4);
  if (process.cwd() !== process.env.HOME || process.env.TMPDIR !== process.cwd() || fs.readdirSync('.').length) process.exit(5);
  fs.writeFileSync('private','ignored');
  console.error('backend detail');
  console.log(JSON.stringify({round:request.round, id:request.packet_id, cwd:process.cwd(), pid:process.pid}))
`

test('worker CLI delivers only bound requests to separate fresh local processes, with no inherited secrets',async t=>{
  const f=fixture(t), first=f.add(), other=f.add(1,'h2')
  other.event()
  const running=f.run(echo)
  await delay(350)
  assert(!existsSync(first.audit) && !existsSync(other.audit))
  first.event()
  await waitFor(first.reply)
  const second=f.add(2)
  second.event()
  await waitFor(second.reply)
  f.finish()
  assert.equal(await running,0)
  const replies = [first,second].map((r,i)=>{
    const data=JSON.parse(readFileSync(r.reply,'utf8'))
    assert.equal(data.round,i+1)
    assert.equal(data.id,r.id)
    assert(!existsSync(data.cwd))
    const audit=readFileSync(r.audit,'utf8')
    assert.doesNotMatch(audit,/private-|secret/)
    const rows=audit.trim().split('\n').map(line=>JSON.parse(line))
    assert.deepEqual(rows.map(e=>e.event),['start','published'])
    assert.equal(rows[0].pid,data.pid)
    return data
  })
  assert.notEqual(replies[0].cwd,replies[1].cwd)
  assert.notEqual(replies[0].pid,replies[1].pid)
  assert(!existsSync(other.reply))
})

test('worker rejects traversal, unassigned seats, symlinks, nonabsolute commands and changed requests',async t=>{
  const f=fixture(t), slot=f.add()
  slot.event()
  const fake=join(f.tmp,'program')
  symlinkSync(process.execPath,fake)
  for (const [seat,exe] of [['../h1',process.execPath],['h3',process.execPath],
    ['x1',process.execPath],['h1','node'],['h1',fake]]) {
    assert.equal(await f.run(echo,seat,exe),1)
  }
  const target = join(f.tmp,'actual')
  writeFileSync(target,readFileSync(slot.request))
  rmSync(slot.request)
  symlinkSync(target,slot.request)
  assert.equal(await f.run(echo),1)
  rmSync(slot.request)
  f.put(slot.request,{...JSON.parse(readFileSync(target,'utf8')),task:'wrong'})
  assert.equal(await f.run(echo),1)
  assert(!existsSync(slot.reply) && !existsSync(slot.audit))
})

test('worker rejects malformed, excessive, multiple and nonobject replies without publishing',async t=>{
  const f=fixture(t), slot=f.add()
  slot.event()
  for (const script of [
    'console.log("broken")','console.log("[]")','console.log("{} {}")',
    'console.log("x".repeat(1100000))','console.error("x".repeat(66000)); console.log("{}")',
    'console.log("{}"); process.exit(3)'
  ]) {
    assert.equal(await f.run(script),1)
    assert(!existsSync(slot.reply))
  }
})

test('competing worker and late result cannot overwrite the first reply',async t=>{
  const f=fixture(t), slot=f.add()
  slot.event()
  const first=f.run('setTimeout(()=>console.log("{}"),750)')
  await waitFor(slot.audit)
  assert.equal(await f.run(echo),1)
  f.put(slot.reply,{prior:true})
  assert.equal(await first,1)
  assert.deepEqual(JSON.parse(readFileSync(slot.reply,'utf8')),{prior:true})
})

test('worker stops an active process at the run result or turn timeout',async t=>{
  const f=fixture(t), slot=f.add()
  slot.event()
  const running=f.run('setInterval(()=>{},1000)')
  await waitFor(slot.audit)
  f.finish()
  assert.equal(await running,0)
  assert(!existsSync(slot.reply))
  const g=fixture(t,1200), second=g.add()
  second.event()
  assert.equal(await g.run('setInterval(()=>{},1000)'),1)
  assert(existsSync(second.audit) && !existsSync(second.reply))
})

test('released leases, closed relay slots and existing replies never reach the backend',async t=>{
  const f=fixture(t), first=f.add(), second=f.add(2), third=f.add(3)
  first.event()
  first.revoke()
  second.event()
  second.event('sent')
  third.event()
  f.put(third.reply,{prior:true})
  const running=f.run(echo)
  await delay(400)
  f.finish()
  assert.equal(await running,0)
  for (const r of [first,second,third]) assert(!existsSync(r.audit))
})

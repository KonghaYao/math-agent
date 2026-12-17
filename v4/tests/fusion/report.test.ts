import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test, {type TestContext} from 'node:test'
import { report } from '../../scripts/fusion-report.ts'
import { Journal } from '../../src/lab/fusion/journal.ts'
import { save, sha } from '../../src/lab/fusion/mini.ts'

// Synthetic transport fixture only. No Mini requests are issued by this test.
function fixture(t: TestContext) {
  const root = mkdtempSync(join(process.cwd(),'.fusion-report-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const path = (...names:string[]) => join(root,...names)
  const read = (...names:string[]) => readFileSync(path(...names),'utf8')
  const config = {run:'fixture',arm:'B',model:'test-model',turns:2,budget:6,roster:['s1','h1'],forkTurns:0}
  save(path('config.json'),config)
  const journal = new Journal(path('journal.sqlite'),config.run,config.budget)
  journal.save({fingerprint:sha(JSON.stringify(config))})
  function complete(seat:string,round:number, cost=1) {
    const dir = path('native',seat,String(round))
    const packet = {text:'private-fixture-body'}
    const lease = journal.claim({seat,round,key:seat+'/'+round,path:dir,input:packet,cost})
    const inputId = randomUUID(), session = 'math-'+randomUUID(), turn = 'turn_input_'+inputId
    const input = JSON.stringify({...packet,packet_id:inputId})
    const binding = {session,inputId,input,url:'http://127.0.0.1:25740/v1',model:config.model}
    const response = (value:unknown,http=200,ms=0) => ({value,http,at:new Date(1000+ms).toISOString(),contract:'1'})
    const opened = response({id:session,environment:{type:'none'},agent:{model:config.model}})
    const ack = response({accepted:true,inputId,mode:'turn'},202)
    const terminal = response({status:'completed',id:turn,session_id:session},200,200)
    const answer = '{"secret":"private-answer"}'
    const message = {type:'message',turn_id:turn,status:'completed'}
    const items = [response({has_more:false,data:[
      {...message,role:'user',content:[{type:'input_text',text:input}]},
      {...message,role:'assistant',phase:'final_answer',content:[{type:'output_text',text:answer}]}
    ]})]
    const raw = {binding,created:opened,ack,terminal,session:opened,reread:terminal,items}
    save(join(dir,'request.json'),binding)
    const digest = sha(JSON.stringify(raw))
    save(join(dir,'proof.json'),{...raw,digest})
    journal.checkpoint(lease,{binding,created:opened,ack,proofDigest:digest})
    journal.settle(lease,{session,turn,answer,usage:null})
  }
  complete('s1',1,2)
  complete('h1',1)
  const request = {seat:'blind-1',round:2,key:'blind-1/2',path:path('native','blind-1','2'),input:{role:'blind'}}
  journal.release(journal.claim(request),'offline')
  journal.release(journal.claim(request),'still offline')
  journal.event('check',{seat:'s1',round:1,digest:'a',evidence:{status:'compile_failed'}})
  journal.event('check',{seat:'h1',round:1,digest:'b',evidence:{status:'pass'}})
  const outcome = {pass:false,reason:'no_candidate',kernel:'not_run',reviews:{v1:'not_run',r1:'not_run',r2:'not_run'},replay:'not_run'}
  journal.event('completed',{outcome,remaining:journal.remaining()})
  journal.close()
  save(path('result.json'),{outcome,checks:2,compiled:1,submissions:0,material:{actions:2,pairs:0},fork:null})
  return {root,path,read}
}

test('offline report checks receipts, groups by native seat round, preserves source bytes', t => {
  const {root,path,read} = fixture(t)
  const files = ['journal.sqlite','config.json','result.json','native/s1/1/request.json','native/s1/1/proof.json']
  const digests = () => files.map(f=>sha(readFileSync(path(f))))
  const before = digests()
  assert.deepEqual(report(root),{calls:3,verified:2,missing:1,billed:4,remaining:2,rounds:[1,2]})
  const md = read('reports','INDEX.md')
  assert.match(md,/独立模型上下文 \| 未知/)
  assert.match(md,/盲反审 \| 1 \| 1 \| 0 \| 0 \| 1 \| 1/)
  assert.match(md,/受理至完成峰值（核实子集） \| 2/)
  assert.match(md,/未执行 \| 未执行 \| 未执行 \| 未执行 \| 未执行/)
  assert.match(md,/round-2.md/)
  const first = read('reports','round-1.md')
  assert.match(first,/native\/s1\/1\/proof.json/)
  assert.match(first,/turn_input_/)
  assert.match(first,/compile_failed/)
  assert.match(read('reports','round-2.md'),/缺请求/)
  const board = read('reports','dashboard.html')
  assert.match(board,/round-1.md/)
  assert.doesNotMatch(md+first+board,/private-|<script|https?:\/\//)
  assert.deepEqual(digests(),before)
})

test('CLI accepts operator context counts, does not treat missing result or changed proof as success', t => {
  const {root,path,read} = fixture(t)
  rmSync(path('result.json'))
  writeFileSync(path('native','s1','1','proof.json'),'{}')
  const cli = spawnSync(process.execPath,[join(dirname(t.filePath!),'../../scripts/fusion-report.ts'),root,'--contexts','7'],
    {encoding:'utf8',cwd:root})
  assert.equal(cli.status,0,cli.stderr)
  assert.equal(JSON.parse(cli.stdout).verified,1)
  assert.match(read('reports','INDEX.md'),/7（操作员确认）/)
  assert.match(read('reports','INDEX.md'),/缺少可用的 result/)
  assert.match(read('reports','round-1.md'),/不匹配/)
  assert.throws(()=>report(root,-1),/invalid contexts/)
})

test('invalid ledger hashes and redirected report directories fail closed', t => {
  const {root,path} = fixture(t)
  symlinkSync(path('native'),path('reports'),'dir')
  assert.throws(()=>report(root), /ordinary directory/)
  const db = new DatabaseSync(path('journal.sqlite'))
  try { db.exec("DROP TRIGGER immutable_update; UPDATE entries SET digest='bad' WHERE id=1") }
  finally { db.close() }
  assert.throws(()=>report(root), /digest mismatch/)
})

test('a rewritten receipt with a fresh outer digest cannot override the stored checkpoint', t => {
  const {root,path,read} = fixture(t)
  const name = 'native/h1/1/proof.json'
  const proof = JSON.parse(read(name))
  delete proof.digest
  proof.reread.at = new Date(3000).toISOString()
  save(path(name),{...proof,digest:sha(JSON.stringify(proof))})
  save(path('result.json'),{outcome:{pass:true,reason:'accepted'}})
  assert.equal(report(root).verified,1)
  assert.match(read('reports','INDEX.md'),/结果文件与账本完成事件不一致/)
})

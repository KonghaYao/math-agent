import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import test, {type TestContext} from 'node:test'
import {put, sha} from '../../v6/src/store.ts'
import {deliver, verifyReceipt} from '../src/mini.ts'

// Synthetic, offline v4 records. The two assistant messages deliberately
// reproduce the historical commentary + final_answer parsing case.
function fixture(t:TestContext) {
  const dir = mkdtempSync(join(process.cwd(),'.math-v7-mini-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const at = new Date().toISOString()
  const p = {key:'research/7',actor:'writer-a',prompt:'Read the assigned files.',deadline:Date.parse(at)+60_000}
  const o = {model:'model',filesUrl:'http://127.0.0.1:7391/mcp'}
  const key = sha(JSON.stringify(['v7',p.key,p.actor,p.prompt,p.deadline,o.model,o.filesUrl]))
  const folder = join(dir,sha(p.key)), step = join(folder,'steps/000001')
  const session = {id:'math-'+randomUUID(),model:o.model,base:'http://127.0.0.1:7351/v1',at}
  const projection = {
    id:session.id,logicalId:session.id,object:'agent.session',rootSessionId:'private-root',
    agent:{id:'root',model:o.model,toolCount:1},environment:{type:'none'},
    sandboxAbsent:true,noVaults:true,status:'idle',lastItemSeq:0
  }
  const created = {at,contract:'1',code:201,value:{...projection,created:true}}
  const inputId = randomUUID(), turn = 'turn_input_'+inputId
  const user = 'itim_input_'+inputId
  const req = {previous:sha(JSON.stringify([session,created])),key,inputId,input:p.prompt,at}
  const ack = {at,code:202,contract:'1',value:{inputId,accepted:true,mode:'turn',disposition:'inserted',lastItemSeq:1}}
  const terminal = {at,code:200,contract:'1',value:{
    id:turn,object:'agent.session.turn',session_id:session.id,agent_id:'root',subagent_id:null,
    status:'completed',completed_at:Date.parse(at),error:null
  }}
  const rows = [
    {seq:1,id:user,kind:'message',role:'user',inputId,text:p.prompt},
    {seq:2,id:'a',kind:'message',role:'assistant',text:'Working.',complete:true},
    {seq:3,id:'b',kind:'message',role:'assistant',text:'Done.',complete:true}
  ]
  const messages = rows.map((r,i) => ({id:r.id,role:r.role,turn_id:turn,status:'completed',
    phase:[null,'commentary','final_answer'][i],content:[{type:i?'output_text':'input_text',text:r.text}]}))
  const page = {at,code:200,contract:'1',logicalId:session.id,order:'asc',last:3,more:false,next:null,rows,messages}
  const proof = {terminal,final:{at,code:200,contract:'1',value:{...projection,lastItemSeq:3}},pages:[page]}
  put(join(folder,'binding.json'),{key,base:session.base})
  put(join(folder,'session.json'),session)
  put(join(folder,'created.json'),created)
  put(join(step,'request.json'),req)
  put(join(step,'ack.json'),ack)
  function seal() {
    const digest = sha(JSON.stringify([req,ack,proof]))
    writeFileSync(join(step,'proof.json'),JSON.stringify({...proof,digest}))
    return digest
  }
  return {dir,p,o,folder,step,seal,proof,page,inputId,session,turn,key,ack}
}

test('Mini verifies one final answer, rereads without credentials and enforces one writer',async t => {
  const {dir,p,o,folder,seal,inputId,session,turn} = fixture(t)
  const digest = seal()
  const expected = {key:p.key,actor:p.actor,session:session.id,turn,text:'Done.',inputId,digest,
    receivedAt:Date.parse(session.at),rootSessionId:'private-root',
    usage:{calls:null,model_calls:null,coverage:'unknown',total_tokens:null}}
  assert.deepEqual(verifyReceipt(dir,p,o),expected)
  assert.deepEqual(await deliver(dir,p,o),expected)
  const db = new DatabaseSync(join(folder,'writer.sqlite'))
  try {
    db.exec('BEGIN IMMEDIATE')
    await assert.rejects(deliver(dir,p,o),/locked/)
  } finally {db.close()}
  assert.deepEqual(await deliver(dir,p,o),expected)
})

test('Mini projects only aggregate token coverage and keeps partial or absent values explicit',t => {
  const {dir,p,o,proof,seal} = fixture(t)
  const inspect = (usage:unknown) => {
    Object.assign(proof.terminal.value,{usage})
    seal()
    return verifyReceipt(dir,p,o).usage
  }
  const partial = {calls:1,model_calls:3,coverage:'partial',total_tokens:101}
  assert.deepEqual(inspect({...partial,request_ids:['private'],children:[{total_tokens:900}]}),partial)
  assert.deepEqual(inspect({calls:0,model_calls:1,coverage:'none'}),
    {calls:0,model_calls:1,coverage:'none',total_tokens:null})
  assert.deepEqual(inspect({coverage:'complete',total_tokens:-1}),
    {calls:null,model_calls:null,coverage:'unknown',total_tokens:null})
  const complete = {calls:2,model_calls:2,coverage:'complete',total_tokens:8}
  assert.deepEqual(inspect(complete),complete)
})

test('Mini never treats an acknowledgement, missing final or duplicate final as completion',t => {
  const {dir,p,o,seal,page,proof} = fixture(t)
  assert.throws(() => verifyReceipt(dir,p,o),/missing completed turn/)
  page.messages[2]!.phase = 'commentary'
  seal()
  assert.throws(() => verifyReceipt(dir,p,o),/expected one user/)
  page.messages[1]!.phase = page.messages[2]!.phase = 'final_answer'
  seal()
  assert.throws(() => verifyReceipt(dir,p,o),/expected one user/)
  page.messages[1]!.phase = 'commentary'
  proof.terminal.value.status = 'in_progress'
  seal()
  assert.throws(() => verifyReceipt(dir,p,o),/did not complete/)
  proof.terminal.value.status = 'completed'
  page.at = new Date(p.deadline+1).toISOString()
  seal()
  assert.throws(() => verifyReceipt(dir,p,o),/late or inconsistent/)
})

test('Mini binds actor, prompt, model, MCP endpoint, deadline, step count and raw evidence',async t => {
  const {dir,p,o,seal,folder,page} = fixture(t)
  seal()
  for (const patch of [{actor:'other'}, {prompt:p.prompt+' '}, {deadline:p.deadline+1}]) {
    await assert.rejects(deliver(dir,{...p,...patch},o),/drift|mismatch/)
  }
  assert.throws(() => verifyReceipt(dir,p,{...o,model:'different'}),/drift|mismatch/)
  assert.throws(() => verifyReceipt(dir,p,{...o,filesUrl:o.filesUrl+'2'}),/drift|mismatch/)
  page.rows[2]!.text = 'Different!'
  seal()
  assert.throws(() => verifyReceipt(dir,p,o),/raw\/projected/)
  put(join(folder,'steps/000002/request.json'),{})
  assert.throws(() => verifyReceipt(dir,p,o),/extra Mini step/)
})

test('Mini denies expired new work, remote MCP, ambiguous addresses and inline secrets',async t => {
  const {dir,p,o} = fixture(t)
  await assert.rejects(deliver(dir,{...p,key:'expired',deadline:1},o),/expired/)
  for (const filesUrl of ['https://files.invalid/mcp','http://user:pw@127.0.0.1:81/mcp',
    'http://127.0.0.1:81/mcp?token=secret','http://localhost:81/mcp','http://127.0.0.1:81/../mcp','']) {
    await assert.rejects(deliver(dir,p,{...o,filesUrl}),/invalid Mini|loopback/)
  }
})

async function runSdk(t:TestContext,fresh:boolean) {
  const {dir,p,o,folder,step,inputId,session,turn,key,ack,proof,page} = fixture(t)
  if (fresh) {
    rmSync(join(folder,'steps'),{recursive:true})
    rmSync(join(folder,'created.json'))
  } else rmSync(join(step,'ack.json'))
  const path = session.base+'/agents/sessions/'+session.id
  const final = {...proof.final.value,sandbox:null,vault_ids:[]}
  const idle = {...final,lastItemSeq:0}
  const items = page.rows.map(r => ({seq:r.seq,itemId:r.id,kind:r.kind,source:{agentId:'root'},payload:r}))
  const data = page.messages.map(m => ({...m,type:'message'}))
  const replies = [
    ...(fresh ? [
      [session.base+'/agents/sessions',201,{...idle,created:true}],[path,200,idle]
    ] : [
      [path,200,{...final,status:'in_progress',lastItemSeq:1}],
      [path+'/items?order=asc&limit=1&afterSeq=0',200,{items:[items[0]]}]
    ]),
    [path+'/events',202,{...ack.value,disposition:fresh?'inserted':'existing'}],
    [path+'/turns/'+turn,200,proof.terminal.value],
    [path,200,final],
    [path+'/items?order=asc&limit=50&afterSeq=0',200,
      {items,data,logicalId:session.id,order:'asc',lastItemSeq:3,hasMore:false,nextCursor:null}]
  ]
  // Install a transport double BEFORE loading the SDK inside a disposable
  // worker. Any unplanned request fails this test.
  const mock = new Worker(`
    const assert = require('node:assert/strict')
    const {workerData:d} = require('node:worker_threads')
    globalThis.fetch = async (url,opts) => {
      let [expected,status,value] = d.replies.shift()
      const req = new Request(url,opts)
      assert.equal(req.url,expected)
      if (status===201) {
        assert.equal(req.method,'POST')
        assert.deepEqual(await req.json(),{
          logicalId:value.id,environment:{type:'none'},agent:{model:d.job.options.model,tools:[
            {type:'mcp',server_label:'case_files',transport:{type:'http',server_url:d.job.options.filesUrl},
             allowed_tools:['read_text_file','list_directory'],require_approval:'never',defer_loading:false}
          ]}
        })
      } else if (status===202) {
        assert.equal(req.method,'POST')
        const body = await req.json()
        if (d.fresh) {
          assert.notEqual(body.inputId,d.inputId)
          const replace = o => JSON.parse(JSON.stringify(o).replaceAll(d.inputId,body.inputId))
          value = replace(value)
          d.replies = replace(d.replies)
          d.inputId = body.inputId
        }
        assert.equal(req.headers.get('Idempotency-Key'),d.inputId)
        assert.deepEqual(body,{inputId:d.inputId,text:d.job.packet.prompt})
      } else assert.equal(req.method,'GET')
      return Response.json(value,{status,headers:{'x-peri-swarm-contract':'1'}})
    }
    import(d.module)
  `,{eval:true,execArgv:[],
    workerData:{kind:'math-agent-v7:mini-turn',job:{folder,key,packet:p,options:o},
      inputId,replies,fresh,module:new URL('../src/mini.ts',import.meta.url).href},
    env:{PERI_SWARM_BASE_URL:session.base,PERI_SWARM_API_KEY:'mock-only',PERI_MCP_FILES_URL:o.filesUrl}})
  const status = once(mock,'message')
  const [exit] = await once(mock,'exit')
  assert.equal(exit,0)
  assert.equal((await status)[0],'complete')
  const receipt = verifyReceipt(dir,p,o)
  assert.equal(receipt.inputId===inputId,!fresh)
  assert.equal(receipt.text,'Done.')
}

test('v4 SDK creates an empty root with the single read-only file tool server',t => runSdk(t,true))
test('v4 SDK reconciles a lost acknowledgement with the original inputId and text',t => runSdk(t,false))

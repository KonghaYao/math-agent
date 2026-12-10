// Offline replay for recorded case directories. Run with Node 24 from the case directory.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {basename,dirname,join,relative,resolve,sep} from 'node:path'
import {execFileSync} from 'node:child_process'
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {verify} from './check.ts'
import {hash,json,history,read,sha} from './record.ts'

type Report=ReturnType<typeof verify>
type Job={path:string,source:string,result:Report,key:string}
const here=import.meta.dirname
const usage='node ../tools/replay.ts [--cache EXTERNAL_DIR] [--sealed] [--jobs 1|2|3]'
const stable=({at,...rest}:Report)=>rest

// Pass immutable source and result snapshots to workers. Do not consume check slots.
if(!isMainThread){
  const {source,result}=workerData as Job
  const actual=verify(source,result.lemma)
  assert.deepEqual(stable(actual),stable(result))
  parentPort!.postMessage(stable(actual))
}else{
  main().catch(e=>{console.error(e instanceof Error?e.message:String(e));process.exitCode=1})
}

function external(path:string){
  // Resolve existing ancestors before creating anything, including symlinked parents.
  let ancestor=resolve(path)
  while(!fs.existsSync(ancestor))ancestor=dirname(ancestor)
  const dest=resolve(fs.realpathSync(ancestor),relative(ancestor,resolve(path)))
  const rel=relative(fs.realpathSync(join(here,'../../..')),dest)
  assert(rel==='..'||rel.startsWith('..'+sep),'cache must be outside the repository')
  fs.mkdirSync(dest,{recursive:true})
  return dest
}

function scan(root:string,found:string[]){
  if(!fs.existsSync(root))return
  assert(!fs.lstatSync(root).isSymbolicLink(),root)
  for(const ent of fs.readdirSync(root,{withFileTypes:true})){
    const path=join(root,ent.name)
    assert(!ent.isSymbolicLink(),'unexpected symlink '+path)
    if(ent.name==='checks'){
      assert(ent.isDirectory(),path)
      found.push(root)
    }else if(ent.isDirectory())scan(path,found)
    else assert(ent.name!=='result.json','misplaced report '+path)
  }
}

function run(job:Job):Promise<Omit<Report,'at'>>{
  return new Promise((ok,fail)=>{
    const worker=new Worker(import.meta.filename,{workerData:job})
    let result:Omit<Report,'at'>|undefined
    worker.once('message',v=>{result=v})
    worker.once('error',fail)
    worker.once('exit',code=>code===0&&result?ok(result):fail(Error('worker exited '+code)))
  })
}

async function main(){
  let cache='',sealed=false,limit=3
  const args=process.argv.slice(2)
  while(args.length){
    const arg=args.shift()
    if(arg==='--help'){console.log(usage);return}
    if(arg==='--sealed')sealed=true
    else if(arg==='--cache'&&args[0])cache=external(args.shift()!)
    else if(arg==='--jobs'&&/^[123]$/.test(args[0]))limit=Number(args.shift())
    else throw Error(usage)
  }
  const caseId=basename(process.cwd())
  assert(/^\d+$/.test(caseId),'run from the numbered case directory')
  const target=hash('public/Problem.lean')
  assert.equal(read('private/target.sha').trim(),target,'target hash mismatch')
  const lean=resolve(process.env.LEAN||join(here,'../../../tmp/lean-4.24.0-linux/bin/lean'))
  const version=execFileSync(lean,['--version'],{encoding:'utf8'}).trim()
  assert.match(version,/version 4\.24\.0[,)]/)
  const tools=Object.fromEntries(['check.ts','../verify/Audit.lean','record.ts','replay.ts'].map(f=>[f,hash(join(here,f))]))
  const fingerprint={tools,caseId,target,version,binary:hash(lean)}
  const ledger=history()
  assert(ledger.length,'missing or empty events.jsonl')
  const ledgerFiles=new Set<string>(),actions=new Set<string>()
  for(const row of ledger){
    const pair=JSON.stringify([row.id,row.action])
    assert(!actions.has(pair),'duplicate ledger action '+pair)
    actions.add(pair)
    for(const p of Object.keys(row.files))ledgerFiles.add(resolve(p))
  }
  const owners:string[]=[],jobs:Job[]=[],unsealed:string[]=[],fullPass:string[]=[],lemmaPass:string[]=[]
  for(const root of ['runs','candidates','recovery'])scan(root,owners)
  for(const owner of owners.sort()){
    const path=join(owner,'checks')
    const slots=fs.readdirSync(path).sort()
    const isA=/^runs\/a\d+$/i.test(owner)
    assert(slots.length>0&&slots.length<=(isA?1:owner.startsWith('recovery/ext-')?8:4),'invalid check count '+path)
    let last:Report|undefined
    for(const [idx,slot] of slots.entries()){
      assert.equal(slot,String(idx+1),'nonconsecutive checks '+path)
      const dir=join(path,slot)
      assert(fs.lstatSync(dir).isDirectory(),dir)
      assert.deepEqual(fs.readdirSync(dir).sort(),owner.startsWith('recovery/')&&fs.existsSync(join(dir,'notes.md'))?['Work.lean','notes.md','result.json']:['Work.lean','result.json'],dir)
      const src=join(dir,'Work.lean'),report=join(dir,'result.json')
      for(const p of [src,report]){
        assert(fs.lstatSync(p).isFile(),p)
        if(!ledgerFiles.has(resolve(p)))unsealed.push(p)
      }
      const source=read(src),result:Report=json(report)
      assert.equal(result.source,hash(src),'source mismatch '+dir)
      assert.equal(result.target,target,'target mismatch '+dir)
      assert.equal(typeof result.lemma,'string',dir)
      assert.equal(new Date(result.at).toISOString(),result.at,dir)
      if(owner.startsWith('runs/')){
        assert.equal(result.lemma,'','solver check must verify the full target '+dir)
        assert(!last?.pass,'solver continued after success '+dir)
      }
      if(owner.startsWith('candidates/'))assert(result.lemma,'candidate requires a named lemma '+dir)
      if(result.pass){
        assert.equal(result.graph[0]?.name,result.lemma||'solution','wrong root '+dir)
        ;(result.lemma?lemmaPass:fullPass).push(dir)
      }
      const key=sha(JSON.stringify({...fingerprint,report:hash(report),source:hash(src)}))
      jobs.push({path:dir,source,result,key})
      last=result
    }
    if(sealed){
      assert.equal(hash(join(owner,'Work.lean')),last!.source,'final working copy differs '+owner)
      const meta=join(owner,'meta.json')
      if(owner.startsWith('candidates/')&&fs.existsSync(meta))
        assert.equal(json(meta).name,last!.lemma,'candidate name mismatch '+owner)
    }
  }
  if(sealed){
    assert.deepEqual(unsealed,[],'ledger missing checks: '+unsealed.join(', '))
    for(const row of ledger)if(row.group==='solver'&&row.action==='received')
      assert(owners.includes(join('runs',row.id)),'missing received run '+row.id)
  }
  let cursor=0,cached=0,replayed=0
  const failures:{path:string,error:string}[]=[]
  async function consume(){
    while(cursor<jobs.length){
      const job=jobs[cursor++]
      try{
        const file=join(cache,job.key+'.json')
        if(cache&&fs.existsSync(file)){
          assert(fs.lstatSync(file).isFile(),file)
          assert.deepEqual(json(file),stable(job.result))
          cached++
        }else{
          const actual=await run(job)
          replayed++
          if(cache){
            const tmp=file+'.'+process.pid+'-'+cursor+'-'+replayed
            fs.writeFileSync(tmp,JSON.stringify(actual),{flag:'wx',mode:0o600})
            fs.renameSync(tmp,file)
          }
        }
      }catch(e){failures.push({path:job.path,error:String(e)})}
    }
  }
  await Promise.all(Array.from({length:limit},consume))
  console.log(JSON.stringify({ok:!failures.length,sealed,caseId,target,version,tools,
    ledgerRecords:ledger.length,ledgerHead:sha(JSON.stringify(ledger.at(-1))+'\n'),
    directories:owners.length,checks:jobs.length,replayed,cached,unsealed,
    fullChecks:jobs.filter(j=>!j.result.lemma).length,lemmaChecks:jobs.filter(j=>j.result.lemma).length,
    fullPass,lemmaPass,failures},null,2))
  if(failures.length)process.exitCode=1
}

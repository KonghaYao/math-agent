import {readFileSync,writeFileSync,mkdirSync,linkSync,unlinkSync,existsSync,readdirSync,statSync} from 'node:fs'
import {join,dirname} from 'node:path'
import {createHash,randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
export const raw=(p:string)=>readFileSync(p,'utf8')
export const read=(p:string)=>JSON.parse(raw(p))
export const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex')
export const hash=(p:string)=>sha(readFileSync(p))
export const str=(o:any)=>JSON.stringify(o,null,2)+'\n'
export function keep(p:string,body:string){
  mkdirSync(dirname(p),{recursive:true})
  if(existsSync(p)){assert.equal(raw(p),body,'Changed '+p);return}
  const tmp=p+'.'+randomUUID()
  writeFileSync(tmp,body,{flag:'wx',flush:true,mode:0o600})
  try{linkSync(tmp,p)}finally{unlinkSync(tmp)}
}
export const put=(p:string,o:any)=>keep(p,str(o))
export function pins(paths:string[]){return Object.fromEntries(paths.map(f=>[f,hash(f)]))}
export function checkpins(data:any){
  for(const [f,h] of Object.entries(data))assert.equal(hash(f),h,'Digest mismatch '+f)
}
export function events(dir:string){
  const f=dir+'/events.jsonl'
  const rows=existsSync(f)?raw(f).trim().split('\n').map(s=>JSON.parse(s)):[]
  let prior='0'
  for(const [i,{digest,...r}] of rows.entries()){
    assert.equal(digest,sha(JSON.stringify(r)));assert.equal(r.prev,prior);assert.equal(r.seq,i+1);prior=digest
  }
  return rows
}
// Single control writer. Per-trial receipt directories are disjoint across seats.
export function record(dir:string,type:string,payload:any){
  const log=events(dir),id=type+'/'+payload.key
  const old=log.find(r=>r.id===id)
  if(old){assert.deepEqual(old.payload,payload);return}
  const data={seq:log.length+1,prev:log.at(-1)?.digest??'0',id,at:Date.now(),type,payload}
  writeFileSync(dir+'/events.jsonl',JSON.stringify({...data,digest:sha(JSON.stringify(data))})+'\n',{flag:'a',flush:true})
}
export function writeBound(dir:string,f:string,data:any){
  put(dir+'/'+f,data)
  record(dir,'seal',{key:f,digest:hash(dir+'/'+f)})
}
export function init(name:string){
  assert(/^[A-Za-z0-9_-]+$/.test(name))
  const dir='runs/'+name,root='cases/'+name
  const meta=read(dir+'/freeze.json')
  checkpins(meta.pins)
  const log=events(dir)
  for(const r of log)if(r.type==='seal')assert.equal(hash(dir+'/'+r.payload.key),r.payload.digest)
  const problem=raw(root+'/public/Problem.lean'),task=raw(root+'/public/TASK.md')
  return {dir,meta,problem,task}
}
export function issue(dir:string,seat:string,body:any,minutes=10){
  const id=read(dir+'/freeze.json').run+'/'+seat
  const file='box/'+seat+'/request.json'
  const sent=existsSync(dir+'/'+file)?read(dir+'/'+file).sent:Date.now()
  writeBound(dir,file,{id,sent,deadline:sent+60000*minutes,...body})
  console.log('DISPATCH',dir+'/'+file)
}
export function collect(dir:string,seat:string){
  const base=dir+'/box/'+seat,req=read(base+'/request.json'),reply=base+'/response.json'
  const manifest=pins(readdirSync(base,{recursive:true,encoding:'utf8'}).sort().map(f=>base+'/'+f).filter(f=>statSync(f).isFile()&&!f.endsWith('/scratch.lean')))
  let result=null,status='missing',at=null
  if(existsSync(reply)){
    at=statSync(reply).mtimeMs
    if(at<req.sent-10||at>req.deadline)status='clock'
    else try{
      const x=read(reply)
      if(x.id!==req.id)throw Error('id')
      result=x;status='delivered'
    }catch{status='protocol'}
  }else assert(Date.now()>=req.deadline,'Pending '+seat)
  record(dir,'reply',{key:seat,status,at,manifest})
  return result
}
export const versions=['src/store.ts','src/protocol.ts','src/contracts.ts','src/open.ts','PROTOCOL.md']

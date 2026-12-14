// Local experimentation only. No verdict from this file can accept a proof.
import {mkdirSync,readdirSync,existsSync,writeFileSync,readFileSync,rmSync,mkdtempSync,lstatSync} from 'node:fs'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {hash,sha,put,raw,read} from './store.ts'
const [job,seat,file='scratch.lean']=process.argv.slice(2)
assert([job,seat].every(s=>/^[A-Za-z0-9_-]+$/.test(s))&&/^[A-Za-z0-9_-]+\.lean$/.test(file))
const box='runs/'+job+'/box/'+seat
const req=read(box+'/request.json'),cap=req.limit
const lean=process.env.LEAN!
assert(lean?.startsWith('/')&&Number.isSafeInteger(cap)&&Date.now()<req.deadline&&!existsSync(box+'/response.json'))
assert(lstatSync(box+'/'+file).isFile())
const base=box+'/trials'
mkdirSync(base,{recursive:true})
const num=readdirSync(base).length+1
assert(num<=cap,'Check budget exhausted')
const d=base+'/'+String(num).padStart(2,'0')
mkdirSync(d)
const source=raw(box+'/'+file),problem=req.problem,at=Date.now()
const p={id:req.id,num,source,digest:sha(source),request:hash(box+'/request.json'),problem:sha(problem),at}
put(d+'/input.json',p)
let status='screen',diagnostic=''
const tmp=mkdtempSync(resolve(d,'lean-'))
try{
  assert(source.length<=250000&&/^import Problem[ \t]*\r?\n/.test(source))
  const stripped=source.replace(/--[^\n]*/g,'')
  if(/[#"`«»]|@\s*\[|\b(?:unsafe|partial|axiom|axioms|sorryAx|sorry|admit|IO|BaseIO|Lean|extern|initialize|syntax|attribute|macro|elab|open|opaque|namespace|set_option|private|native_decide|run_\w+|eval|trustCompiler|unsafeCast|ofReduceBool|ofReduceNat|abbrev|example|inductive|instance|section|deriving|structure|constant|implemented_by)\b|\p{Cf}/u.test(stripped))throw Error('restricted syntax: '+stripped.match(/[#"`«»]|@\s*\[|\b(?:unsafe|partial|axiom|axioms|sorryAx|sorry|admit|IO|BaseIO|Lean|extern|initialize|syntax|attribute|macro|elab|open|opaque|namespace|set_option|private|native_decide|run_\w+|eval|trustCompiler|unsafeCast|ofReduceBool|ofReduceNat|abbrev|example|inductive|instance|section|deriving|structure|constant|implemented_by)\b|\p{Cf}/u)?.[0])
  assert(stripped.match(/\bimport\b/g)?.length===1)
  writeFileSync(tmp+'/Problem.lean',problem)
  writeFileSync(tmp+'/Candidate.lean',source)
  function run(...args:string[]){
    const r=spawnSync(lean,args,{env:{LEAN_PATH:tmp,HOME:tmp,TMPDIR:tmp,PATH:process.env.PATH,LANG:'C.UTF-8'},cwd:tmp,timeout:35000,encoding:'utf8',maxBuffer:1024*1024})
    if(r.error||r.signal)throw Error(String(r.error??r.signal))
    if(r.status!==0)throw Error(r.stdout+r.stderr)
    return r.stdout+r.stderr
  }
  status='infrastructure'
  assert(run('--version').startsWith('Lean (version 4.24.0,'))
  run('-o','Problem.olean','Problem.lean')
  status='compile_failed'
  diagnostic=run('Candidate.lean');status='compiled'
}catch(e){diagnostic=String(e)}finally{rmSync(tmp,{recursive:true,force:true})}
const out={input:hash(d+'/input.json'),at:Date.now(),elapsed:Date.now()-at,num,left:cap-num,status,diagnostic:diagnostic.slice(0,20000)}
put(d+'/output.json',out)
console.log(num,'of',cap,status,out.diagnostic)

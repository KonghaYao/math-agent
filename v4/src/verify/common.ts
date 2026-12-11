// Runs reviewed Lean code, not a security sandbox. No answer key or historical
// case paths are read here. The grader receives the canonical public directory.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
const here=import.meta.dirname
const bundled=path.resolve(process.env.LEAN || path.join(here,'../../../tmp/lean-4.24.0-linux/bin/lean'))
// The experiment container installs Lean on PATH; host tests skip when neither
// the bundled path nor a PATH binary exists.
const lean=process.env.LEAN?bundled:(fs.existsSync(bundled)?bundled:'lean')
export const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex')
const json=(x:unknown)=>JSON.stringify(x,null,2)+'\n'
const read=(file:string)=>{
  const s=fs.lstatSync(file)
  if(!s.isFile()||s.size>8_000_000)throw Error('expected regular file <= 8MB: '+path.basename(file))
  return fs.readFileSync(file)
}
const text=(b:Buffer)=>new TextDecoder('utf-8',{fatal:true}).decode(b)
const stamp=()=>new Date().toISOString()
const save=(dir:string,file:string,data:Buffer|string)=>fs.writeFileSync(path.join(dir,file),data,{flag:'wx',mode:0o444})

// Conservative subset shared by draft and final runs. Never mistake a source
// screen for kernel validation. Comments are whitespace, not token splices.
export function stripComments(source:string) {
  let s='',depth=0
  for(let i=0;i<source.length;i++){
    if(source.startsWith('/-',i)){depth++;i++;s+=' ';continue}
    if(depth){if(source.startsWith('-/',i)){depth--;i++}continue}
    if(source.startsWith('--',i)){while(i<source.length&&source[i]!=='\n')i++;s+='\n';continue}
    s+=source[i]
  }
  if(depth)throw Error('unterminated comment')
  return s
}
export function screen(source:string,final:boolean,problem=false) {
  let s=stripComments(source)
  if(problem) s=s.replace(/^(?:\s*import\s+(?:Init|Std|Lean)(?:\.[\w]+)*(?=\s|$))*/u,'')
  else {
    if(!/^\s*import\s+Problem(?=\s|$)/u.test(s))throw Error('begin with import Problem')
    s=s.replace(/^\s*import\s+Problem/u,'')
  }
  if(!final&&!problem)s=s.replace(/#(?:check|print|reduce|synth|guard)\b/gu,' ')
  if(/["«»#`\x00\u202A-\u202E\u2066-\u2069]/u.test(s))throw Error('unsupported quotation, directive or control')
  const forbidden=new Set(('import prelude module axiom axioms constant constants sorryAx unsafe partial meta extern implemented_by implementedBy csimp builtin_initialize initialize run_cmd run_tac run_elab run_meta elab elab_rules macro macro_rules syntax syntax_cat declare_syntax_cat notation infix infixl infixr prefix postfix command_elab term_elab builtin_term_elab attribute register_option register_builtin_option register_simp_attr simproc simproc_decl native native_decide of_decide_eq_true_of_irrefutable reduceBool reduceNat eval elaborator set_option '+(final||problem?'sorry admit':'')).trim().split(/\s+/))
  s=s.replace(/(?<![\p{L}\p{N}_'])set_option\s+(maxHeartbeats|maxRecDepth)\s+([0-9]+)(?=\s|$)/gu,(_,k,n)=>{
    if(+n<1||+n>(k==='maxHeartbeats'?10000000:10000))throw Error('option out of bounds: '+k)
    return ' '
  })
  for(const word of s.match(/[\p{L}_][\p{L}\p{N}_']*/gu)??[])if(forbidden.has(word))throw Error('unsupported token: '+word)
  if(/@\s*\[(?!\s*(?:simp|ext|reducible|irreducible|inline|instance)(?:\s*,\s*(?:simp|ext|reducible|irreducible|inline|instance))*\s*\])/u.test(s))throw Error('unsupported attribute')
}

export function next(work:string) {
  const dir=path.join(work,'checks')
  fs.mkdirSync(dir,{recursive:true})
  for(let i=1;;i++){
    const out=path.join(dir,String(i))
    try{fs.mkdirSync(out);return out}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e}
  }
}
type Step={args:string[],start:string,elapsedMs:number,exit:number|null,signal:string|null,stdout:string,stderr:string,error?:string}
export interface RunOptions {
  // Receipt shape written by the audit module, e.g. Problem/Target.
  target?: string
  // Alternative accepted receipts. A decision audit writes exactly one of
  // Problem/Claim or Problem/Counterexample and must also record a branch.
  targets?: string[]
  // Declaration whose type is checked, e.g. Submission/solution.
  root?: string
  // Audit module under src/verify. `Audit` preserves the default `Target` receipt.
  auditModule?: string
  // Generated audit module for a case-specific target name. The text is
  // written next to the other snapshots; the module name defaults to
  // `AuditCase`. This never changes the public Problem or the submission.
  auditSource?: {text: string, module?: string}
  problemSha256?: string
  // Controller-generated negative probes must reach the audit module to test
  // its axiom/type checks. Normal submissions always use the source screen.
  skipScreen?: boolean
  // V4 verdict merged into the audit receipt before the single grade write.
  // The receipt is the primary record; recordGrade must never overwrite it.
  receipt?: {kind: string}
}
// Keep the receipt self-describing: the kernel audit already reports target,
// axioms, branch and root, and the V4 gate adds its verdict label here.
export function mergeReceipt(a: Record<string, unknown>, kind: string) {
  return {
    ...a,
    target: a.target ?? null,
    axioms: Array.isArray(a.axioms) ? a.axioms : [],
    branch: a.branch ?? null,
    root: a.root ?? null,
    verdict: kind,
  }
}
export function run(pub:string,file:string,out:string,final:boolean,options:RunOptions={}){
  const target=options.target??'Problem/Target'
  const root=options.root??'Submission/solution'
  const auditModule=options.auditSource?.module??options.auditModule??'Audit'
  const rootName=root.split('/').at(-1)??''
  const started=performance.now()
  const r:{pass:boolean,kind:string,at:string,ended?:string,elapsedMs?:number,hashes:Record<string,string>,steps:Step[],audit?:any,reason?:string,pin?:string|null,target?:string|null,axioms?:string[],branch?:string|null,root?:string|null,verdict?:string}={
    pass:false,kind:final?'formal-check-only':'draft-compilation-only',at:stamp(),hashes:{},steps:[]
  }
  // A failed final check still writes a self-describing grade.json. These are
  // declared receipt fields, not a verdict of success: pass stays false, and a
  // branch is omitted when the audit never reported one. The success path
  // below replaces these values with the merged kernel receipt.
  if(final&&options.receipt){
    r.verdict=options.receipt.kind
    r.target=options.target??options.targets?.[0]??'Problem/Target'
    r.root=options.root??'Submission/solution'
  }
  let tmp=''
  try{
    const snapshot=(name:string,file:string)=>{
      const bytes=read(file)
      save(out,name,bytes);r.hashes[name]=sha(bytes);return bytes
    }
    const src=snapshot('Solution.lean',file)
    const p=snapshot('Problem.lean',path.join(pub,'Problem.lean'))
    const tool=snapshot('lean-toolchain',path.join(pub,'lean-toolchain'))
    if(final){
      r.pin=options.problemSha256??process.env.PROBLEM_SHA256??null
      if(!r.pin)throw Error('missing public statement digest pin')
      if(r.pin!==sha(p))throw Error('public statement digest mismatch')
      if(options.auditSource){
        const text=options.auditSource.text
        save(out,auditModule+'.lean',text)
        r.hashes[auditModule+'.lean']=sha(text)
      }else{
        snapshot(auditModule+'.lean',path.join(here,auditModule+'.lean'))
      }
    }
    if(!/^(?:leanprover\/lean4:)?v?4\.24\.0$/.test(text(tool).trim()))throw Error('expected Lean 4.24.0 pin')
    if(!options.skipScreen)screen(text(src),final)
    screen(text(p),true,true)
    r.hashes['common.ts']=sha(read(path.join(here,'common.ts')))
    r.hashes.lean=lean.includes('/')&&fs.existsSync(lean)?sha(fs.readFileSync(lean)):sha('lean-on-path')
    tmp=fs.mkdtempSync(path.join(out,'build-'))
    fs.writeFileSync(path.join(tmp,'Problem.lean'),p)
    fs.writeFileSync(path.join(tmp,'Submission.lean'),src)
    if(final)fs.copyFileSync(path.join(out,auditModule+'.lean'),path.join(tmp,auditModule+'.lean'))
    const leanDir=lean.includes('/')?path.dirname(lean):'/usr/local/bin'
    const env={HOME:tmp,TMPDIR:tmp,PATH:leanDir+':/usr/bin:/bin',LANG:'C.UTF-8',LEAN_PATH:tmp}
    function invoke(args:string[]){
      const start=stamp(),t=performance.now()
      const p=spawnSync(lean,args,{cwd:tmp,env,encoding:'utf8',timeout:180000,killSignal:'SIGKILL',maxBuffer:8000000})
      const step:Step={args,start,elapsedMs:Math.round(performance.now()-t),exit:p.status,signal:p.signal,stdout:p.stdout||'',stderr:p.stderr||'',error:p.error?.message}
      r.steps.push(step)
      save(out,'step-'+r.steps.length+'.json',json(step))
      if(p.status!==0||p.error){
        const summary=[p.error?.message,p.stdout,p.stderr].filter(Boolean).join('\n').slice(0,1200)
        throw Error(args.join(' ')+' failed '+(p.error?.message||p.signal||'')+(summary?'\n'+summary:''))
      }
      return step.stdout
    }
    if(!/^Lean \(version 4\.24\.0,/.test(invoke(['--version'])))throw Error('wrong compiler')
    for(const m of final?['Problem','Submission',auditModule]:['Problem','Submission']){
      invoke(['-j1','-t0',...(m==='Problem'||(final&&m==='Submission')?['-o',m+'.olean']:[]),m+'.lean'])
    }
    if(final){
      const bytes=read(path.join(tmp,'audit.json'))
      const a=JSON.parse(text(bytes))
      const accepted=options.targets??(options.target?[options.target]:['Problem/Target'])
      // A decision receipt must name the branch that matches its target. A
      // positive receipt has no branch; an unexpected branch is failed closed.
      const branchOk=Array.isArray(options.targets)&&options.targets.length>1
        ? (a.branch==='claim'&&a.target===options.targets[0])||(a.branch==='counterexample'&&a.target===options.targets[1])
        : a.branch===undefined
      if(!Array.isArray(a.graph)||a.graph.length===0||a.graph[0]?.name!==rootName||a.root!==root||!accepted.includes(a.target)||!branchOk||!Array.isArray(a.axioms)||a.axioms.some((x:string)=>!['propext','Classical.choice','Quot.sound'].includes(x)))throw Error('bad audit receipt')
      // Merge after validation: a positive receipt has no branch, and adding
      // `branch: null` before the branch check would fail it closed.
      const receipt=options.receipt?mergeReceipt(a,options.receipt.kind):a
      if(options.receipt){
        // grade.json is the outer receipt saved in `finally`; mirror the V4
        // fields there so the archived grade is self-describing on its own.
        r.target=receipt.target as string|null
        r.axioms=receipt.axioms as string[]
        r.branch=receipt.branch as string|null
        r.root=receipt.root as string|null
        r.verdict=receipt.verdict as string
      }
      const bytesOut=options.receipt?Buffer.from(json(receipt)):bytes
      save(out,'audit.json',bytesOut);r.hashes['audit.json']=sha(bytesOut);r.audit=receipt
    }
    r.pass=true
  }catch(e){r.reason=String(e)}
  finally{
    if(tmp)fs.rmSync(tmp,{recursive:true,force:true})
    r.ended=stamp();r.elapsedMs=Math.round(performance.now()-started)
    save(out,final?'grade.json':'result.json',json(r))
    fs.chmodSync(out,0o555)
  }
  return r
}

export function report(r:ReturnType<typeof run>,out:string){
  for(const step of r.steps.slice(1)){process.stdout.write(step.stdout);process.stderr.write(step.stderr)}
  if(r.reason)console.error(r.reason)
  console.log(JSON.stringify({kind:r.kind,pass:r.pass,archive:out,elapsedMs:r.elapsedMs,axioms:r.audit?.axioms}))
  process.exitCode=r.pass?0:1
}

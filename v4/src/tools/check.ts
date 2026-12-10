// Run from a numbered case directory with Node 24 or newer.
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'
import * as fs from 'node:fs'
import {basename,resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'

const here = import.meta.dirname
const scratch = resolve(here,'../../../tmp')
const lean = process.env.LEAN ? resolve(process.env.LEAN) : resolve(here,'../../../tmp/lean-4.24.0-linux/bin/lean')
const hash = (s:string|Buffer) => createHash('sha256').update(s).digest('hex')
type NodeInfo = {name:string,first:number,last:number,deps:string[]}
type Report = {pass:boolean,source:string,target:string,at:string,lemma:string,
  steps:{exit:number,text:string}[],graph:NodeInfo[],rejected?:string}

// Conservative source subset. Keep comments as whitespace so tokens cannot fuse.
// Quotes, escaped identifiers and syntax quotations are excluded outside comments.
function screen(source:string) {
  let s='', depth=0
  for(let i=0;i<source.length;i++) {
    if(source.startsWith('/-',i)){depth++; i++; s+=' '; continue}
    if(depth){if(source.startsWith('-/',i)){depth--; i++} continue}
    if(source.startsWith('--',i)){while(i<source.length && source[i]!=='\n')i++; s+='\n'; continue}
    s+=source[i]
  }
  if(depth) throw Error('unterminated comment')
  if(!/^\s*import\s+Problem(?=\s|$)/u.test(s)) throw Error('start with import Problem')
  s=s.replace(/^\s*import\s+Problem/u,'')
  if(/["«»#`\x00]/u.test(s)) throw Error('unsupported quotation, directive or NUL')
  const forbidden=new Set(('import prelude module axiom axioms constant constants sorry sorryAx admit '+
    'unsafe partial meta extern implemented_by implementedBy csimp builtin_initialize initialize '+
    'run_cmd run_tac run_elab run_meta elab elab_rules macro macro_rules syntax syntax_cat declare_syntax_cat '+
    'notation infix infixl infixr prefix postfix command_elab term_elab builtin_term_elab '+
    'attribute register_option register_builtin_option register_simp_attr simproc simproc_decl '+
    'native native_decide of_decide_eq_true_of_irrefutable reduceBool reduceNat eval elaborator '+
    'set_option').split(/\s+/))
  s=s.replace(/(?<![\p{L}\p{N}_'])set_option\s+(maxHeartbeats|maxRecDepth)\s+([0-9]+)(?=\s|$)/gu,
    (_,key,n)=>{if(+n<1 || +n>(key==='maxHeartbeats'?10000000:10000)) throw Error('option out of bounds: '+key);return ' '})
  for(const word of s.match(/[\p{L}_][\p{L}\p{N}_']*/gu)??[])
    if(forbidden.has(word)) throw Error('unsupported token: '+word)
  if(/@\[(?!\s*(?:simp|ext|reducible|irreducible|inline|instance)(?:\s*,\s*(?:simp|ext|reducible|irreducible|inline|instance))*\s*\])/u.test(s))
    throw Error('unsupported attribute')
}

export function verify(source:string,lemma=''):Report {
  const r:Report={pass:false,source:hash(source),target:'',at:new Date().toISOString(),lemma,steps:[],graph:[]}
  let dir=''
  try {
    const problem=fs.readFileSync('public/Problem.lean')
    r.target=hash(problem)
    if(r.target!==fs.readFileSync('private/target.sha','utf8').trim()) throw Error('problem digest mismatch')
    const num=basename(process.cwd())
    if(!/^\d+$/.test(num)) throw Error('expected numbered case directory')
    if(lemma && !/^[\p{L}_][\p{L}\p{N}_']*(?:\.[\p{L}_][\p{L}\p{N}_']*)*$/u.test(lemma)) throw Error('invalid lemma name')
    screen(source)
    dir=fs.mkdtempSync(join(fs.existsSync(scratch)?scratch:here,'lean-check-'))
    fs.writeFileSync(join(dir,'Problem.lean'),problem)
    fs.writeFileSync(join(dir,'Submission.lean'),source)
    fs.copyFileSync(join(here,'../verify/Audit.lean'),join(dir,'Audit.lean'))
    fs.writeFileSync(join(dir,'root'),lemma||'solution')
    fs.writeFileSync(join(dir,'target'),lemma?'':'Case'+num+'.Target')
    for(const mod of ['Problem','Submission','Audit']){
      const args=['-j1','-t0',...(mod==='Audit'?[]:['-o',mod+'.olean']),mod+'.lean']
      const p=spawnSync(lean,args,{cwd:dir,encoding:'utf8',env:{...process.env,LEAN_PATH:dir},
        timeout:180000,killSignal:'SIGKILL',maxBuffer:8000000})
      const exit=p.error ? -1 : p.status??-1
      const text=[p.stdout,p.stderr,p.error?.message,p.signal].filter(Boolean).join('\n')
      r.steps.push({exit,text})
      if(exit!==0) throw Error(mod+' failed')
    }
    const g:NodeInfo[]=JSON.parse(fs.readFileSync(join(dir,'graph.json'),'utf8'))
    if(g[0]?.name!==(lemma||'solution')) throw Error('missing audited root')
    r.graph=g
    r.pass=true
  }catch(e){r.rejected=String(e)}
  finally{if(dir)fs.rmSync(dir,{recursive:true,force:true})}
  return r
}

function archive(dir:string,lemma:string){
  const source=fs.readFileSync(join(dir,'Work.lean'),'utf8')
  const checks=join(dir,'checks')
  fs.mkdirSync(checks,{recursive:true})
  for(let i=1;i<=4;i++){
    const out=join(checks,String(i))
    try{fs.mkdirSync(out)}catch(e){if((e as NodeJS.ErrnoException).code==='EEXIST')continue;throw e}
    fs.writeFileSync(join(out,'Work.lean'),source,{flag:'wx',mode:0o444})
    const r=verify(source,lemma)
    const json=JSON.stringify(r,null,2)+'\n'
    fs.writeFileSync(join(out,'result.json'),json,{flag:'wx',mode:0o444})
    fs.chmodSync(out,0o555)
    process.stdout.write(json)
    return r.pass?0:1
  }
  throw Error('all four checks already used')
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length<3||process.argv.length>4) throw Error('usage: node check.ts DIR [qualifiedLemmaName]')
    process.exitCode=archive(process.argv[2],process.argv[3]??'')
  }catch(e){console.error(String(e));process.exitCode=2}
}

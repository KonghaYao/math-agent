import path from 'node:path'
import fs from 'node:fs'
import {run,report} from './common.ts'
try{
  const [p,s,o,...extra]=process.argv.slice(2)
  if(!p||!s||!o||extra.length)throw Error('usage: node grade.ts PUBLIC_DIR SOLUTION_FILE OUTPUT_DIR')
  const out=path.resolve(o)
  fs.mkdirSync(out,{recursive:true})
  if(!fs.lstatSync(out).isDirectory()||fs.readdirSync(out).length)throw Error('need a fresh empty output directory')
  fs.writeFileSync(path.join(out,'reserved'),'formal check\n',{flag:'wx',mode:0o444})
  report(run(path.resolve(p),path.resolve(s),out,true),out)
}catch(e){console.error(String(e));process.exitCode=2}

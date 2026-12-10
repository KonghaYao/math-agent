import path from 'node:path'
import fs from 'node:fs'
import {next,run,report} from './common.ts'
try{
  const [w,f='Solution.lean',...extra]=process.argv.slice(2)
  if(!w||extra.length)throw Error('usage: node check.ts WORKDIR [FILE]')
  const work=path.resolve(w)
  if(!fs.statSync(work).isDirectory())throw Error('missing work directory')
  const local=path.resolve(work,f)
  const file=fs.existsSync(local)||!fs.existsSync(f)?local:path.resolve(f)
  const out=next(work)
  report(run(work,file,out,false),out)
}catch(e){console.error(String(e));process.exitCode=2}

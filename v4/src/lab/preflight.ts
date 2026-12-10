// Check a shared declaration prefix once before dispatch. This is a syntax and typing check only.
import fs from 'node:fs'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {json,hash,fmt} from '../tools/record.ts'
const lean=path.resolve(process.env.LEAN||'../../tmp/lean-4.24.0-linux/bin/lean')
const tmp=fs.mkdtempSync(path.resolve('prefix-'))
const run=(...a:string[])=>execFileSync(lean,['-j1','-t0',...a],{cwd:tmp,encoding:'utf8',env:{PATH:process.env.PATH,LEAN_PATH:tmp},timeout:180000})
try{
 fs.copyFileSync('public/Problem.lean',tmp+'/Problem.lean')
 fs.writeFileSync(tmp+'/Prefix.lean',json('work/architect/notes.md').prefix)
 run('-o','Problem.olean','Problem.lean')
 const log=run('Prefix.lean')
 process.stdout.write(fmt({target:hash('public/Problem.lean'),prefix:hash(tmp+'/Prefix.lean'),log,scope:'elaboration only'}))
}finally{fs.rmSync(tmp,{recursive:true,force:true})}

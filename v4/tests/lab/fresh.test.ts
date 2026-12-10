import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {screen,shape} from '../../src/lab/fresh.ts'

const original = 'namespace Case1\ndef Target (x : Nat) := x + 2\nend Case1'
const renamed = 'namespace Case8 -- note\r\ndef Goal (y: Nat) := /- outer /- inner -/ -/ y+2 end Case8'
test('normalization preserves repeated references, literals and numbers',()=>{
  assert.equal(shape(original),shape(renamed))
  assert.notEqual(shape(original),shape(original.replace('x +','z +')))
  assert.notEqual(shape(original),shape(original.replace('2','3')))
  assert.notEqual(shape('"-- hello"'),shape('"-- bye"'))
  assert.throws(()=>shape('/- incomplete'))
  assert.throws(()=>shape('-- empty'))
})
test('nested inventory, duplicate rejection and mandatory review',t=>{
  const root = fs.mkdtempSync(path.join(process.cwd(),'.fresh-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  function put(dir:string,source:string) {
    const folder = path.join(root,dir,'public')
    fs.mkdirSync(folder,{recursive:true})
    const file = path.join(folder,'Problem.lean')
    fs.writeFileSync(file,source)
    return file
  }
  put('previous/archive/1',original)
  for (const dir of ['private/2','work/3','packets/4','9']) put(dir,'/- invalid')
  const file = put('8',original)
  const run = ()=>spawnSync(process.execPath,[path.join(import.meta.dirname,'../../src/lab/fresh.ts'),'8'],{cwd:root,encoding:'utf8'})
  assert.equal(screen(root,8).matches[0].kind,'exact')
  fs.writeFileSync(file,renamed)
  assert.equal(screen(root,8).matches[0].kind,'normalized')
  assert.equal(run().status,1)
  fs.writeFileSync(file,renamed.replace('+2','+3'))
  const result = run()
  assert.equal(result.status,2,result.stderr)
  const report = JSON.parse(result.stdout)
  assert.deepEqual(report.prior.map((x:{id:number})=>x.id),[1])
  assert.equal(report.approved,false)
  assert.equal(report.decision,'pending_independent_topic_review')
  fs.unlinkSync(file)
  fs.symlinkSync('../other',file)
  assert.throws(()=>screen(root,8),/unlinked/)
})

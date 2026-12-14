import {sha,issue,raw,versions,pins,writeBound} from './store.ts'
import {mkdirSync,readdirSync,existsSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {plan} from './protocol.ts'
const name=process.argv[2]
assert(/^[A-Z][A-Z0-9]*$/.test(name))
const dir='runs/'+name,d='cases/'+name,base=d+'/public/'
assert.deepEqual(readdirSync(base).sort(),['Problem.lean','TASK.md','lean-toolchain'])
const problem=raw(base+'Problem.lean'),task=raw(base+'TASK.md')
assert.equal(raw(base+'lean-toolchain').trim(),'leanprover/lean4:v4.24.0')
assert(!existsSync(dir))
mkdirSync(dir,{recursive:true})
const meta={run:randomUUID(),name,at:Date.now(),model:'OpenAI Codex inherited context, exact snapshot unavailable',pins:pins([...versions,...readdirSync(base).map(s=>base+s),d+'/private/reference.md']),caps:{solo:18,retest:18,v6a:5,v6b:5,v6c:5,repair:3}}
writeBound(dir,'freeze.json',meta)
issue(dir,'planner',{task,problem,contract:plan})

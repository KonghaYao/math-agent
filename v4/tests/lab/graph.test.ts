import test from 'node:test'
import assert from 'node:assert/strict'
import {evaluate} from '../../src/lab/graph.ts'
const e=(id:string,goal:string,needs:string[]=[])=>({id,goal,needs,author:'test',reason:'fixture'})
test('AND requires actual integration',()=>{
 const x=evaluate([e('a','target',['X','Y']),e('x','X'),e('y','Y')],a=>a.needs.length?'conditional':'local')
 assert.equal(x.solved,false);assert(x.goals.find(g=>g.goal==='target').choices[0].readyToCompose)
})
test('OR and retirement preserve sibling',()=>{
 const x=evaluate([{...e('a','target',['P']),retired:'counterexample'}, {...e('b','target'),prior:'a'}],a=>a.id==='a'?'draft':'whole')
 assert(x.solved);assert.equal(x.retired.length,1)
})
test('cycles and disguised local victories rejected',()=>{
 assert.throws(()=>evaluate([e('a','target',['X']),e('b','X',['target'])],()=>'draft'))
 assert.throws(()=>evaluate([e('x','target')],()=>'local'))
})
test('a supplied dependency chain still needs composition',()=>{
 const x=evaluate([e('a','target',['X']),e('b','X',['P']),e('c','P')],a=>a.needs.length?'conditional':'local')
 assert.equal(x.goals.find(g=>g.goal==='target').available,true)
 assert.equal(x.solved,false)
})

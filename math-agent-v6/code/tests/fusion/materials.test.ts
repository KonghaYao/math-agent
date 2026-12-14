import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  auditFork, canRead, hasControlledContent, materialDigest, materialStats,
  publicationPolicy, validatePublication, type ForkInput, type Material
} from '../../src/lab/fusion/materials.ts'

const controlled: Material = {
  id:'artifact-f1-1.lean', author:'f1', scope:'public',
  body:'theorem protectedFact : True := by\n  trivial', summary:'unique confidential argument'
}
const history: Material = {
  id:'me', author:'h1', scope:'private', body:'Independent plan before the freeze'
}
const setup: ForkInput = { controlled, history:[history], actual:[history], branch:'B',
  receiver:'h1', round:2, phase:'before' }
const open = { hSealed:true }
const publish = (scope:string, lean:string, sources:string[] = []) =>
  validatePublication('f1', {visibility:scope, lean, sources}, [], open)

test('P01 permission decisions require the full H barrier and a designated recipient', () => {
  for (const seat of ['s1','i1','i2']) assert.equal(canRead(seat,controlled,[],open),false)
  for (const seat of ['h1','h2','h3']) {
    assert.equal(canRead(seat,controlled),false)
    assert.equal(canRead(seat,controlled,[],open),true)
  }
  const plan = {...history,scope:'H'}
  assert.equal(canRead('h1',plan),true)
  assert.equal(canRead('h2',plan),false)
  assert.equal(canRead('h2',plan,[],open),true)
  assert.equal(canRead('f1',plan,[],open),false)
  assert.deepEqual(publicationPolicy('f1','review').recipients,[])
  const designated = ['i1','f2','v1','r1','h3']
  assert.deepEqual(publicationPolicy('f1','review',{designated}).recipients,['r1'])
  assert.deepEqual(publicationPolicy('f1','verifier',{designated}).recipients,['v1'])
  assert.deepEqual(publicationPolicy('f1','fork',{designated}).recipients,['f2'])
  assert.deepEqual(publicationPolicy('f1','fork',{designated,...open}).recipients,['f2','h3'])
})

test('P02 explicit rejection and immutable provenance including embedded private bytes', () => {
  const denied = publish('pool',controlled.body)
  assert.deepEqual([denied.requested,denied.accepted,denied.effective,denied.reason,denied.recipients],
    ['pool',false,null,'unknown-visibility',[]])
  assert.equal(denied.digest,materialDigest(controlled.body))
  for (const scope of ['PUBLIC','private ',undefined,null,42]) {
    assert.equal(publicationPolicy('f1',scope).accepted,false)
  }
  const privateItem = {...controlled,scope:'private'}
  const nested: Material = {...privateItem,id:'nested',body:'summary only',sources:[controlled.id]}
  const prior = [privateItem,nested]
  for (const pub of [
    {lean:'prefix '+controlled.body}, {lean:'ok',summary:controlled.summary},
    {lean:'ok',deps:[controlled.id]}, {lean:'ok',sources:[nested.id]},
    {lean:'ok',sources:['missing']}, {lean:'ok',sources:'not-an-array'}
  ]) {
    const receipt = validatePublication('f1',{...pub,visibility:'public'},prior,open)
    assert.equal(receipt.accepted,false)
    assert.deepEqual(receipt.recipients,[])
    assert.ok(receipt.reason)
  }
  assert.equal(validatePublication('f1',{visibility:'private',lean:'ok',sources:[nested.id]},prior).accepted,true)
  assert.equal(validatePublication('f2',{visibility:'private',lean:'ok',sources:[nested.id]},prior).accepted,false)
  const derived = {...nested,id:'derived',scope:'public',sources:[nested.id]}
  assert.equal(canRead('h1',derived,prior,open),false)
  assert.equal(canRead('f2',{...controlled,id:'renamed'},prior,open),false)
  assert.equal(canRead('f1',derived,[{...privateItem,withdrawn:true},nested],open),false)
  assert.equal(canRead('f1',derived,[{...nested,sources:[derived.id]},derived],open),false)
  assert.equal(canRead('f1',privateItem,[privateItem,privateItem]),false)
})

test('P03 entire copies, changed names, embedded copies and formatting differences', () => {
  for (const size of [2158,3244]) {
    const control = {...controlled,body:'x'.repeat(size)}
    for (const body of [control.body,control.body+' suffix','prefix '+control.body,
      'prefix '+control.body+' suffix',control.body.slice(0,10)+'\n'+control.body.slice(10)]) {
      assert.ok(hasControlledContent(body,control))
      const copy = {...history,id:'renamed',body}
      const pre = auditFork({...setup,controlled:control,actual:[history,copy]})
      assert.equal(pre.ok,false)
      assert.equal(pre.invalidated,false)
      assert.ok(pre.reasons.includes('premature-exposure'))
      assert.equal(auditFork({...setup,controlled:control,history:[copy],actual:[copy]}).ok,false)
    }
  }
})

test('P04 release schedule, balanced inputs, unknown sources and triplet quarantine', () => {
  for (const branch of ['A','B','C'] as const) {
    for (const round of [1,2,3,4]) {
      const due = branch === 'A' || (branch === 'B' && round >= 3)
      const actual = due ? [history,controlled] : [history]
      const verdict = auditFork({...setup,branch,round,actual,phase:'after'})
      assert.equal(verdict.ok,true)
      assert.equal(verdict.release,due)
    }
  }
  assert.equal(auditFork({...setup,branch:'A'}).ok,false)
  assert.equal(auditFork({...setup,actual:[history,history]}).ok,false)
  assert.equal(auditFork({...setup,history:[{...history,author:'h2'}]}).ok,false)
  assert.equal(auditFork({...setup,controlled:{...controlled,scope:'private'}}).ok,false)
  for (const extra of [
    {...history,id:'summary',body:controlled.summary!},
    {...history,id:'dashboard',body:materialDigest(controlled.body)},
    {...history,id:'checkpoint',sources:['unknown']},
    {...history,id:'proof',sources:[controlled.id]},
    {...history,id:'tool-result',body:'other material'}
  ]) {
    const early = auditFork({...setup,phase:'after',actual:[history,extra]})
    assert.equal(early.invalidated,true)
    for (const branch of ['A','B','C'] as const) {
      const next = auditFork({...setup,branch,previous:[early]})
      assert.equal(next.invalidated,true)
      assert.equal(next.ok,false)
      assert.deepEqual(next.allowed,[])
    }
  }
  const proof = {...history,id:'feedback',body:controlled.body,sources:[controlled.id]}
  assert.equal(auditFork({...setup,round:4,feedback:[proof],actual:[history,proof,controlled]}).ok,true)
  assert.equal(auditFork({...setup,round:3,feedback:[proof],actual:[history,proof,controlled]}).ok,false)
  assert.equal(auditFork({...setup,round:4,branch:'C',feedback:[proof],actual:[history,proof]}).ok,false)
})

test('P05 counts only delivered, digest-bound, checked dependency edges and deduplicates replays', () => {
  const receipt = publish('public',controlled.body)
  const pub = {action:'publish1',item:controlled,receipt}
  const delivery = {id:controlled.id,receiver:'h1',digest:receipt.digest}
  const body = 'theorem finalFact : True := protectedFact'
  const check = {check:'c1',receiver:'h1',passed:true,body,digest:materialDigest(body),
    used:[{id:controlled.id,digest:receipt.digest,declaration:'protectedFact'}]}
  const publications = [pub,pub,{...pub,action:'publish2',receipt:publish('pool',body)}]
  const deliveries = [delivery,delivery,{...delivery,receiver:'i1'},{...delivery,receiver:'h2',digest:'bad'}]
  for (const text of ['-- protectedFact','theorem protectedFact : True := by trivial']) {
    const stats = materialStats({publications,deliveries,checks:[
      {...check,body:text,digest:materialDigest(text),used:[]},
      {...check,passed:false},{...check,body:'changed'},{...check,receiver:'h2'},
      {...check,used:[{id:controlled.id,digest:'wrong',declaration:'protectedFact'}]}
    ]})
    assert.deepEqual(stats,{actions:2,objects:1,authorized:4,delivered:1,checkedReuse:0,pairs:0})
  }
  const stats = materialStats({publications,deliveries,checks:[check,check,{...check,check:'c2'}]})
  assert.equal(stats.checkedReuse,2)
  assert.equal(stats.pairs,1)
})

test('P04 input metadata and post-release feedback are verified against origin', () => {
  const hidden = {...history, dashboard:controlled.body}
  assert.equal(auditFork({...setup,actual:[hidden],phase:'after'}).invalidated,true)
  const proof = {...history,id:'fresh',sources:[controlled.id],body:controlled.body}
  const allowed = {...setup,round:3,phase:'after' as const,feedback:[proof],actual:[history,proof,controlled]}
  assert.equal(auditFork(allowed).ok,true)
  const unsafe = {...proof,sources:['third-party']}
  assert.equal(auditFork({...allowed,feedback:[unsafe],actual:[history,unsafe,controlled]}).invalidated,true)
  const stale = {...history,version:controlled.id}
  assert.equal(auditFork({...setup,history:[stale],actual:[stale]}).ok,false)
})

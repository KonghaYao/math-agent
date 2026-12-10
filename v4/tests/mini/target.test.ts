import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {auditTarget,DEFAULT_TARGET} from '../../scripts/lean-audit.ts'
import {caseId,prompt} from '../../src/mini/cli.ts'

test('Case 27 target and fixture are parameterized without changing the Case 26 default', () => {
 const previous=process.env.MINI_CASE
 try{
  assert.equal(DEFAULT_TARGET,'Case26.Target')
  assert.equal(auditTarget(),'Case26.Target')
  assert.equal(auditTarget({target:'Case27.Target'}),'Case27.Target')
  assert.equal(auditTarget({target:'  '}),'Case26.Target')

  process.env.MINI_CASE='27'
  assert.equal(caseId(),27)
  const fixture=path.resolve(import.meta.dirname,'../../fixtures/mini/27/public')
  assert.deepEqual(fs.readdirSync(fixture).sort(),['Problem.lean','TASK.md','lean-toolchain'])
  const packet=JSON.parse(prompt('a1',1,''))
  assert.match(packet.problem,/namespace Case27/)
  assert.match(packet.problem,/def Target : Prop/)
 }finally{
  if(previous===undefined)delete process.env.MINI_CASE
  else process.env.MINI_CASE=previous
 }
})

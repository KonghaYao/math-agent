import test from 'node:test'
import assert from 'node:assert/strict'
import {allowed} from '../../src/lab/guard.ts'
test('blind input boundary',()=>{
 for(const f of ['private/selection.md','work/solo/notes.md','work/solo/checks/1/Work.lean','work/x/../solo/Work.lean','/tmp/notes.md','work/a/current'])assert(!allowed(f))
 for(const f of ['work/north/notes.md','work/x/checks/2/result.json','work/x/Work.lean'])assert(allowed(f))
})

// From a numbered case. Bind independent topic review to the exact inventory.
// One registration per new numbered experiment. Multiple arms share that registration.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {screen} from './fresh.ts'
import {fmt,hash,json,sha,write} from '../tools/record.ts'
const id=Number(path.basename(process.cwd()))
const inventory=screen('..',id)
assert(!inventory.matches.length,'duplicate or renamed case')
const review=json('review-decision.json')
assert.equal(review.inventory,sha(fmt(inventory)),'inventory changed')
assert.equal(review.evidence,hash('topic-review.md'))
assert.equal(review.decision,'accept-within-covered-history')
assert(review.reviewer&&review.setter&&review.reviewer!==review.setter)
assert(review.coverageLimit)
const record={id,problem:hash('public/Problem.lean'),rules:hash('public/TASK.md'),review:hash('review-decision.json'),covered:inventory.prior.map(x=>x.id)}
if(process.argv.includes('--register')){
 assert(!fs.existsSync('registration.json'),'already registered, use another problem for a new experiment')
 write('registration.json',record)
}else assert.deepEqual(json('registration.json'),record)
console.log('verified within recorded coverage',record.covered)

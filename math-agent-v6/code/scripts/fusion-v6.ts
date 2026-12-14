// Cumulative project entry. Reuse V4's input freeze and material digests.
// The v4 Mini launcher and the v6 role runner remain separate backends.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { freezeLeanInputs } from '../src/lab/fusion/lean.ts'
import { materialDigest } from '../src/lab/fusion/materials.ts'

const root = resolve(import.meta.dirname, '../..')
const pinned = '6468d62986f14a86c2f68f1179231ec11e3611651237f5ebd077700c0e582fef'
const bytes = (path: string) => readFileSync(join(root, path))
const text = (path: string) => bytes(path).toString('utf8')
const sha = (path: string) => createHash('sha256').update(bytes(path)).digest('hex')
const b = JSON.parse(text('BASELINE.json'))
assert.equal(b.sha256, pinned, 'Wrong project base')
assert.equal(sha(b.pinned_file), pinned, 'Original ZIP does not match the designated base')
assert.equal(sha('manifest.sha256'), b.original_manifest_sha256, 'Original manifest changed')
const lines = text('manifest.sha256').trimEnd().split('\n')
assert.equal(lines.length + 1, b.uncompressed_files)
for (const line of lines) {
  const match = /^([0-9a-f]{64})  \.\/(.+)$/.exec(line)
  assert(match && !match[2].split('/').includes('..'), 'Invalid manifest row')
  assert.equal(sha(match[2]), match[1], 'Changed base file ' + match[2])
}
const c = b.case37
for (const {run} of c.evidence) {
  const archived = JSON.parse(text('runs/' + run + '/config.json'))
  for (const f of ['problemSha','taskSha','toolchainSha']) assert.equal(archived[f], c[f], run + ' ' + f)
}
const options = {workDir: join(root, 'v6'), lean: process.env.LEAN || 'lean', expectedToolchainSha: c.toolchainSha}
const original = freezeLeanInputs({...options, problemDir: join(root, c.fixture), expectedProblemSha: c.problemSha})
original.verify()
assert.equal(materialDigest(text(c.fixture + '/TASK.md')), c.taskSha)
assert.deepEqual(original.problem, Buffer.concat([bytes('v6/records/v5-Base.lean'),bytes('v6/records/v5-target.lean')]))
assert(text('v6/cases/G/public/Problem.lean').startsWith(text('v6/records/v5-Base.lean')))
for (const id of ['A','C','G','F','L']) {
  const dir = 'cases/' + id + '/public'
  const pins = JSON.parse(text('v6/runs/' + id + '/freeze.json')).pins
  const expectedProblemSha = pins[dir + '/Problem.lean']
  assert(expectedProblemSha)
  freezeLeanInputs({...options, problemDir: join(root, 'v6', dir), expectedProblemSha}).verify()
  assert.equal(materialDigest(text('v6/' + dir + '/TASK.md')), pins[dir + '/TASK.md'])
}
console.log('Verified V4 origin, three Case 37 archives, recovered problem and five V6 input sets.')
const [command = 'check', ...args] = process.argv.slice(2)
if (command === 'base') process.exit(0)
const dispatch: Record<string,string[]> = {
  check: ['bin/verify.ts','--quick'], replay: ['bin/verify.ts'],
  open: ['src/open.ts'], plan: ['src/plan.ts'], solo: ['src/solo.ts'], lab: ['src/lab.ts'],
  report: ['report/pack.ts']
}
assert(Object.hasOwn(dispatch, command), 'Expected base, check, replay, open, plan, solo, lab or report')
if (['check','replay','report'].includes(command)) assert.equal(args.length, 0)
const child = spawnSync(process.execPath, [...dispatch[command], ...args], {cwd:join(root,'v6'),stdio:'inherit'})
if (child.error) throw child.error
process.exitCode = child.status ?? 1

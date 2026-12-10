import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {screen} from '../../src/verify/common.ts'
import {negativeProbes, targetCheck} from '../../src/lab/coop/audit.ts'
import {gate, prepare, TARGET_SOURCE} from '../../scripts/gate28.ts'

const here = import.meta.dirname
const publicCase = path.resolve(here, '../../../.archive/28/public')
const lean = process.env.LEAN ?? 'lean'
const hasLean = spawnSync(lean, ['--version'], {encoding: 'utf8'}).status === 0

function temp(t: {after: (fn: () => void) => void}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'case28-test-'))
  t.after(() => {
    const unlock = (p: string) => {
      fs.chmodSync(p, 0o755)
      for (const e of fs.readdirSync(p, {withFileTypes: true})) if (e.isDirectory()) unlock(path.join(p, e.name))
    }
    if (fs.existsSync(dir)) { unlock(dir); fs.rmSync(dir, {recursive: true, force: true}) }
  })
  return dir
}

test('frozen case appends only the public target definition', (t) => {
  const dir = temp(t)
  const p = prepare(publicCase, path.join(dir, 'case'))
  const frozen = fs.readFileSync(path.join(p.dir, 'Problem.lean'), 'utf8')
  assert.match(frozen, /def Target : Prop/)
  assert.match(frozen, /Domain m x/)
  assert.match(frozen, /A m x ↔ B m x/)
  assert.doesNotMatch(frozen, /private|REPORT|FINDINGS|board\.html|\.archive/i)
  assert.equal(fs.readFileSync(path.join(p.dir, 'TASK.md'), 'utf8'), fs.readFileSync(path.join(publicCase, 'TASK.md'), 'utf8'))
  assert.match(TARGET_SOURCE, /Technical-rerun target derived from the public definitions/)
})

test('final source screen rejects axioms, sorry and private imports', () => {
  assert.throws(() => screen('import Problem\naxiom bad : Case28.Target\ntheorem solution : Case28.Target := bad\n', true))
  assert.throws(() => screen('import Problem\ntheorem solution : Case28.Target := by sorry\n', true))
  assert.throws(() => screen('import Problem\nimport Private.Answer\n', true))
})

test('all negative probes fail closed', () => {
  const probes = negativeProbes()
  assert.deepEqual(probes.map((p) => p.name), ['private_path', 'traversal', 'cross_arm', 'prompt_leak', 'local_as_target', 'fork_mismatch', 'retraction_stale'])
  for (const p of probes) assert.equal(p.pass, true, p.name + ': ' + p.detail)
})

test('a local lemma cannot pass the frozen target check', () => {
  assert.equal(targetCheck({
    path: 'local.lean', sha256: 'a'.repeat(64), kind: 'local', pass: true,
    target: 'Case28.Target', root: 'solution', axioms: [], reviews: ['r1', 'r2'], replay: true,
  }).pass, false)
  assert.equal(targetCheck({
    path: 'full.lean', sha256: 'a'.repeat(64), kind: 'kernel', pass: true,
    target: 'Case28.Target', root: 'solution', axioms: ['propext'], reviews: ['r1', 'r2'], replay: true,
  }).pass, true)
})

test('gate rejects an axiom and a local lemma', {skip: hasLean ? false : 'Lean 4.24.0 not installed'}, (t) => {
  const dir = temp(t)
  const bad = path.join(dir, 'bad.lean')
  fs.writeFileSync(bad, 'import Problem\naxiom smoke_bad : Case28.Target\ntheorem solution : Case28.Target := smoke_bad\n')
  const a = gate(publicCase, bad, path.join(dir, 'bad'))
  assert.equal(a.pass, false)
  const local = path.join(dir, 'local.lean')
  fs.writeFileSync(local, 'import Problem\ntheorem solution : True := trivial\n')
  const b = gate(publicCase, local, path.join(dir, 'local'))
  assert.equal(b.pass, false)
})

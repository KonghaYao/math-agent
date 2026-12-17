import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { materialDigest, type Material } from '../../src/lab/fusion/materials.ts'
import { traceReuse } from '../../src/lab/fusion/reuse.ts'

function fixture(t: TestContext) {
  const problemDir = mkdtempSync(join(process.cwd(), 'fusion-reuse-'))
  t.after(() => rmSync(problemDir, { recursive: true, force: true }))
  writeFileSync(join(problemDir, 'Problem.lean'), 'def Claim : Prop := True\n')
  writeFileSync(join(problemDir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  return { problemDir, workDir: join(problemDir, 'audit'), lean: process.env.LEAN ?? 'lean' }
}
const live = { skip: process.env.LEAN ? false : 'set LEAN to a Lean 4.24.0 executable' }
const make = (id: string, body: string): Material => ({ id, author: 'f1', scope: 'public', body })
const header = 'import Problem\n'
const decl = 'theorem α : True := by\n  exact True.intro'
const m = make('published', header + decl + '\n')
const good = m.body + 'theorem solution : Claim := by exact α\n'
const sha = (bytes: string) => createHash('sha256').update(bytes).digest('hex')
const pins = {
  expectedProblemSha:sha('def Claim : Prop := True\n'),
  expectedToolchainSha:sha('leanprover/lean4:v4.24.0\n')
}

test('P05 • a wrong problem or toolchain hash blocks reuse before any compilation', t => {
  const opts = {...fixture(t), ...pins}
  for (const name of ['expectedProblemSha','expectedToolchainSha'] as const) {
    assert.deepEqual(traceReuse({...opts,[name]:'0'.repeat(64)},good,[m]),[])
    assert.deepEqual(traceReuse({...opts,[name]:''},good,[m]),[])
  }
  writeFileSync(join(opts.problemDir,'lean-toolchain'),'leanprover/lean4:v4.24.0\r\n')
  assert.deepEqual(traceReuse(opts,good,[m]),[])
  assert.equal(existsSync(opts.workDir),false)
})

test('P05 • even a successful Lean audit loses credit if its input bytes change during compilation', live, t => {
  const opts = {...fixture(t), ...pins}
  assert.equal(traceReuse(opts,good,[m]).length,1)
  const wrapper = join(opts.problemDir, 'drift.cjs')
  writeFileSync(wrapper, [
    '#!' + process.execPath,
    'if (process.argv[2] === "--version") require("node:fs").appendFileSync(__dirname+"/Problem.lean","\\n")',
    'const result = require("node:child_process").spawnSync(' + JSON.stringify(opts.lean) +
      ',process.argv.slice(2),{stdio:"inherit"})',
    'process.exit(result.status ?? 1)'
  ].join('\n'), {mode:0o700})
  assert.deepEqual(traceReuse({...opts,lean:wrapper},good,[m]),[])
  assert.equal(readFileSync(join(opts.problemDir,"Problem.lean"),"utf8"),"def Claim : Prop := True\n\n")
  assert.deepEqual(readdirSync(opts.workDir),[])
})

test('P05 • no compiler, duplicate identity, withdrawn material, source rejection and wrong pin fail closed', t => {
  const opts = fixture(t)
  assert.deepEqual(traceReuse({ ...opts, lean: join(opts.problemDir, 'missing') }, good, [m]), [])
  assert.deepEqual(traceReuse(opts, good, [m, m]), [])
  assert.deepEqual(traceReuse(opts, good, [{ ...m, withdrawn: true }]), [])
  assert.deepEqual(traceReuse(opts, good + 'axiom bad : False', [m]), [])
  writeFileSync(join(opts.problemDir, 'lean-toolchain'), 'leanprover/lean4:v4.23.0\n')
  assert.deepEqual(traceReuse(opts, good, [m]), [])
  assert.deepEqual(readdirSync(opts.workDir), [])
})

test('P05 • Lean identifies only the exact named dependencies of new compiled declarations', live, t => {
  const opts = fixture(t)
  const fragment = make('fragment', 'def supplied : Nat := 3')
  const pair = make('pair', 'theorem innerProof : True := True.intro\ntheorem moved : True := innerProof')
  const duplicate = make('dup-one', 'theorem multiple : True := True.intro')
  const unused = make('no-use', 'theorem orphaned : True := True.intro')
  const shadow = make('shadow', 'theorem shadowed : True := True.intro')
  const diff = make('diff', 'theorem sameName : True := True.intro')
  const dead = make('dead', 'theorem discarded : True := True.intro')
  const trivia = make('trivia', 'theorem mention : True := True.intro')
  const extra = make('changed-proof', 'theorem prefixMatch : True := by trivial')
  const body = [header, decl, fragment.body, pair.body, duplicate.body, unused.body, shadow.body,
    dead.body, trivia.body, 'theorem sameName : True := by trivial',
    'theorem prefixMatch : True := by trivial <;> done',
    '/- outer /- mention -/ orphaned -/',
    '-- true statement using mention',
    'theorem noUse (shadowed : True) : True := shadowed',
    'theorem getOther : True := sameName',
    'theorem getLonger : True := prefixMatch',
    'theorem duplicateSource : True := multiple',
    'theorem unusedLet : True := by\n  have dropped := discarded\n  trivial',
    'theorem unusedArgument : True := (fun _ : True => True.intro) discarded',
    'theorem solution : Claim := by exact α',
    'def fresh : Nat := supplied + 1', ''].join('\n')
  const got = traceReuse(opts, body, [m, fragment, pair, unused, shadow, diff, dead, trivia, extra,
    duplicate, make('dup-two', header + duplicate.body)])
  assert.deepEqual(got, [
    { id: m.id, digest: materialDigest(m.body), declaration: 'α' },
    { id: fragment.id, digest: materialDigest(fragment.body), declaration: 'supplied' }
  ])
  assert.deepEqual(readdirSync(opts.workDir), [])
})

test('P05 • Lean rejects failed proofs, mere copies and comment-only sources', live, t => {
  const opts = fixture(t)
  assert.deepEqual(traceReuse(opts, good.replace('exact α', 'exact False.elim'), [m]), [])
  assert.deepEqual(traceReuse(opts, good, [make('all', good)]), [])
  assert.deepEqual(traceReuse(opts, good, [make('hidden', '/- ' + decl + ' -/\ndef outside := 3')]), [])
  assert.deepEqual(readdirSync(opts.workDir), [])
})

test('P05 • CRLF and Unicode positions do not truncate the end of a declaration', live, t => {
  const opts = fixture(t)
  const prefix = 'import Problem\r\n-- 证明\r\n'
  const a = make('a', prefix + 'def firstValue := 12\r\n')
  const b = make('b', prefix + 'def otherValue := 11\r\n')
  const body = a.body + 'def otherValue := 12\r\ndef combined := firstValue + otherValue\r\n'
  assert.deepEqual(traceReuse(opts, body, [a, b]), [
    { id: a.id, digest: materialDigest(a.body), declaration: 'firstValue' }
  ])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { makeDecisionGate, makeLeanCheck, screen } from '../../src/lab/fusion/lean.ts'

const yes = 'import Problem\ntheorem solution : Claim := by exact True.intro\n'
const hole = 'import Problem\ntheorem helper : Claim := by sorry\n'
const partial = 'import Problem\ntheorem helper : Claim := by exact True.intro\n'
const real = {skip: process.env.LEAN ? false : 'set LEAN to a Lean 4.24.0 executable'}
const sha = (bytes: string) => createHash('sha256').update(bytes).digest('hex')
function fixture(t: {after: (f:()=>void)=>void}, problem = 'def Claim := True\ndef Counterexample := False\n') {
  const problemDir = mkdtempSync(join(process.cwd(), 'fusion-lean-'))
  t.after(() => rmSync(problemDir, {recursive:true, force:true}))
  writeFileSync(join(problemDir, 'Problem.lean'), problem)
  writeFileSync(join(problemDir, 'lean-toolchain'), 'leanprover/lean4:v4.24.0\n')
  return {problemDir, workDir:join(problemDir,'checks'), lean:process.env.LEAN ?? 'lean'}
}

test('source policy rejects directives, escapes, bogus declarations and wrong targets', () => {
  screen(yes, true)
  screen(partial, false)
  for (const s of [
    hole, partial, partial + '-- theorem solution : Claim := by trivial',
    partial + '/- /- nested -/ theorem solution : Claim := by trivial -/',
    yes.replace(': Claim', ': Claim ∨ Counterexample'), yes.replace(': Claim', ': True'),
    yes.replace('theorem', 'def'), yes + yes.slice(15),
    ...['import Std','axiom bad : False','unsafe def f := 0','run_cmd pure ()',
      'set_option pp.all true','initialize x : IO Unit ← pure ()','macro "foo" : term => x',
      '#eval 2','example : False := by sorry','open Lean','attribute [simp] solution',
      'theorem sneaky : False := by exact «sorryAx» _ true',
      'example : True := by run_tac pure ()','example : True := by native_decide',
      'example : True := by decide +native'].map(x => yes + x)
  ]) assert.throws(() => screen(s, true), Error, s)
})

test('only exact final bytes go to the gate, policy and frozen inputs cannot be bypassed', t => {
  const opts = fixture(t)
  const seen: string[] = []
  const check = makeLeanCheck({...opts, screen, gate(source) {
    seen.push(source)
    return {pass:false, evidence:'external rejection'}
  }})
  for (const text of [partial, hole, yes.replace('Claim','True')]) assert.equal(check(text,'final').pass,false)
  assert.equal(check(yes,'final').evidence,'external rejection')
  const deny = makeLeanCheck({...opts, screen:() => {throw Error('denied')}, gate:() => {throw Error('unexpected')}})
  assert.match(deny(yes,'final').evidence,/denied/)
  for (const bad of [hole.replace('by sorry','by\n  sorry'),hole.replace('by sorry','by exact sorry'),
    hole.replace('by sorry','by sorry; trivial'),hole.replace('by sorry','by admit')])
    assert.match(check(bad,'draft').evidence,/source_rejected/)
  writeFileSync(join(opts.problemDir,'Problem.lean'),'def Claim := False')
  assert.match(check(yes,'final').evidence,/frozen problem/)
  assert.deepEqual(seen,[yes])
})

test('missing compiler and changed pins are infrastructure failures', t => {
  const opts = fixture(t)
  const gate = makeDecisionGate({...opts, lean:join(opts.problemDir,'missing')})
  assert.match(gate(yes).evidence,/infrastructure/)
  assert.deepEqual(readdirSync(opts.workDir), [])
  writeFileSync(join(opts.problemDir,'lean-toolchain'),'leanprover/lean4:v4.23.0')
  assert.match(makeDecisionGate(opts)(yes).evidence,/expected leanprover/)
  rmSync(join(opts.problemDir,'Problem.lean'))
  assert.match(makeDecisionGate(opts)(yes).evidence,/infrastructure/)
})

test('expected hashes bind both files before the first check, including exact line endings', t => {
  const problem = 'def Claim := True\ndef Counterexample := False\n'
  const pin = 'leanprover/lean4:v4.24.0\n'
  const opts = {...fixture(t,problem),expectedProblemSha:sha(problem),expectedToolchainSha:sha(pin)}
  let calls = 0
  const gate = () => { calls++; return {pass:true,evidence:'external'} }
  const original = makeLeanCheck({...opts,screen,gate})
  assert.equal(original(yes,'final').pass,true)
  for (const [name, bytes] of [['Problem.lean',problem], ['lean-toolchain',pin]] as const) {
    const path = join(opts.problemDir,name)
    writeFileSync(path,bytes.replaceAll('\n','\r\n'))
    assert.match(original(yes,'final').evidence,/frozen problem or toolchain changed/)
    const rejected = makeLeanCheck({...opts,screen,gate})
    const decision = makeDecisionGate(opts)
    writeFileSync(path,bytes)
    for (const result of [decision(yes),rejected(yes,'final'),rejected(partial,'local'),rejected(hole,'draft')]) {
      assert.equal(result.pass,false)
      const evidence = JSON.parse(result.evidence)
      assert.equal(evidence.status,'infrastructure')
      assert.ok(evidence.diagnostic.includes(name + ' SHA-256 mismatch'))
    }
  }
  assert.equal(calls,1)
})

test('real Lean separates draft, local and audited final, leaves no compiled artifacts', real, t => {
  const opts = fixture(t)
  const gate = makeDecisionGate(opts)
  const check = makeLeanCheck({...opts,screen,gate})
  const draft = check(hole,'draft')
  assert.equal(draft.pass,true,draft.evidence)
  assert.deepEqual(JSON.parse(draft.evidence).holes,['helper'])
  assert.equal(check(hole,'local').pass,false)
  const local = check(partial,'local')
  assert.equal(local.pass,true,local.evidence)
  assert.equal(check(partial,'final').pass,false)
  const result = check(yes,'final')
  assert.equal(result.pass,true,result.evidence)
  assert.equal(JSON.parse(result.evidence).branch,'claim')
  assert.deepEqual(JSON.parse(result.evidence).axioms,[])
  assert.match(gate(yes.replace('True.intro','False.elim')).evidence,/compile_failed/)
  assert.deepEqual(readdirSync(opts.workDir),[])
})

test('real Lean verifies Counterexample and rejects inherited unapproved axioms', real, t => {
  const opts = fixture(t,'def Claim := False\ndef Counterexample := True\naxiom surprise : Claim\n')
  const gate = makeDecisionGate(opts)
  const no = gate(yes.replace('Claim','Counterexample'))
  assert.equal(no.branch,'counterexample',no.evidence)
  const bad = gate(yes.replace('True.intro','surprise'))
  assert.equal(bad.pass,false,bad.evidence)
  assert.match(bad.evidence,/unexpected axioms surprise/)
})

test('a pinned file cannot hide a mismatched executable version', t => {
  const opts = fixture(t)
  const wrong = makeDecisionGate({...opts, lean:process.execPath})(yes)
  assert.equal(wrong.pass,false)
  assert.match(wrong.evidence,/Lean version mismatch/)
  assert.deepEqual(readdirSync(opts.workDir),[])
})

test('real Lean audits a standard axiom and binds the original source hash', real, t => {
  const opts = fixture(t,'def Claim := True = True\ndef Counterexample := False\n')
  const source = yes.replace('True.intro','propext Iff.rfl')
  const gate = makeDecisionGate(opts)
  const result = gate(source)
  assert.equal(result.pass,true,result.evidence)
  const receipt = JSON.parse(result.evidence)
  assert.deepEqual(receipt.axioms,['propext'])
  assert.match(receipt.sourceSha256,/^[a-f0-9]{64}$/)
  assert.match(receipt.problemSha256,/^[a-f0-9]{64}$/)
})

// Case 28 gate: build a frozen Problem copy from the public definitions and run
// the independent Audit28 kernel check. The target is derived only from public
// definitions; the archived target/selection stay sealed, so equality with the
// archive is explicitly unknown.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {sha, run} from '../src/verify/common.ts'

export const TARGET = 'Case28.Target'
export const TARGET_RECEIPT = 'Problem/Case28.Target'
export const ROOT = 'Submission/solution'

// The public Problem.lean defines Point, weight, link, Domain, A and B. The
// technical rerun uses the natural assignment A ↔ B on the stated domain.
// This is NOT copied from private/ and is not claimed to equal the sealed
// archive target.
export const TARGET_SOURCE = `
namespace Case28

/-- Technical-rerun target derived from the public definitions:
for every odd positive m and every point x with m ∣ weight x, A m x ↔ B m x. -/
def Target : Prop :=
  ∀ (m : Int) (x : Point), Domain m x → (A m x ↔ B m x)

end Case28
`

export interface PreparedCase {
  dir: string
  publicProblem: string
  frozenProblem: string
  target: string
  targetSourceSha: string
}

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf('--' + name)
  return i >= 0 ? args[i + 1] : undefined
}

export function prepare(publicCase: string, outDir: string): PreparedCase {
  const src = path.resolve(publicCase)
  const dir = path.resolve(outDir)
  const problem = path.join(src, 'Problem.lean')
  if (!fs.existsSync(problem)) throw new Error('missing public Problem.lean: ' + problem)
  // Idempotent prepare: a previous read-only copy must not block a rerun.
  fs.rmSync(dir, {recursive: true, force: true})
  fs.mkdirSync(dir, {recursive: true})
  const targetFile = path.join(dir, 'Target28.lean')
  fs.writeFileSync(targetFile, TARGET_SOURCE, {mode: 0o444})
  const frozen = fs.readFileSync(problem, 'utf8').replace(/\s*$/, '\n') + TARGET_SOURCE
  fs.writeFileSync(path.join(dir, 'Problem.lean'), frozen, {mode: 0o444})
  for (const name of ['TASK.md', 'lean-toolchain']) {
    const file = path.join(src, name)
    if (!fs.existsSync(file)) throw new Error('missing public file: ' + file)
    fs.copyFileSync(file, path.join(dir, name))
  }
  const receipt: PreparedCase = {
    dir,
    publicProblem: sha(fs.readFileSync(problem)),
    frozenProblem: sha(Buffer.from(frozen)),
    target: TARGET,
    targetSourceSha: sha(TARGET_SOURCE),
  }
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify(receipt, null, 2) + '\n', {mode: 0o444})
  return receipt
}

export interface GateResult {
  pass: boolean
  kind: 'full' | 'partial'
  caseDir: string
  work: string
  out: string
  target: string
  reason?: string
  grade?: unknown
}

export function gate(publicCase: string, work: string, out: string, final = true): GateResult {
  const prepared = prepare(publicCase, path.join(out, 'case'))
  const checkDir = path.join(out, 'check')
  fs.mkdirSync(checkDir, {recursive: true})
  const r = run(prepared.dir, path.resolve(work), checkDir, final, {
    target: TARGET_RECEIPT,
    root: ROOT,
    auditModule: 'Audit28',
  })
  return {
    pass: r.pass,
    kind: final ? 'full' : 'partial',
    caseDir: prepared.dir,
    work: path.resolve(work),
    out: checkDir,
    target: TARGET,
    reason: r.reason,
    grade: r.audit,
  }
}

async function main() {
  const [op, ...args] = process.argv.slice(2)
  if (op === 'prepare') {
    const src = arg(args, 'case')
    const out = arg(args, 'out')
    if (!src || !out) throw new Error('usage: gate28.ts prepare --case PUBLIC --out DIR')
    console.log(JSON.stringify(prepare(src, out)))
    return
  }
  if (op === 'check' || op === 'selftest') {
    const src = arg(args, 'case')
    const work = arg(args, 'work')
    const out = arg(args, 'out')
    if (!src || !out) throw new Error('usage: gate28.ts check --case PUBLIC --work WORK --out DIR [--partial]')
    if (op === 'selftest') {
      // Two rejected solutions: a forbidden axiom and a local lemma that does
      // not prove the target. Both must fail the full gate.
      const dir = path.resolve(out)
      fs.mkdirSync(dir, {recursive: true})
      const bad = path.join(dir, 'bad-axiom.lean')
      fs.writeFileSync(bad, ['import Problem', '', `axiom smoke_bad : ${TARGET}`, '', `theorem solution : ${TARGET} := smoke_bad`, ''].join('\n'))
      const local = path.join(dir, 'local.lean')
      fs.writeFileSync(local, ['import Problem', '', 'theorem solution : True := trivial', ''].join('\n'))
      const a = gate(src, bad, path.join(dir, 'bad-axiom'), true)
      const b = gate(src, local, path.join(dir, 'local'), true)
      const report = {kind: 'gate28-selftest', badAxiomRejected: !a.pass, localTargetRejected: !b.pass, ok: !a.pass && !b.pass}
      fs.writeFileSync(path.join(dir, 'selftest.json'), JSON.stringify(report, null, 2) + '\n')
      console.log(JSON.stringify(report))
      if (!report.ok) process.exitCode = 1
      return
    }
    if (!work) throw new Error('--work is required')
    const r = gate(src, work, out, !args.includes('--partial'))
    fs.writeFileSync(path.join(path.resolve(out), 'gate.json'), JSON.stringify(r, null, 2) + '\n')
    console.log(JSON.stringify({pass: r.pass, kind: r.kind, target: r.target, reason: r.reason}))
    if (!r.pass) process.exitCode = 1
    return
  }
  throw new Error('usage: gate28.ts prepare|check|selftest')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(String(error instanceof Error ? error.message : error))
    process.exitCode = 2
  })
}

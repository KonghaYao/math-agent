/** Lean 4.24.0 proof gate. Problem.lean and the Lean executable are trusted inputs.
 * Node 24 runs this file directly. Every call has its own module directory. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type GateResult = {
  pass: boolean
  status: string
  diagnostic: string
  axioms: string[]
  reachable: string[]
  edges: [string, string][]
  version: string
  usedArgs: Record<string, boolean[]>
  paths: Record<string, string[]>
}

const allowedAxioms = new Set(['propext', 'Quot.sound', 'Classical.choice'])
const pinned = /^Lean \(version 4\.24\.0, [^,]+, commit 797c613eb9b6d4ec95db23e3e00af9ac6657f24b, Release\)$/
const name = /^[\p{L}][\p{L}\p{N}\p{M}_'!?]*$/u
const driver = readFileSync(new URL('./Main.lean', import.meta.url))
const audit = readFileSync(new URL('./Audit.lean', import.meta.url))
// Only compiled trusted inputs are cached. No candidate modules are ever reused.
let trustedAudit: { bin: string, data: Buffer } | undefined
let trustedProblem: { bin: string, text: string, data: Buffer } | undefined

function truncate(s: string) {
  const b = Buffer.from(s)
  if (b.length <= 10240) return s
  return b.subarray(0, 10230).toString('utf8') + '\n…'
}

function witness(roots: string[], edges: [string, string][]) {
  const paths: Record<string, string[]> = Object.create(null)
  const queue = [...roots]
  for (const n of roots) paths[n] = [n]
  const next = new Map<string, string[]>()
  for (const [a, b] of edges) {
    if (!next.has(a)) next.set(a, [])
    next.get(a)!.push(b)
  }
  for (const a of queue) {
    for (const b of next.get(a) ?? []) {
      if (b in paths) continue
      paths[b] = [...paths[a], b]
      queue.push(b)
    }
  }
  return paths
}

export function gate(problem: string, source: string, targets: string[], lean: string): GateResult {
  let version = ''
  const fail = (status: string, diagnostic: string): GateResult => ({
    pass: false, status, diagnostic: truncate(diagnostic), version,
    axioms: [], edges: [], reachable: [], usedArgs: {}, paths: {}
  })
  const deadline = performance.now() + 35000
  let dir: string | undefined
  try {
    const bin = realpathSync(lean)
    const cwd = dir = mkdtempSync(join(process.cwd(), '.lean-gate-'))
    const env = { LEAN_PATH: cwd, HOME: cwd, TMPDIR: cwd, PATH: dirname(bin), LANG: 'C.UTF-8' }
    function run(args: string[]) {
      const timeout = Math.floor(deadline - performance.now())
      if (timeout <= 0) throw new Error('Lean timeout')
      const p = spawnSync(bin, args, {
        cwd, env, timeout, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024,
        killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe']
      })
      if (p.error) throw p.error
      return { ok: p.status === 0, out: (p.stdout + '\n' + p.stderr).trim() || (p.signal ?? '') }
    }
    const v = run(['--version'])
    version = v.out
    if (!v.ok || !pinned.test(version)) return fail('toolchain', 'Expected the pinned Lean 4.24.0 release, got ' + version)
    if (!source.isWellFormed() || /[\p{Cf}\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f\x7f«»]/u.test(source))
      return fail('policy', 'Control characters and escaped identifiers are disallowed')
    if (targets.some(n => !name.test(n))) return fail('target', 'Expected simple theorem names')
    const roots = [...new Set(targets)]
    const save = (file: string, data: string | Buffer) => writeFileSync(join(cwd, file), data)
    const load = (file: string) => readFileSync(join(cwd, file))
    save('Problem.lean', problem)
    if (trustedProblem?.bin === bin && trustedProblem.text === problem) save('Problem.olean', trustedProblem.data)
    else {
      const p = run(['-j1', '-o', 'Problem.olean', 'Problem.lean'])
      if (!p.ok) return fail('problem', p.out)
      trustedProblem = { bin, text: problem, data: load('Problem.olean') }
    }
    save('Audit.lean', audit)
    if (trustedAudit?.bin === bin) save('Audit.olean', trustedAudit.data)
    else {
      const p = run(['-j1', '-o', 'Audit.olean', 'Audit.lean'])
      if (!p.ok) return fail('audit', p.out)
      trustedAudit = { bin, data: load('Audit.olean') }
    }
    save('Candidate.lean', source)
    save('Main.lean', driver)
    const p = run(['-j1', '--run', 'Main.lean', ...roots])
    if (!p.ok) return fail('audit', p.out)
    const data = JSON.parse(load('Result.json').toString('utf8'))
    if (!['pass', 'axiom'].includes(data.status)) return fail(data.status, data.diagnostic)
    const { status, diagnostic, axioms, reachable, edges, usedArgs } = data
    const paths = witness(roots, edges)
    if (!roots.every(n => reachable.includes(n)) || !reachable.every((n: string) => n in paths))
      return fail('audit', 'Incomplete dependency witnesses')
    const pass = status === 'pass' && axioms.every((a: string) => allowedAxioms.has(a))
    return { pass, status: pass ? 'pass' : 'axiom', diagnostic: truncate(diagnostic), version,
      axioms, reachable, edges, usedArgs, paths }
  } catch (err) {
    const msg = String(err)
    return fail(/timeout|ETIMEDOUT/.test(msg) ? 'timeout' : version ? 'audit' : 'toolchain', msg)
  } finally {
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
}

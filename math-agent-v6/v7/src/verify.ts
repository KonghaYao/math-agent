import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join } from 'node:path'
import { gate, type GateResult } from '../../v6/kernel/gate.ts'
import { body, ids, joinProof, type Plan } from '../../v6/src/contracts.ts'
import { sha } from '../../v6/src/store.ts'
import { probePlan } from './graph.ts'

export type Check = { pass: boolean, status: string, diagnostic: string, digest?: string }
export type Edge = {
  from: string, to: string, used: boolean, inGraph: boolean,
  broken: boolean, diagnostic: string, cutStatus?: string
}
export type Merge = Check & { source: string, edges: Edge[], inputs?: Record<string, string> }
export interface Verifier {
  plan(problem: string, p: Plan): Check
  part(problem: string, p: Plan, id: string, source: string): Check
  merge(problem: string, p: Plan, files: Record<string, string>): Merge
  final(problem: string, source: string): Check
}

export type FinalVote = { decision: 'ACCEPT' | 'REJECT', uses: Record<string, string> }
export type Solo = {
  status: 'PARTIAL' | 'COMPLETE' | 'MISSING', checks: number,
  gap: string, clean: boolean, compiled: boolean
}
type Author = { author: string, digest: string }
export type Credit = Author & { handoff?: Author }

const fail = (status: string, reason: unknown): Check =>
  ({ pass: false, status, diagnostic: String(reason) })
const checked = (result: GateResult, source: string): Check => ({
  pass: result.pass, status: result.status, diagnostic: result.diagnostic, digest: sha(source)
})

// A failed elaboration alone is insufficient. Only count a diagnostic
// about the precise removed binder. Ambiguous failures stay uncredited.
export function missingPremise(from: string, cut: Check): boolean {
  if (!ids.includes(from) || cut.pass || cut.status !== 'compile') return false
  const error = /^(?:Candidate\.lean:\d+:\d+:\s*error(?:\(lean\.unknownIdentifier\))?:\s*)?unknown (?:identifier|constant)\s+[`'‘]([^’`']+)[’`']/gim
  // Projection notation may preserve the field name in Lean's diagnostic.
  return [...cut.diagnostic.matchAll(error)].some(match => match[1].split('.')[0] === from)
}

// In contrast to the audited check, compile both files from scratch and
// without the gate's trusted-module cache. The toolchain was pinned by gate.
function recompile(bin: string, problem: string, source: string): Check {
  const cwd = mkdtempSync(join(process.cwd(), '.v7-replay-'))
  try {
    const env = { LEAN_PATH: cwd, HOME: cwd, TMPDIR: cwd, PATH: dirname(bin), LANG: 'C.UTF-8' }
    writeFileSync(join(cwd, 'Problem.lean'), problem)
    writeFileSync(join(cwd, 'Solution.lean'), source)
    for (const args of [['-j1', '-o', 'Problem.olean', 'Problem.lean'], ['-j1', 'Solution.lean']]) {
      const result = spawnSync(bin, args, {
        cwd, env, encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL',
        maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe']
      })
      if (result.error) return fail(/ETIMEDOUT/.test(String(result.error)) ? 'timeout' : 'replay', result.error)
      if (result.status !== 0) return fail('replay', result.signal || (result.stdout + result.stderr).slice(0, 10240))
    }
    return { pass: true, status: 'pass', diagnostic: '', digest: sha(source) }
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

function contract(p: Plan, id: string, source: string) {
  if (!ids.includes(id) || source.includes('/-')) throw Error('Invalid module or block comment')
  body(p, id, source)
}

export function leanVerifier(lean: string): Verifier {
  if (!isAbsolute(lean)) throw Error('Expected absolute Lean path')
  return {
    plan(problem, p) {
      const source = probePlan(p)
      return checked(gate(problem, source, [], lean), source)
    },
    part(problem, p, id, source) {
      try { contract(p, id, source) }
      catch (err) { return fail('contract', err) }
      return checked(gate(problem, source, [id], lean), source)
    },
    merge(problem, p, files) {
      const parts: Record<string, GateResult> = {}
      const inputs: Record<string, string> = {}
      let source: string
      try {
        for (const id of ids) {
          const file = files[id]
          contract(p, id, file)
          inputs[id] = sha(file)
          const local = gate(problem, file, [id], lean)
          if (!local.pass) return { ...checked(local, file), source: '', edges: [] }
          parts[id] = local
        }
        source = joinProof(p, files)
      } catch (err) {
        return { ...fail('contract', err), source: '', edges: [] }
      }
      const full = gate(problem, source, ['solution'], lean)
      const result: Merge = { ...checked(full, source), source, inputs, edges: [] }
      if (!full.pass) {
        if (['compile', 'target', 'policy', 'axiom'].includes(full.status)) result.status = 'link'
        return result
      }
      for (const { name: to, deps } of p.parts) {
        for (const [index, from] of deps.entries()) {
          // v6 removes the binder in the isolated consumer. No global name
          // can accidentally replace the missing premise in that file.
          const cut = gate(problem, joinProof(p, files, [from, to]), [to], lean)
          result.edges.push({
            from, to, inGraph: full.reachable.includes(from) && full.reachable.includes(to),
            used: parts[to].usedArgs[to]?.[index] === true && full.usedArgs[to]?.[index] === true,
            broken: missingPremise(from, cut), cutStatus: cut.status, diagnostic: cut.diagnostic
          })
        }
      }
      return result
    },
    final(problem, source) {
      const result = gate(problem, source, ['solution'], lean)
      if (!result.pass) return checked(result, source)
      try { return recompile(realpathSync(lean), problem, source) }
      catch (err) { return fail('replay', err) }
    }
  }
}

function partial(s: Solo) {
  return s?.status === 'PARTIAL' && s.clean === true && s.compiled === false &&
    Number.isSafeInteger(s.checks) && s.checks > 0 && typeof s.gap === 'string' && !!s.gap.trim()
}

// Inputs are controller records. Reviewer identity, independence, vote order,
// sealed candidate and solo receipt checks are enforced before this reduction.
export function score(merge: Merge, final: Check, votes: FinalVote[],
    credits: Record<string, Credit>, solo: Solo[], files: Record<string, string>) {
  const digest = sha(merge.source)
  const team = !!merge.source && [merge, final].every(check =>
    check.pass === true && check.status === 'pass' && (check.digest === undefined || check.digest === digest)) &&
    votes.length === 3 && [0, 1, 2].every(i => votes[i]?.decision === 'ACCEPT')
  const verified = ids.every(id => {
    const credit = credits[id]
    return typeof credit?.author === 'string' && !!credit.author.trim() && credit.author === credit.author.trim() &&
      typeof files[id] === 'string' && credit.digest === sha(files[id]) &&
      (merge.inputs === undefined || merge.inputs[id] === credit.digest)
  })
  const live = new Set<string>()
  if (team && verified) {
    live.add('v6c')
    // Walk backwards, stopping at any unsupported edge, even within one author.
    for (const to of ids.slice().reverse()) {
      if (!live.has(to)) continue
      for (const from of ids.slice(0, ids.indexOf(to))) {
        const edges = merge.edges.filter(edge => edge.from === from && edge.to === to)
        const edge = edges[0]
        if (edges.length !== 1 || edge.used !== true || edge.inGraph !== true || edge.broken !== true) continue
        if (!missingPremise(from, {
          pass: false, status: edge.cutStatus ?? 'compile', diagnostic: edge.diagnostic
        })) continue
        const key = from + '->' + to
        if (votes.every(v => typeof v.uses?.[key] === 'string' && v.uses[key].trim())) live.add(from)
      }
    }
  }
  const contributors = [...new Set([...live].map(id => credits[id].author))]
  const cooperative = contributors.length >= 2
  const handoffs = cooperative ? [...live].filter(id => {
    const { author, digest: hash, handoff } = credits[id]
    return handoff?.author === author && handoff.digest === hash
  }) : []
  const strict = cooperative && solo.length === 2 && partial(solo[0]) && partial(solo[1])
  return { team, cooperative, strict, contributors, handoffs, live: [...live] }
}

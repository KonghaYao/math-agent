import assert from 'node:assert/strict'
import { ids, part, probe, validate, type Plan } from '../../v6/src/contracts.ts'
import { sha } from '../../v6/src/store.ts'

export type { Plan }

function text(value: unknown): asserts value is string {
  assert(typeof value === 'string' && value.trim() && value.isWellFormed(), 'Expected non-empty text')
}

function record(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  assert(value && typeof value === 'object' && !Array.isArray(value), 'Expected an object')
  for (const key of Object.keys(value)) assert(keys.includes(key), 'Unexpected field: ' + key)
}

// A narrow preflight for the project declaration language. The Lean probe
// remains mandatory for typing, closure and the kernel's syntax restrictions.
const forbidden = new Set([
  'Claim', 'solution', ...ids, 'theorem', 'lemma', 'axiom', 'example', 'abbrev',
  'sorry', 'sorryAx', 'admit', 'by', 'rfl', 'trivial', 'exact', 'have', 'unsafe',
  'instance', 'opaque', 'namespace', 'section', 'import', 'set_option', 'macro',
  'elab', 'syntax', 'attribute', 'initialize', 'native_decide', 'run_cmd', 'run_tac'
])

function fragment(code: string, shared: boolean): string[] {
  assert(!/--|\/-|[\p{C}«»"`]|\?_/u.test(code.replace(/[\n\t]/g, '')), 'Invalid declaration text')
  const names: string[] = []
  const declarations = /^(?:noncomputable )?def ([\p{L}][\p{L}\p{N}\p{M}_'!?]*)(?=\s|:|\(|\{|\[)/gmu
  if (shared) {
    for (const m of code.matchAll(declarations)) {
      assert(names.length || m.index === 0, 'Expected a plain shared definition')
      assert(!names.includes(m[1]), 'Duplicate shared definition')
      names.push(m[1])
    }
    assert(!code || names.length, 'Missing shared definition')
  }
  let defs = 0
  for (const name of code.match(/[\p{L}_][\p{L}\p{N}\p{M}_'!?]*/gu) ?? []) {
    assert(!forbidden.has(name), 'Forbidden declaration token: ' + name)
    if (name === 'def') defs++
  }
  assert.equal(defs, names.length, 'Only top-level shared definitions are allowed')
  return names
}

export function plan(raw: unknown): Plan {
  record(raw, ['id', 'risk', 'shared', 'parts'])
  assert(typeof raw.shared === 'string' && raw.shared.isWellFormed())
  assert(Array.isArray(raw.parts) && raw.parts.length === ids.length, 'Expected three modules')
  for (const item of raw.parts) {
    record(item, ['name', 'prefix', 'goal', 'scope', 'deps'])
    text(item.goal)
    text(item.scope)
    assert(Array.isArray(item.deps) && item.deps.every(d => typeof d === 'string'))
  }

  // Reuse the v6 topology, exact final target, names and proof signatures.
  const p = validate(raw)
  fragment(p.shared, true)
  for (const [i, item] of p.parts.entries()) {
    const input: Record<string, unknown> = raw.parts[i]
    if ('name' in input) assert.equal(input.name, item.name, 'Renamed module')
    if ('prefix' in input) assert.equal(input.prefix, item.prefix, 'Changed prefix')
    if (item.name !== 'v6c') fragment(item.goal, false)
  }
  // The v6 parser keeps the caller's dependency arrays. Detach them before
  // computing any digest or retaining a sealed plan.
  return structuredClone(p)
}

export function probePlan(p: Plan): string {
  const checked = plan(p)
  const names = fragment(checked.shared, true)
  // A predicate is data here (its type is in Type). A proof, including a
  // function returning a proof, has a type in Prop and cannot inhabit α.
  const checks = names.map((name, i) =>
    'noncomputable def v7CheckData' + i + ' := (fun (α : Type _) (_x : α) => (0 : Nat)) _ (@' + name + ')\n')
  return probe(checked) + checks.join('')
}

export function planHash(p: Plan): string {
  return sha(JSON.stringify(plan(p)))
}

export function closureHash(p: Plan, id: string): string {
  assert(ids.includes(id), 'Unknown module')
  const checked = plan(p)
  const needed = new Set([id])
  for (const key of needed) for (const dep of part(checked, key).deps) needed.add(dep)
  const statements = checked.parts.filter(n => needed.has(n.name)).map(n => [n.name, n.goal, n.deps])
  return sha(JSON.stringify([checked.shared, statements]))
}

// Approval needs a substantive change. After that threshold is crossed,
// invalidate conservatively on exact bytes, including shared definitions.
function signatures(p: Plan): string {
  const compact = (s: string) => s.replace(/\s/gu, '')
  return JSON.stringify([compact(p.shared), p.parts.map(n => [compact(n.goal), n.deps])])
}

export function invalidated(before: Plan, after: Plan): string[] {
  const a = plan(before)
  const b = plan(after)
  if (signatures(a) === signatures(b)) return []
  if (a.shared !== b.shared) return [...ids]
  const stale = new Set<string>()
  for (const id of ids) {
    const prior = part(a, id)
    const next = part(b, id)
    if (prior.goal !== next.goal || prior.deps.join() !== next.deps.join() ||
        [...prior.deps, ...next.deps].some(d => stale.has(d))) stale.add(id)
  }
  return [...stale]
}

export type Proposal = { proposer: string, evidence: string, reason: string, bridge: string }
export type Approval = Proposal & {
  digest: string
  blind: { actor: string, plan: string, seq: number }
  counter: { actor: string, finding: string, alternative: string | null, seq: number }
  judge: { actor: string, decision: 'approve' | 'reject', reason: string, seq: number }
}

export function proposalHash(p: Proposal, before: Plan, after: Plan): string {
  for (const field of [p.proposer, p.evidence, p.reason, p.bridge]) text(field)
  return sha(JSON.stringify(['v7.replan', planHash(before), planHash(after),
    p.proposer, p.evidence, p.reason, p.bridge]))
}

// Sequence numbers come from the controller journal, not the reviewers.
// The controller validates evidence IDs and distinct assigned sessions.
export function assertApproval(a: Approval, before: Plan, after: Plan, excluded: string[]): void {
  assert.equal(a.digest, proposalHash(a, before, after), 'Proposal digest mismatch')
  assert(invalidated(before, after).length, 'No substantive change')
  const {blind, counter, judge} = a
  for (const s of [blind.plan, counter.finding, judge.reason]) text(s)
  for (const id of [a.proposer, blind.actor, judge.actor, ...excluded]) {
    text(id)
    assert(id === id.trim().normalize('NFC') && !/\p{C}/u.test(id), 'Invalid participant')
  }
  assert.equal(blind.actor, counter.actor, 'Blind reviewer must submit the challenge')
  const unavailable = new Set([a.proposer, ...excluded])
  assert(!unavailable.has(blind.actor) && !unavailable.has(judge.actor) &&
    judge.actor !== blind.actor, 'Independent reviewer and judge required')
  assert([blind, counter, judge].every(x => Number.isSafeInteger(x.seq) && x.seq >= 0) &&
    blind.seq < counter.seq && counter.seq < judge.seq, 'Review out of order')
  assert.equal(counter.alternative, null, 'Untried alternative')
  assert.equal(judge.decision, 'approve', 'Revision rejected')
}

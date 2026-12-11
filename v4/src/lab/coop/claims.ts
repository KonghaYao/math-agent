// Claim-level AND/OR DAG. Retraction never deletes history: it records the
// retracted node, marks unsatisfied downstream nodes `unsupported`, and keeps
// an alternative OR path if one remains valid. An H node is marked
// `needs_revision` instead of being silently retracted.
import assert from 'node:assert/strict'
import {eventHash} from './materials.ts'

export type ClaimKind = 'definition' | 'lemma' | 'counterexample' | 'bridge' | 'H' | 'demand'
export type CheckedStatus = 'draft' | 'local' | 'kernel' | 'refuted'
export type ClaimStatus = CheckedStatus | 'retracted' | 'unsupported' | 'needs_revision'
export type ClaimVisibility = 'public' | 'H' | 'verifier'

export interface ClaimDependency {
  id: string
  mode: 'and' | 'or'
}

export interface Claim {
  id: string
  author: string
  arm: string
  kind: ClaimKind
  statement: string
  lean_name: string
  artifact_sha: string
  checker: {
    kind: 'local' | 'kernel'
    pass: boolean
    at: string
    // Controller-written binding to the exact checked artifact. A model cannot
    // populate these: they are added only after the controller gated the
    // published Lean file. Bridge claims require them.
    work?: string
    sha256?: string
    decl?: string | null
  }
  checked: CheckedStatus
  status: ClaimStatus
  deps: ClaimDependency[]
  visibility: ClaimVisibility
  supersedes: string | null
  retracted_by: string | null
  supported_by?: string[]
  revision_reason?: string
}

export interface ClaimEvent {
  seq: number
  at: string
  action: 'add' | 'retract' | 'status'
  claim: string
  detail: string
  prior: string
  hash: string
}

export interface ClaimState {
  version: 1
  claims: Claim[]
  events: ClaimEvent[]
}

export function emptyClaims(): ClaimState {
  return {version: 1, claims: [], events: []}
}

function append(state: ClaimState, action: ClaimEvent['action'], claim: string, detail: string, at = new Date().toISOString()): void {
  const prior = state.events.at(-1)?.hash ?? ''
  const body = {seq: state.events.length + 1, at, action, claim, detail}
  state.events.push({...body, prior, hash: eventHash(prior, body)})
}

export function addClaim(state: ClaimState, input: Omit<Claim, 'status' | 'retracted_by'> & Partial<Pick<Claim, 'status' | 'retracted_by'>>): Claim {
  assert(input.id.trim() && input.author.trim() && input.statement.trim(), 'claim identity')
  assert(!state.claims.some((c) => c.id === input.id), 'duplicate claim ' + input.id)
  assert(input.deps.every((d) => d.mode === 'and' || d.mode === 'or'), 'dependency mode')
  assert(new Set(input.deps.map((d) => d.id)).size === input.deps.length, 'duplicate dependency')
  assert(!input.deps.some((d) => d.id === input.id), 'self dependency')
  for (const dep of input.deps) assert(state.claims.some((c) => c.id === dep.id), 'unknown dependency ' + dep.id)
  if (input.checked === 'kernel') assert(input.checker.kind === 'kernel' && input.checker.pass, 'kernel claim needs a passing kernel check')
  if (input.checked === 'local') assert(input.checker.pass, 'local claim needs a passing check')
  if (input.checked === 'draft') assert(!input.checker.pass, 'draft claim cannot carry a passing check')
  const claim: Claim = {
    ...input,
    deps: input.deps.map((d) => ({...d})),
    status: input.checked,
    retracted_by: null,
  }
  state.claims.push(claim)
  append(state, 'add', claim.id, `${claim.kind}:${claim.checked}`)
  evaluateClaims(state)
  return state.claims.find((c) => c.id === claim.id)!
}

interface Validity {
  valid: boolean
  supported_by: string[]
}

export function evaluateClaims(state: ClaimState): {claims: Claim[], needsRevision: string[], changed: Array<{id: string, from: ClaimStatus, to: ClaimStatus}>} {
  const byId = new Map(state.claims.map((c) => [c.id, c]))
  const memo = new Map<string, Validity>()
  const stack = new Set<string>()

  function visit(id: string): Validity {
    const cached = memo.get(id)
    if (cached) return cached
    assert(!stack.has(id), 'claim dependency cycle at ' + id)
    const c = byId.get(id)
    assert(c, 'unknown claim ' + id)
    stack.add(id)
    let valid = false
    let supported: string[] = []
    if (!c.retracted_by && c.status !== 'retracted' && c.checked !== 'refuted') {
      if (c.checked === 'local' || c.checked === 'kernel') {
        if (!c.checker.pass) valid = false
        else if (!c.deps.length) valid = true
        else {
          const modes = new Set(c.deps.map((d) => d.mode))
          assert(modes.size === 1, 'a claim cannot mix AND and OR dependencies')
          if (modes.has('and')) {
            valid = c.deps.every((d) => visit(d.id).valid)
            if (valid) supported = c.deps.map((d) => d.id)
          } else {
            supported = c.deps.filter((d) => visit(d.id).valid).map((d) => d.id)
            valid = supported.length > 0
          }
        }
      }
    }
    stack.delete(id)
    const out = {valid, supported_by: supported}
    memo.set(id, out)
    return out
  }

  const changed: Array<{id: string, from: ClaimStatus, to: ClaimStatus}> = []
  for (const c of state.claims) {
    const before = c.status
    if (c.retracted_by || before === 'retracted' || c.checked === 'refuted') {
      c.status = c.checked === 'refuted' ? 'refuted' : 'retracted'
      continue
    }
    const v = visit(c.id)
    c.supported_by = v.supported_by
    if (c.checked === 'draft') c.status = 'draft'
    else if (v.valid) c.status = c.checked
    else c.status = c.kind === 'H' ? 'needs_revision' : 'unsupported'
    if (before !== c.status) changed.push({id: c.id, from: before, to: c.status})
  }
  for (const row of changed) append(state, 'status', row.id, `${row.from}->${row.to}`)
  const needsRevision = state.claims.filter((c) => c.status === 'needs_revision').map((c) => c.id)
  return {claims: state.claims, needsRevision, changed}
}

export function retract(state: ClaimState, id: string, by: string, reason: string, at = new Date().toISOString()): ClaimState {
  const c = state.claims.find((x) => x.id === id)
  assert(c, 'unknown claim ' + id)
  assert(!c.retracted_by, 'claim already retracted: ' + id)
  assert(reason.trim(), 'retraction needs a reason')
  c.retracted_by = by
  c.revision_reason = reason
  c.status = 'retracted'
  append(state, 'retract', id, reason, at)
  evaluateClaims(state)
  return state
}

// Downstream statuses actually executed by evaluateClaims. An audit uses this
// to reject a run that recorded a retraction but kept stale local/kernel
// downstream claims.
export function staleAfterRetraction(state: ClaimState): string[] {
  const retracted = new Set(state.claims.filter((c) => c.retracted_by || c.status === 'retracted').map((c) => c.id))
  const bad: string[] = []
  for (const c of state.claims) {
    if (retracted.has(c.id)) continue
    if (c.deps.some((d) => retracted.has(d.id)) && (c.status === 'local' || c.status === 'kernel')) bad.push(c.id)
  }
  return bad
}

export function alternativePaths(state: ClaimState, id: string): string[][] {
  const byId = new Map(state.claims.map((c) => [c.id, c]))
  const out: string[][] = []
  function walk(cur: string, path: string[]): void {
    const c = byId.get(cur)
    if (!c) return
    if (!c.deps.length) {
      out.push([...path, cur])
      return
    }
    for (const d of c.deps) if (byId.get(d.id)?.status === 'local' || byId.get(d.id)?.status === 'kernel') walk(d.id, [...path, cur])
  }
  walk(id, [])
  return out
}

export function verifyClaimEvents(state: ClaimState): {pass: boolean, reason?: string} {
  try {
    let prior = ''
    for (let i = 0; i < state.events.length; i++) {
      const e = state.events[i]
      assert.equal(e.seq, i + 1, 'claim event sequence gap')
      assert.equal(e.prior, prior, 'claim event chain break')
      const body = {seq: e.seq, at: e.at, action: e.action, claim: e.claim, detail: e.detail}
      assert.equal(e.hash, eventHash(prior, body), 'claim event hash mismatch')
      prior = e.hash
    }
    return {pass: true}
  } catch (error) {
    return {pass: false, reason: String(error)}
  }
}

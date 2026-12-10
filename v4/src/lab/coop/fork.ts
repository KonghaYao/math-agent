// Counterfactual fork at a real handed-off artifact. The freeze is a canonical
// hash of the state before handoff; branches copy that state and differ only in
// when the frozen material becomes available (A immediately, B after k turns,
// C never). Budget/model/prompt/seed are identical, and only the receiver is
// forked; producer work is not rerun.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

export const DELAY_K = 2

export interface FrozenState {
  at: string
  handoff: {from: string, to: string, claim: string, artifact_sha: string, used_in_check: boolean}
  pool_manifest: string
  workspaces: Record<string, string>
  remaining: Record<string, number>
  model: string
  build: string
  lean: string
  prompt_sha: string
  seed: number | null
}

export interface Frozen extends FrozenState {
  id: string
}

export interface ForkBranch {
  id: 'A' | 'B' | 'C'
  receiver: string
  delay: number | null
  budget: number
  model: string
  build: string
  lean: string
  prompt_sha: string
  seed: number | null
  state_sha: string
  materials: 'immediate' | 'delayed' | 'never'
}

export interface Fork {
  version: 1
  id: string
  frozen: Frozen
  branches: ForkBranch[]
}

export interface BranchResult {
  branch: 'A' | 'B' | 'C'
  solved: boolean
  localClaims: string[]
  hFormed: boolean
  turns: number
  checks: number
  tokens: {in: number, out: number, total: number, source: 'mini_summary' | 'unknown'}
}

const hash = (value: string): string => createHash('sha256').update(value).digest('hex')

function canonical(state: FrozenState): string {
  return JSON.stringify({
    at: state.at,
    handoff: state.handoff,
    pool_manifest: state.pool_manifest,
    workspaces: Object.fromEntries(Object.entries(state.workspaces).sort(([a], [b]) => a.localeCompare(b))),
    remaining: Object.fromEntries(Object.entries(state.remaining).sort(([a], [b]) => a.localeCompare(b))),
    model: state.model,
    build: state.build,
    lean: state.lean,
    prompt_sha: state.prompt_sha,
    seed: state.seed,
  })
}

export function freeze(state: FrozenState): Frozen {
  assert(state.handoff.used_in_check, 'fork must start from a handoff actually used in a check')
  assert(state.handoff.from !== state.handoff.to, 'producer and receiver must differ')
  assert(state.remaining[state.handoff.to] > 0, 'receiver has no remaining budget')
  assert(state.prompt_sha.trim() && state.model.trim() && state.build.trim() && state.lean.trim(), 'freeze identity')
  return {...state, workspaces: {...state.workspaces}, remaining: {...state.remaining}, id: hash(canonical(state))}
}

export function createFork(frozen: Frozen, k = DELAY_K): Fork {
  const receiver = frozen.handoff.to
  const budget = frozen.remaining[receiver]
  const state_sha = hash(canonical(frozen))
  const base = {
    receiver,
    budget,
    model: frozen.model,
    build: frozen.build,
    lean: frozen.lean,
    prompt_sha: frozen.prompt_sha,
    seed: frozen.seed,
    state_sha,
  }
  const branches: ForkBranch[] = [
    {...base, id: 'A', delay: 0, materials: 'immediate'},
    {...base, id: 'B', delay: k, materials: 'delayed'},
    {...base, id: 'C', delay: null, materials: 'never'},
  ]
  return {version: 1, id: 'fork-' + frozen.id.slice(0, 12), frozen, branches}
}

export function verifyFork(fork: Fork): {pass: boolean, reasons: string[]} {
  const reasons: string[] = []
  const ids = fork.branches.map((b) => b.id).sort().join('')
  if (ids !== 'ABC') reasons.push('fork needs exactly branches A, B, C')
  if (new Set(fork.branches.map((b) => b.receiver)).size !== 1) reasons.push('fork may only fork the receiver')
  const receiver = fork.branches[0]?.receiver
  if (receiver && receiver !== fork.frozen.handoff.to) reasons.push('fork receiver differs from frozen handoff receiver')
  if (receiver && !fork.branches.some((b) => b.receiver === fork.frozen.handoff.from)) {
    // producer is intentionally absent; only check that no branch uses it
  } else if (receiver) reasons.push('producer must not be forked')
  const first = fork.branches[0]
  for (const b of fork.branches) {
    if (!first) break
    if (b.state_sha !== hash(canonical(fork.frozen))) reasons.push('branch state hash differs from freeze')
    if (b.budget !== first.budget) reasons.push('branch budget differs: ' + b.id)
    if (b.model !== first.model) reasons.push('branch model differs: ' + b.id)
    if (b.build !== first.build) reasons.push('branch build differs: ' + b.id)
    if (b.lean !== first.lean) reasons.push('branch Lean differs: ' + b.id)
    if (b.prompt_sha !== first.prompt_sha) reasons.push('branch prompt differs: ' + b.id)
    if (b.seed !== first.seed) reasons.push('branch seed differs: ' + b.id)
  }
  const byId = new Map(fork.branches.map((b) => [b.id, b]))
  if (byId.get('A')?.delay !== 0) reasons.push('A must receive the material immediately')
  if (byId.get('B')?.delay !== DELAY_K) reasons.push(`B must delay the material by ${DELAY_K} turns`)
  if (byId.get('C')?.delay !== null) reasons.push('C must never receive the material')
  if (byId.get('A')?.materials !== 'immediate' || byId.get('B')?.materials !== 'delayed' || byId.get('C')?.materials !== 'never') reasons.push('material schedule')
  return {pass: reasons.length === 0, reasons}
}

export interface ForkComparison {
  fork: string
  A_minus_C: {solved: number, turns: number, checks: number, tokens: number | null}
  A_minus_B: {solved: number, turns: number, checks: number, tokens: number | null}
  scope: 'single-case descriptive'
  non_v4_delta: true
}

export function compareBranches(fork: Fork, rows: BranchResult[]): ForkComparison {
  const by = new Map(rows.map((r) => [r.branch, r]))
  for (const id of ['A', 'B', 'C'] as const) assert(by.has(id), 'missing branch result ' + id)
  const a = by.get('A')!, b = by.get('B')!, c = by.get('C')!
  const tokens = (x: BranchResult) => x.tokens.source === 'unknown' ? null : x.tokens.total
  const diff = (x: BranchResult, y: BranchResult) => ({
    solved: Number(x.solved) - Number(y.solved),
    turns: x.turns - y.turns,
    checks: x.checks - y.checks,
    tokens: tokens(x) === null || tokens(y) === null ? null : tokens(x)! - tokens(y)!,
  })
  return {fork: fork.id, A_minus_C: diff(a, c), A_minus_B: diff(a, b), scope: 'single-case descriptive', non_v4_delta: true}
}

export function frozenWorkspaceHashes(frozen: Frozen): Record<string, string> {
  return Object.fromEntries(Object.entries(frozen.workspaces).sort(([a], [b]) => a.localeCompare(b)))
}

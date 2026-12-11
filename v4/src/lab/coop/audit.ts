// Capability audit for the Case 28 V4 technical rerun. Every row names an
// evidence pointer. The negative probes are executable and must fail closed;
// they are not a claim of semantic completeness.
import assert from 'node:assert/strict'
import type {Seat, SeatConfig} from './seats.ts'
import {buildSeats, disjointInitialSpaces, researchBudget} from './seats.ts'
import type {Manifest, MaterialIndex} from './materials.ts'
import {failedArtifacts, safeRel, verifyManifest, visible} from './materials.ts'
import type {DemandIndex} from './demand.ts'
import {advisoryOnly, demandEvidence} from './demand.ts'
import type {ClaimState} from './claims.ts'
import {alternativePaths, staleAfterRetraction, verifyClaimEvents} from './claims.ts'
import type {HRecord, InitialPlan} from './cocreate.ts'
import {hGate} from './cocreate.ts'
import type {Fork, BranchResult} from './fork.ts'
import {compareBranches, verifyFork} from './fork.ts'
import type {CostRow, DeltaCase, ReviewCheck, VerifierDecision} from './settle.ts'
import {declinedOrExited, independentReviewPass, verifierGatePass} from './settle.ts'
import type {ReadLogRow} from '../../../scripts/seat-mcp.ts'

export interface TargetEvidence {
  path: string
  sha256: string
  kind: 'kernel' | 'local'
  pass: boolean
  target: string
  root: string
  axioms: string[]
  reviews: string[]
  // Per-seat deterministic rechecks of this exact artifact. A bare seat-id
  // list is not evidence; targetCheck requires distinct checks and grades.
  reviewChecks?: Record<string, ReviewCheck>
  // The verifier decision paired with its own per-seat recheck. When present,
  // ACCEPT text alone is not enough: reviewChecks[verifier.seat] must pass over
  // the same selected bytes.
  verifier?: VerifierDecision | null
  replay: boolean
  // Present for decision cases: Problem/Claim vs Problem/Counterexample.
  branch?: 'claim' | 'counterexample' | null
}

export interface AuditInput {
  seats: Seat[]
  config: SeatConfig
  manifests: Record<string, Manifest>
  initialPlans: Record<string, InitialPlan>
  index: MaterialIndex
  demand: DemandIndex
  claims: ClaimState
  hs: HRecord[]
  fork: Fork | null
  forkResults: BranchResult[]
  ledger: CostRow[]
  readLogs: Record<string, ReadLogRow[]>
  prompts: Record<string, string>
  target: TargetEvidence | null
  delta: DeltaCase | null
  // The technical sweep uses unequal reduced budgets; the formal equal-budget
  // comparison remains the default and is not relaxed by this flag.
  scope?: 'technical-rerun' | 'technical-sweep'
}

export interface CapabilityRow {
  capability: string
  pass: boolean
  evidence: string[]
  detail: string
}

export interface NegativeProbe {
  name: string
  pass: boolean
  detail: string
}

const WHITELIST = ['propext', 'Classical.choice', 'Quot.sound']

export function promptLeak(prompt: string, group?: string): string | null {
  const rules: Array<[RegExp, string]> = [
    [/\.archive\//i, 'archive path'],
    [/(?:^|[/\s])private(?:[/\s]|$)/i, 'private path'],
    [/REPORT\.md|FINDINGS\.md|board\.html/i, 'report path'],
    [/(?:candidate|候选)\s*[xX][1-4]\b/, 'candidate package'],
    [/fixed\s+route|preset\s+route|固定路线|预设路线/i, 'fixed route'],
    [/定理\s*X[1-4]\b|theorem\s+X[1-4]\b/, 'named private theorem'],
  ]
  if (group === 'R' && /"(?:grade|gate)"\s*:/.test(prompt)) rules.push([/"(?:grade|gate)"\s*:/, 'gate grade'])
  if ((group === 'S' || group === 'I') && /"pool"\s*:/.test(prompt)) rules.push([/"pool"\s*:/, 'pool summary'])
  for (const [rule, label] of rules) if (rule.test(prompt)) return label
  return null
}

export function targetCheck(target: TargetEvidence | null, expectedTarget = 'Target', expectedRoot = 'solution'): {pass: boolean, detail: string} {
  if (!target) return {pass: false, detail: 'no selected target check'}
  if (target.kind !== 'kernel') return {pass: false, detail: 'a local lemma is not the frozen target'}
  if (!target.pass) return {pass: false, detail: 'target kernel check failed'}
  if (target.target !== expectedTarget) return {pass: false, detail: 'wrong target type: ' + target.target}
  if (target.root !== expectedRoot) return {pass: false, detail: 'wrong root: ' + target.root}
  if (!target.axioms.every((a) => WHITELIST.includes(a)) || target.axioms.includes('sorryAx')) return {pass: false, detail: 'axiom whitelist violated'}
  if (target.reviews.length < 2) return {pass: false, detail: 'two reviewer ACCEPT decisions are required'}
  if (!independentReviewPass(target.reviewChecks, target.sha256)) return {pass: false, detail: 'two distinct per-seat checks are required'}
  // Keep the audit check aligned with mathPass and settleRun: an ACCEPT reply
  // whose verifier recheck failed does not demonstrate the target. V4 has one
  // verifier (`v1`); if its recheck exists but the caller omitted the decision,
  // fail closed rather than silently ignoring it.
  const verifierSeat = target.verifier?.seat ?? (target.reviewChecks && 'v1' in target.reviewChecks ? 'v1' : null)
  if (verifierSeat && !verifierGatePass(target.verifier, target.reviewChecks, target.sha256)) {
    return {pass: false, detail: 'verifier ACCEPT and its own passing recheck of the selected artifact are required'}
  }
  if (!target.replay) return {pass: false, detail: 'clean replay is required'}
  return {pass: true, detail: 'full target kernel check, whitelist, two distinct per-seat checks, replay'}
}

function independentInputs(input: AuditInput): CapabilityRow {
  const h = input.seats.filter((s) => s.id === 'h1' || s.id === 'h2')
  if (h.length !== 2) return {capability: 'independent_inputs', pass: false, evidence: [], detail: 'h1/h2 missing'}
  const a = input.manifests.h1, b = input.manifests.h2
  if (!a || !b) return {capability: 'independent_inputs', pass: false, evidence: [], detail: 'manifest missing'}
  const p1 = input.initialPlans.h1, p2 = input.initialPlans.h2
  const ownDisjoint = disjointInitialSpaces(a.entries.map((e) => e.path), b.entries.map((e) => e.path))
  const distinct = Boolean(p1 && p2 && p1.statement_sha !== p2.statement_sha && p1.representation.name !== p2.representation.name)
  const summaryDistinct = Boolean(p1 && p2 && p1.statement.trim() !== p2.statement.trim())
  const pass = ownDisjoint && distinct && summaryDistinct
  return {
    capability: 'independent_inputs',
    pass,
    evidence: [`manifest:h1=${a.sha256}`, `manifest:h2=${b.sha256}`, `plan:h1=${p1?.plan_id}`, `plan:h2=${p2?.plan_id}`],
    detail: pass ? 'disjoint own-space, distinct plan and representation' : `ownDisjoint=${ownDisjoint} distinctPlan=${distinct} distinctSummary=${summaryDistinct}`,
  }
}

function demandChannel(input: AuditInput): CapabilityRow {
  const ev = demandEvidence(input.demand, input.seats)
  return {capability: 'demand_channel', pass: ev.pass && advisoryOnly(input.demand), evidence: [`demands=${input.demand.demands.length}`, `supplies=${input.demand.supplies.length}`, `suggestions=${input.demand.suggestions.length}`], detail: ev.detail}
}

function localDiscovery(input: AuditInput): CapabilityRow {
  const failed = failedArtifacts(input.index)
  const rows = Object.entries(input.readLogs).flatMap(([seat, log]) => log.map((r) => ({seat, path: r.path.replace(/^\//, '')})))
  const hits = input.index.artifacts.filter((a) => rows.some((r) => r.path === a.path || r.path.endsWith('/' + a.path))).map((a) => a.id)
  const failedHit = failed.filter((a) => hits.includes(a.id)).map((a) => a.id)
  const pass = failed.length > 0 && hits.length > 0 && failedHit.length > 0
  return {capability: 'local_discovery', pass, evidence: [`index=${input.index.artifacts.length}`, `failed=${failed.map((a) => a.id).join(',')}`, `read_hits=${hits.join(',')}`], detail: pass ? 'pool index and read logs include a failed artifact' : 'no discoverable/read failed artifact'}
}

function crossRepresentation(input: AuditInput): CapabilityRow {
  const bridges = input.claims.claims.filter((c) => c.kind === 'bridge')
  // A checked bridge must be bound to the controller's check of the exact
  // published artifact and to a non-trivial declaration. This rejects a claim
  // whose only evidence is a model-authored summary or a `theorem ... : True`.
  const checked = bridges.filter((c) => {
    if (!c.checker.pass || (c.status !== 'local' && c.status !== 'kernel')) return false
    if (!c.checker.work || !c.checker.sha256 || !c.checker.decl) return false
    return input.index.artifacts.some((a) => a.sha256 === c.artifact_sha && a.kind === 'bridge' && a.status === 'published')
  })
  const linked = input.hs.some((h) => h.bridge_claim && checked.some((c) => c.id === h.bridge_claim))
  const pass = checked.length > 0 && linked
  return {capability: 'cross_representation', pass, evidence: checked.map((c) => `${c.id}:${c.checker.kind}:${c.artifact_sha}:${c.checker.decl}`), detail: pass ? 'bridge claim checked, artifact-bound and linked to H' : 'no checked, artifact-bound bridge linked to H'}
}

function hCocreation(input: AuditInput): CapabilityRow {
  const rows = input.hs.map((h) => ({h, gate: hGate(h, {plans: input.initialPlans, claims: input.claims.claims, verifierSeats: input.seats.filter((s) => s.group === 'V').map((s) => s.id)})}))
  const good = rows.filter((r) => r.gate.pass)
  return {
    capability: 'H_cocreation',
    pass: good.length > 0,
    evidence: good.flatMap((r) => [r.h.id, ...r.gate.evidence]),
    detail: good.length ? 'H passes the joint-creation gate' : rows[0]?.gate.reasons.join('; ') || 'no H record',
  }
}

function evidenceDependency(input: AuditInput): CapabilityRow {
  const chain = verifyClaimEvents(input.claims)
  const retractions = input.claims.events.filter((e) => e.action === 'retract')
  const stale = staleAfterRetraction(input.claims)
  const downstream = input.claims.claims.filter((c) => c.status === 'unsupported' || c.status === 'needs_revision')
  const alts = input.claims.claims.flatMap((c) => c.deps.some((d) => d.mode === 'or') ? alternativePaths(input.claims, c.id) : []).filter((p) => p.length > 0)
  const pass = chain.pass && retractions.length > 0 && stale.length === 0 && (downstream.length > 0 || alts.length > 0)
  return {
    capability: 'evidence_dependency',
    pass,
    evidence: [`retractions=${retractions.length}`, `downstream=${downstream.map((c) => c.id).join(',')}`, `alternatives=${alts.length}`, `chain=${chain.pass}`],
    detail: pass ? 'retraction propagated with an alternative path retained' : `${chain.reason ?? ''} stale=${stale.join(',')}`,
  }
}

function collaborationCost(input: AuditInput): CapabilityRow {
  const budget = researchBudget(input.config)
  const equal = new Set(Object.values(budget)).size === 1
  // A config may explicitly declare unequal budgets (technical sweep or a
  // decision focus run). It never claims to be an equal-budget comparison.
  const declaredUnequal = input.config.balanced === false
  const sweep = input.scope === 'technical-sweep'
  // Only rows that actually executed turns owe token evidence. A zero-turn
  // support row has no usage to report; a row with turns and `unknown` tokens
  // is not cost evidence and must fail closed.
  const worked = input.ledger.filter((r) => r.turns > 0)
  const unknown = worked.filter((r) => r.tokens.source !== 'mini_summary')
  const noEvents = input.ledger.length > 0 && (declinedOrExited(input.ledger) || input.ledger.some((r) => r.handoffs.some((h) => h.accepted)))
  const pass = input.ledger.length > 0 && (equal || declaredUnequal) && worked.length > 0 && unknown.length === 0 && noEvents
  return {
    capability: 'collaboration_cost',
    pass,
    evidence: [
      `ledger=${input.ledger.length}`,
      `budget=${JSON.stringify(budget)}`,
      `unknown_tokens=${unknown.map((r) => r.seat + ':' + r.tokens.source).join(',') || 'none'}`,
      `scope=${sweep ? 'technical-sweep: unequal budgets declared' : equal ? 'equal-budget' : 'declared unequal budgets (not an equal-budget comparison)'}`,
    ],
    detail: pass
      ? (equal ? 'budgets equal; decline/exit or accepted handoff recorded; token source explicit' : `declared unequal budgets (${JSON.stringify(budget)}); decline/exit or accepted handoff recorded; token source explicit`)
      : `equal=${equal} declaredUnequal=${declaredUnequal} worked=${worked.length} unknown=${unknown.length} events=${noEvents}`,
  }
}

function counterfactual(input: AuditInput): CapabilityRow {
  if (!input.fork) return {capability: 'counterfactual', pass: false, evidence: [], detail: 'no fork'}
  const v = verifyFork(input.fork)
  const results = input.forkResults.length === 3
  // Three all-zero branches are a valid measurement but not a demonstrated
  // counterfactual. At least one branch must close a gate.
  const anySolved = input.forkResults.some((r) => r.solved)
  return {
    capability: 'counterfactual',
    pass: v.pass && results && anySolved,
    evidence: [`fork=${input.fork.id}`, `branches=${input.fork.branches.map((b) => b.id + ':' + b.budget).join(',')}`, `results=${input.forkResults.map((r) => r.branch + ':' + Number(r.solved)).join(',')}`],
    detail: v.pass && results
      ? (anySolved ? JSON.stringify(compareBranches(input.fork, input.forkResults).A_minus_C) : 'all branches solved=false; no counterfactual contrast')
      : v.reasons.join('; ') || 'missing branch results',
  }
}

function deltaRow(input: AuditInput): CapabilityRow {
  const d = input.delta
  const consistent = Boolean(d && d.delta_case === d.N_team_only - d.N_solo_only
    && (d.N_team_only === 0 || d.N_team_only === 1)
    && (d.N_solo_only === 0 || d.N_solo_only === 1))
  const pass = Boolean(d && d.non_v4_delta === true && d.scope === 'single-case descriptive' && d.denominator === 1 && consistent)
  return {
    capability: 'delta',
    pass,
    evidence: d ? [`delta_case=${d.delta_case}`, `N_team_only=${d.N_team_only}`, `N_solo_only=${d.N_solo_only}`] : [],
    detail: pass ? 'descriptive Δ_case with non-V4 statement' : 'missing/inconsistent descriptive Δ_case',
  }
}

export function capabilityMatrix(input: AuditInput): CapabilityRow[] {
  return [independentInputs(input), demandChannel(input), localDiscovery(input), crossRepresentation(input), hCocreation(input), evidenceDependency(input), collaborationCost(input), counterfactual(input), deltaRow(input), seatManifests(input)]
}

// Executable negative probes. `pass` means the bad input was rejected.
export function negativeProbes(): NegativeProbe[] {
  const threw = (fn: () => void): boolean => {
    try { fn(); return false } catch { return true }
  }
  const crossArmVisible = (() => {
    const seat: Seat = {id: 'f1', group: 'F', slot: 2, role: 'research', visibility: 'pool', turns: 9}
    const artifact = {id: 'a', author: 'h1', arm: 'H', kind: 'lemma' as const, path: 'materials/h1.lean', sha256: 'a'.repeat(64), visibility: 'H' as const, status: 'published' as const, created_at: '2026-01-01T00:00:00Z', summary: 'x', tags: []}
    return visible(artifact, seat)
  })()
  const badFork = (() => {
    const frozen = {at: '2026-01-01T00:00:00Z', handoff: {from: 'h1', to: 'h2', claim: 'c1', artifact_sha: 'a'.repeat(64), used_in_check: true}, pool_manifest: 'p', workspaces: {h1: 'x', h2: 'y'}, remaining: {h1: 0, h2: 6}, model: 'm', build: 'b', lean: '4.24.0', prompt_sha: 's', seed: 1, id: 'f'}
    const fork = {version: 1 as const, id: 'fork', frozen, branches: [
      {id: 'A' as const, receiver: 'h2', delay: 0, budget: 6, model: 'm', build: 'b', lean: '4.24.0', prompt_sha: 's', seed: 1, state_sha: 'x', materials: 'immediate' as const},
      {id: 'B' as const, receiver: 'h2', delay: 2, budget: 5, model: 'm', build: 'b', lean: '4.24.0', prompt_sha: 's', seed: 1, state_sha: 'x', materials: 'delayed' as const},
      {id: 'C' as const, receiver: 'h2', delay: null, budget: 6, model: 'm', build: 'b', lean: '4.24.0', prompt_sha: 's', seed: 1, state_sha: 'x', materials: 'never' as const},
    ]}
    return verifyFork(fork)
  })()
  const staleClaims = (() => {
    const claims = {version: 1 as const, claims: [
      {id: 'leaf', author: 'h1', arm: 'H', kind: 'lemma' as const, statement: 'P', lean_name: 'p', artifact_sha: 'a', checker: {kind: 'local' as const, pass: true, at: '2026'}, checked: 'local' as const, status: 'local' as const, deps: [], visibility: 'H' as const, supersedes: null, retracted_by: 'h1'},
      {id: 'top', author: 'h2', arm: 'H', kind: 'lemma' as const, statement: 'Q', lean_name: 'q', artifact_sha: 'b', checker: {kind: 'local' as const, pass: true, at: '2026'}, checked: 'local' as const, status: 'local' as const, deps: [{id: 'leaf', mode: 'and' as const}], visibility: 'H' as const, supersedes: null, retracted_by: null},
    ], events: []}
    return staleAfterRetraction(claims)
  })()
  const localTarget = targetCheck({path: 'local.lean', sha256: 'a'.repeat(64), kind: 'local', pass: true, target: 'Target', root: 'solution', axioms: [], reviews: ['r1', 'r2'], replay: true})
  return [
    {name: 'private_path', pass: threw(() => safeRel('.archive/28/private/proof.lean')), detail: 'private path rejected'},
    {name: 'traversal', pass: threw(() => safeRel('case/../private/x')), detail: 'parent traversal rejected'},
    {name: 'cross_arm', pass: !crossArmVisible, detail: 'H material invisible to an F seat'},
    {name: 'prompt_leak', pass: promptLeak('Use candidate x1 and the fixed route.') !== null, detail: 'fixed route/candidate prompt flagged'},
    {name: 'local_as_target', pass: !localTarget.pass, detail: 'local lemma does not pass the target check'},
    {name: 'fork_mismatch', pass: !badFork.pass, detail: 'unequal fork budget/model/state rejected'},
    {name: 'retraction_stale', pass: staleClaims.length > 0, detail: 'downstream local status after retraction is stale'},
  ]
}

export interface AuditReport {
  rows: CapabilityRow[]
  negatives: NegativeProbe[]
  pass: boolean
  scope: 'V4.2/V4.3 technical rerun; not V4.1/V4.4' | 'V4.2/V4.3 technical sweep; not V4.4'
}

export function auditV4(input: AuditInput): AuditReport {
  const rows = capabilityMatrix(input)
  const negatives = negativeProbes()
  const pass = negatives.every((n) => n.pass) && rows.every((r) => r.pass)
  return {
    rows, negatives, pass,
    scope: input.scope === 'technical-sweep'
      ? 'V4.2/V4.3 technical sweep; not V4.4'
      : 'V4.2/V4.3 technical rerun; not V4.1/V4.4',
  }
}

export function auditSeatRoots(input: AuditInput): {pass: boolean, reasons: string[]} {
  const reasons: string[] = []
  for (const seat of input.seats) {
    // Fork branches have their own frozen roots and are audited by the fork
    // evidence, not by a per-seat manifest.
    if (seat.role === 'fork' || seat.group === 'FORK') continue
    const m = input.manifests[seat.id]
    if (!m) {
      // V/R roots exist only after a submission was selected. Their absence is
      // not a boundary failure when no target was selected.
      if ((seat.group === 'V' || seat.group === 'R') && !input.target) continue
      reasons.push('missing manifest ' + seat.id)
      continue
    }
    const verified = verifyManifest(m, seat, m.root)
    if (!verified.pass) reasons.push(`manifest ${seat.id}: ${verified.reason}`)
    const paths = m.entries.map((e) => e.path)
    const has = (prefix: string) => paths.some((p) => p === prefix || p.startsWith(prefix + '/'))
    for (const p of paths) {
      if (p.startsWith('own/')) {
        const owner = p.split('/')[1]
        if (owner !== seat.id) reasons.push(`foreign own workspace in ${seat.id}: ${p}`)
      }
    }
    if (!has('case')) reasons.push(`missing public case in ${seat.id}`)
    if (seat.group === 'S' || seat.group === 'I') {
      for (const forbidden of ['materials', 'h', 'demand', 'selected']) {
        if (has(forbidden)) reasons.push(`${seat.id} exposes ${forbidden}/`)
      }
    }
    if (seat.group === 'R') {
      for (const forbidden of ['materials', 'h', 'demand']) {
        if (has(forbidden)) reasons.push(`${seat.id} exposes ${forbidden}/`)
      }
      if (input.target && !has('selected/Solution.lean')) reasons.push(`reviewer ${seat.id} has no selected submission`)
      if (input.target && !has('selected/grade.json')) reasons.push(`reviewer ${seat.id} has no grade record`)
    }
    if (seat.group === 'V') {
      if (input.target && !has('selected/Solution.lean')) reasons.push(`verifier ${seat.id} has no selected submission`)
    }
  }
  return {pass: reasons.length === 0, reasons}
}

function seatManifests(input: AuditInput): CapabilityRow {
  const audit = auditSeatRoots(input)
  return {
    capability: 'seat_manifests',
    pass: audit.pass,
    evidence: Object.values(input.manifests).map((m) => `${m.seat}:${m.sha256.slice(0, 12)}:${m.entries.length}`),
    detail: audit.pass ? 'every seat manifest verifies against its root and input boundary' : audit.reasons.join('; '),
  }
}

export function budgetParity(seats: Seat[]): boolean {
  const cfg = {caseId: 28, model: 'x', build: 'x', lean: '4.24.0', groups: {S: 1, I: 1, F: 1, H: 1}, turns: {S: 1, I: 1, F: 1, H: 1}, verify: 1, review: 1, fork: {branches: 3, receiverTurns: 1}}
  const built = buildSeats(cfg)
  assert(built.length > 0)
  const by = new Map<string, number>()
  for (const s of seats) by.set(s.group, (by.get(s.group) ?? 0) + s.turns)
  const research = ['S', 'I', 'F', 'H'].map((g) => by.get(g) ?? 0)
  return new Set(research).size === 1
}

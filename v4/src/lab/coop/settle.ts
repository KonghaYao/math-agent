// Descriptive settlement for one archived case. Four events per proposition,
// first drafts preserved, cost rows with token source, and an explicitly
// non-V4 Δ_case. This file never claims a V4 population estimate.
import assert from 'node:assert/strict'
import path from 'node:path'
import type {ResearchGroup} from './seats.ts'

export type PropositionKind = 'H' | 'bridge' | 'target' | 'lemma'

export interface PropositionTrack {
  id: string
  kind: PropositionKind
  first: {seat: string, turn: number, artifact_sha: string, at: string, statement: string} | null
  superseded: {by: string, evidence: string, scope: string, at: string} | null
  proved: {check: string, target: string, root: string, axioms: string[], path: string, sha256: string, at: string} | null
  delivered: {by: string, gate: string, reviews: string[], replay: string, path: string, sha256: string, at: string, reproved?: boolean} | null
}

// Per-seat deterministic recheck of the same selected artifact. `check` and
// `grade_sha256` must differ across seats: identical values mean one seat's
// evidence was copied, not produced by that seat's own gate run.
export interface ReviewCheck {
  check: string
  grade_sha256: string
  solution_sha256: string
  pass: boolean
  target: string | null
}

export function independentReviewPass(
  reviews: Record<string, ReviewCheck> | null | undefined,
  solutionSha256: string | null | undefined,
  minimum = 2,
): boolean {
  if (!solutionSha256) return false
  const passing = Object.values(reviews ?? {}).filter((r) =>
    r.pass && r.solution_sha256 === solutionSha256 && r.check.trim().length > 0
    && /^[a-f0-9]{64}$/.test(r.grade_sha256))
  if (passing.length < minimum) return false
  // Normalize before comparing so `/checks/1` and `/checks/1/` are the same
  // directory; a textual difference is not independent evidence.
  return new Set(passing.map((r) => path.resolve(r.check))).size === passing.length
    && new Set(passing.map((r) => r.grade_sha256)).size === passing.length
}

// A verifier's ACCEPT text is not sufficient evidence: the verifier seat must
// also have its own passing deterministic recheck over the exact selected
// bytes. All three consumers (mathPass, settlement and the audit target check)
// use this predicate so a failed v1 gate can never be reported as proof.
export function verifierGatePass(
  verifier: VerifierDecision | null | undefined,
  reviews: Record<string, ReviewCheck> | null | undefined,
  solutionSha256: string | null | undefined,
): boolean {
  if (!verifier || verifier.decision !== 'ACCEPT' || !solutionSha256) return false
  const check = reviews?.[verifier.seat]
  return Boolean(check && check.pass && check.solution_sha256 === solutionSha256)
}

export interface CostRow {
  seat: string
  group: ResearchGroup | 'V' | 'R' | 'FORK'
  turns: number
  checks: number
  wall_clock_ms: number
  tokens: {in: number, out: number, total: number, source: 'mini_summary' | 'unknown'}
  handoffs: Array<{to: string, claim: string, accepted: boolean}>
  events: Array<'STOP' | 'WITHDRAW' | 'CONTINUE_SOLO' | 'DECLINE' | 'ACCEPT'>
}

export interface DraftGateSummary {
  pass: boolean
  kind: string
  target: string | null
  branch: 'claim' | 'counterexample' | null
  axioms: string[]
  reason?: string
  out: string
}

export interface DraftRecord {
  seat: string
  at: string
  path: string
  sha256: string
  // Every SUBMIT is gated immediately. The first draft is never overwritten;
  // gate summaries are additive records for selection and diagnosis.
  gate?: DraftGateSummary | null
  // Branch declared in the submission reply, if any. The actual gate branch is
  // in `gate.branch`; selection prefers a passing draft whose reported branch
  // agrees with this declaration.
  branch?: 'claim' | 'counterexample' | null
}

export interface DeltaCase {
  N_team_only: 0 | 1
  N_solo_only: 0 | 1
  delta_case: -1 | 0 | 1
  denominator: 1
  scope: 'single-case descriptive'
  non_v4_delta: true
  statement: string
}

export function track(id: string, kind: PropositionKind): PropositionTrack {
  return {id, kind, first: null, superseded: null, proved: null, delivered: null}
}

export function firstEvent(t: PropositionTrack, e: NonNullable<PropositionTrack['first']>): PropositionTrack {
  assert(!t.first, 'first event already recorded for ' + t.id)
  assert(e.statement.trim() && e.artifact_sha.trim(), 'first event needs statement and artifact')
  t.first = {...e}
  return t
}

export function supersededEvent(t: PropositionTrack, e: NonNullable<PropositionTrack['superseded']>): PropositionTrack {
  assert(t.first, 'a proposition must be proposed before being superseded')
  assert(!t.superseded, 'superseded event already recorded')
  t.superseded = {...e}
  return t
}

export function provedEvent(t: PropositionTrack, e: NonNullable<PropositionTrack['proved']>): PropositionTrack {
  assert(t.first, 'a proposition must be proposed before being proved')
  assert(e.axioms.every((a) => ['propext', 'Classical.choice', 'Quot.sound'].includes(a)), 'forbidden axiom in proved event')
  assert(e.check.trim() && e.path.trim(), 'proved event needs a check and artifact path')
  assert(/^[a-f0-9]{64}$/.test(e.sha256), 'proved event needs a sha256 artifact digest')
  t.proved = {...e, axioms: [...e.axioms]}
  return t
}

export function deliveredEvent(t: PropositionTrack, e: NonNullable<PropositionTrack['delivered']>): PropositionTrack {
  assert(t.proved, 'only a proved proposition can be delivered')
  assert(e.reviews.length >= 2, 'delivery needs two independent reviews')
  assert(e.path.trim(), 'delivered event needs an artifact path')
  assert(/^[a-f0-9]{64}$/.test(e.sha256), 'delivered event needs a sha256 artifact digest')
  // First proof is never overwritten. A different delivered artifact is
  // recorded as a reproof of the same proposition.
  const reproved = t.proved.sha256 !== e.sha256
  t.delivered = {...e, reviews: [...e.reviews], ...(reproved ? {reproved: true} : {})}
  return t
}

export function costRow(input: Partial<CostRow> & {seat: string, group: CostRow['group']}): CostRow {
  return {
    seat: input.seat,
    group: input.group,
    turns: input.turns ?? 0,
    checks: input.checks ?? 0,
    wall_clock_ms: input.wall_clock_ms ?? 0,
    tokens: input.tokens ?? {in: 0, out: 0, total: 0, source: 'unknown'},
    handoffs: input.handoffs ?? [],
    events: input.events ?? [],
  }
}

export function declinedOrExited(rows: CostRow[]): boolean {
  return rows.some((r) => r.events.some((e) => e === 'DECLINE' || e === 'WITHDRAW' || e === 'CONTINUE_SOLO'))
}

// First draft can never be replaced. A selection adds a record; it does not
// delete or overwrite the earlier failing draft.
export function selectDraft(drafts: DraftRecord[], next: DraftRecord): DraftRecord[] {
  assert(next.path.trim() && /^[a-f0-9]{64}$/.test(next.sha256), 'draft identity')
  const first = drafts[0]
  if (first && first.seat === next.seat) assert(first.sha256 === next.sha256 || first.at <= next.at, 'first draft must be preserved')
  if (drafts.some((d) => d.path === next.path)) return drafts
  return [...drafts, {...next}]
}

export function deltaCase(solvedS: boolean, solvedH: boolean): DeltaCase {
  const team = !solvedS && solvedH ? 1 : 0
  const solo = solvedS && !solvedH ? 1 : 0
  return {
    N_team_only: team,
    N_solo_only: solo,
    delta_case: (team - solo) as -1 | 0 | 1,
    denominator: 1,
    scope: 'single-case descriptive',
    non_v4_delta: true,
    statement: 'Δ_case = N_team_only − N_solo_only over one archived case; this is not an estimate of the V4 Δ and must not be pooled across cases.',
  }
}

export interface VerifierDecision {
  seat: string
  decision: 'ACCEPT' | 'REJECT'
  reasons: string
}

export interface RunSettlement {
  mechanism: {pass: boolean, rows: Array<{capability: string, pass: boolean, evidence: string[]}>}
  mathematics: {pass: boolean, selected: string | null, reason: string, verifier: VerifierDecision | null}
  incomplete: boolean
  delta: DeltaCase
  costs: CostRow[]
  propositions: PropositionTrack[]
}

export function settleRun(input: {
  capability: RunSettlement['mechanism']['rows']
  selected: string | null
  targetKernelPass: boolean
  reviewed: number
  // Per-seat deterministic rechecks. `reviewed` alone is only a count; the
  // shared predicate requires distinct check dirs and grade digests over the
  // exact selected artifact.
  reviewChecks?: Record<string, ReviewCheck>
  selectedSha256?: string | null
  replayed: boolean
  // An independent verifier is part of the mathematical gate: a verifier REJECT
  // must never be reported as `proof`. A missing decision also fails closed.
  verifier?: VerifierDecision | null
  solvedS: boolean
  solvedH: boolean
  costs: CostRow[]
  propositions?: PropositionTrack[]
  // Decision cases report the exact public branch; process-only cases never
  // pretend to be a decision attempt.
  targetMode?: 'positive' | 'decision' | 'process-only'
  targetBranch?: 'claim' | 'counterexample' | null
  decisionAttempted?: boolean
  gateFailure?: string | null
}): RunSettlement {
  const mechanismPass = input.capability.length > 0 && input.capability.every((r) => r.pass)
  // `undefined` means the caller has no verifier seat (legacy Case 28).
  // An explicit null is a V4 decision run with no verifier decision and fails
  // closed, as does an explicit REJECT.
  const verifierRequired = input.verifier !== undefined
  // ACCEPT text alone is not enough: require the verifier seat's own passing
  // recheck over the exact selected bytes. A missing verifier still fails
  // closed when a verifier is required.
  const verifierAccepted = !verifierRequired
    || verifierGatePass(input.verifier, input.reviewChecks, input.selectedSha256)
  const reviewPass = independentReviewPass(input.reviewChecks, input.selectedSha256)
  // Both conditions are necessary: two reviewer ACCEPT decisions, and two
  // distinct per-seat rechecks over the selected bytes. Either one alone is
  // not delivery evidence.
  const mathPass = input.targetKernelPass && input.reviewed >= 2 && reviewPass && input.replayed && (!verifierRequired || verifierAccepted)
  const reason = (() => {
    if (mathPass) {
      return input.targetMode === 'decision'
        ? `full target kernel check (${input.targetBranch ?? 'decision branch'}), verifier ACCEPT, two independent per-seat checks and clean replay`
        : 'full target kernel check, verifier ACCEPT, two independent per-seat checks and clean replay'
    }
    if (input.targetMode === 'process-only') return 'no Target or decision pair; process-only'
    if (verifierRequired && input.targetKernelPass && !input.verifier) return 'independent verifier has no decision'
    if (verifierRequired && input.targetKernelPass && input.verifier?.decision === 'ACCEPT' && !verifierAccepted) {
      return 'independent verifier ACCEPT is not backed by its own passing recheck of the selected artifact'
    }
    if (verifierRequired && input.targetKernelPass && !verifierAccepted) return 'independent verifier rejected: ' + (input.verifier?.reasons || 'no reason recorded')
    if (input.targetMode === 'decision') {
      if (input.targetKernelPass) return 'decision kernel check passed; verifier ACCEPT, two independent per-seat checks and clean replay not complete'
      if (input.gateFailure) return 'decision gate failed: ' + input.gateFailure
      if (input.decisionAttempted) return 'decision attempted, no passing submission'
      return 'no decision attempt'
    }
    return 'original target is not closed'
  })()
  return {
    mechanism: {pass: mechanismPass, rows: input.capability},
    mathematics: {
      pass: mathPass,
      selected: input.selected,
      reason,
      verifier: input.verifier ?? null,
    },
    incomplete: !mathPass,
    delta: deltaCase(input.solvedS, input.solvedH),
    costs: input.costs,
    propositions: input.propositions ?? [],
  }
}

export function mechanismStatement(settled: RunSettlement): string {
  if (settled.mechanism.pass && !settled.mathematics.pass) return 'mechanism demonstrated; original target incomplete'
  if (settled.mechanism.pass && settled.mathematics.pass) return 'mechanism and mathematics closed'
  return 'mechanism incomplete'
}

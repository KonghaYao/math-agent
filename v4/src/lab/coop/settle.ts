// Descriptive settlement for one archived case. Four events per proposition,
// first drafts preserved, cost rows with token source, and an explicitly
// non-V4 Δ_case. This file never claims a V4 population estimate.
import assert from 'node:assert/strict'
import type {ResearchGroup} from './seats.ts'

export type PropositionKind = 'H' | 'bridge' | 'target' | 'lemma'

export interface PropositionTrack {
  id: string
  kind: PropositionKind
  first: {seat: string, turn: number, artifact_sha: string, at: string, statement: string} | null
  superseded: {by: string, evidence: string, scope: string, at: string} | null
  proved: {check: string, target: string, root: string, axioms: string[], at: string} | null
  delivered: {by: string, gate: string, reviews: string[], replay: string, at: string} | null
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

export interface DraftRecord {
  seat: string
  at: string
  path: string
  sha256: string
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
  t.proved = {...e, axioms: [...e.axioms]}
  return t
}

export function deliveredEvent(t: PropositionTrack, e: NonNullable<PropositionTrack['delivered']>): PropositionTrack {
  assert(t.proved, 'only a proved proposition can be delivered')
  assert(e.reviews.length >= 2, 'delivery needs two independent reviews')
  t.delivered = {...e, reviews: [...e.reviews]}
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

export interface RunSettlement {
  mechanism: {pass: boolean, rows: Array<{capability: string, pass: boolean, evidence: string[]}>}
  mathematics: {pass: boolean, selected: string | null, reason: string}
  incomplete: boolean
  delta: DeltaCase
  costs: CostRow[]
}

export function settleRun(input: {
  capability: RunSettlement['mechanism']['rows']
  selected: string | null
  targetKernelPass: boolean
  reviewed: number
  replayed: boolean
  solvedS: boolean
  solvedH: boolean
  costs: CostRow[]
}): RunSettlement {
  const mechanismPass = input.capability.length > 0 && input.capability.every((r) => r.pass)
  const mathPass = input.targetKernelPass && input.reviewed >= 2 && input.replayed
  return {
    mechanism: {pass: mechanismPass, rows: input.capability},
    mathematics: {
      pass: mathPass,
      selected: input.selected,
      reason: mathPass ? 'full target kernel check, two reviews and clean replay' : 'original target is not closed',
    },
    incomplete: !mathPass,
    delta: deltaCase(input.solvedS, input.solvedH),
    costs: input.costs,
  }
}

export function mechanismStatement(settled: RunSettlement): string {
  if (settled.mechanism.pass && !settled.mathematics.pass) return 'mechanism demonstrated; original target incomplete'
  if (settled.mechanism.pass && settled.mathematics.pass) return 'mechanism and mathematics closed'
  return 'mechanism incomplete'
}

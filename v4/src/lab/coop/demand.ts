// Demand channel for the H arm. The controller may suggest an artifact, but
// only the demand owner accepts or declines. A decline is a recorded,
// successful outcome, not a failure of the run.
import assert from 'node:assert/strict'
import type {Seat} from './seats.ts'

export type DemandStatus = 'open' | 'offered' | 'accepted' | 'declined' | 'withdrawn'

export interface Demand {
  id: string
  seat: string
  arm: 'H'
  statement: string
  purpose: string
  acceptable_weakening: string
  created_at: string
  status: DemandStatus
}

export interface Supply {
  id: string
  demand: string
  from: string
  artifact: string | null
  note: string
  created_at: string
  decision: 'proposed' | 'accepted' | 'declined' | 'withdrawn'
  decided_by: string | null
  decided_at: string | null
  reason: string | null
}

export interface DemandIndex {
  version: 1
  demands: Demand[]
  supplies: Supply[]
  suggestions: Array<{demand: string, by: string, artifacts: string[], at: string, forced: false}>
}

export function emptyDemand(): DemandIndex {
  return {version: 1, demands: [], supplies: [], suggestions: []}
}

function next(prefix: string, rows: Array<{id: string}>): string {
  const n = rows.reduce((max, r) => {
    const m = /-(\d+)$/.exec(r.id)
    return m ? Math.max(max, Number(m[1])) : max
  }, 0)
  return `${prefix}-${String(n + 1).padStart(4, '0')}`
}

export function addDemand(index: DemandIndex, d: Omit<Demand, 'id' | 'status' | 'created_at'> & {id?: string, created_at?: string}): Demand {
  assert(d.arm === 'H', 'the demand channel is only exposed in the H arm')
  assert(d.statement.trim() && d.purpose.trim(), 'demand needs a statement and purpose')
  assert(d.acceptable_weakening.trim(), 'demand needs an acceptable weakening')
  const demand: Demand = {
    id: d.id ?? next('demand', index.demands),
    seat: d.seat,
    arm: 'H',
    statement: d.statement,
    purpose: d.purpose,
    acceptable_weakening: d.acceptable_weakening,
    created_at: d.created_at ?? new Date().toISOString(),
    status: 'open',
  }
  assert(!index.demands.some((x) => x.id === demand.id), 'duplicate demand id')
  index.demands.push(demand)
  return demand
}

// Controller suggestion is advisory and never changes demand/supply status.
export function suggest(index: DemandIndex, demandId: string, artifacts: string[], by = 'controller'): void {
  const d = index.demands.find((x) => x.id === demandId)
  assert(d, 'unknown demand ' + demandId)
  index.suggestions.push({demand: demandId, by, artifacts: [...artifacts], at: new Date().toISOString(), forced: false})
}

export function offer(index: DemandIndex, input: {demand: string, from: string, artifact?: string | null, note: string, created_at?: string}): Supply {
  const d = index.demands.find((x) => x.id === input.demand)
  assert(d, 'unknown demand ' + input.demand)
  assert(d.status !== 'accepted' && d.status !== 'withdrawn', 'demand is closed: ' + d.id)
  const supply: Supply = {
    id: next('supply', index.supplies),
    demand: d.id,
    from: input.from,
    artifact: input.artifact ?? null,
    note: input.note,
    created_at: input.created_at ?? new Date().toISOString(),
    decision: 'proposed',
    decided_by: null,
    decided_at: null,
    reason: null,
  }
  index.supplies.push(supply)
  d.status = 'offered'
  return supply
}

export function respond(index: DemandIndex, supplyId: string, by: string, decision: 'accepted' | 'declined' | 'withdrawn', reason = '', at = new Date().toISOString()): Supply {
  const s = index.supplies.find((x) => x.id === supplyId)
  assert(s, 'unknown supply ' + supplyId)
  assert(s.decision === 'proposed', 'supply already decided: ' + supplyId)
  const d = index.demands.find((x) => x.id === s.demand)
  assert(d, 'supply without demand')
  if (decision !== 'withdrawn') assert.equal(by, d.seat, 'only the demand owner may accept or decline')
  s.decision = decision
  s.decided_by = by
  s.decided_at = at
  s.reason = reason.trim() || null
  if (decision === 'accepted') d.status = 'accepted'
  else if (decision === 'declined') d.status = 'declined'
  else d.status = 'withdrawn'
  return s
}

export function advisoryOnly(index: DemandIndex): boolean {
  return index.suggestions.every((s) => s.forced === false && s.by === 'controller')
}

export function demandEvidence(index: DemandIndex, seats: Seat[]): {pass: boolean, detail: string} {
  const seatsById = new Map(seats.map((s) => [s.id, s]))
  if (!index.demands.length) return {pass: false, detail: 'no demand'}
  const answered = index.supplies.filter((s) => s.decision === 'accepted' || s.decision === 'declined')
  if (!answered.length) return {pass: false, detail: 'no voluntary supply response'}
  for (const s of index.supplies) {
    const d = index.demands.find((x) => x.id === s.demand)
    assert(d, 'supply without demand')
    assert(seatsById.has(s.from) && seatsById.get(s.from)!.group === 'H', 'supply must come from an H seat')
    if (s.decision === 'accepted' || s.decision === 'declined') {
      assert.equal(s.decided_by, d.seat, 'response must be recorded by the demand owner')
    }
  }
  return {pass: true, detail: `${index.demands.length} demand(s), ${answered.length} voluntary response(s)`}
}

// V4 seat groups are functional, not mathematical: a seat is defined by its
// input boundary, budget and visibility, never by a fixed theorem or route.
import assert from 'node:assert/strict'

export type Group = 'S' | 'I' | 'F' | 'H' | 'V' | 'R' | 'FORK'
export type ResearchGroup = 'S' | 'I' | 'F' | 'H'
export type Visibility = 'solo' | 'pool' | 'H' | 'verifier' | 'review' | 'fork'

export interface Seat {
  id: string
  group: Group
  slot: number
  role: 'research' | 'verify' | 'review' | 'fork'
  visibility: Visibility
  turns: number
}

export interface SeatConfig {
  caseId: number
  model: string
  build: string
  lean: string
  groups: Record<ResearchGroup, number>
  turns: Record<ResearchGroup, number>
  verify: number
  review: number
  fork: {branches: number, receiverTurns: number}
  // Formal V4.4 comparisons require equal research budgets. The technical
  // sweep reduces budgets unevenly by design, so it declares balanced=false.
  balanced?: boolean
  scope?: 'technical-rerun' | 'technical-sweep'
}

export const DEFAULT_CONFIG: SeatConfig = {
  caseId: 28,
  model: 'deepseek-v4-pro',
  build: 'case28-v4-stage1',
  lean: '4.24.0',
  groups: {S: 1, I: 2, F: 2, H: 3},
  turns: {S: 18, I: 9, F: 9, H: 6},
  verify: 1,
  review: 2,
  fork: {branches: 3, receiverTurns: 6},
  balanced: true,
  scope: 'technical-rerun',
}

// One-night V4.2+V4.3 sweep over archived Cases 28-37. Budgets are reduced and
// intentionally unequal; this is not a V4.4 controlled comparison.
export const SWEEP_CONFIG: SeatConfig = {
  caseId: 28,
  model: 'deepseek-flash',
  build: 'v4-sweep',
  lean: '4.24.0',
  groups: {S: 1, I: 2, F: 2, H: 3},
  turns: {S: 4, I: 2, F: 2, H: 3},
  verify: 1,
  review: 2,
  fork: {branches: 3, receiverTurns: 3},
  balanced: false,
  scope: 'technical-sweep',
}

const vis: Record<Group, Visibility> = {S: 'solo', I: 'solo', F: 'pool', H: 'H', V: 'verifier', R: 'review', FORK: 'fork'}

export function loadConfig(raw: unknown): SeatConfig {
  const c = raw as Partial<SeatConfig> | null
  assert(c && typeof c === 'object', 'config must be an object')
  const out: SeatConfig = {
    caseId: Number(c.caseId ?? DEFAULT_CONFIG.caseId),
    model: String(c.model ?? DEFAULT_CONFIG.model),
    build: String(c.build ?? DEFAULT_CONFIG.build),
    lean: String(c.lean ?? DEFAULT_CONFIG.lean),
    groups: {...DEFAULT_CONFIG.groups, ...(c.groups ?? {})},
    turns: {...DEFAULT_CONFIG.turns, ...(c.turns ?? {})},
    verify: Number(c.verify ?? DEFAULT_CONFIG.verify),
    review: Number(c.review ?? DEFAULT_CONFIG.review),
    fork: {...DEFAULT_CONFIG.fork, ...(c.fork ?? {})},
    balanced: c.balanced ?? DEFAULT_CONFIG.balanced,
    scope: c.scope ?? DEFAULT_CONFIG.scope,
  }
  assert(Number.isInteger(out.caseId) && out.caseId >= 26 && out.caseId <= 37, 'caseId must be 26..37')
  assert(out.model.trim() && out.build.trim(), 'model and build are required')
  for (const g of ['S', 'I', 'F', 'H'] as ResearchGroup[]) {
    assert(Number.isInteger(out.groups[g]) && out.groups[g] > 0, `group ${g} needs at least one seat`)
    assert(Number.isInteger(out.turns[g]) && out.turns[g] > 0, `group ${g} needs a positive turn budget`)
  }
  assert(out.verify >= 1 && out.review >= 1, 'verification and review seats are required')
  assert(out.fork.branches === 3 && out.fork.receiverTurns > 0, 'fork needs exactly three branches')
  return out
}

// Same total research turns for S/I/F/H. Fork turns are separate.
export function researchBudget(cfg: SeatConfig): Record<ResearchGroup, number> {
  return {S: cfg.groups.S * cfg.turns.S, I: cfg.groups.I * cfg.turns.I, F: cfg.groups.F * cfg.turns.F, H: cfg.groups.H * cfg.turns.H}
}

export function assertEqualBudgets(cfg: SeatConfig): void {
  const b = researchBudget(cfg)
  const values = Object.values(b)
  assert(values.every((x) => x === values[0]), `unequal research budgets: ${JSON.stringify(b)}`)
}

export function buildSeats(cfg: SeatConfig): Seat[] {
  if (cfg.balanced !== false) assertEqualBudgets(cfg)
  const seats: Seat[] = []
  let slot = 0
  const add = (id: string, group: Group, turns: number, role: Seat['role']) => {
    seats.push({id, group, slot: slot++, role, visibility: vis[group], turns})
  }
  for (let i = 1; i <= cfg.groups.S; i++) add('s' + i, 'S', cfg.turns.S, 'research')
  for (let i = 1; i <= cfg.groups.I; i++) add('i' + i, 'I', cfg.turns.I, 'research')
  for (let i = 1; i <= cfg.groups.F; i++) add('f' + i, 'F', cfg.turns.F, 'research')
  for (let i = 1; i <= cfg.groups.H; i++) add('h' + i, 'H', cfg.turns.H, 'research')
  for (let i = 1; i <= cfg.verify; i++) add('v' + i, 'V', 1, 'verify')
  for (let i = 1; i <= cfg.review; i++) add('r' + i, 'R', 1, 'review')
  assert.equal(new Set(seats.map((s) => s.id)).size, seats.length, 'duplicate seat id')
  assert(slot < 99, 'seat slots must fit the 18100 + slot range')
  return seats
}

export function seat(id: string, seats: Seat[]): Seat {
  const found = seats.find((s) => s.id === id)
  assert(found, 'unknown seat ' + id)
  return found
}

export function researchSeats(seats: Seat[]): Seat[] {
  return seats.filter((s) => s.role === 'research')
}

export function supportSeats(seats: Seat[]): Seat[] {
  return seats.filter((s) => s.role !== 'research' && s.role !== 'fork')
}

export function isResearchGroup(group: Group): group is ResearchGroup {
  return group === 'S' || group === 'I' || group === 'F' || group === 'H'
}

// h1/h2 must start from disjoint own-space manifests. Public case files are
// shared by design and are not part of the independence check.
export function disjointInitialSpaces(a: string[], b: string[]): boolean {
  const own = (p: string) => p.startsWith('own/')
  const left = new Set(a.filter(own))
  return !b.filter(own).some((p) => left.has(p))
}

export function distinctRepresentations(a: {name: string, summary: string}, b: {name: string, summary: string}): boolean {
  return a.name.trim() !== b.name.trim() && a.summary.trim() !== b.summary.trim()
}

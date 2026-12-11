// H is a jointly created intermediate proposition. The gate requires at least
// two authors with distinct initial plans/representations, a recorded amendment,
// a checked obligation, run-local novelty, and a checked bridge when declared.
import assert from 'node:assert/strict'
import {sha256} from './materials.ts'
import type {Claim} from './claims.ts'

export type HStatus = 'proposed' | 'amended' | 'accepted' | 'proved' | 'refuted' | 'retracted' | 'needs_revision'

export interface InitialPlan {
  seat: string
  plan_id: string
  statement: string
  statement_sha: string
  representation: {name: string, definitions: string[]}
  created_at: string
  // Decision cases require a Lean-shaped target and an explicit relation to
  // the public Claim/Counterexample. Text-only or total-sum plans remain
  // `unknown`/`weaker`; they are never silently reported as the Claim.
  statement_lean?: string
  claim_relation?: 'exact' | 'weaker' | 'stronger' | 'unknown'
}

export interface Amendment {
  at: string
  seat: string
  diff: string
  reason: string
}

export interface Obligation {
  id: string
  statement: string
  status: 'open' | 'local' | 'kernel' | 'failed'
  evidence: string
}

// Controller-written elaboration checks. The model cannot populate this array:
// the controller appends a record only after it actually ran Lean on the H
// statement. hGate requires at least one passing entry, so a model-authored
// obligation string is not evidence of compilation.
export interface HCheck {
  kind: 'local' | 'kernel'
  work: string
  sha256: string
  pass: boolean
  at: string
}

export interface HRecord {
  id: string
  arm: 'H'
  authors: string[]
  proposer: string
  created_at: string
  status: HStatus
  source_goals: Array<{seat: string, goal_id: string, statement_sha: string}>
  incompatibility: {kind: 'cannot_compose' | 'missing_bridge' | 'weakening' | 'strengthening', evidence: string[]}
  statement_lean: string
  representation: {name: string, definitions: string[]}
  hypotheses: string[]
  obligations: Obligation[]
  amendments: Amendment[]
  dependencies: string[]
  bridge_claim: string | null
  verification: {local: string | null, kernel: string | null, verifier: string | null, at: string | null}
  novelty: {initial_plan_match: boolean, archive_match: 'sealed' | 'different' | 'reproduced' | 'unknown', scope: 'run-local'}
  checks?: HCheck[]
  controller_written: boolean
}

export interface HContext {
  plans: Record<string, InitialPlan>
  claims: Claim[]
  verifierSeats: string[]
}

export interface HGate {
  pass: boolean
  reasons: string[]
  evidence: string[]
}

export function statementSha(text: string): string {
  return sha256(text.replace(/\s+/g, ' ').trim())
}

// A statement that is definitionally `True` (or a trivial reflexive equality)
// must not light up H/bridge/cross-representation capability rows. This is a
// conservative syntactic filter; it is not a semantic triviality checker.
export function trivialLeanStatement(text: string): boolean {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!t) return true
  if (/^(?:True|Prop|1\s*=\s*1|0\s*=\s*0)$/.test(t)) return true
  if (/^(?:∀|∃)\s*[^,]+,\s*True$/.test(t)) return true
  if (/^True\s*(?:∧|→|∨)\s*True$/.test(t)) return true
  if (/^\(\s*True\s*\)$/.test(t)) return true
  return false
}

export function hGate(h: HRecord, ctx: HContext): HGate {
  const reasons: string[] = []
  const evidence: string[] = []
  const authors = [...new Set(h.authors)]
  if (authors.length < 2) reasons.push('H needs at least two distinct authors')
  if (h.authors.length !== authors.length) reasons.push('duplicate author')
  if (!authors.includes(h.proposer)) reasons.push('proposer is not an author')
  if (h.controller_written) reasons.push('H was written by the controller')

  const plans = authors.map((a) => ctx.plans[a]).filter(Boolean) as InitialPlan[]
  if (plans.length !== authors.length) reasons.push('missing an author initial plan')
  if (plans.length >= 2) {
    if (new Set(plans.map((p) => p.statement_sha)).size !== plans.length) reasons.push('authors share an initial statement')
    if (new Set(plans.map((p) => p.representation.name)).size !== plans.length) reasons.push('authors share an initial representation')
    if (new Set(plans.map((p) => p.plan_id)).size !== plans.length) reasons.push('authors share an initial plan id')
  }
  if (!h.source_goals.length || new Set(h.source_goals.map((g) => g.seat)).size < 2) reasons.push('H needs source goals from at least two seats')
  if (!h.statement_lean.trim()) reasons.push('empty H statement')
  else if (trivialLeanStatement(h.statement_lean)) reasons.push('H statement is trivial')
  if (!h.representation.name.trim() || !h.representation.definitions.length) reasons.push('H representation is not declared')
  if (h.novelty.scope !== 'run-local') reasons.push('novelty scope must be run-local')
  if (h.novelty.initial_plan_match) reasons.push('H matches an author initial plan')
  if (h.novelty.archive_match !== 'sealed') reasons.push('archive match must stay sealed')
  if (!h.incompatibility.evidence.length) reasons.push('H needs incompatibility evidence')

  // Only a controller-run elaboration check counts. `verification.local` is
  // written by the controller after Lean accepts the H statement; model
  // obligation strings alone are not evidence.
  const controlled = (h.checks ?? []).some((c) => c.pass && c.kind === 'local')
    && Boolean(h.verification.local?.trim())
  if (!controlled) reasons.push('H has no passing controller elaboration check')

  const text = h.statement_lean.replace(/\s+/g, ' ').trim()
  const sha = statementSha(text)
  for (const p of plans) {
    if (p.statement.replace(/\s+/g, ' ').trim() === text || p.statement_sha === sha) reasons.push('H statement is an author initial plan: ' + p.seat)
  }
  if (!h.amendments.length) reasons.push('H needs at least one amendment event')
  for (const a of h.amendments) {
    if (!authors.includes(a.seat)) reasons.push('amendment by a non-author: ' + a.seat)
    if (!a.diff.trim() || !a.reason.trim()) reasons.push('amendment must record diff and reason')
    if (Number.isNaN(Date.parse(a.at))) reasons.push('amendment has an invalid timestamp')
  }
  const checked = h.obligations.filter((o) => (o.status === 'local' || o.status === 'kernel') && o.evidence.trim())
  if (!checked.length) reasons.push('H needs a checked obligation with evidence')
  if (h.obligations.some((o) => !o.id.trim() || !o.statement.trim())) reasons.push('malformed obligation')
  const bound = Boolean(h.verification.local?.trim())
    && h.obligations.some((o) => o.id === 'h-statement-elaborates' && o.evidence === h.verification.local)
  if (!bound) reasons.push('H needs a controller-bound obligation')
  if (h.bridge_claim) {
    const bridge = ctx.claims.find((c) => c.id === h.bridge_claim)
    if (!bridge) reasons.push('bridge claim is missing')
    else if (bridge.kind !== 'bridge') reasons.push('bridge claim has the wrong kind')
    else if (!bridge.checker.pass) reasons.push('bridge claim is not checked')
    else if (!bridge.checker.work || !bridge.checker.sha256 || !bridge.checker.decl) reasons.push('bridge claim is not bound to a controller check')
  }
  if (h.verification.verifier && !ctx.verifierSeats.includes(h.verification.verifier)) reasons.push('verification must name an independent verifier')
  if (h.status === 'proposed' && h.amendments.length) reasons.push('status proposed cannot already contain amendments')
  if (!['accepted', 'proved', 'amended'].includes(h.status)) reasons.push('H is not yet accepted or proved: ' + h.status)

  evidence.push('authors:' + authors.join(','))
  evidence.push('plans:' + plans.map((p) => p.plan_id).join(','))
  evidence.push('statement_sha:' + sha)
  evidence.push('amendments:' + h.amendments.length)
  evidence.push('obligations:' + checked.map((o) => o.id).join(','))
  evidence.push('controller_checks:' + (h.checks ?? []).filter((c) => c.pass).map((c) => c.work).join(','))
  return {pass: reasons.length === 0, reasons, evidence}
}

export function amend(h: HRecord, a: Amendment): HRecord {
  assert(h.status !== 'retracted' && h.status !== 'refuted', 'cannot amend a closed H')
  assert(h.authors.includes(a.seat), 'only an author may amend H')
  assert(a.diff.trim() && a.reason.trim(), 'amendment needs a diff and reason')
  h.amendments.push({...a})
  if (h.status === 'proposed' || h.status === 'accepted') h.status = 'amended'
  return h
}

export function accept(h: HRecord, verifier: string | null, local: string | null, kernel: string | null): HRecord {
  assert(h.status !== 'retracted' && h.status !== 'refuted', 'cannot accept a closed H')
  assert(h.obligations.some((o) => (o.status === 'local' || o.status === 'kernel') && o.evidence.trim()), 'H has no checked obligation')
  h.status = kernel ? 'proved' : 'accepted'
  // Acceptance by another seat must not erase controller-written checks.
  h.verification = {
    local: local ?? h.verification.local,
    kernel: kernel ?? h.verification.kernel,
    verifier: verifier ?? h.verification.verifier,
    at: new Date().toISOString(),
  }
  return h
}

export function needsRevision(h: HRecord, claim: string): HRecord {
  h.status = 'needs_revision'
  h.verification = {...h.verification, at: null}
  h.obligations = h.obligations.map((o) => o.status === 'kernel' ? {...o, status: 'open' as const, evidence: `retracted dependency ${claim}; recheck required`} : o)
  return h
}

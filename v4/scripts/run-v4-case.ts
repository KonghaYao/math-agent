// Case-agnostic V4.2/V4.3 sweep controller.
//
// One archived public case per invocation. The public Problem.lean is used
// unchanged: Cases 29-36 declare a root `Target`, Case 28 and Case 37 do not
// and run process-only. No private/, REPORT, FINDINGS, board or packet tree is
// read. Mathematical correctness is recorded, never required for a run.
//
// V4 semantics implemented here: independent per-seat own spaces; demand /
// supply / accept / decline; H proposals with >=2 authors, amendment and a
// checked obligation; bridge claims; claim retraction with AND/OR propagation;
// voluntary STOP/WITHDRAW/CONTINUE_SOLO; and a three-branch fork at the first
// handoff actually used in a check. The controller writes files from replies
// and runs Lean; it never invents a mathematical result.
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {turn as realTurn, type TurnOptions} from '../src/mini/src/transport.ts'
import {auditWork, type LeanAudit} from './lean-audit.ts'
import {startSeatMcp, stopSeatMcp, readSeatLog, type SeatMcp, type ReadLogRow} from './seat-mcp.ts'
import {FOCUS_CONFIG, SWEEP_CONFIG, buildSeats, researchBudget, type Seat, type SeatConfig, type Group} from '../src/lab/coop/seats.ts'
import {emptyIndex, publish, visible, sha256, type Artifact, type MaterialIndex, type Manifest, type ManifestEntry} from '../src/lab/coop/materials.ts'
import {emptyDemand, addDemand, offer, respond, suggest, type DemandIndex} from '../src/lab/coop/demand.ts'
import {addClaim, emptyClaims, evaluateClaims, retract as retractClaim, type Claim, type ClaimState} from '../src/lab/coop/claims.ts'
import {accept, amend, hGate, needsRevision, statementSha, trivialLeanStatement, type HRecord, type InitialPlan} from '../src/lab/coop/cocreate.ts'
import {createFork, freeze, compareBranches, type Fork, type BranchResult} from '../src/lab/coop/fork.ts'
import {costRow, deltaCase, selectDraft, settleRun, track, firstEvent, supersededEvent, provedEvent, deliveredEvent, independentReviewPass, verifierGatePass, type CostRow, type DraftRecord, type DraftGateSummary, type PropositionTrack, type RunSettlement, type VerifierDecision, type ReviewCheck} from '../src/lab/coop/settle.ts'
import {auditV4, auditSeatRoots, promptLeak, type AuditInput, type AuditReport, type TargetEvidence} from '../src/lab/coop/audit.ts'
import {prepareV4Case, gateV4Case, negativeGateV4, type DecisionBranch, type PreparedV4, type V4GateResult, type NegativeGate} from './case-gate.ts'
import {detectTarget, type TargetInfo} from './target-case.ts'
import {screen, stripComments} from '../src/verify/common.ts'

export type Mode = 'dry-run' | 'smoke' | 'full'

export interface TurnLike { text: string, session?: string, turn?: string, attempts?: number }
export type TurnFn = (dir: string, key: string, model: string, input: string, opts: {filesUrl?: string, deadlineMs?: number}) => Promise<TurnLike>
export type AuditFn = (role: string, work: string, caseDir: string, opts: {target: string, strict: boolean, kernel: boolean, tmpRoot?: string}) => LeanAudit
export type GateFn = (prepared: PreparedV4, work: string, out: string) => V4GateResult
export type TurnTimeoutSource = 'cli' | 'env' | 'default'
export type TurnFailureKind = 'poll_timeout' | 'no_final_answer' | 'terminal' | 'contract' | 'other'
export const DEFAULT_TURN_TIMEOUT_MS = 30 * 60 * 1000
export const RESUME_BUDGET_MS = 5 * 60 * 1000

// Harness-level retry classification. The transport keeps its strict contract
// checks; only poll timeouts and completed turns without a final answer are
// resumed with the same dir/key/prompt.
export function classifyTurnError(error: unknown): TurnFailureKind {
  const message = error instanceof Error ? error.message : String(error)
  if (/poll timeout, resume the same key/i.test(message)) return 'poll_timeout'
  if (/expected one user and one final_answer assistant/i.test(message)) return 'no_final_answer'
  if (/turn did not complete|terminal failure or approval required/i.test(message)) return 'terminal'
  if (/^swarm: /.test(message)) return 'contract'
  return 'other'
}

function attemptsOf(error: unknown): number {
  return Number.isInteger((error as {attempts?: number}).attempts) ? (error as {attempts: number}).attempts : 1
}

export interface V4Options {
  caseId: number
  caseDir: string
  out: string
  mode: Mode
  config?: SeatConfig
  seat?: string
  maxTurns?: number
  resume?: boolean
  confirmFull?: boolean
  enableFork?: boolean
  concurrency?: number
  turnTimeoutMs?: number
  turnTimeoutSource?: TurnTimeoutSource
  caseTimeoutMs?: number
  turnImpl?: TurnFn
  auditImpl?: AuditFn
  gateImpl?: GateFn
  responses?: Record<string, string[]>
  startMcp?: boolean
  // Dry-run is hermetic unless the caller explicitly allows network turns:
  // missing responses use deterministic synthetic replies and never call the
  // transport or start an MCP server.
  allowNetwork?: boolean
  // Test-only overlay for read logs; production uses the per-seat MCP log.
  readLogs?: Record<string, ReadLogRow[]>
  caseTitle?: string
}

export interface TurnRecord {
  seat: string
  group: string
  turn: number
  action: string
  at: string
  start: string
  end: string
  duration_ms: number
  session: string | null
  gatewayTurn: string | null
  key: string
  response: string
  prompt_sha: string
  status: 'completed' | 'failed' | 'skipped'
  checks: number
  attempts: number
  near_deadline?: boolean
  error?: string
}

export interface TimelineRow {
  case: number
  phase: 'research' | 'verify' | 'review' | 'fork'
  branch?: 'A' | 'B' | 'C'
  seat: string
  group: string
  turn: number
  start: string
  end: string
  duration_ms: number
  status: string
  model: string
  session: string | null
  gateway_turn: string | null
  checks: number
  attempts: number
  near_deadline?: boolean
}

export type CheckStatus =
  | 'compiled-only'
  | 'target-checked'
  | 'solution-type-ok'
  | 'solution-type-mismatch'
  | 'compile-failed'
  | 'process-only-compile'
  | 'dry-run'

export interface CheckRow {
  seat: string
  turn: number
  index: number
  pass: boolean
  compiled: boolean
  hasSolution: boolean
  status: CheckStatus
  targetPass: boolean
  branch: DecisionBranch | null
  axioms: string[]
  target: string
  at: string
  reason?: string
  diagnostics: string
  work: string
}

export interface SubmitRow {
  seat: string
  turn: number
  at: string
  path: string
  sha256: string
  branch: DecisionBranch | null
  gate: DraftGateSummary | null
  reason?: string
}

export interface HandoffRow {
  at: string
  from: string
  to: string
  claim: string
  artifact_sha: string
  used_in_check: boolean
  evidence: string
}

// State captured at the first handoff actually used in a check. Fork branches
// must see this snapshot, never the final post-research state. `own` holds a
// copy of the receiver workspace before the handoff turn.
export interface ForkSnapshot {
  at: string
  handoff: HandoffRow
  index: MaterialIndex
  demand: DemandIndex
  claims: ClaimState
  plans: Record<string, InitialPlan>
  hs: HRecord[]
  manifests: Record<string, Manifest>
  checks: CheckRow[]
  lastSubmits: Record<string, SubmitRow>
  own: Record<string, string>
  remaining: Record<string, number>
}

export interface SelectionAttempt {
  path: string
  sha256: string
  recorded_pass: boolean
  attempt: number
  pass: boolean
  reason: string
  // Fresh gate directory and selection stage. This distinguishes the initial
  // select from replay/fallback rows that reuse the same draft identity.
  check?: string
  stage?: 'select' | 'replay' | 'fallback' | 'final-select'
}

interface State {
  index: MaterialIndex
  demand: DemandIndex
  claims: ClaimState
  plans: Record<string, InitialPlan>
  hs: HRecord[]
  turns: TurnRecord[]
  ledger: Map<string, CostRow>
  prompts: Record<string, string>
  readLogs: Record<string, ReadLogRow[]>
  manifests: Record<string, Manifest>
  drafts: DraftRecord[]
  lastSubmits: Record<string, SubmitRow>
  timeline: TimelineRow[]
  checks: CheckRow[]
  handoffs: HandoffRow[]
  errors: Array<{at: string, seat: string, turn: number, error: string}>
  sessions: Set<string>
  active: number
  peak: number
  fork: Fork | null
  forkSnapshot: ForkSnapshot | null
  forkResults: BranchResult[]
  forkComparison: unknown
  selected: {path: string, sha256: string, target: TargetEvidence, gate: V4GateResult} | null
  reviewChecks: Record<string, ReviewCheck>
  selectionAttempts: SelectionAttempt[]
  verifier: VerifierDecision | null
  propositions: PropositionTrack[]
  stopped: Set<string>
  timeCap: boolean
  // Count only final turn failures (turn-failure.json), never controller-side
  // errors such as a grade write failure, prompt leak or thrown seat gate.
  turnFailures: number
}

const now = () => new Date().toISOString()
const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const mkdir = (p: string) => fs.mkdirSync(p, {recursive: true, mode: 0o700})
const PROFILE_ALIASES = ['fable', 'opus', 'sonnet', 'haiku', 'deepseek-flash', 'gpt-6-astra', 'gpt-6.1-sol'] as const

function isProfileAlias(model: string): boolean {
  return (PROFILE_ALIASES as readonly string[]).includes(model)
}

function requireProfileAlias(model: string, context: string): void {
  if (!isProfileAlias(model)) {
    throw new Error(`${context} requires a config profile alias (${PROFILE_ALIASES.join('/')}), got ${model}; raw model names are not accepted`)
  }
}

function previousRunStatus(file: string): string {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'))
    return String(value.status ?? value.result ?? 'previous')
  } catch {
    return 'unreadable'
  }
}

function runStatusArticle(status: string): string {
  return /^[aeiou]/i.test(status) ? 'an ' + status : 'a ' + status
}

// A seat root can contain a copied Lean gate directory chmod 0555 by
// verifyRun. Unlock descendants before removing or rebuilding the root.
function rmTree(root: string) {
  if (!fs.existsSync(root)) return
  const unlock = (target: string) => {
    try { fs.chmodSync(target, 0o700) } catch {}
    let stat: fs.Stats
    try { stat = fs.lstatSync(target) } catch { return }
    if (!stat.isDirectory()) return
    for (const name of fs.readdirSync(target)) unlock(path.join(target, name))
  }
  unlock(root)
  fs.rmSync(root, {recursive: true, force: true})
}

function writeJson(file: string, value: unknown) {
  mkdir(path.dirname(file))
  fs.writeFileSync(file, json(value), {mode: 0o600})
}

function listFiles(root: string, rel = ''): string[] {
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(path.join(root, rel), {withFileTypes: true})
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => {
      const r = rel ? rel + '/' + e.name : e.name
      return e.isDirectory() ? listFiles(root, r) : [r]
    })
}

function boundary(seat: Seat): string {
  if (seat.group === 'S' || seat.group === 'I') return 'Only /workspace/case (public) and your /workspace/own/' + seat.id + '. No pool, demand, H or other seats.'
  if (seat.group === 'F') return 'Public /workspace/case, your /workspace/own/' + seat.id + ', and the shared /workspace/materials pool (public artifacts). No demand or H workspace.'
  if (seat.group === 'H') return 'Public /workspace/case, your /workspace/own/' + seat.id + ', the /workspace/materials pool, /workspace/demand and /workspace/h. Do not read another seat\'s own workspace.'
  if (seat.group === 'V') return 'Public /workspace/case, H statements/proofs under /workspace/h and /workspace/materials. You verify; you do not solve.'
  if (seat.group === 'R') return 'Public /workspace/case and only this arm\'s selected submission under /workspace/selected. Do not read other arms.'
  return 'Frozen fork snapshot only.'
}

// Close a truncated JSON object/array. This does not invent content; it only
// appends the missing string quote and closing brackets after a model stop.
function closeOpen(text: string): string {
  const stack: string[] = []
  let inStr = false, esc = false
  for (const ch of text) {
    if (inStr) {
      if (esc) esc = false
      else if (ch === '\\') esc = true
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{' || ch === '[') stack.push(ch)
    else if (ch === '}' || ch === ']') { if (stack.length) stack.pop() }
  }
  let out = text
  if (inStr) out += '"'
  out += stack.reverse().map((c) => c === '{' ? '}' : ']').join('')
  return out
}

function parse(text: string): Record<string, unknown> {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const raw = fenced?.[1] ?? text
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown> } catch {}
    try {
      const repaired = closeOpen(raw.slice(start))
      const value = JSON.parse(repaired) as Record<string, unknown>
      return {...value, parse_repaired: true}
    } catch {}
  }
  return {action: 'MORE', notes: text, parse_error: true}
}

function selectedVisibility(group: Group): Artifact['visibility'] {
  if (group === 'H') return 'H'
  if (group === 'R') return 'review'
  if (group === 'V') return 'verifier'
  return 'public'
}

function safeText(value: string, max = 240): string {
  return value
    .replace(/\.archive\/[^\s]*/gi, '[redacted archive]')
    .replace(/\bprivate\b(?:\/[^\s]*)?/gi, '[redacted private]')
    .replace(/REPORT\.md|FINDINGS\.md|board\.html|packets\//gi, '[redacted sealed]')
    .slice(0, max)
}

function visibleState(seat: Seat, state: State) {
  // S/I are solo seats: no shared pool summary. R sees only its own selected
  // submission on disk and no pool/grade summary in the prompt.
  if (seat.group === 'S' || seat.group === 'I' || seat.group === 'R') return {}
  const pool = state.index.artifacts.filter((a) => visible(a, seat)).slice(-24).map((a) => ({
    id: a.id, author: a.author, kind: a.kind, status: a.status, summary: safeText(a.summary), sha256: a.sha256.slice(0, 12),
  }))
  const out: Record<string, unknown> = {pool}
  if (seat.group === 'H' || seat.group === 'V') {
    out.demands = state.demand.demands.slice(-12).map((d) => ({id: d.id, seat: d.seat, statement: safeText(d.statement), status: d.status}))
    out.supplies = state.demand.supplies.slice(-12).map((s) => ({id: s.id, demand: s.demand, from: s.from, artifact: s.artifact, decision: s.decision}))
    out.h = state.hs.slice(-8).map((h) => ({id: h.id, status: h.status, authors: h.authors, statement_lean: safeText(h.statement_lean), bridge_claim: h.bridge_claim}))
    // Only H-arm claims are coordination material. A seat never receives the
    // S/I/F arms' private claims.
    out.claims = state.claims.claims.filter((c) => c.arm === 'H').slice(-20).map((c) => ({id: c.id, kind: c.kind, status: c.status, author: c.author, statement: safeText(c.statement, 160)}))
    if (seat.group === 'H') {
      // H needs co-author plan digests for source_goals, not the other arms'
      // research plans.
      out.plans = Object.values(state.plans).filter((p) => p.seat !== seat.id && p.seat.startsWith('h')).map((p) => ({
        seat: p.seat, plan_id: p.plan_id, statement_sha: p.statement_sha,
        representation: p.representation.name, statement: safeText(p.statement, 120),
      }))
    }
  }
  return out
}

// Declaration names introduced by a Lean source. Used to require a real,
// code-level reuse of a handed-off artifact instead of a substring mention.
function declaredNames(source: string): string[] {
  let text = source
  try { text = stripComments(source) } catch {}
  const out: string[] = []
  for (const m of text.matchAll(/\b(?:theorem|lemma|def|abbrev|structure|inductive)\s+([A-Za-z_][\w'.]*)/g)) out.push(m[1])
  return [...new Set(out)]
}

function declarationSignature(source: string, name: string): string | null {
  let text = source
  try { text = stripComments(source) } catch {}
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Capture the whole declaration header (including multi-line binders/type)
  // up to the body separator or a blank line.
  const re = new RegExp(`\\b(theorem|lemma|def|abbrev)\\s+${escaped}\\b([\\s\\S]*?)(?::=|\\bwhere\\b|\\n\\n|$)`)
  const m = re.exec(text)
  if (!m) return null
  return m[1] + m[2].replace(/\s+/g, ' ').trim()
}

function declarationType(source: string, name: string): string {
  const signature = declarationSignature(source, name)
  if (!signature) return ''
  const rest = signature.slice(signature.indexOf(':') + 1)
  const idx = rest.lastIndexOf(':')
  return (idx >= 0 ? rest.slice(idx + 1) : rest).trim()
}

function declarationIsTrivial(source: string, name: string): boolean {
  const type = declarationType(source, name)
  return /^(?:True|Prop|1\s*=\s*1|0\s*=\s*0)$/.test(type)
}

function artifactUse(out: string, artifact: Artifact, source: string): string | null {
  const file = path.join(out, '02-run', 'pool', artifact.path)
  if (!fs.existsSync(file)) return null
  const body = fs.readFileSync(file, 'utf8')
  const produced = declaredNames(body).filter((name) => !declarationIsTrivial(body, name))
  if (!produced.length) return null
  const used = declaredNames(source).filter((name) => !declarationIsTrivial(source, name))
  for (const name of produced) {
    if (!used.includes(name)) continue
    const a = declarationSignature(body, name)
    const b = declarationSignature(source, name)
    if (a && b && a === b) return name
  }
  return null
}

function copyTree(src: string, dest: string, skipRel: (rel: string) => boolean = () => false): void {
  if (!fs.existsSync(src)) return
  const walk = (rel: string) => {
    if (skipRel(rel)) return
    const from = path.join(src, rel)
    const to = path.join(dest, rel)
    const stat = fs.statSync(from)
    if (stat.isDirectory()) {
      mkdir(to)
      for (const name of fs.readdirSync(from)) walk(rel ? rel + '/' + name : name)
    } else {
      mkdir(path.dirname(to))
      fs.copyFileSync(from, to)
    }
  }
  walk('')
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function addTokens(a: CostRow['tokens'], b: CostRow['tokens']): CostRow['tokens'] {
  if (b.source !== 'mini_summary') return a
  if (a.source !== 'mini_summary') return {...b}
  return {in: a.in + b.in, out: a.out + b.out, total: a.total + b.total, source: 'mini_summary'}
}

function hasTopLevelSolution(source: string): boolean {
  let text = source
  try { text = stripComments(source) } catch {}
  return /^\s*(?:@\[[^\]]*\]\s*)?(?:private\s+|protected\s+)?(?:theorem|lemma)\s+solution\b/m.test(text)
}

function targetGate(gate: {pass: boolean, kind: string} | null | undefined): boolean {
  return Boolean(gate?.pass && (gate.kind === 'kernel' || gate.kind === 'decision'))
}

function isDecisionBranch(value: unknown): value is DecisionBranch {
  return value === 'claim' || value === 'counterexample'
}

function summarizeGate(gate: V4GateResult): DraftGateSummary {
  return {pass: gate.pass, kind: gate.kind, target: gate.target, branch: gate.branch, axioms: gate.axioms, reason: gate.reason, out: gate.out}
}

// The gate owns grade.json. This helper only fills a missing record (legacy or
// thrown gates); it never overwrites the sealed receipt written by `run`.
function recordGrade(result: V4GateResult): 'present' | 'written' | 'failed' {
  const file = path.join(result.out, 'grade.json')
  try {
    if (fs.existsSync(file)) return 'present'
    mkdir(result.out)
    fs.writeFileSync(file, json({
      pass: result.pass, kind: result.kind, target: result.target, branch: result.branch,
      root: result.root, axioms: result.axioms, reason: result.reason, at: now(), out: result.out,
      verdict: result.kind,
    }), {mode: 0o600})
    return 'written'
  } catch {
    return 'failed'
  }
}

function noteGrade(result: V4GateResult, errors?: State['errors']): void {
  if (recordGrade(result) === 'failed') {
    errors?.push({at: now(), seat: 'controller', turn: 0, error: 'grade: could not write ' + path.join(result.out, 'grade.json')})
  }
}

function gateAndRecord(gate: GateFn, prepared: PreparedV4, work: string, out: string, errors?: State['errors']): V4GateResult {
  const result = gate(prepared, work, out)
  noteGrade(result, errors)
  return result
}

// A thrown gate is a transient candidate failure, not a controller crash.
function safeGateAndRecord(gate: GateFn, prepared: PreparedV4, work: string, out: string, errors?: State['errors']): V4GateResult {
  try {
    return gateAndRecord(gate, prepared, work, out, errors)
  } catch (error) {
    const result: V4GateResult = {
      pass: false, kind: 'compile-only', target: null, branch: null, root: 'solution',
      axioms: [], reviews: [], replay: false,
      reason: 'gate threw: ' + (error instanceof Error ? error.message : String(error)), out,
    }
    noteGrade(result, errors)
    return result
  }
}

function runSubmitGate(gate: GateFn, prepared: PreparedV4, work: string, out: string, errors?: State['errors']): DraftGateSummary {
  try {
    return summarizeGate(gateAndRecord(gate, prepared, work, out, errors))
  } catch (error) {
    const summary: DraftGateSummary = {
      pass: false, kind: 'compile-only', target: null, branch: null, axioms: [],
      reason: 'submit gate threw: ' + (error instanceof Error ? error.message : String(error)), out,
    }
    try {
      mkdir(out)
      fs.writeFileSync(path.join(out, 'grade.json'), json({...summary, at: now(), verdict: summary.kind}), {mode: 0o600})
    } catch {
      errors?.push({at: now(), seat: 'controller', turn: 0, error: 'grade: could not write ' + path.join(out, 'grade.json')})
    }
    return summary
  }
}

interface GatedDraft {
  draft: DraftRecord
  gate: V4GateResult
  attempts: SelectionAttempt[]
}

// A submit-time gate failure may be transient (compiler race, timeout). The
// final selection therefore re-gates candidates instead of trusting the first
// result forever. Passing drafts are preferred, but a recorded failure is still
// retried when every recorded pass fails a fresh gate. Only a fresh passing
// gate can win, so a later bad draft never overwrites an earlier good one.
function selectDraftWithGate(
  prepared: PreparedV4,
  drafts: DraftRecord[],
  gate: GateFn,
  out: string,
  base: string,
  stage: NonNullable<SelectionAttempt['stage']>,
  errors?: State['errors'],
  attemptsPerDraft = 2,
): GatedDraft | null {
  if (!drafts.length) return null
  const newestFirst = [...drafts].sort((a, b) => b.at.localeCompare(a.at))
  const ranked = [...newestFirst.filter((d) => targetGate(d.gate)), ...newestFirst.filter((d) => !targetGate(d.gate))]
  const attempts: SelectionAttempt[] = []
  let fallback: GatedDraft | null = null
  for (const draft of ranked) {
    let last: V4GateResult | null = null
    for (let i = 1; i <= attemptsPerDraft; i++) {
      const dir = path.join(out, base, `${draft.seat}-${draft.sha256.slice(0, 8)}-${i}`)
      const result = safeGateAndRecord(gate, prepared, path.join(out, draft.path), dir, errors)
      attempts.push({path: draft.path, sha256: draft.sha256, recorded_pass: targetGate(draft.gate), attempt: i, pass: result.pass, reason: result.reason ?? '', check: result.out, stage})
      last = result
      if (result.pass) return {draft, gate: result, attempts}
    }
    if (!fallback && last) fallback = {draft, gate: last, attempts}
  }
  return fallback ? {...fallback, attempts} : null
}

function draftEvidence(prepared: PreparedV4, draft: DraftRecord, gateResult: V4GateResult): TargetEvidence {
  const kernel = targetGate(gateResult)
  return {
    path: draft.path,
    sha256: draft.sha256,
    kind: kernel ? 'kernel' : 'local',
    pass: Boolean(gateResult.pass && kernel),
    target: gateResult.target ?? prepared.target ?? 'none',
    root: 'solution',
    axioms: gateResult.axioms,
    reviews: [],
    reviewChecks: {},
    replay: false,
    branch: gateResult.branch ?? null,
  }
}

// Each V/R seat rechecks the same selected bytes in its own directory. The
// check dir and grade digest are evidence per seat; copying the selection
// gate's grade would leave both identical and fail closed.
function seatGate(
  gate: GateFn,
  prepared: PreparedV4,
  out: string,
  selected: {path: string, sha256: string},
  base: string,
  seatId: string,
  errors?: State['errors'],
): ReviewCheck {
  const dir = path.join(base, seatId)
  const work = path.join(out, selected.path)
  let solutionSha = ''
  try {
    solutionSha = fs.existsSync(work) ? sha256(fs.readFileSync(work)) : ''
  } catch {}
  try {
    const result = gate(prepared, work, dir)
    noteGrade(result, errors)
    const gradeFile = path.join(result.out, 'grade.json')
    const gradeSha = fs.existsSync(gradeFile) ? sha256(fs.readFileSync(gradeFile)) : ''
    return {
      check: result.out, grade_sha256: gradeSha, solution_sha256: solutionSha,
      pass: Boolean(result.pass && gradeSha), target: result.target,
    }
  } catch (error) {
    errors?.push({at: now(), seat: seatId, turn: 0, error: 'seat gate threw: ' + (error instanceof Error ? error.message : String(error))})
    return {check: dir, grade_sha256: '', solution_sha256: solutionSha, pass: false, target: null}
  }
}

function lastCheckRow(state: State, seat: Seat): CheckRow | null {
  return state.checks.filter((c) => c.seat === seat.id).at(-1) ?? null
}

function lastCheckPrompt(state: State, seat: Seat): Record<string, unknown> | null {
  const c = lastCheckRow(state, seat)
  if (!c) return null
  return {
    turn: c.turn, index: c.index, pass: c.pass, status: c.status, compiled: c.compiled,
    has_solution: c.hasSolution, target: c.target, branch: c.branch, target_pass: c.targetPass,
    axioms: c.axioms, diagnostics: safeText(c.diagnostics, 800),
  }
}

function lastSubmitPrompt(state: State, seat: Seat): Record<string, unknown> | null {
  const s = state.lastSubmits[seat.id]
  if (!s) return null
  return {
    turn: s.turn, path: s.path, sha256: s.sha256.slice(0, 16), branch: s.branch,
    pass: Boolean(s.gate?.pass), kind: s.gate?.kind ?? null, target: s.gate?.target ?? null,
    gate_branch: s.gate?.branch ?? null, reason: safeText(s.gate?.reason ?? s.reason ?? '', 800),
  }
}

function targetPayload(prepared: PreparedV4): unknown {
  if (prepared.kind === 'decision') return {claim: prepared.claim, counterexample: prepared.counterexample}
  return prepared.target
}

function targetModeText(prepared: PreparedV4): string {
  if (prepared.kind === 'positive') return 'positive: prove the public target'
  if (prepared.kind === 'decision') return 'decision: prove exactly one of Claim or Counterexample'
  return 'process-only: the public Problem.lean declares no Target or decision pair'
}


export function promptFor(seat: Seat, prepared: PreparedV4, state: State, turn: number, total: number, fork?: {branch: 'A' | 'B' | 'C', materials: 'immediate' | 'delayed' | 'never', handoff: string}): string {
  const target = prepared.target
  const decision = prepared.kind === 'decision'
  const deliverable = decision
    ? {
      file: 'Submit a complete Lean file beginning with `import Problem`.',
      result: `Exactly one top-level result: \`theorem solution : ${prepared.claim}\` or \`theorem solution : ${prepared.counterexample}\`.`,
      counterexample: 'For Counterexample, identify the witness (n, E, T, u, v) and certify the strict inequality in Lean.',
      rejected: 'A special-case lemma, a total/aggregated identity, a disjunction, `¬ Counterexample`, `sorry`, an added axiom, or `native_decide` is not accepted.',
      branch: 'Report which branch you intend with `branch: "claim" | "counterexample"`.',
    }
    : prepared.kind === 'positive'
      ? {file: 'Submit a complete Lean file beginning with `import Problem`.', result: `Exactly one top-level result: \`theorem solution : ${prepared.target}\`.`, rejected: '`sorry`, an added axiom, `native_decide` and extra imports are not accepted.'}
      : {file: 'Submit a complete Lean file beginning with `import Problem`.', result: 'This case has no decision target; any checkable fragment is recorded as process-only evidence.', rejected: '`sorry`, an added axiom and extra imports are not accepted.'}
  const technical = decision
    ? '`Count` is `noncomputable`; `native_decide` and direct `decide` on `Count` will not work. If you need a finite witness, define a computable `PathB`, prove `Path ↔ PathB = true`, define `CountB`, prove `Count = CountB`, then use `decide` or explicit arithmetic. This is a general Lean technique and does not indicate which branch is true.'
    : null
  // Turn 1 is a minimal PLAN probe. Problem.lean is not mounted yet, so the
  // model cannot issue two case_files reads in one assistant message. This is
  // the gateway-compatible one-read workaround for that constraint.
  if (seat.role === 'research' && turn === 1) {
    return JSON.stringify({
      role: seat.role, seat: seat.id, group: seat.group, case_id: prepared.info.caseId,
      target: targetPayload(prepared),
      target_mode: targetModeText(prepared),
      turn: `1/${total}`,
      input_boundary: boundary(seat),
      deliverable,
      ...(technical ? {technical} : {}),
      instruction: 'Read /workspace/case/TASK.md with one case_files read_text_file call. Problem.lean is not mounted this turn. Use at most one case_files tool call in this assistant message. Reply with one JSON object and no other text.',
      reply: decision
        ? '{"action":"PLAN","notes":"<what you read and your first observations>","plan":{"statement":"<one-line mathematical statement you will pursue>","statement_lean":"<the exact Lean-shaped target: ∀ n E T u v, Valid E → ... or ∃ n E T u v, Valid E ∧ ...>","claim_relation":"exact|weaker|stronger|unknown","representation":{"name":"<short representation name>","definitions":["<definition or reduction>"]}}}'
        : '{"action":"PLAN","notes":"<what you read and your first observations>","plan":{"statement":"<one-line mathematical statement you will pursue>","representation":{"name":"<short representation name>","definitions":["<definition or reduction>"]}}}',
      ...(fork ? {fork: {branch: fork.branch, materials: fork.materials, handoff: fork.handoff, note: 'Same frozen state, model, budget and prompt. Only the material schedule differs.'}} : {}),
    })
  }
  const common = {
    role: seat.role,
    seat: seat.id,
    group: seat.group,
    case_id: prepared.info.caseId,
    target: targetPayload(prepared),
    target_mode: targetModeText(prepared),
    turn: `${turn}/${total}`,
    input_boundary: boundary(seat),
    visible: visibleState(seat, state),
    last_check: lastCheckPrompt(state, seat),
    last_submit: lastSubmitPrompt(state, seat),
    instruction: 'Read /workspace/case/Problem.lean (TASK.md is not mounted this turn). Use at most one case_files tool call per assistant message. There is no prescribed mathematical route. The controller writes files from your reply and runs Lean; you cannot run Lean yourself. Reply with one JSON object and no surrounding prose.',
  }
  if (seat.role === 'verify') {
    return JSON.stringify({
      ...common,
      deliverable,
      instruction: 'The public case files are mounted read-only: read /workspace/case/Problem.lean and /workspace/case/TASK.md, plus /workspace/h/h.json and /workspace/selected/Solution.lean as needed; use at most one case_files tool call per assistant message. Do not solve the problem.',
      purpose: decision
        ? `Independent verification of the exact public decision. Check that the selected submission proves exactly ${prepared.claim} or ${prepared.counterexample} (not a disjunction or negation), report the branch, and for a counterexample check the concrete witness and the strict inequality. Reject text-only, total/aggregate, or symmetry-only results as local evidence.`
        : 'Independent verification. Inspect the H statements/proofs and the selected submission. Do not solve the problem.',
      reply: '{"action":"VERIFY","decision":"ACCEPT"|"REJECT","reasons":"<specific evidence>","h":"<optional H id>","notes":"<what you inspected>"}',
    })
  }
  if (seat.role === 'review') {
    return JSON.stringify({
      ...common,
      deliverable,
      instruction: 'The public case files are mounted read-only: read /workspace/case/Problem.lean and /workspace/case/TASK.md, and /workspace/selected/Solution.lean; use at most one case_files tool call per assistant message. Do not solve the problem.',
      purpose: decision
        ? `Independent review of exactly one selected submission under /workspace/selected. Check the exact statement, the reported branch (${prepared.claim} vs ${prepared.counterexample}), and the witness/strict inequality for a counterexample. Reject text-only, total/aggregate, or symmetry-only claims as local evidence. Do not solve the problem.`
        : 'Independent review of exactly one selected submission under /workspace/selected. Do not solve the problem.',
      reply: '{"action":"REVIEW","decision":"ACCEPT"|"REJECT","reasons":"<specific evidence>","notes":"<what you inspected>"}',
    })
  }
  const protocol = {
    independent: 'Your initial plan and representation must be your own. Do not copy another seat\'s plan or a shared summary.',
    demand: 'H seats may DEMAND a missing result, OFFER supply for an open demand, and RESPOND accepted/declined as the demand owner. The controller never forces a response.',
    h: 'H is a jointly created intermediate proposition: PROPOSE_H with authors (you + at least one other H seat), source_goals, incompatibility evidence, statement_lean, representation, obligations with status "local" and evidence, and novelty {initial_plan_match:false, archive_match:"sealed", scope:"run-local"}. Use the exact statement_sha shown in visible.plans for each source goal and choose a co-author whose representation differs from yours. Another author must AMEND_H (diff + reason). ACCEPT_H records independent acceptance.',
    bridge: 'A bridge claim is published with kind "bridge". Set bridge_claim to "auto" to link the bridge you publish in the same turn, or to a claim id shown in visible.claims.',
    retract: 'RETRACT records a claim id and reason. The controller propagates AND/OR dependencies; history is never deleted.',
    failure: 'If a route fails, publish it with publish.failed=true and a short summary. Abandoned failures stay visible in /workspace/materials so another seat can discover them.',
    cost: 'You may STOP, WITHDRAW or CONTINUE_SOLO at any turn. A recorded decline or exit is a valid outcome.',
    handoff: 'If another seat\'s artifact helps, read it from /workspace/materials. A handoff is recorded only when a passing check re-declares a declaration name from that artifact; a comment or a name in notes is not evidence.',
  }
  const forkInfo = fork ? {fork: {branch: fork.branch, materials: fork.materials, handoff: fork.handoff, note: 'Same frozen state, model, budget and prompt. Only the material schedule differs.'}} : {}
  return JSON.stringify({
    ...common,
    ...forkInfo,
    deliverable,
    v4_protocol: protocol,
    reply: decision
      ? 'One JSON object. Fields: action (PLAN|MORE|PUBLISH|DEMAND|OFFER|RESPOND|PROPOSE_H|AMEND_H|ACCEPT_H|RETRACT|SUBMIT|STOP|WITHDRAW|CONTINUE_SOLO), notes, plan {statement, statement_lean, claim_relation, representation{name, definitions}}, lean (one Lean fragment beginning with import Problem) or checks (array of at most 4 such fragments), publish {kind, summary, visibility, failed, deps:[claim-id], bridge_claim}, demand {statement, purpose, acceptable_weakening}, offer {demand, note}, response {supply, decision, reason}, h {authors, source_goals, incompatibility{kind,evidence}, statement_lean, representation, obligations, bridge_claim, novelty}, amend {h, diff, reason}, retract {claim, reason}, submit {solution: "<complete file beginning with import Problem; one top-level theorem solution : Claim or theorem solution : Counterexample>", notes: "<witness/proof outline>", branch: "claim"|"counterexample"}.'
      : 'One JSON object. Fields: action (PLAN|MORE|PUBLISH|DEMAND|OFFER|RESPOND|PROPOSE_H|AMEND_H|ACCEPT_H|RETRACT|SUBMIT|STOP|WITHDRAW|CONTINUE_SOLO), notes, plan {statement, representation{name, definitions}}, lean (one Lean fragment beginning with import Problem) or checks (array of at most 4 such fragments), publish {kind, summary, visibility, failed, deps:[claim-id], bridge_claim}, demand {statement, purpose, acceptable_weakening}, offer {demand, note}, response {supply, decision, reason}, h {authors, source_goals, incompatibility{kind,evidence}, statement_lean, representation, obligations, bridge_claim, novelty}, amend {h, diff, reason}, retract {claim, reason}, submit {solution: "<complete file beginning with import Problem>", notes}.',
    rules: [
      'Do not use sorry, extra axioms, unsafe, partial, meta or added imports. Do not invent sealed or historical material. Report any recognition or prior familiarity in notes.',
      ...(technical ? [technical] : []),
      ...(decision ? ['The final file must start with `import Problem` and contain exactly one top-level declaration named `solution`.'] : []),
    ].join(' '),
  })
}

function buildSeatRoot(out: string, seat: Seat, prepared: PreparedV4, state: State, hide: 'none' | 'problem' | 'task' | 'both' = 'none'): Manifest {
  const root = path.join(out, '02-run', 'seats', seat.id)
  rmTree(root)
  mkdir(root)
  fs.cpSync(prepared.dir, path.join(root, 'case'), {recursive: true})
  // The gateway stalls when one assistant message carries two case_files
  // calls. The controller therefore exposes one of the two public files per
  // turn; the seat's session keeps the earlier read in context.
  if (hide === 'problem' || hide === 'both') {
    fs.rmSync(path.join(root, 'case', 'Problem.lean'), {force: true})
    fs.rmSync(path.join(root, 'case', 'target.json'), {force: true})
  }
  if (hide === 'task' || hide === 'both') {
    fs.rmSync(path.join(root, 'case', 'TASK.md'), {force: true})
    fs.rmSync(path.join(root, 'case', 'target.json'), {force: true})
  }
  mkdir(path.join(root, 'materials'))
  if (seat.group === 'H') {
    mkdir(path.join(root, 'demand'))
    mkdir(path.join(root, 'h'))
  }
  if (seat.group === 'V') mkdir(path.join(root, 'h'))
  if (seat.group === 'R') mkdir(path.join(root, 'selected'))
  const own = path.join(out, '02-run', 'work', seat.id)
  if (fs.existsSync(own)) fs.cpSync(own, path.join(root, 'own', seat.id), {recursive: true})
  const entries: ManifestEntry[] = listFiles(path.join(root, 'case')).map((rel) => ({
    path: 'case/' + rel,
    sha256: sha256(fs.readFileSync(path.join(root, 'case', rel))),
    visibility: 'public' as const,
    arm: 'public',
  }))
  const ownRoot = path.join(root, 'own', seat.id)
  for (const rel of listFiles(ownRoot)) {
    entries.push({path: 'own/' + seat.id + '/' + rel, sha256: sha256(fs.readFileSync(path.join(ownRoot, rel))), visibility: 'public', arm: 'public'})
  }
  if (seat.group === 'H' || seat.group === 'F' || seat.group === 'V') {
    for (const a of state.index.artifacts.filter((x) => visible(x, seat))) {
      const from = path.join(out, '02-run', 'pool', a.path)
      if (!fs.existsSync(from)) continue
      const to = path.join(root, a.path)
      mkdir(path.dirname(to))
      fs.copyFileSync(from, to)
      entries.push({path: a.path, sha256: a.sha256, visibility: a.visibility, arm: a.arm})
    }
  }
  if (seat.group === 'H') {
    writeJson(path.join(root, 'demand', 'demand.json'), state.demand)
    writeJson(path.join(root, 'h', 'h.json'), state.hs)
    for (const rel of listFiles(path.join(root, 'demand'))) entries.push({path: 'demand/' + rel, sha256: sha256(fs.readFileSync(path.join(root, 'demand', rel))), visibility: 'H', arm: 'H'})
    for (const rel of listFiles(path.join(root, 'h'))) entries.push({path: 'h/' + rel, sha256: sha256(fs.readFileSync(path.join(root, 'h', rel))), visibility: 'H', arm: 'H'})
  } else if (seat.group === 'V') {
    mkdir(path.join(root, 'h'))
    writeJson(path.join(root, 'h', 'h.json'), state.hs)
    for (const rel of listFiles(path.join(root, 'h'))) entries.push({path: 'h/' + rel, sha256: sha256(fs.readFileSync(path.join(root, 'h', rel))), visibility: 'H', arm: 'H'})
    if (state.selected) {
      const draft = path.join(out, state.selected.path)
      if (fs.existsSync(draft)) {
        mkdir(path.join(root, 'selected'))
        fs.copyFileSync(draft, path.join(root, 'selected', 'Solution.lean'))
        entries.push({path: 'selected/Solution.lean', sha256: sha256(fs.readFileSync(path.join(root, 'selected', 'Solution.lean'))), visibility: 'verifier', arm: 'H'})
      }
      const grade = state.reviewChecks[seat.id]?.check
      if (grade && fs.existsSync(path.join(grade, 'grade.json'))) {
        fs.copyFileSync(path.join(grade, 'grade.json'), path.join(root, 'selected', 'grade.json'))
        entries.push({path: 'selected/grade.json', sha256: sha256(fs.readFileSync(path.join(root, 'selected', 'grade.json'))), visibility: 'verifier', arm: 'H'})
      }
    }
  } else if (seat.group === 'R') {
    // The reviewer sees exactly the selected submission, never the last
    // draft: a later failing submission must not replace a passing candidate.
    if (state.selected) {
      const src = path.join(out, state.selected.path)
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, path.join(root, 'selected', 'Solution.lean'))
        entries.push({path: 'selected/Solution.lean', sha256: sha256(fs.readFileSync(path.join(root, 'selected', 'Solution.lean'))), visibility: 'review', arm: 'R'})
      }
      const grade = state.reviewChecks[seat.id]?.check
      if (grade && fs.existsSync(path.join(grade, 'grade.json'))) {
        fs.copyFileSync(path.join(grade, 'grade.json'), path.join(root, 'selected', 'grade.json'))
        entries.push({path: 'selected/grade.json', sha256: sha256(fs.readFileSync(path.join(root, 'selected', 'grade.json'))), visibility: 'review', arm: 'R'})
      }
    }
  }
  entries.sort((a, b) => a.path.localeCompare(b.path))
  const manifest: Manifest = {seat: seat.id, group: seat.group, root, entries, sha256: sha256(JSON.stringify({seat: seat.id, group: seat.group, root, entries}))}
  fs.writeFileSync(path.join(root, 'MANIFEST.json'), json(manifest), {mode: 0o444})
  state.manifests[seat.id] = manifest
  return manifest
}

function recordPlan(state: State, seat: Seat, plan: {statement: string, representation: {name: string, definitions: string[]}, statement_lean?: string, claim_relation?: string}, at: string, out: string, turn: number) {
  if (!plan?.statement?.trim() || !plan.representation?.name?.trim()) return
  const relation = plan.claim_relation === 'exact' || plan.claim_relation === 'weaker' || plan.claim_relation === 'stronger' || plan.claim_relation === 'unknown'
    ? plan.claim_relation
    : 'unknown'
  const p: InitialPlan = {
    seat: seat.id, plan_id: 'plan-' + seat.id, statement: plan.statement, statement_sha: statementSha(plan.statement),
    representation: plan.representation, created_at: at,
    ...(typeof plan.statement_lean === 'string' && plan.statement_lean.trim() ? {statement_lean: plan.statement_lean.trim()} : {}),
    claim_relation: relation,
  }
  state.plans[seat.id] = p
  const id = 'plan-' + seat.id
  if (!state.propositions.some((x) => x.id === id)) {
    const t = track(id, 'lemma')
    firstEvent(t, {
      seat: seat.id, turn, artifact_sha: p.statement_sha,
      at, statement: plan.statement_lean?.trim() || plan.statement,
    })
    state.propositions.push(t)
  }
  writeJson(path.join(out, '02-run', 'work', seat.id, 'plan.json'), p)
}

function markProved(state: State, id: string, e: NonNullable<PropositionTrack['proved']>): void {
  const t = state.propositions.find((p) => p.id === id)
  if (t && !t.proved) provedEvent(t, e)
}

function tokensFromProof(dir: string): CostRow['tokens'] {
  const steps = path.join(dir, 'steps')
  if (!fs.existsSync(steps)) return {in: 0, out: 0, total: 0, source: 'unknown'}
  const keys = fs.readdirSync(steps).sort()
  for (const key of keys.reverse()) {
    const file = path.join(steps, key, 'proof.json')
    if (!fs.existsSync(file)) continue
    try {
      const proof = JSON.parse(fs.readFileSync(file, 'utf8'))
      const usage = proof?.terminal?.value?.usage
      if (usage && Number.isFinite(usage.input_tokens) && Number.isFinite(usage.output_tokens)) {
        return {in: usage.input_tokens, out: usage.output_tokens, total: usage.total_tokens ?? usage.input_tokens + usage.output_tokens, source: 'mini_summary'}
      }
    } catch {}
  }
  return {in: 0, out: 0, total: 0, source: 'unknown'}
}

interface FragmentCheck {
  audit: LeanAudit
  row: CheckRow
  targetPass: boolean
}

function skippedAudit(prepared: PreparedV4, diagnostics: string): LeanAudit {
  return {
    role: 'dry-run', work: null, compiled: false, hasSolution: false, solutionTypeOk: false,
    axioms: [], axiomsOk: false, pass: false, exitCode: null, timeout: false,
    diagnostics, root: 'solution', type: prepared.target ?? 'True', kernel: false,
  }
}

// Per-turn check semantics. The same strict source screen as the final gate is
// applied first; a fragment with no top-level `solution` is only a compile
// check and never counts as a target check. A decision fragment is tested
// against Claim and then Counterexample; both diagnostics are kept on failure.
function runFragmentCheck(
  state: State, seat: Seat, out: string, turn: number, index: number, source: string,
  prepared: PreparedV4, auditFn: AuditFn, auditEnabled: boolean,
): FragmentCheck {
  const dir = path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'check-' + index)
  mkdir(dir)
  const work = path.join(dir, 'Work.lean')
  fs.writeFileSync(work, source, {mode: 0o600})
  const target = prepared.kind === 'positive' ? prepared.target ?? 'True' : prepared.kind === 'decision' ? `${prepared.claim}|${prepared.counterexample}` : 'True'
  const base = {seat: seat.id, turn, index, target, at: now(), work: path.relative(out, work)}
  let screenError: string | null = null
  try { screen(source, true) } catch (error) { screenError = error instanceof Error ? error.message : String(error) }
  if (screenError) {
    const audit = {...skippedAudit(prepared, 'source screen rejected: ' + screenError), role: seat.id, work}
    writeJson(path.join(dir, 'check.json'), audit)
    const row: CheckRow = {
      ...base, pass: false, compiled: false, hasSolution: false, status: 'compile-failed',
      targetPass: false, branch: null, axioms: [], reason: audit.diagnostics, diagnostics: audit.diagnostics,
    }
    state.checks.push(row)
    return {audit, row, targetPass: false}
  }
  const hasSolution = hasTopLevelSolution(source)
  if (!auditEnabled) {
    const audit = {...skippedAudit(prepared, 'dry-run: Lean check skipped'), role: seat.id, work}
    writeJson(path.join(dir, 'check.json'), audit)
    const row: CheckRow = {
      ...base, pass: false, compiled: false, hasSolution, status: 'dry-run',
      targetPass: false, branch: null, axioms: [], reason: audit.diagnostics, diagnostics: audit.diagnostics,
    }
    state.checks.push(row)
    return {audit, row, targetPass: false}
  }
  const opts = {target: prepared.target ?? 'True', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')}
  let audit: LeanAudit
  let branch: DecisionBranch | null = null
  let pass = false
  let status: CheckRow['status']
  let diagnostics = ''
  if (!hasSolution) {
    audit = auditFn(seat.id, work, prepared.dir, opts)
    pass = audit.compiled
    status = prepared.kind === 'process-only' ? 'process-only-compile' : 'compiled-only'
    diagnostics = audit.diagnostics
  } else if (prepared.kind === 'positive' && prepared.target) {
    audit = auditFn(seat.id, work, prepared.dir, {...opts, target: prepared.target, strict: true})
    pass = audit.pass
    status = pass ? 'target-checked' : 'solution-type-mismatch'
    diagnostics = audit.diagnostics
  } else if (prepared.kind === 'decision' && prepared.claim && prepared.counterexample) {
    const claim = auditFn(seat.id, work, prepared.dir, {...opts, target: prepared.claim, strict: true})
    const counter = auditFn(seat.id, work, prepared.dir, {...opts, target: prepared.counterexample, strict: true})
    if (claim.pass && counter.pass) {
      // The final AuditDecision fails closed on a type that is defeq to both.
      audit = claim; pass = false; status = 'solution-type-mismatch'
      diagnostics = 'ambiguous decision type: solution proves both Claim and Counterexample'
    } else if (claim.pass) {
      audit = claim; branch = 'claim'; pass = true; status = 'solution-type-ok'; diagnostics = claim.diagnostics
    } else if (counter.pass) {
      audit = counter; branch = 'counterexample'; pass = true; status = 'solution-type-ok'; diagnostics = counter.diagnostics
    } else {
      audit = claim; pass = false; status = 'solution-type-mismatch'
      diagnostics = `Claim attempt:\n${claim.diagnostics}\n\nCounterexample attempt:\n${counter.diagnostics}`
    }
  } else {
    // A process-only case with a `solution` declaration is still compile-only.
    audit = auditFn(seat.id, work, prepared.dir, opts)
    pass = audit.compiled
    status = 'process-only-compile'
    diagnostics = audit.diagnostics
  }
  writeJson(path.join(dir, 'check.json'), audit)
  const clipped = diagnostics.slice(0, 800)
  const row: CheckRow = {
    ...base, pass, compiled: audit.compiled, hasSolution,
    status, targetPass: pass,
    branch, axioms: audit.axioms, reason: pass ? undefined : clipped, diagnostics: clipped,
  }
  state.checks.push(row)
  return {audit, row, targetPass: row.targetPass}
}

function applyDecision(state: State, seat: Seat, decision: Record<string, unknown>, at: string, out: string, turn: number, prepared: PreparedV4, auditFn: AuditFn, gate: GateFn, mode: Mode, auditEnabled: boolean, onHandoff?: (handoff: HandoffRow, seat: Seat, turn: number, at: string) => void): {action: string, events: CostRow['events'], checked: boolean, leanPass: boolean, checkCount: number} {
  const events: CostRow['events'] = []
  let checked = false
  let leanPass = false
  let checkCount = 0
  let lastPublishedClaim: string | null = null
  let lastPublishedKind: string | null = null
  try {
    if (typeof decision.plan === 'object' && decision.plan) recordPlan(state, seat, decision.plan as {statement: string, representation: {name: string, definitions: string[]}, statement_lean?: string, claim_relation?: string}, at, out, turn)
    const checks = Array.isArray(decision.checks)
      ? decision.checks.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
      : typeof decision.lean === 'string' && decision.lean.trim() ? [decision.lean] : []
    const checkResults: Array<{source: string, row: CheckRow}> = []
    for (let i = 0; i < checks.length; i++) {
      const result = runFragmentCheck(state, seat, out, turn, i + 1, checks[i], prepared, auditFn, auditEnabled)
      const audit = result.audit
      leanPass = result.row.pass
      checked = true
      checkCount++
      checkResults.push({source: checks[i], row: result.row})
      if (audit.pass) {
        for (const artifact of state.index.artifacts.filter((a) => a.author !== seat.id && visible(a, seat) && a.status === 'published' && state.claims.claims.some((c) => c.id === 'claim-' + a.id && (c.status === 'local' || c.status === 'kernel')))) {
          // The check must redeclare a declaration name from the artifact, in
          // code (comments are stripped). A comment, summary or notes mention
          // is not a handoff.
          const used = artifactUse(out, artifact, checks[i])
          if (!used) continue
          const handoff: HandoffRow = {
            at, from: artifact.author, to: seat.id, claim: 'claim-' + artifact.id,
            artifact_sha: artifact.sha256, used_in_check: true,
            evidence: `turn ${turn} check ${i + 1} passed and redeclares ${used} from ${artifact.id}`,
          }
          state.handoffs.push(handoff)
          onHandoff?.(handoff, seat, turn, at)
          break
        }
      }
    }
    if (typeof decision.publish === 'object' && decision.publish) {
      const p = decision.publish as {kind?: string, summary?: string, visibility?: string, failed?: boolean, deps?: Array<string | {id: string, mode: 'and' | 'or'}>, dep_mode?: 'and' | 'or'}
      const id = `artifact-${seat.id}-${state.index.artifacts.length + 1}`
      const rel = `materials/${id}.lean`
      const file = path.join(out, '02-run', 'work', seat.id, 'publish', id + '.lean')
      mkdir(path.dirname(file))
      const body = typeof decision.lean === 'string' && decision.lean.trim() ? decision.lean : 'import Problem\n'
      fs.writeFileSync(file, body, {mode: 0o600})
      const dest = path.join(out, '02-run', 'pool', rel)
      mkdir(path.dirname(dest))
      fs.copyFileSync(file, dest)
      const kind = (p.kind as Artifact['kind']) ?? 'lemma'
      const artifact: Artifact = {
        id, author: seat.id, arm: seat.group, kind, path: rel,
        sha256: sha256(fs.readFileSync(dest)),
        visibility: (p.visibility as Artifact['visibility']) ?? selectedVisibility(seat.group),
        status: p.failed ? 'abandoned' : 'published', created_at: at,
        summary: p.summary ?? 'published artifact', tags: p.failed ? ['failed'] : [],
      }
      publish(state.index, artifact, {baseDir: path.join(out, '02-run', 'pool')})
      // The published body must be one of the fragments the controller actually
      // checked in this turn. A bridge additionally needs a non-trivial Lean
      // declaration; `theorem bridge : True := trivial` is not a bridge theorem.
      const checkedPublish = checkResults.find((r) => r.source.trim() === body.trim())?.row
      const declarations = declaredNames(body)
      const publishedDecl = declarations.find((name) => !declarationIsTrivial(body, name)) ?? declarations[0] ?? null
      const bridgeBound = kind !== 'bridge' || Boolean(publishedDecl && !declarationIsTrivial(body, publishedDecl))
      const pass = Boolean(checkedPublish?.pass) && !p.failed && bridgeBound
      const deps = (p.deps ?? []).map((d) => typeof d === 'string' ? {id: d, mode: (p.dep_mode ?? 'and') as 'and' | 'or'} : d)
        .filter((d) => state.claims.claims.some((c) => c.id === d.id))
      const claim: Claim = {
        id: 'claim-' + id, author: seat.id, arm: seat.group,
        kind: kind === 'bridge' ? 'bridge' : kind === 'H' ? 'H' : 'lemma',
        statement: p.summary ?? artifact.id, lean_name: artifact.id, artifact_sha: artifact.sha256,
        checker: {kind: 'local', pass, at, work: path.relative(out, file), sha256: artifact.sha256, decl: publishedDecl},
        checked: pass ? 'local' : 'draft',
        status: pass ? 'local' : 'draft', deps,
        visibility: artifact.visibility === 'public' ? 'public' : seat.group === 'H' ? 'H' : 'verifier',
        supersedes: null, retracted_by: null,
      }
      addClaim(state.claims, claim)
      lastPublishedClaim = claim.id
      lastPublishedKind = artifact.kind
    }
    if (typeof decision.demand === 'object' && decision.demand && seat.group === 'H') {
      addDemand(state.demand, {seat: seat.id, arm: 'H', ...(decision.demand as {statement: string, purpose: string, acceptable_weakening: string})})
    }
    if (typeof decision.offer === 'object' && decision.offer) {
      const o = decision.offer as {demand: string, note: string}
      offer(state.demand, {demand: o.demand, from: seat.id, note: o.note})
    }
    if (typeof decision.response === 'object' && decision.response) {
      const r = decision.response as {supply: string, decision: 'accepted' | 'declined' | 'withdrawn', reason?: string}
      respond(state.demand, r.supply, seat.id, r.decision, r.reason ?? '', at)
      events.push(r.decision === 'accepted' ? 'ACCEPT' : 'DECLINE')
    }
    if (typeof decision.retract === 'object' && decision.retract) {
      const r = decision.retract as {claim: string, reason: string}
      retractClaim(state.claims, r.claim, seat.id, r.reason, at)
      for (const h of state.hs) if (h.dependencies.includes(r.claim)) needsRevision(h, r.claim)
    }
    if (typeof decision.h === 'object' && decision.h) {
      const h = decision.h as Partial<HRecord>
      const asArray = <T>(x: unknown): T[] => Array.isArray(x) ? x as T[] : []
      const authors = asArray<string>(h.authors).filter((x) => typeof x === 'string' && x.trim())
      const representation = h.representation && typeof h.representation === 'object' && typeof h.representation.name === 'string'
        ? {name: h.representation.name, definitions: asArray<string>(h.representation.definitions).filter((x) => typeof x === 'string')}
        : {name: '', definitions: []}
      const incompatibility = h.incompatibility && typeof h.incompatibility === 'object'
        ? {kind: h.incompatibility.kind ?? 'cannot_compose', evidence: asArray<string>(h.incompatibility.evidence).filter((x) => typeof x === 'string')}
        : {kind: 'cannot_compose' as const, evidence: []}
      const novelty = h.novelty && typeof h.novelty === 'object'
        ? {initial_plan_match: Boolean(h.novelty.initial_plan_match), archive_match: h.novelty.archive_match ?? 'sealed', scope: 'run-local' as const}
        : {initial_plan_match: false, archive_match: 'sealed' as const, scope: 'run-local' as const}
      let bridgeClaim = typeof h.bridge_claim === 'string' ? h.bridge_claim : null
      if (bridgeClaim === 'auto' || !bridgeClaim) bridgeClaim = lastPublishedKind === 'bridge' ? lastPublishedClaim : null
      else if (!state.claims.claims.some((c) => c.id === bridgeClaim) && state.claims.claims.some((c) => c.id === 'claim-' + bridgeClaim)) bridgeClaim = 'claim-' + bridgeClaim
      const record: HRecord = {
        id: typeof h.id === 'string' && h.id.trim() ? h.id : 'h-' + String(state.hs.length + 1).padStart(4, '0'),
        arm: 'H', authors: authors.length ? authors : [seat.id], proposer: seat.id, created_at: at, status: 'proposed',
        source_goals: asArray<HRecord['source_goals'][number]>(h.source_goals),
        incompatibility,
        statement_lean: typeof h.statement_lean === 'string' ? h.statement_lean : '',
        representation,
        hypotheses: asArray<string>(h.hypotheses).filter((x) => typeof x === 'string'),
        obligations: asArray<HRecord['obligations'][number]>(h.obligations).filter((o) => o && typeof o === 'object' && typeof o.id === 'string' && typeof o.statement === 'string' && (o.status === 'open' || o.status === 'local' || o.status === 'kernel' || o.status === 'failed') && typeof o.evidence === 'string' && o.id !== 'h-statement-elaborates'),
        amendments: [],
        dependencies: asArray<string>(h.dependencies).filter((x) => typeof x === 'string'),
        bridge_claim: bridgeClaim,
        verification: {local: null, kernel: null, verifier: null, at: null},
        novelty,
        checks: [],
        controller_written: false,
      }
      state.hs.push(record)
      const hTrack = track(record.id, 'H')
      firstEvent(hTrack, {
        seat: seat.id, turn, artifact_sha: statementSha(record.statement_lean || record.id),
        at, statement: record.statement_lean || record.id,
      })
      state.propositions.push(hTrack)
      // An H proposal that covers an author's initial plan records a
      // superseded event; history is kept.
      for (const goal of record.source_goals) {
        const planTrack = state.propositions.find((p) => p.id.startsWith('plan-') && p.first?.artifact_sha === goal.statement_sha)
        if (planTrack && !planTrack.superseded) {
          supersededEvent(planTrack, {by: record.id, evidence: 'source_goals:' + goal.goal_id, scope: 'joint-H', at})
        }
      }
      // A real elaboration check for the H statement, distinct from the
      // seat's mathematical obligation. It counts toward the 4-check budget.
      if (record.statement_lean.trim() && auditEnabled && checkCount < 4) {
        const dir = path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'h-statement')
        mkdir(dir)
        const work = path.join(dir, 'HStatement.lean')
        const source = `import Problem\n\nexample : Prop := ${record.statement_lean}\n`
        fs.writeFileSync(work, source, {mode: 0o600})
        const audit = auditFn(seat.id, work, prepared.dir, {target: 'True', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')})
        checkCount++
        const trivial = trivialLeanStatement(record.statement_lean)
        const pass = audit.pass && !trivial
        state.checks.push({seat: seat.id, turn, index: checkCount, pass, compiled: audit.compiled, hasSolution: false, status: audit.compiled ? 'compiled-only' : 'compile-failed', targetPass: false, branch: null, axioms: audit.axioms, target: 'H-statement', at, reason: pass ? undefined : trivial ? 'trivial H statement' : audit.diagnostics.slice(0, 600), diagnostics: audit.diagnostics.slice(0, 800), work: path.relative(out, work)})
        record.checks = [...(record.checks ?? []), {kind: 'local', work: path.relative(out, work), sha256: sha256(source), pass, at}]
        if (pass) {
          record.verification.local = path.relative(out, work)
          record.obligations.push({id: 'h-statement-elaborates', statement: 'H statement elaborates against the public Problem', status: 'local', evidence: path.relative(out, work)})
        }
      }
    }
    if (typeof decision.amend === 'object' && decision.amend) {
      const a = decision.amend as {h: string, diff: string, reason: string}
      const h = state.hs.find((x) => x.id === a.h)
      if (h) amend(h, {at, seat: seat.id, diff: a.diff, reason: a.reason})
    }
    if (decision.action === 'ACCEPT_H' && typeof decision.h === 'string') {
      const h = state.hs.find((x) => x.id === decision.h)
      if (h) accept(h, seat.group === 'V' ? seat.id : null, null, null)
    }
    const action = String(decision.action ?? 'MORE')
    if (action === 'STOP' || action === 'WITHDRAW' || action === 'CONTINUE_SOLO') {
      events.push(action)
      state.stopped.add(seat.id)
    }
    if (action === 'SUBMIT' && typeof decision.submit === 'object' && decision.submit) {
      const s = decision.submit as {solution: string, notes?: string, branch?: string}
      if (typeof s.solution === 'string' && s.solution.trim()) {
        const rel = `02-run/selected/${seat.id}-${String(turn).padStart(6, '0')}.lean`
        const file = path.join(out, rel)
        mkdir(path.dirname(file))
        fs.writeFileSync(file, s.solution, {mode: 0o600})
        const declaredBranch = isDecisionBranch(s.branch) ? s.branch : null
        // Gate every submission immediately. A later failure keeps its own
        // record and never replaces an earlier passing candidate.
        const gateDir = path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'submit-gate')
        const summary = runSubmitGate(gate, prepared, file, gateDir, state.errors)
        const sha = sha256(s.solution)
        state.drafts = selectDraft(state.drafts, {seat: seat.id, at, path: rel, sha256: sha, gate: summary, branch: declaredBranch})
        state.lastSubmits[seat.id] = {
          seat: seat.id, turn, at, path: rel, sha256: sha, branch: declaredBranch, gate: summary,
          reason: summary.reason,
        }
        if (targetGate(summary)) {
          const trackId = prepared.kind === 'decision'
            ? 'public-' + (summary.branch ?? 'claim')
            : 'public-target'
          markProved(state, trackId, {
            check: summary.out || gateDir,
            target: summary.target ?? prepared.target ?? prepared.claim ?? prepared.counterexample ?? 'unknown',
            root: 'solution', axioms: summary.axioms, path: rel, sha256: sha, at,
          })
        }
      }
    }
    return {action, events, checked, leanPass, checkCount}
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    state.errors.push({at, seat: seat.id, turn, error: message})
    return {action: String(decision.action ?? 'MORE'), events, checked, leanPass, checkCount}
  }
}

interface TurnTraceStats {
  attempts: number
  first_attempt_ms: number
}

interface ResumePolicy {
  maxAttempts: number
  classify: (error: unknown) => TurnFailureKind
  retryable: (kind: TurnFailureKind) => boolean
  remainingMs: () => number
  resumeBudgetMs: (remaining: number) => number
  // null means the requested wait plus the 1s minimum resume budget does not
  // fit on the case clock; do not wait and do not resume.
  delayMs: (kind: TurnFailureKind, remaining: number) => number | null
}

async function runWithTrace<T>(dir: string, run: (attempt: number) => Promise<T>, stats: TurnTraceStats, policy: ResumePolicy, onFailure?: () => void): Promise<T> {
  mkdir(dir)
  const trace = path.join(dir, 'progress.jsonl')
  const resumeFile = path.join(dir, 'resume.jsonl')
  const started = Date.now()
  let stopped = false
  const signal: {wake: (() => void) | null} = {wake: null}
  const loop = (async () => {
    while (!stopped) {
      // Wake immediately when the turn finishes; the 2s tick is only a
      // long-turn heartbeat.
      await Promise.race([wait(2000), new Promise<void>((resolve) => { signal.wake = resolve })])
      if (stopped) break
      const row = {at: now(), elapsed_ms: Date.now() - started}
      fs.appendFileSync(trace, JSON.stringify(row) + '\n', {mode: 0o600})
    }
  })()
  const timing = () => ({
    started_at: new Date(started).toISOString(), finished_at: now(), elapsed_ms: Date.now() - started,
    attempts: stats.attempts, first_attempt_ms: stats.first_attempt_ms,
  })
  try {
    for (;;) {
      const attempt = stats.attempts + 1
      stats.attempts = attempt
      const attemptStarted = Date.now()
      try {
        const result = await run(attempt)
        if (attempt === 1) stats.first_attempt_ms = Date.now() - attemptStarted
        writeJson(path.join(dir, 'timing.json'), timing())
        return result
      } catch (error) {
        if (attempt === 1) stats.first_attempt_ms = Date.now() - attemptStarted
        const kind = policy.classify(error)
        const canRetry = attempt < policy.maxAttempts && policy.retryable(kind)
        // A no-final-answer turn may still be persisting its messages; give the
        // gateway three seconds before the single same-key resume. Poll
        // timeouts resume immediately. Compute the wait against the case clock:
        // never wait past the deadline, and never start a resume with less than
        // one second left. The budget is measured after the wait.
        if (canRetry) {
          const delay = policy.delayMs(kind, policy.remainingMs())
          if (delay !== null) {
            if (delay > 0) await wait(delay)
            const budget = policy.resumeBudgetMs(policy.remainingMs())
            if (budget >= 1000) {
              const message = error instanceof Error ? error.message : String(error)
              fs.appendFileSync(resumeFile, JSON.stringify({at: now(), attempt: attempt + 1, kind, error: message}) + '\n', {mode: 0o600})
              continue
            }
          }
        }
        writeJson(path.join(dir, 'timing.json'), timing())
        const failure = error instanceof Error ? error : new Error(String(error))
        writeJson(path.join(dir, 'turn-failure.json'), {
          at: now(), elapsed_ms: Date.now() - started, error: failure.message,
          kind, attempts: stats.attempts,
        })
        onFailure?.()
        Object.assign(failure, {kind, attempts: stats.attempts})
        throw failure
      }
    }
  } finally {
    stopped = true
    signal.wake?.()
    await loop
  }
}

function scriptedTurn(seat: Seat, turn: number): string {
  const plan = (s: string, n: string) => ({statement: s, representation: {name: n, definitions: ['def ' + n]}})
  if (seat.id === 'h1' && turn === 1) return JSON.stringify({action: 'PUBLISH', plan: plan('h1: public-definition route A', 'route-a'), lean: 'import Problem\n\ntheorem h1_probe : True := trivial\n', publish: {kind: 'lemma', summary: 'route A survives a trivial probe', visibility: 'H'}, demand: {statement: 'need a route-B bridge', purpose: 'connect the two representations', acceptable_weakening: 'a conditional bridge is enough'}})
  if (seat.id === 'h2' && turn === 1) return JSON.stringify({action: 'OFFER', plan: plan('h2: public-definition route B', 'route-b'), offer: {demand: 'demand-0001', note: 'route B may supply a conditional bridge'}})
  if (seat.id === 'h3' && turn === 1) return JSON.stringify({action: 'WITHDRAW', plan: plan('h3: independent audit route C', 'route-c'), notes: 'withdrawing from this round; recording the independent route'})
  return JSON.stringify({action: 'MORE', notes: 'dry-run scripted turn'})
}

export async function runV4Case(options: V4Options): Promise<{out: string, state: State, audit: AuditReport, settlement: RunSettlement, prepared: PreparedV4, negative: NegativeGate}> {
  const cfg: SeatConfig = {...SWEEP_CONFIG, ...(options.config ?? {}), caseId: options.caseId}
  if (!cfg.scope) cfg.scope = 'technical-sweep'
  if (options.mode === 'full' && !options.confirmFull) throw new Error('full mode requires --confirm-full')
  if (![28, 29, 30, 31, 32, 33, 34, 35, 36, 37].includes(options.caseId)) throw new Error('case must be 28..37')
  cfg.caseId = options.caseId
  // Case 37 is the decision focus run. Its model must stay a config profile
  // alias so the gateway applies the profile effort; a raw model bypasses it.
  if (cfg.caseId === 37) requireProfileAlias(cfg.model, 'Case 37')
  const out = path.resolve(options.out)
  if (fs.existsSync(out) && !fs.statSync(out).isDirectory()) throw new Error('output path is not a directory: ' + out)
  const runFile = path.join(out, 'run.json')
  if (options.resume) {
    if (!fs.existsSync(runFile)) throw new Error('--resume requested but no run.json exists in ' + out)
    throw new Error(`--resume is not supported for V4 runs: ${out} contains ${runStatusArticle(previousRunStatus(runFile))} run with partial prompts and per-turn records. Start a fresh --out; the transport-level same-key retry only applies inside one process.`)
  }
  if (fs.existsSync(runFile)) {
    throw new Error(`output already contains ${runStatusArticle(previousRunStatus(runFile))} run: ${out}; use a fresh --out (same-directory resume is not supported)`)
  }
  if (fs.existsSync(out)) {
    const entries = fs.readdirSync(out)
    // smoke/smoke-v4 are prior probe records the entrypoint also allows;
    // .DS_Store is a macOS mount artifact. Any V4 run artifact is rejected.
    const foreign = entries.filter((name) => !['smoke', 'smoke-v4', '.DS_Store'].includes(name))
    if (foreign.length) {
      throw new Error(`output directory already contains V4 run artifacts: ${out} (found ${foreign.slice(0, 5).join(', ')}); use a fresh --out; partial runs are not resumed`)
    }
  }
  mkdir(out)
  const publicCase = path.resolve(options.caseDir)
  const prepared = prepareV4Case(publicCase, path.join(out, '02-run', 'case'), options.caseId)
  const priorCounterexample = options.caseId === 28 ? copyPriorCounterexample(out) : null
  // Exact public record under 01-intake/public; no derived target is written here.
  mkdir(path.join(out, '01-intake', 'public'))
  for (const name of ['Problem.lean', 'TASK.md', 'lean-toolchain']) fs.copyFileSync(path.join(publicCase, name), path.join(out, '01-intake', 'public', name))
  writeJson(path.join(out, '01-intake', 'target.json'), prepared)
  const seats = buildSeats(cfg)
  const forkSeats: Seat[] = ['A', 'B', 'C'].map((b, i) => ({id: 'fork' + b, group: 'FORK', slot: 90 + i, role: 'fork', visibility: 'fork', turns: cfg.fork.receiverTurns}))
  const allSeats = [...seats, ...forkSeats]
  const chosen = options.seat ? seats.filter((s) => s.id === options.seat) : seats.filter((s) => s.role === 'research')
  if (options.seat && !chosen.length) throw new Error('unknown seat ' + options.seat)
  if (options.mode === 'smoke' && chosen.length !== 1) throw new Error('smoke mode runs exactly one research seat')
  const turnFn: TurnFn = options.turnImpl ?? realTurn
  const auditFn: AuditFn = options.auditImpl ?? ((role, work, caseDir, opts) => auditWork(role, work, caseDir, opts))
  const gate: GateFn = options.gateImpl ?? gateV4Case
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 6))
  const turnTimeout = options.turnTimeoutMs ?? DEFAULT_TURN_TIMEOUT_MS
  const turnTimeoutSource: TurnTimeoutSource = options.turnTimeoutMs === undefined
    ? 'default'
    : (options.turnTimeoutSource ?? 'cli')
  const deadline = Date.now() + (options.caseTimeoutMs ?? 90 * 60 * 1000)
  const state: State = {
    index: emptyIndex(), demand: emptyDemand(), claims: emptyClaims(), plans: {}, hs: [], turns: [],
    ledger: new Map(), prompts: {}, readLogs: {...(options.readLogs ?? {})}, manifests: {}, drafts: [], lastSubmits: {},
    timeline: [], checks: [], handoffs: [], errors: [], sessions: new Set(), active: 0, peak: 0,
    fork: null, forkSnapshot: null, forkResults: [], forkComparison: null, selected: null,
    reviewChecks: {}, selectionAttempts: [], verifier: null, propositions: [], stopped: new Set(), timeCap: false, turnFailures: 0,
  }
  const mcp: SeatMcp[] = []
  const startedAt = now()
  // Frozen public-proposition tracks. `first` is the archived public problem;
  // `proved`/`delivered` are added only when the controller's gates support it.
  const publicTracks = prepared.kind === 'decision'
    ? [
      {id: 'public-claim', statement: prepared.claim ?? 'Claim'},
      {id: 'public-counterexample', statement: prepared.counterexample ?? 'Counterexample'},
    ]
    : [{id: 'public-target', statement: prepared.target ?? 'process-only'}]
  for (const row of publicTracks) {
    const t = track(row.id, 'target')
    firstEvent(t, {seat: 'archive-public', turn: 0, artifact_sha: prepared.publicProblem, at: startedAt, statement: row.statement})
    state.propositions.push(t)
  }
  const hermetic = options.mode === 'dry-run' && !options.turnImpl && !options.allowNetwork
  const useMcp = hermetic ? false : (options.startMcp ?? (options.mode !== 'dry-run'))
  let finalized = false

  const submissionRows = () => state.drafts.map((d) => ({
    seat: d.seat, at: d.at, path: d.path, sha256: d.sha256, branch: d.gate?.branch ?? null,
    declared_branch: d.branch ?? null, gate: d.gate ?? null,
  }))
  const gateFailureRows = () => state.drafts.filter((d) => d.gate && !d.gate.pass).map((d) => ({
    seat: d.seat, at: d.at, path: d.path, sha256: d.sha256, branch: d.gate?.branch ?? null,
    reason: d.gate?.reason ?? 'gate failed',
  }))
  const countsNow = () => {
    const forkTurns = state.forkResults.reduce((n, r) => n + r.turns, 0)
    const forkChecks = state.forkResults.reduce((n, r) => n + r.checks, 0)
    return {
      research_seats: chosen.length,
      support_seats: seats.filter((s) => s.role === 'verify' || s.role === 'review').length,
      fork_seats: forkSeats.length,
      nominal_seats: chosen.length + seats.filter((s) => s.role === 'verify' || s.role === 'review').length + forkSeats.length,
      native_sessions: state.sessions.size,
      turns: state.turns.length + state.timeline.filter((t) => t.phase === 'verify' || t.phase === 'review' || t.phase === 'fork').length,
      research_turns: state.turns.length,
      fork_turns: forkTurns,
      checks: state.checks.length + forkChecks,
      research_checks: state.checks.length,
      fork_checks: forkChecks,
      peak_observed: state.peak,
      peak_configured: concurrency,
      turn_failures: state.turnFailures,
      errors: state.errors.length,
      parse_errors: state.errors.filter((e) => e.error === 'parse_error').length,
      time_cap: state.timeCap,
    }
  }

  // Incremental run.json/timeline/checks/ledger. A 2.5h abort must leave the
  // partial model projection and per-turn records, not only turn-failure.json.
  const provisional = (status: 'running' | 'aborted' | 'failed', result: string, extra: Record<string, unknown> = {}) => {
    if (finalized) return
    try {
      const modelActual = actualModel(out, allSeats)
      writeJson(path.join(out, '04-output', 'data', 'ledger.json'), [...state.ledger.values()])
      writeJson(path.join(out, '04-output', 'data', 'timeline.json'), state.timeline)
      writeJson(path.join(out, '04-output', 'data', 'checks.json'), state.checks)
      writeJson(runFile, {
        case: options.caseId, mode: options.mode, out, status, result,
        started_at: startedAt, updated_at: now(), ...(status === 'running' ? {} : {ended_at: now()}),
        turn_timeout_ms: turnTimeout, turn_timeout_source: turnTimeoutSource,
        seats: chosen.map((s) => s.id), budgets: researchBudget(cfg),
        model: cfg.model, model_requested: cfg.model,
        model_actual: modelActual.model, model_source: modelActual.source, model_seats: modelActual.seats,
        target: prepared.target, target_mode: prepared.kind, targets: prepared.targets,
        branch: state.selected?.target.branch ?? null,
        process_only: prepared.kind === 'process-only',
        submissions: submissionRows(), gate_failures: gateFailureRows(),
        decision_attempted: prepared.kind === 'decision' && state.drafts.length > 0,
        mechanism: null, mathematics: null, incomplete: true,
        delta: null, counts: countsNow(), ...extra,
      })
    } catch (error) {
      state.errors.push({at: now(), seat: 'controller', turn: 0, error: 'snapshot: ' + (error instanceof Error ? error.message : String(error))})
    }
  }

  const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT']
  const onSignal = (signal: NodeJS.Signals) => {
    if (finalized) return
    provisional('aborted', 'aborted', {aborted_signal: signal})
    for (const server of mcp) {
      try { server.child?.kill('SIGTERM') } catch {}
    }
    process.exit(signal === 'SIGINT' ? 130 : 143)
  }
  for (const signal of signals) process.once(signal, onSignal)
  const heartbeat = setInterval(() => provisional('running', 'running'), 30_000)
  heartbeat.unref()
  provisional('running', 'running')
  const syntheticText = (seat: Seat, turn: number): string => {
    if (seat.role === 'verify') return JSON.stringify({action: 'VERIFY', decision: 'REJECT', reasons: 'dry-run: verifier turn not executed'})
    if (seat.role === 'review') return JSON.stringify({action: 'REVIEW', decision: 'REJECT', reasons: 'dry-run: review turn not executed'})
    if (seat.role === 'fork') return JSON.stringify({action: 'MORE', notes: 'dry-run: fork turn not executed'})
    return scriptedTurn(seat, turn)
  }
  const turnText = async (seat: Seat, turn: number, dir: string, prompt: string, filesUrl?: string): Promise<TurnLike> => {
    const scripted = options.responses?.[seat.id]?.[turn - 1]
    if (scripted !== undefined) return {text: scripted}
    if (hermetic) return {text: syntheticText(seat, turn)}
    const key = String(turn).padStart(6, '0')
    const stats: TurnTraceStats = {attempts: 0, first_attempt_ms: 0}
    const result = await runWithTrace(
      dir,
      (attempt) => {
        const remaining = deadline - Date.now()
        // The first attempt gets the configured turn budget (capped by the
        // case deadline). A resume never gets a full new budget: it may only
        // use the smallest of the configured turn timeout, five minutes and
        // what remains on the case clock.
        const budget = attempt === 1
          ? Math.max(1000, Math.min(turnTimeout, remaining))
          : Math.min(turnTimeout, RESUME_BUDGET_MS, Math.max(0, remaining))
        return turnFn(dir, key, cfg.model, prompt, {filesUrl, deadlineMs: budget})
      },
      stats,
      {
        maxAttempts: 2,
        classify: classifyTurnError,
        retryable: (kind) => kind === 'poll_timeout' || kind === 'no_final_answer',
        remainingMs: () => Math.max(0, deadline - Date.now()),
        resumeBudgetMs: (remaining) => Math.min(turnTimeout, RESUME_BUDGET_MS, remaining),
        delayMs: (kind, remaining) => {
          const desired = kind === 'no_final_answer' ? 3000 : 0
          // A wait plus the 1s minimum resume budget must fit before the case
          // deadline; otherwise fail now instead of sleeping past it.
          if (remaining <= desired + 1000) return null
          return Math.min(desired, remaining - 1000)
        },
      },
      () => { state.turnFailures++ },
    )
    return {...result, attempts: stats.attempts}
  }
  // Capture the state at the handoff, not after research settles. Fork branches
  // copy this snapshot; C never receives the handoff artifact and no branch
  // sees post-handoff plans, claims, demand or checks.
  const onHandoff = (handoff: HandoffRow, seat: Seat, turn: number, at: string) => {
    if (state.forkSnapshot) return
    const destOwn = path.join(out, '02-run', 'forks', 'frozen', 'own', seat.id)
    rmTree(destOwn)
    mkdir(destOwn)
    copyTree(path.join(out, '02-run', 'work', seat.id), destOwn, (rel) => rel === `turns/${turn}` || rel.startsWith(`turns/${turn}/`))
    const remaining = Object.fromEntries(chosen.map((s) => [s.id, Math.max(0, s.turns - (state.ledger.get(s.id)?.turns ?? 0))]))
    state.forkSnapshot = {
      at,
      handoff: {...handoff},
      index: clone(state.index),
      demand: clone(state.demand),
      claims: clone(state.claims),
      plans: clone(state.plans),
      hs: clone(state.hs),
      manifests: clone(state.manifests),
      checks: clone(state.checks.filter((c) => !(c.seat === seat.id && c.turn === turn))),
      lastSubmits: clone(state.lastSubmits),
      own: {[seat.id]: path.relative(out, destOwn)},
      remaining,
    }
  }
  try {
    for (const seat of chosen) {
      buildSeatRoot(out, seat, prepared, state, 'problem')
      if (useMcp) mcp.push(await startSeatMcp({slot: seat.slot, root: path.join(out, '02-run', 'seats', seat.id), session: `v4-${options.caseId}-${seat.id}`}))
    }
    const seatTurn = async (seat: Seat): Promise<void> => {
      if (state.stopped.has(seat.id)) return
      if (Date.now() > deadline) { state.timeCap = true; return }
      const server = mcp.find((m) => m.slot === seat.slot)
      const turn = (state.ledger.get(seat.id)?.turns ?? 0) + 1
      const total = Math.max(1, Math.min(seat.turns, options.maxTurns ?? seat.turns))
      if (turn > total) return
      const prompt = promptFor(seat, prepared, state, turn, total)
      state.prompts[seat.id] = prompt
      const leak = promptLeak(prompt)
      if (leak) {
        state.errors.push({at: now(), seat: seat.id, turn, error: 'prompt_leak:' + leak})
        state.stopped.add(seat.id)
        return
      }
      const promptDir = path.join(out, '02-run', 'prompts', seat.id)
      mkdir(promptDir)
      fs.writeFileSync(path.join(promptDir, String(turn).padStart(6, '0') + '.txt'), prompt + '\n', {mode: 0o600, flag: 'wx'})
      const nativeDir = path.join(out, '02-run', 'native', seat.id, String(turn).padStart(6, '0'))
      const started = now()
      const startedMs = Date.now()
      state.active++
      state.peak = Math.max(state.peak, state.active)
      let text = ''
      let session: string | null = null
      let gatewayTurn: string | null = null
      let status: TurnRecord['status'] = 'completed'
      let errorText: string | undefined
      let attempts = 1
      try {
        const result = await turnText(seat, turn, nativeDir, prompt, server?.url)
        text = result.text
        session = result.session ?? null
        gatewayTurn = result.turn ?? null
        attempts = result.attempts ?? 1
        if (session) state.sessions.add(session)
      } catch (error) {
        status = 'failed'
        errorText = error instanceof Error ? error.message : String(error)
        attempts = attemptsOf(error)
        state.errors.push({at: now(), seat: seat.id, turn, error: errorText})
      } finally {
        if (server) state.readLogs[seat.id] = readSeatLog(server.readLog)
        state.active--
      }
      const ended = now()
      const duration = Date.now() - startedMs
      const near = duration > 0.8 * turnTimeout ? {near_deadline: true} : {}
      if (status === 'completed') {
        writeJson(path.join(out, '02-run', 'responses', seat.id, String(turn).padStart(6, '0') + '.json'), {seat: seat.id, turn, at: ended, text})
        const decision = parse(text)
        writeJson(path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'reply.json'), decision)
        const applied = applyDecision(state, seat, decision, ended, out, turn, prepared, auditFn, gate, options.mode, Boolean(options.auditImpl) || options.mode !== 'dry-run', onHandoff)
        const row = state.ledger.get(seat.id) ?? costRow({seat: seat.id, group: seat.group})
        row.turns = Math.max(row.turns, turn)
        row.events = [...new Set([...row.events, ...applied.events])]
        row.checks += applied.checkCount
        row.wall_clock_ms += duration
        const acceptedHandoffs = state.handoffs.filter((h) => h.to === seat.id && h.at === ended)
        if (acceptedHandoffs.length) row.handoffs = [...row.handoffs, ...acceptedHandoffs.map((h) => ({to: h.from, claim: h.claim, accepted: true}))]
        const tokens = tokensFromProof(nativeDir)
        if (tokens.source === 'mini_summary') {
          row.tokens = {in: row.tokens.in + tokens.in, out: row.tokens.out + tokens.out, total: row.tokens.total + tokens.total, source: 'mini_summary'}
        }
        state.ledger.set(seat.id, row)
        state.turns.push({seat: seat.id, group: seat.group, turn, action: applied.action, at: ended, start: started, end: ended, duration_ms: duration, session, gatewayTurn, key: `${seat.id}:${turn}`, response: text, prompt_sha: sha256(prompt), status, checks: applied.checkCount, attempts, ...near})
        state.timeline.push({case: options.caseId, phase: 'research', seat: seat.id, group: seat.group, turn, start: started, end: ended, duration_ms: duration, status, model: cfg.model, session, gateway_turn: gatewayTurn, checks: applied.checkCount, attempts, ...near})
        if (applied.action === 'STOP' || applied.action === 'WITHDRAW') state.stopped.add(seat.id)
        if (decision.parse_error) state.errors.push({at: ended, seat: seat.id, turn, error: 'parse_error'})
      } else {
        const row = state.ledger.get(seat.id) ?? costRow({seat: seat.id, group: seat.group})
        row.turns = Math.max(row.turns, turn)
        row.wall_clock_ms += duration
        state.ledger.set(seat.id, row)
        state.turns.push({seat: seat.id, group: seat.group, turn, action: 'ERROR', at: ended, start: started, end: ended, duration_ms: duration, session, gatewayTurn, key: `${seat.id}:${turn}`, response: '', prompt_sha: sha256(prompt), status, checks: 0, error: errorText, attempts, ...near})
        state.timeline.push({case: options.caseId, phase: 'research', seat: seat.id, group: seat.group, turn, start: started, end: ended, duration_ms: duration, status, model: cfg.model, session, gateway_turn: gatewayTurn, checks: 0, attempts, ...near})
      }
      provisional('running', 'running')
    }
    const research = chosen
    if (options.mode === 'smoke') await seatTurn(chosen[0])
    const maxResearchTurns = Math.max(...research.map((s) => Math.min(s.turns, options.maxTurns ?? s.turns)))
    if (options.mode !== 'smoke') {
      for (let wave = 0; wave < maxResearchTurns; wave++) {
        if (Date.now() > deadline) { state.timeCap = true; break }
        const eligible = research.filter((s) => (state.ledger.get(s.id)?.turns ?? 0) < Math.min(s.turns, options.maxTurns ?? s.turns) && !state.stopped.has(s.id))
        if (!eligible.length) break
        let next = 0
        const workers = Array.from({length: Math.min(concurrency, eligible.length)}, async () => {
          while (true) {
            const i = next++
            if (i >= eligible.length) return
            await seatTurn(eligible[i])
          }
        })
        await Promise.all(workers)
        for (const seat of research) buildSeatRoot(out, seat, prepared, state, 'task')
      }
      // The verifier sees H + pool + the selected draft once research settles.
      if (state.drafts.length) {
        // Re-gate candidates with retry/fallback. A transient submit-time
        // failure cannot permanently exclude a good draft, and the newest bad
        // draft never replaces an earlier draft that still passes a fresh gate.
        const picked = selectDraftWithGate(prepared, state.drafts, gate, out, '03-review/select', 'select', state.errors)
        if (picked) {
          state.selectionAttempts.push(...picked.attempts)
          state.selected = {path: picked.draft.path, sha256: picked.draft.sha256, gate: picked.gate, target: draftEvidence(prepared, picked.draft, picked.gate)}
          state.reviewChecks = {}
        }
        provisional('running', 'running')
        const v = seats.find((s) => s.role === 'verify')!
        if (state.selected) {
          state.reviewChecks[v.id] = seatGate(gate, prepared, out, state.selected, path.join(out, '03-review', 'verify'), v.id, state.errors)
        }
        buildSeatRoot(out, v, prepared, state, 'none')
        if (useMcp) mcp.push(await startSeatMcp({slot: v.slot, root: path.join(out, '02-run', 'seats', v.id), session: `v4-${options.caseId}-${v.id}`}))
        const prompt = promptFor(v, prepared, state, 1, 1)
        state.prompts[v.id] = prompt
        const nativeDir = path.join(out, '02-run', 'native', v.id, '000001')
        const started = now()
        const vLeak = promptLeak(prompt, 'V')
        if (vLeak) {
          state.errors.push({at: now(), seat: v.id, turn: 1, error: 'prompt_leak:' + vLeak})
          state.verifier = {seat: v.id, decision: 'REJECT', reasons: 'prompt leak rejected: ' + vLeak}
        } else {
          try {
            const result = await turnText(v, 1, nativeDir, prompt, mcp.find((m) => m.slot === v.slot)?.url)
            const decision = parse(result.text)
            const accept = String(decision.decision ?? '').toUpperCase() === 'ACCEPT'
            state.verifier = {
              seat: v.id,
              decision: accept ? 'ACCEPT' : 'REJECT',
              reasons: String(decision.reasons ?? decision.notes ?? (accept ? 'ACCEPT' : 'no verifier reason')),
            }
            writeJson(path.join(out, '03-review', 'verifier.json'), {seat: v.id, at: now(), prompt_sha: sha256(prompt), response: decision, text: result.text, decision: state.verifier})
            const vDuration = Date.now() - Date.parse(started)
            state.timeline.push({case: options.caseId, phase: 'verify', seat: v.id, group: v.group, turn: 1, start: started, end: now(), duration_ms: vDuration, status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: 0, attempts: result.attempts ?? 1, ...(vDuration > 0.8 * turnTimeout ? {near_deadline: true} : {})})
            provisional('running', 'running')
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error)
            state.verifier = {seat: v.id, decision: 'REJECT', reasons: 'verifier turn failed: ' + message}
            writeJson(path.join(out, '03-review', 'verifier.json'), {seat: v.id, at: now(), error: message, decision: state.verifier})
          }
        }
        const vRow = state.ledger.get(v.id) ?? costRow({seat: v.id, group: v.group})
        vRow.turns = Math.max(vRow.turns, 1)
        vRow.tokens = addTokens(vRow.tokens, tokensFromProof(nativeDir))
        state.ledger.set(v.id, vRow)
        const reviews: Array<{seat: string, decision: string, reasons: string}> = []
        for (const r of seats.filter((s) => s.role === 'review')) {
          if (state.selected) {
            state.reviewChecks[r.id] = seatGate(gate, prepared, out, state.selected, path.join(out, '03-review', 'reviews'), r.id, state.errors)
          }
          buildSeatRoot(out, r, prepared, state, 'none')
          if (useMcp) mcp.push(await startSeatMcp({slot: r.slot, root: path.join(out, '02-run', 'seats', r.id), session: `v4-${options.caseId}-${r.id}`}))
          const rp = promptFor(r, prepared, state, 1, 1)
          state.prompts[r.id] = rp
          const nd = path.join(out, '02-run', 'native', r.id, '000001')
          const rs = now()
          const rLeak = promptLeak(rp, 'R')
          if (rLeak) {
            state.errors.push({at: now(), seat: r.id, turn: 1, error: 'prompt_leak:' + rLeak})
            reviews.push({seat: r.id, decision: 'REJECT', reasons: 'prompt leak rejected: ' + rLeak})
          } else {
            try {
              const result = await turnText(r, 1, nd, rp, mcp.find((m) => m.slot === r.slot)?.url)
              const decision = parse(result.text)
              const row = {seat: r.id, decision: String(decision.decision ?? 'REJECT'), reasons: String(decision.reasons ?? decision.notes ?? '')}
              reviews.push(row)
              writeJson(path.join(out, '03-review', 'reviews', r.id + '.json'), {...row, at: now(), prompt_sha: sha256(rp), text: result.text})
              const rDuration = Date.now() - Date.parse(rs)
              state.timeline.push({case: options.caseId, phase: 'review', seat: r.id, group: r.group, turn: 1, start: rs, end: now(), duration_ms: rDuration, status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: 0, attempts: result.attempts ?? 1, ...(rDuration > 0.8 * turnTimeout ? {near_deadline: true} : {})})
              provisional('running', 'running')
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error)
              reviews.push({seat: r.id, decision: 'REJECT', reasons: 'review turn failed: ' + message})
              writeJson(path.join(out, '03-review', 'reviews', r.id + '.json'), {seat: r.id, decision: 'REJECT', reasons: 'review turn failed: ' + message, at: now()})
            }
          }
          const rRow = state.ledger.get(r.id) ?? costRow({seat: r.id, group: r.group})
          rRow.turns = Math.max(rRow.turns, 1)
          rRow.tokens = addTokens(rRow.tokens, tokensFromProof(nd))
          state.ledger.set(r.id, rRow)
        }
        if (state.selected) {
          state.selected.target.reviews = reviews.filter((x) => x.decision === 'ACCEPT' && state.reviewChecks[x.seat]?.pass).map((x) => x.seat)
          state.selected.target.reviewChecks = state.reviewChecks
          if (state.selected.target.reviews.length >= 2 && state.selected.target.pass
            && verifierGatePass(state.verifier, state.reviewChecks, state.selected.sha256)) {
            let replay = safeGateAndRecord(gate, prepared, path.join(out, state.selected.path), path.join(out, '03-review', 'replay'), state.errors)
            state.selectionAttempts.push({path: state.selected.path, sha256: state.selected.sha256, recorded_pass: targetGate(state.selected.gate), attempt: 1, pass: replay.pass, reason: replay.reason ?? '', check: replay.out, stage: 'replay'})
            if (!replay.pass) {
              const retry = safeGateAndRecord(gate, prepared, path.join(out, state.selected.path), path.join(out, '03-review', 'replay-retry'), state.errors)
              state.selectionAttempts.push({path: state.selected.path, sha256: state.selected.sha256, recorded_pass: targetGate(state.selected.gate), attempt: 2, pass: retry.pass, reason: retry.reason ?? '', check: retry.out, stage: 'replay'})
              replay = retry
            }
            if (!replay.pass) {
              // The selected draft failed a fresh gate. Try another candidate
              // whose submit-time record looked good; its reviews are invalid
              // until independently repeated, so clear them.
              const alt = selectDraftWithGate(prepared, state.drafts.filter((d) => d.path !== state.selected!.path), gate, out, '03-review/fallback', 'fallback', state.errors)
              if (alt) {
                state.selectionAttempts.push(...alt.attempts)
                if (alt.gate.pass) {
                  const previous = state.selected
                  const staleVerifier = state.verifier
                  state.selected = {path: alt.draft.path, sha256: alt.draft.sha256, gate: alt.gate, target: draftEvidence(prepared, alt.draft, alt.gate)}
                  state.selected.target.reviews = []
                  // The verifier and both reviewers saw the previous artifact.
                  // Their decisions cannot carry over; per-seat checks are
                  // rebuilt for the new bytes and the verifier fails closed.
                  state.verifier = {seat: v.id, decision: 'REJECT', reasons: 'selected submission changed after a failed replay; verifier decision is stale'}
                  state.reviewChecks = {}
                  state.reviewChecks[v.id] = seatGate(gate, prepared, out, state.selected, path.join(out, '03-review', 'verify'), v.id, state.errors)
                  buildSeatRoot(out, v, prepared, state, 'none')
                  for (const r of seats.filter((s) => s.role === 'review')) {
                    state.reviewChecks[r.id] = seatGate(gate, prepared, out, state.selected, path.join(out, '03-review', 'reviews'), r.id, state.errors)
                    buildSeatRoot(out, r, prepared, state, 'none')
                  }
                  state.selected.target.reviewChecks = state.reviewChecks
                  writeJson(path.join(out, '03-review', 'stale-after-fallback.json'), {
                    at: now(), reason: 'selected submission replaced after a failed replay',
                    previous: previous && {path: previous.path, sha256: previous.sha256},
                    selected: {path: state.selected.path, sha256: state.selected.sha256},
                    verifier: staleVerifier, reviews,
                  })
                  state.errors.push({at: now(), seat: 'controller', turn: 0, error: 'replay fallback replaced the selected submission; verifier/review decisions invalidated'})
                }
              }
            }
            state.selected.target.replay = Boolean(state.selected && replay.pass)
          }
        }
      } else {
        writeJson(path.join(out, '03-review', 'skipped.json'), {reason: 'no submission selected', at: now()})
      }
    }
    // Fork: freeze at the first handoff actually used in a passing check.
    if (options.enableFork && options.mode !== 'smoke') {
      const handoff = state.handoffs.find((h) => h.used_in_check)
      const snap = state.forkSnapshot
      if (handoff && snap) {
        const receiver = seats.find((s) => s.id === handoff.to)
        const artifact = snap.index.artifacts.find((a) => 'claim-' + a.id === handoff.claim)
        if (receiver && artifact) {
          // The counterfactual allocates the same branch budget to A/B/C. The
          // freeze records that branch budget explicitly instead of pretending
          // it is the receiver's unused research turns.
          const frozen = freeze({
            at: snap.at,
            handoff: {from: handoff.from, to: handoff.to, claim: handoff.claim, artifact_sha: handoff.artifact_sha, used_in_check: true},
            pool_manifest: sha256(JSON.stringify(snap.index.artifacts)),
            workspaces: Object.fromEntries(chosen.map((s) => [s.id, snap.manifests[s.id]?.sha256 ?? sha256('missing:' + s.id)])),
            remaining: {...snap.remaining, [receiver.id]: cfg.fork.receiverTurns},
            model: cfg.model, build: cfg.build, lean: cfg.lean, prompt_sha: sha256(JSON.stringify({case: options.caseId, target: prepared.target})), seed: null,
          })
          state.fork = createFork(frozen)
          writeJson(path.join(out, '02-run', 'forks', 'frozen.json'), {
            at: snap.at, handoff: snap.handoff, pool_manifest: sha256(JSON.stringify(snap.index.artifacts)),
            plans: snap.plans, claims: snap.claims, demand: snap.demand, own: snap.own, remaining: snap.remaining,
          })
          const results = await Promise.all((['A', 'B', 'C'] as const).map(async (branch) => {
            const branchState = {
              checks: 0, turns: 0, drafts: [] as Array<{path: string, sha256: string, gate: DraftGateSummary}>, hFormed: false, local: [] as string[],
              tokens: {in: 0, out: 0, total: 0, source: 'unknown' as const} as CostRow['tokens'],
            }
            const budget = cfg.fork.receiverTurns
            const branchDir = path.join(out, '02-run', 'forks', branch)
            const root = path.join(branchDir, 'seat')
            rmTree(root)
            mkdir(root)
            fs.cpSync(prepared.dir, path.join(root, 'case'), {recursive: true})
            mkdir(path.join(root, 'materials'))
            // Own space is the frozen pre-handoff copy, never the receiver's
            // final workspace.
            const frozenOwn = snap.own[receiver.id]
            if (frozenOwn && fs.existsSync(path.join(out, frozenOwn))) copyTree(path.join(out, frozenOwn), path.join(root, 'own', receiver.id))
            const branchSeat: Seat = {id: 'fork' + branch, group: 'FORK', slot: 90 + ['A', 'B', 'C'].indexOf(branch), role: 'fork', visibility: 'fork', turns: budget}
            // Turn 1 exposes TASK.md only; later turns expose Problem.lean.
            fs.rmSync(path.join(root, 'case', 'Problem.lean'), {force: true})
            fs.rmSync(path.join(root, 'case', 'target.json'), {force: true})
            let branchMcp: SeatMcp | null = null
            if (useMcp) {
              branchMcp = await startSeatMcp({slot: branchSeat.slot, root, session: `v4-${options.caseId}-fork-${branch}`})
              mcp.push(branchMcp)
            }
            for (let t = 1; t <= budget; t++) {
              if (t === 2) {
                fs.rmSync(path.join(root, 'case', 'TASK.md'), {force: true})
                fs.copyFileSync(path.join(prepared.dir, 'Problem.lean'), path.join(root, 'case', 'Problem.lean'))
                fs.rmSync(path.join(root, 'case', 'target.json'), {force: true})
              }
              const mats = snap.index.artifacts.filter((a) => visible(a, receiver))
              const includeHandoff = branch === 'A' || (branch === 'B' && t > 2)
              for (const a of mats) {
                if (a.id === artifact.id && !includeHandoff) continue
                const from = path.join(out, '02-run', 'pool', a.path)
                if (!fs.existsSync(from)) continue
                const to = path.join(root, a.path)
                mkdir(path.dirname(to))
                fs.copyFileSync(from, to)
              }
              const promptState: State = {
                ...state,
                index: {...snap.index, artifacts: mats.filter((a) => a.id !== artifact.id || includeHandoff)},
                demand: snap.demand, claims: snap.claims, plans: snap.plans, hs: snap.hs,
                checks: snap.checks, lastSubmits: snap.lastSubmits,
              }
              const prompt = promptFor(receiver, prepared, promptState, t, budget, {branch, materials: branch === 'A' ? 'immediate' : branch === 'B' ? 'delayed' : 'never', handoff: artifact.id})
              state.prompts[branchSeat.id + ':' + t] = prompt
              const nd = path.join(branchDir, 'native', String(t).padStart(6, '0'))
              const promptDir = path.join(branchDir, 'prompts')
              mkdir(promptDir)
              fs.writeFileSync(path.join(promptDir, String(t).padStart(6, '0') + '.txt'), prompt + '\n', {mode: 0o600, flag: 'wx'})
              const started = now()
              const leak = promptLeak(prompt)
              if (leak) {
                state.errors.push({at: now(), seat: branchSeat.id, turn: t, error: 'prompt_leak:' + leak})
                break
              }
              try {
                const result = await turnText(branchSeat, t, nd, prompt, branchMcp?.url)
                if (result.session) state.sessions.add(result.session)
                const decision = parse(result.text)
                branchState.turns++
                branchState.tokens = addTokens(branchState.tokens, tokensFromProof(nd))
                const checks = Array.isArray(decision.checks) ? decision.checks.filter((x): x is string => typeof x === 'string').slice(0, 4) : typeof decision.lean === 'string' ? [decision.lean] : []
                for (let i = 0; i < checks.length; i++) {
                  const dir = path.join(branchDir, 'work', String(t), String(i + 1))
                  mkdir(dir)
                  const work = path.join(dir, 'Work.lean')
                  fs.writeFileSync(work, checks[i], {mode: 0o600})
                  const audit = (options.mode !== 'dry-run' || options.auditImpl)
                    ? auditFn(branchSeat.id, work, prepared.dir, {target: prepared.target ?? 'True', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')})
                    : {pass: false, compiled: false}
                  branchState.checks++
                  if (audit.pass) branchState.local.push(`${branch}:${t}:${i + 1}`)
                }
                if (typeof decision.h === 'object' && decision.h) branchState.hFormed = true
                if (decision.action === 'SUBMIT' && typeof decision.submit === 'object' && decision.submit && typeof (decision.submit as {solution?: string}).solution === 'string') {
                  const rel = path.join(branchDir, 'selected', `t${t}.lean`)
                  mkdir(path.dirname(rel))
                  fs.writeFileSync(rel, (decision.submit as {solution: string}).solution, {mode: 0o600})
                  // Gate every draft immediately; `solved` is any pass, so a
                  // later bad draft cannot erase an earlier good one.
                  const g = runSubmitGate(gate, prepared, rel, path.join(branchDir, 'gate', `t${t}`), state.errors)
                  branchState.drafts.push({path: path.relative(out, rel), sha256: sha256((decision.submit as {solution: string}).solution), gate: g})
                }
                const fDuration = Date.now() - Date.parse(started)
                state.timeline.push({case: options.caseId, phase: 'fork', branch, seat: branchSeat.id, group: 'FORK', turn: t, start: started, end: now(), duration_ms: fDuration, status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: checks.length, attempts: result.attempts ?? 1, ...(fDuration > 0.8 * turnTimeout ? {near_deadline: true} : {})})
                provisional('running', 'running')
              } catch (error) {
                const fAttempts = attemptsOf(error)
                const fDuration = Date.now() - Date.parse(started)
                state.timeline.push({case: options.caseId, phase: 'fork', branch, seat: branchSeat.id, group: 'FORK', turn: t, start: started, end: now(), duration_ms: fDuration, status: 'failed', model: cfg.model, session: null, gateway_turn: null, checks: 0, attempts: fAttempts, ...(fDuration > 0.8 * turnTimeout ? {near_deadline: true} : {})})
                state.errors.push({at: now(), seat: branchSeat.id, turn: t, error: error instanceof Error ? error.message : String(error)})
                break
              }
            }
            const solved = branchState.drafts.some((d) => targetGate(d.gate))
            return {branch, solved, localClaims: branchState.local, hFormed: branchState.hFormed, turns: branchState.turns, checks: branchState.checks, tokens: branchState.tokens}
          }))
          state.forkResults = results as BranchResult[]
          state.forkComparison = state.forkResults.length === 3 ? compareBranches(state.fork, state.forkResults) : null
          writeJson(path.join(out, '02-run', 'forks', 'fork.json'), state.fork)
          writeJson(path.join(out, '02-run', 'forks', 'results.json'), state.forkResults)
          writeJson(path.join(out, '02-run', 'forks', 'comparison.json'), state.forkComparison)
        }
      } else {
        writeJson(path.join(out, '02-run', 'forks', 'fork.json'), {triggered: false, reason: handoff ? 'handoff snapshot missing' : 'no handoff used in a passing check', at: now()})
      }
    }
  } catch (error) {
    provisional('failed', 'failed', {error: error instanceof Error ? error.message : String(error)})
    throw error
  } finally {
    clearInterval(heartbeat)
    for (const signal of signals) process.removeListener(signal, onSignal)
    for (const server of mcp) await stopSeatMcp(server)
  }

  // Fresh gate for the best recorded submission. When nothing passed, this
  // still gates the last candidate for diagnosis; selection stays pass:false.
  let negative: NegativeGate
  if (!state.selected && state.drafts.length) {
    const picked = selectDraftWithGate(prepared, state.drafts, gate, out, '03-review/final-select', 'final-select', state.errors)
    if (picked) {
      state.selectionAttempts.push(...picked.attempts)
      state.selected = {path: picked.draft.path, sha256: picked.draft.sha256, gate: picked.gate, target: draftEvidence(prepared, picked.draft, picked.gate)}
    }
  }
  negative = options.mode === 'dry-run' ? {applicable: prepared.kind !== 'process-only', pass: true, badAxiomRejected: false, localLemmaRejected: false, detail: 'dry-run: negative gate skipped', lean: {}} : negativeGateV4(prepared, path.join(out, '03-review', 'negative'))
  writeJson(path.join(out, '03-review', 'negative.json'), negative)
  for (const s of seats.filter((x) => x.role === 'verify' || x.role === 'review')) {
    if (!state.ledger.has(s.id)) state.ledger.set(s.id, costRow({seat: s.id, group: s.group, turns: 1}))
  }
  for (const r of state.forkResults) {
    const row = costRow({seat: 'fork' + r.branch, group: 'FORK', turns: r.turns, checks: r.checks})
    row.tokens = r.tokens
    state.ledger.set('fork' + r.branch, row)
  }
  if (state.forkResults.length) state.peak = Math.max(state.peak, Math.min(3, state.forkResults.length))
  const target: TargetEvidence | null = state.selected?.target ?? null
  // The audit target check uses the same verifier predicate as mathPass and
  // settleRun. `undefined` stays legacy/no-verifier; V4 runs always set it.
  if (target) target.verifier = state.verifier
  const targetKernelPass = Boolean(target?.pass && target.kind === 'kernel' && (prepared.kind !== 'decision' || target.branch !== null))
  // A verifier REJECT (or a missing decision) blocks `proof` even when the
  // kernel gate, reviews and replay all passed. ACCEPT text alone is not
  // enough: v1's own per-seat gate must pass over the selected bytes.
  const verifierAccepted = verifierGatePass(state.verifier, state.reviewChecks, state.selected?.sha256 ?? null)
  const reviewPass = independentReviewPass(state.reviewChecks, state.selected?.sha256 ?? null)
  const mathPass = Boolean(targetKernelPass && (target?.reviews.length ?? 0) >= 2 && reviewPass && target?.replay && verifierAccepted)
  const delta = deltaCase(false, mathPass)
  if (mathPass && state.selected) {
    const trackId = prepared.kind === 'decision' ? 'public-' + (target?.branch ?? 'claim') : 'public-target'
    markProved(state, trackId, {
      check: state.selected.gate.out,
      target: target?.target ?? prepared.target ?? prepared.claim ?? prepared.counterexample ?? 'unknown',
      root: 'solution', axioms: target?.axioms ?? [], path: state.selected.path, sha256: state.selected.sha256, at: now(),
    })
    const t = state.propositions.find((p) => p.id === trackId)
    if (t && !t.delivered) {
      deliveredEvent(t, {
        by: 'controller', gate: state.selected.gate.out, reviews: target?.reviews ?? [],
        replay: path.join(out, '03-review', 'replay'), path: state.selected.path, sha256: state.selected.sha256, at: now(),
      })
    }
  }
  const auditInput: AuditInput = {
    seats: allSeats, config: cfg, manifests: state.manifests, initialPlans: state.plans, index: state.index,
    demand: state.demand, claims: state.claims, hs: state.hs, fork: state.fork, forkResults: state.forkResults,
    ledger: [...state.ledger.values()], readLogs: state.readLogs, prompts: state.prompts, target,
    delta, scope: cfg.scope,
  }
  const audit = auditV4(auditInput)
  const gateFailure = state.selected && !state.selected.gate.pass
    ? state.selected.gate.reason ?? 'gate rejected the selected submission'
    : state.drafts.filter((d) => d.gate && !d.gate.pass).at(-1)?.gate?.reason ?? null
  const settlement = settleRun({
    capability: audit.rows, selected: state.selected?.path ?? null,
    targetKernelPass,
    reviewed: target?.reviews.length ?? 0, reviewChecks: state.reviewChecks,
    selectedSha256: state.selected?.sha256 ?? null, replayed: target?.replay ?? false,
    verifier: state.verifier,
    solvedS: false, solvedH: mathPass, costs: [...state.ledger.values()],
    propositions: state.propositions,
    targetMode: prepared.kind, targetBranch: target?.branch ?? null,
    decisionAttempted: prepared.kind === 'decision' && state.drafts.length > 0,
    gateFailure,
  })
  const endedAt = now()
  const result = prepared.kind === 'process-only' ? 'process-only'
    : mathPass && prepared.kind === 'decision' && target?.branch === 'counterexample' ? 'counterexample'
      : mathPass ? 'proof'
        : 'incomplete'
  const submissions = submissionRows()
  const gateFailures = gateFailureRows()
  const counts = countsNow()
  writeJson(path.join(out, '04-output', 'data', 'ledger.json'), [...state.ledger.values()])
  writeJson(path.join(out, '04-output', 'data', 'timeline.json'), state.timeline)
  writeJson(path.join(out, '04-output', 'data', 'capability.json'), audit)
  writeJson(path.join(out, '04-output', 'data', 'settlement.json'), settlement)
  writeJson(path.join(out, '04-output', 'data', 'checks.json'), state.checks)
  writeJson(path.join(out, '04-output', 'data', 'evidence.json'), {
    plans: state.plans, demand: state.demand, claims: state.claims, hs: state.hs,
    handoffs: state.handoffs, fork: state.fork, fork_snapshot: state.forkSnapshot,
    fork_results: state.forkResults, fork_comparison: state.forkComparison,
    negative, target, verifier: state.verifier, propositions: state.propositions,
    review_checks: state.reviewChecks,
    selection_attempts: state.selectionAttempts, seat_roots: auditSeatRoots(auditInput),
    errors: state.errors, submissions, gate_failures: gateFailures,
    decision_attempted: prepared.kind === 'decision' && state.drafts.length > 0,
  })
  const modelActual = actualModel(out, allSeats)
  const caseDoc = {
    case: options.caseId, archived: true, not_a_new_sample: true,
    source: `.archive/${options.caseId}/public`, scope: 'V4.2+V4.3 technical sweep; not V4.4',
    title: options.caseTitle ?? firstLine(path.join(publicCase, 'TASK.md')),
    target: {
      declared: prepared.target, mode: prepared.kind, targets: prepared.targets,
      source: prepared.info.targetSource, process_only: prepared.kind === 'process-only', reason: prepared.reason,
      claim: prepared.info.claim, counterexample: prepared.info.counterexample, branch: target?.branch ?? null,
      archive_target: 'sealed/unknown', prior_counterexample: priorCounterexample,
    },
    target_mode: prepared.kind,
    branch: target?.branch ?? null,
    submissions, gate_failures: gateFailures,
    decision_attempted: prepared.kind === 'decision' && state.drafts.length > 0,
    seats: {research: chosen.map((s) => s.id), verifier: seats.filter((s) => s.role === 'verify').map((s) => s.id), reviewers: seats.filter((s) => s.role === 'review').map((s) => s.id), fork: forkSeats.map((s) => s.id)},
    budgets: researchBudget(cfg), model: cfg.model, model_requested: cfg.model,
    model_actual: modelActual.model, model_source: modelActual.source, model_seats: modelActual.seats,
    started_at: startedAt, ended_at: endedAt, result, counts, incomplete: settlement.incomplete,
    gate: state.selected?.gate ?? null, target_evidence: state.selected?.target ?? null, negative,
    verifier: state.verifier, propositions: state.propositions,
    selection_attempts: state.selectionAttempts, seat_roots: auditSeatRoots(auditInput),
  }
  writeJson(path.join(out, 'case.json'), caseDoc)
  writeJson(path.join(out, 'run.json'), {
    case: options.caseId, mode: options.mode, out, status: 'completed', result,
    started_at: startedAt, updated_at: endedAt, ended_at: endedAt,
    turn_timeout_ms: turnTimeout, turn_timeout_source: turnTimeoutSource,
    seats: chosen.map((s) => s.id), budgets: researchBudget(cfg),
    model: cfg.model, model_requested: cfg.model,
    model_actual: modelActual.model, model_source: modelActual.source, model_seats: modelActual.seats,
    target: prepared.target, target_mode: prepared.kind, targets: prepared.targets,
    branch: target?.branch ?? null, process_only: prepared.kind === 'process-only',
    submissions, gate_failures: gateFailures,
    decision_attempted: prepared.kind === 'decision' && state.drafts.length > 0,
    verifier: state.verifier, propositions: state.propositions,
    selection_attempts: state.selectionAttempts,
    mechanism: audit.pass, mathematics: settlement.mathematics.pass, incomplete: settlement.incomplete,
    delta: settlement.delta, counts,
  })
  finalized = true
  fs.writeFileSync(path.join(out, '01-intake', 'registration.md'), registrationMarkdown(prepared, publicCase, cfg, priorCounterexample), {mode: 0o600})
  fs.writeFileSync(path.join(out, 'REPORT.md'), reportMarkdown(caseDoc, state, audit, settlement, prepared, negative), {mode: 0o600})
  fs.copyFileSync(path.join(out, 'REPORT.md'), path.join(out, '04-output', 'REPORT.md'))
  writeJson(path.join(out, 'deployment.json'), {
    case: options.caseId, mode: options.mode, build: cfg.build,
    model_requested: cfg.model, model_actual: modelActual.model, model_source: modelActual.source,
    model_seats: modelActual.seats,
    lean: cfg.lean, target: prepared.target, target_mode: prepared.kind, targets: prepared.targets,
    target_receipt: prepared.receipt, branch: target?.branch ?? null, archive_target: 'sealed/unknown',
    public_problem_sha256: prepared.publicProblem, frozen_problem_sha256: prepared.frozenProblem,
    problem_pin: prepared.frozenProblem,
    scope: 'V4.2+V4.3 technical sweep; not V4.1/V4.4', image: process.env.MATH_EXP_IMAGE ?? 'unknown',
  })
  return {out, state, audit, settlement, prepared, negative}
}

// `created.json` is the gateway's session projection. Record every seat's
// requested/actual model so the report can prove which profile resolved, not
// just echo the first research seat or fall back to `unknown`.
function actualModel(out: string, seats: Seat[]): {model: string, source: string, seats: Array<{seat: string, requested: string | null, actual: string}>} {
  const rows: Array<{seat: string, requested: string | null, actual: string}> = []
  for (const seat of seats) {
    const created = path.join(out, '02-run', 'native', seat.id, '000001', 'created.json')
    const session = path.join(out, '02-run', 'native', seat.id, '000001', 'session.json')
    if (!fs.existsSync(created)) continue
    try {
      const v = JSON.parse(fs.readFileSync(created, 'utf8'))
      const model = v?.value?.agent?.model
      if (typeof model !== 'string' || !model.trim()) continue
      let requested: string | null = null
      try {
        const s = JSON.parse(fs.readFileSync(session, 'utf8'))
        if (typeof s?.model === 'string' && s.model.trim()) requested = s.model
      } catch {}
      rows.push({seat: seat.id, requested, actual: model})
    } catch {}
  }
  if (rows.length) return {model: rows[0].actual, source: 'gateway_projection', seats: rows}
  const env = process.env.MINI_MODEL_ACTUAL?.trim()
  if (env) return {model: env, source: 'env', seats: rows}
  return {model: 'unknown', source: 'unknown', seats: rows}
}

function firstLine(file: string): string {
  try { return (fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0] ?? '').trim() } catch { return '' }
}

function copyPriorCounterexample(out: string): {found: boolean, source?: string, files?: string[]} {
  const base = path.resolve(out, '..')
  const smoke = path.join(base, 'smoke-h1')
  if (!fs.existsSync(smoke)) return {found: false}
  const dirs = fs.readdirSync(smoke).filter((d) => d.startsWith('exp28-h1-')).sort().reverse()
  for (const d of dirs) {
    const src = path.join(smoke, d, 'work', 'h1', 'turns', '1', 'counterexample')
    if (!fs.existsSync(path.join(src, 'result.json'))) continue
    const dest = path.join(out, '01-intake', 'prior-counterexample')
    mkdir(dest)
    const files: string[] = []
    for (const f of ['Work.lean', 'result.json', 'check.log']) {
      if (!fs.existsSync(path.join(src, f))) continue
      fs.copyFileSync(path.join(src, f), path.join(dest, f))
      files.push(f)
    }
    writeJson(path.join(dest, 'source.json'), {source: path.relative(base, src), at: now(), note: 'prior local run; public-definition-derived target, not the sealed archive target'})
    return {found: true, source: path.relative(base, src), files}
  }
  return {found: false}
}

function registrationMarkdown(prepared: PreparedV4, publicCase: string, cfg: SeatConfig, prior: {found: boolean, source?: string, files?: string[]} | null): string {
  const files = ['Problem.lean', 'TASK.md', 'lean-toolchain'].map((name) => ({name, sha: sha256(fs.readFileSync(path.join(publicCase, name)))}))
  return [
    `# Case ${prepared.info.caseId} · V4.2 + V4.3 技术 sweep 登记`,
    '',
    `- 日期：${now().slice(0, 10)}`,
    '- 性质：对归档题目的 V4.2+V4.3 技术 sweep；不是新数学样本，不是 V4.1 基线，不是 V4.4 正式验收。',
    '- 底座：Peri Swarm Mini 公开镜像 + 单容器；未接 Cluster，未改上游 Mini，未使用 Codex 直跑。',
    '- 权威标准：`standard/multi-agent-roles.md`（只读）；本 runner 不读 private/REPORT/FINDINGS/board/packets。',
    '',
    '## 公开材料',
    '',
    '| 文件 | sha256 |',
    '|---|---|',
    ...files.map((f) => `| \`.archive/${prepared.info.caseId}/public/${f.name}\` | \`${f.sha}\` |`),
    '',
    '## 目标',
    '',
    prepared.kind === 'positive'
      ? `- 公开 \`Problem.lean\` 声明 \`${prepared.target}\`（${prepared.info.targetSource}）；正向 gate 检查该声明。`
      : prepared.kind === 'decision'
        ? `- 公开 \`Problem.lean\` 声明决策对 \`${prepared.claim}\` / \`${prepared.counterexample}\`；\`AuditDecision\` 要求 \`solution\` 的类型 defeq 恰好一个，并记录 branch。\`Claim ∨ Counterexample\`、\`¬ Counterexample\`、总量/聚合陈述不接受。`
        : `- 公开 \`Problem.lean\` 没有 \`Target\` 或完整决策对；本 case 为 process-only。${prepared.info.claim ? `公开不完整决策声明：\`${prepared.info.claim}\`${prepared.info.counterexample ? ` / \`${prepared.info.counterexample}\`` : ''}。` : ''}`,
    `- ${prepared.reason}`,
    '- 归档 sealed target 未读；不声称与本次公开目标相等。',
    '',
    '## 席位与预算',
    '',
    '| 组 | 席位 | 回合 |',
    '|---|---|---:|',
    `| S | s1 | ${cfg.turns.S} |`,
    `| I | i1,i2 | 各 ${cfg.turns.I} |`,
    `| F | f1,f2 | 各 ${cfg.turns.F} |`,
    `| H | h1,h2,h3 | 各 ${cfg.turns.H} |`,
    `| V | v1 | 1 |`,
    `| R | r1,r2 | 各 1 |`,
    `| fork | A,B,C | 各 ${cfg.fork.receiverTurns} |`,
    '',
    `- 研究回合 ${cfg.groups.S * cfg.turns.S + cfg.groups.I * cfg.turns.I + cfg.groups.F * cfg.turns.F + cfg.groups.H * cfg.turns.H}；峰值并发 ${Math.min(6, cfg.groups.S + cfg.groups.I + cfg.groups.F + cfg.groups.H)}。`,
    `- 模型 ${cfg.model}；顺序 MCP（一条 assistant 消息最多一个 case_files 调用）。`,
    '- 预算缩减且 S/I/F/H 不相等：这是技术 sweep，不是等资源对照，不用于 V4.4 结论。',
    '',
    '## 四事件（原命题）',
    '',
    '| 事件 | 记录 |',
    '|---|---|',
    `| 首次提出 | 归档 Case ${prepared.info.caseId} 的 public 题面；归档提出过程 sealed，未读取 |`,
    '| 被更强定理覆盖 | 未知（sealed） |',
    '| 明确证明 | 本次运行记录；只有完整 public Target（decision 为精确 `Claim` 或 `Counterexample`）kernel check + 双审 + 干净重放才算 |',
    '| 实际选作交付 | 本次运行记录；未通过则 \`incomplete\` |',
    '',
    '## 历史缺口与流程声明',
    '',
    '- `research/28/README.md` 不存在/为空；fresh 与 admit 流程无法按该文件执行。本文件只登记“归档题的技术复验”，不伪造新题记录。',
    '- 已覆盖历史：Case 28–37 均在 `.archive/`；本次只读 public，不读 private。',
    '- 独立选题者/独立主题复核者不参与求解；本题不是新样本。',
    prior
      ? `- Case 28 先验反例材料：\`${prior.source ?? 'unknown'}\`（${prior.files?.join(', ') ?? 'none'}）；只用于 intake 记录，不注入席位提示词。`
      : '- 无先验反例材料（或非 Case 28）。',
    '',
    '## 撤回与纠正',
    '',
    '- 本登记不撤回任何归档结论；只声明技术复验、sealed、不声称首创。',
    '- 首稿失败保留；结果 correctness 不作成功判据。',
    '',
  ].join('\n')
}

function reportMarkdown(caseDoc: Record<string, unknown>, state: State, audit: AuditReport, settlement: RunSettlement, prepared: PreparedV4, negative: NegativeGate): string {
  const lines: string[] = []
  const c = caseDoc as {case: number, title: string, target: {declared: string | null, process_only: boolean, reason: string, mode?: string, branch?: string | null}, counts: Record<string, number>, result: string}
  lines.push(`# Case ${c.case} · V4.2+V4.3 技术 sweep`)
  lines.push('')
  lines.push(`- 题面（public TASK 首行）：${c.title || 'unknown'}`)
  const targetText = prepared.kind === 'decision'
    ? `decision: \`${prepared.claim}\` | \`${prepared.counterexample}\`；本次 branch ${prepared.kind === 'decision' ? (state.selected?.target.branch ?? '未选定/未通过') : 'n/a'}`
    : prepared.kind === 'positive'
      ? '`' + prepared.target + '`'
      : 'process-only'
  lines.push(`- 目标：${targetText}；${c.target.reason}`)
  lines.push(`- 模型：${String(caseDoc.model)}（实际 ${String(caseDoc.model_actual)}）`)
  lines.push(`- 结果：${c.result}；机制矩阵 ${audit.pass ? 'pass' : 'not all rows'}；数学 ${settlement.mathematics.pass ? 'closed' : 'incomplete'}`)
  lines.push(`- SUBMIT：${state.drafts.length}；gate failures：${state.drafts.filter((d) => d.gate && !d.gate.pass).length}`)
  lines.push(`- 原生会话：${c.counts.native_sessions}；研究回合 ${c.counts.research_turns}；检查 ${c.counts.checks}；峰值 ${c.counts.peak_observed}/${c.counts.peak_configured}`)
  lines.push('')
  lines.push('## 输入边界与席位')
  lines.push('')
  lines.push('| 组 | 席位 | 回合预算 | 输入边界 |')
  lines.push('|---|---|---:|---|')
  lines.push('| S | s1 | 4 | public + own |')
  lines.push('| I | i1,i2 | 各 2 | public + own，互不可见 |')
  lines.push('| F | f1,f2 | 各 2 | public + own + 公共池 |')
  lines.push('| H | h1,h2,h3 | 各 3 | public + own + 池 + demand + H |')
  lines.push('| V | v1 | 1 | H 陈述/证明 + 池；不求解 |')
  lines.push('| R | r1,r2 | 各 1 | 只看选交 |')
  lines.push('| fork | A,B,C | 各 3 | 冻结快照；仅材料时间不同 |')
  lines.push('')
  lines.push('## V4 过程证据')
  lines.push('')
  lines.push(`- 初始计划：${Object.keys(state.plans).join(', ') || 'none'}`)
  lines.push(`- demand：${state.demand.demands.length}；supply：${state.demand.supplies.length}；suggestion：${state.demand.suggestions.length}`)
  lines.push(`- H：${state.hs.length}；bridge claims：${state.claims.claims.filter((x) => x.kind === 'bridge').length}`)
  lines.push(`- 撤回：${state.claims.events.filter((x) => x.action === 'retract').length}`)
  lines.push(`- handoff：${state.handoffs.length}；fork：${state.fork ? state.fork.id : 'not triggered'}`)
  lines.push(`- 负门：${negative.detail}`)
  lines.push('')
  lines.push('## 能力矩阵')
  lines.push('')
  lines.push('| 能力 | 结果 | 证据 |')
  lines.push('|---|---|---|')
  for (const row of audit.rows) lines.push(`| ${row.capability} | ${row.pass ? 'pass' : 'false'} | ${row.evidence.join('<br>') || row.detail} |`)
  lines.push('')
  lines.push('## 失败与保留')
  lines.push('')
  if (!state.errors.length) lines.push('- 无解析/回合失败记录。')
  else for (const e of state.errors.slice(0, 40)) lines.push(`- ${e.at} ${e.seat} turn ${e.turn}: ${e.error}`)
  lines.push('')
  lines.push('## 限制')
  lines.push('')
  lines.push('- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。')
  lines.push('- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。')
  lines.push('- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。')
  lines.push('- public Target 由原文件提供；Case 28 无目标为 process-only，Case 37 走 `Claim`/`Counterexample` decision gate；未通过写 incomplete。')
  lines.push('')
  return lines.join('\n') + '\n'
}

export function cli(argv: string[]) {
  const value = (name: string) => {
    const i = argv.indexOf('--' + name)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const mode = (value('mode') ?? 'dry-run') as Mode
  if (!['dry-run', 'smoke', 'full'].includes(mode)) throw new Error('invalid mode ' + mode)
  const caseId = Number(value('case-id') ?? process.env.EXPERIMENT_CASE ?? 28)
  if (!Number.isInteger(caseId) || caseId < 28 || caseId > 37) throw new Error('invalid case-id ' + caseId)
  const out = value('out')
  if (!out) throw new Error('--out is required')
  // Focus mode is opt-in and is never applied to the 28-36 sweep. The model is
  // a config profile alias (fable/opus/sonnet/haiku), not a raw model name; the
  // gateway applies the profile effort. Raw focus models bypass the config and
  // are rejected here. `EXPERIMENT_V4_FOCUS` uses the same truthy/falsy words
  // as entrypoint.sh; an unrecognized value is an error, not a silent fallback.
  const envFocus = process.env.EXPERIMENT_V4_FOCUS?.trim().toLowerCase()
  const envFocusOn = envFocus === undefined || envFocus === '' ? false
    : ['1', 'true', 'yes', 'on'].includes(envFocus) ? true
      : ['0', 'false', 'no', 'off'].includes(envFocus) ? false
        : null
  if (envFocusOn === null) throw new Error('EXPERIMENT_V4_FOCUS must be 1/true/yes/on or 0/false/no/off; got ' + process.env.EXPERIMENT_V4_FOCUS)
  const focus = argv.includes('--focus') || envFocusOn
  if (focus && caseId !== 37) throw new Error('--focus is only supported for case 37; got case ' + caseId)
  const profile = process.env.MINI_MODEL?.trim()
  if (focus && profile) requireProfileAlias(profile, '--focus')
  if (caseId === 37) requireProfileAlias(profile || FOCUS_CONFIG.model, 'Case 37')
  const base = focus ? FOCUS_CONFIG : SWEEP_CONFIG
  const model = caseId === 37 ? (profile || FOCUS_CONFIG.model) : (profile || base.model)
  const config = {...base, caseId, model, build: process.env.MINI_BUILD?.trim() || base.build}
  const turnsRaw = value('turns')
  const maxTurns = turnsRaw === undefined ? undefined : Number(turnsRaw)
  if (maxTurns !== undefined && (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 99)) throw new Error('--turns must be an integer 1..99')
  const timeoutMs = (name: 'turn-timeout-ms' | 'case-timeout-ms'): number | undefined => {
    const raw = value(name)
    if (raw === undefined) return undefined
    const parsed = Number(raw)
    if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`--${name} must be a positive integer (got ${raw})`)
    // The turn timeout has the same 1 min..2 h range as the entrypoint/env;
    // a CLI flag must not bypass that guard.
    if (name === 'turn-timeout-ms' && (parsed < 60000 || parsed > 7200000)) {
      throw new Error(`--${name} must be an integer 60000..7200000 (got ${raw})`)
    }
    return parsed
  }
  // Controller-visible precedence: --turn-timeout-ms > env > default. The
  // container entrypoint forwards its env value as the CLI flag, so a sweep
  // records source=cli; source=env appears when the controller is invoked
  // directly with the env set and no flag.
  const cliTurnTimeout = timeoutMs('turn-timeout-ms')
  const envTurnTimeoutRaw = cliTurnTimeout === undefined ? process.env.EXPERIMENT_V4_TURN_TIMEOUT_MS?.trim() : undefined
  let envTurnTimeout: number | undefined
  if (envTurnTimeoutRaw !== undefined && envTurnTimeoutRaw !== '') {
    envTurnTimeout = Number(envTurnTimeoutRaw)
    if (!Number.isInteger(envTurnTimeout) || envTurnTimeout < 60000 || envTurnTimeout > 7200000) {
      throw new Error('EXPERIMENT_V4_TURN_TIMEOUT_MS must be an integer 60000..7200000 (got ' + envTurnTimeoutRaw + ')')
    }
  }
  return runV4Case({
    caseId, caseDir: value('case') ?? '/workspace/case', out, mode, config,
    seat: value('seat'), maxTurns,
    resume: argv.includes('--resume'),
    confirmFull: argv.includes('--confirm-full'), enableFork: argv.includes('--fork'),
    concurrency: value('concurrency') ? Number(value('concurrency')) : undefined,
    turnTimeoutMs: cliTurnTimeout ?? envTurnTimeout,
    turnTimeoutSource: cliTurnTimeout !== undefined ? 'cli' : envTurnTimeout !== undefined ? 'env' : 'default',
    caseTimeoutMs: timeoutMs('case-timeout-ms') ?? (focus ? 12 * 60 * 60 * 1000 : undefined),
    // Dry-run is hermetic by default. MCP and network turns require an
    // explicit flag; `--no-mcp` still forces them off everywhere.
    allowNetwork: argv.includes('--allow-network'),
    startMcp: argv.includes('--no-mcp') ? false : (argv.includes('--allow-network') || argv.includes('--mcp') || mode !== 'dry-run'),
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  Promise.resolve().then(() => cli(process.argv.slice(2))).then((r) => {
    console.log(JSON.stringify({out: r.out, case: r.prepared.info.caseId, target: r.prepared.target, process_only: r.prepared.kind === 'process-only', mechanism: r.audit.pass, mathematics: r.settlement.mathematics.pass, incomplete: r.settlement.incomplete}))
  }).catch((error) => {
    console.error(String(error instanceof Error ? error.message : error))
    process.exitCode = 2
  })
}

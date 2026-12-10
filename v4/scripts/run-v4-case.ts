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
import {DEFAULT_CONFIG, SWEEP_CONFIG, buildSeats, researchBudget, type Seat, type SeatConfig, type Group} from '../src/lab/coop/seats.ts'
import {emptyIndex, publish, visible, sha256, type Artifact, type MaterialIndex, type Manifest, type ManifestEntry} from '../src/lab/coop/materials.ts'
import {emptyDemand, addDemand, offer, respond, suggest, type DemandIndex} from '../src/lab/coop/demand.ts'
import {addClaim, emptyClaims, evaluateClaims, retract as retractClaim, type Claim, type ClaimState} from '../src/lab/coop/claims.ts'
import {accept, amend, hGate, needsRevision, statementSha, type HRecord, type InitialPlan} from '../src/lab/coop/cocreate.ts'
import {createFork, freeze, compareBranches, type Fork, type BranchResult} from '../src/lab/coop/fork.ts'
import {costRow, deltaCase, selectDraft, settleRun, type CostRow, type DraftRecord, type RunSettlement} from '../src/lab/coop/settle.ts'
import {auditV4, promptLeak, type AuditInput, type AuditReport, type TargetEvidence} from '../src/lab/coop/audit.ts'
import {prepareV4Case, gateV4Case, negativeGateV4, type PreparedV4, type V4GateResult, type NegativeGate} from './case-gate.ts'
import {detectTarget, type TargetInfo} from './target-case.ts'

export type Mode = 'dry-run' | 'smoke' | 'full'

export interface TurnLike { text: string, session?: string, turn?: string }
export type TurnFn = (dir: string, key: string, model: string, input: string, opts: {filesUrl?: string, deadlineMs?: number}) => Promise<TurnLike>
export type AuditFn = (role: string, work: string, caseDir: string, opts: {target: string, strict: boolean, kernel: boolean, tmpRoot?: string}) => LeanAudit
export type GateFn = (prepared: PreparedV4, work: string, out: string) => V4GateResult

export interface V4Options {
  caseId: number
  caseDir: string
  out: string
  mode: Mode
  config?: SeatConfig
  seat?: string
  maxTurns?: number
  confirmFull?: boolean
  enableFork?: boolean
  concurrency?: number
  turnTimeoutMs?: number
  caseTimeoutMs?: number
  turnImpl?: TurnFn
  auditImpl?: AuditFn
  gateImpl?: GateFn
  responses?: Record<string, string[]>
  startMcp?: boolean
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
}

export interface CheckRow {
  seat: string
  turn: number
  index: number
  pass: boolean
  compiled: boolean
  axioms: string[]
  target: string
  at: string
  reason?: string
  work: string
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
  timeline: TimelineRow[]
  checks: CheckRow[]
  handoffs: HandoffRow[]
  errors: Array<{at: string, seat: string, turn: number, error: string}>
  sessions: Set<string>
  active: number
  peak: number
  fork: Fork | null
  forkResults: BranchResult[]
  forkComparison: unknown
  selected: {path: string, sha256: string, target: TargetEvidence, gate: V4GateResult} | null
  stopped: Set<string>
  timeCap: boolean
}

const now = () => new Date().toISOString()
const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const mkdir = (p: string) => fs.mkdirSync(p, {recursive: true, mode: 0o700})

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
  const pool = state.index.artifacts.filter((a) => visible(a, seat)).slice(-24).map((a) => ({
    id: a.id, author: a.author, kind: a.kind, status: a.status, summary: safeText(a.summary), sha256: a.sha256.slice(0, 12),
  }))
  const out: Record<string, unknown> = {pool}
  if (seat.group === 'H' || seat.group === 'V') {
    out.demands = state.demand.demands.slice(-12).map((d) => ({id: d.id, seat: d.seat, statement: safeText(d.statement), status: d.status}))
    out.supplies = state.demand.supplies.slice(-12).map((s) => ({id: s.id, demand: s.demand, from: s.from, artifact: s.artifact, decision: s.decision}))
    out.h = state.hs.slice(-8).map((h) => ({id: h.id, status: h.status, authors: h.authors, statement_lean: safeText(h.statement_lean), bridge_claim: h.bridge_claim}))
    out.claims = state.claims.claims.slice(-20).map((c) => ({id: c.id, kind: c.kind, status: c.status, author: c.author, statement: safeText(c.statement, 160)}))
    // Coordination digests, not another seat's own workspace: the H gate needs
    // the co-author's exact plan digest for source_goals.
    out.plans = Object.values(state.plans).filter((p) => p.seat !== seat.id).map((p) => ({
      seat: p.seat, plan_id: p.plan_id, statement_sha: p.statement_sha,
      representation: p.representation.name, statement: safeText(p.statement, 120),
    }))
  }
  return out
}

export function promptFor(seat: Seat, prepared: PreparedV4, state: State, turn: number, total: number, fork?: {branch: 'A' | 'B' | 'C', materials: 'immediate' | 'delayed' | 'never', handoff: string}): string {
  const target = prepared.target
  // Turn 1 is a minimal PLAN probe. Problem.lean is not mounted yet, so the
  // model cannot issue two case_files reads in one assistant message. This is
  // the gateway-compatible workaround from the Case 28 h1-fix report.
  if (seat.role === 'research' && turn === 1) {
    return JSON.stringify({
      role: seat.role, seat: seat.id, group: seat.group, case_id: prepared.info.caseId,
      target: target ?? null,
      target_mode: target ? 'positive: prove the public target' : 'process-only: the public Problem.lean declares no Target',
      turn: `1/${total}`,
      input_boundary: boundary(seat),
      instruction: 'Read /workspace/case/TASK.md with one case_files read_text_file call. Problem.lean is not mounted this turn. Use at most one case_files tool call in this assistant message. Reply with one JSON object and no other text.',
      reply: '{"action":"PLAN","notes":"<what you read and your first observations>","plan":{"statement":"<one-line mathematical statement you will pursue>","representation":{"name":"<short representation name>","definitions":["<definition or reduction>"]}}}',
      ...(fork ? {fork: {branch: fork.branch, materials: fork.materials, handoff: fork.handoff, note: 'Same frozen state, model, budget and prompt. Only the material schedule differs.'}} : {}),
    })
  }
  const common = {
    role: seat.role,
    seat: seat.id,
    group: seat.group,
    case_id: prepared.info.caseId,
    target: target ?? null,
    target_mode: target ? 'positive: prove the public target' : 'process-only: the public Problem.lean declares no Target',
    turn: `${turn}/${total}`,
    input_boundary: boundary(seat),
    visible: visibleState(seat, state),
    instruction: 'Read /workspace/case/Problem.lean (TASK.md is not mounted this turn). Use at most one case_files tool call per assistant message. There is no prescribed mathematical route. The controller writes files from your reply and runs Lean; you cannot run Lean yourself. Reply with one JSON object and no surrounding prose.',
  }
  if (seat.role === 'verify') {
    return JSON.stringify({
      ...common,
      instruction: 'The public case files are not mounted for the verifier. Read /workspace/h/h.json and /workspace/selected/Solution.lean as needed; use at most one case_files tool call per assistant message. Do not solve the problem.',
      purpose: 'Independent verification. Inspect the H statements/proofs and the selected submission. Do not solve the problem.',
      reply: '{"action":"VERIFY","decision":"ACCEPT"|"REJECT","reasons":"<specific evidence>","h":"<optional H id>","notes":"<what you inspected>"}',
    })
  }
  if (seat.role === 'review') {
    return JSON.stringify({
      ...common,
      instruction: 'The public case files are not mounted for the reviewer. Read /workspace/selected/Solution.lean; use at most one case_files tool call per assistant message. Do not solve the problem.',
      purpose: 'Independent review of exactly one selected submission under /workspace/selected. Do not solve the problem.',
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
    handoff: 'If another seat\'s artifact helps, read it from /workspace/materials and name it in notes; the controller records a real handoff only when your Lean check passes with that artifact in your root.',
  }
  const forkInfo = fork ? {fork: {branch: fork.branch, materials: fork.materials, handoff: fork.handoff, note: 'Same frozen state, model, budget and prompt. Only the material schedule differs.'}} : {}
  return JSON.stringify({
    ...common,
    ...forkInfo,
    v4_protocol: protocol,
    reply: 'One JSON object. Fields: action (PLAN|MORE|PUBLISH|DEMAND|OFFER|RESPOND|PROPOSE_H|AMEND_H|ACCEPT_H|RETRACT|SUBMIT|STOP|WITHDRAW|CONTINUE_SOLO), notes, plan {statement, representation{name, definitions}}, lean (one Lean fragment beginning with import Problem) or checks (array of at most 4 such fragments), publish {kind, summary, visibility, failed, deps:[claim-id], bridge_claim}, demand {statement, purpose, acceptable_weakening}, offer {demand, note}, response {supply, decision, reason}, h {authors, source_goals, incompatibility{kind,evidence}, statement_lean, representation, obligations, bridge_claim, novelty}, amend {h, diff, reason}, retract {claim, reason}, submit {solution, notes}.',
    rules: 'Do not use sorry, extra axioms, unsafe, partial, meta or added imports. Do not invent sealed or historical material. Report any recognition or prior familiarity in notes.',
  })
}

function buildSeatRoot(out: string, seat: Seat, prepared: PreparedV4, state: State, hide: 'none' | 'problem' | 'task' | 'both' = 'none'): Manifest {
  const root = path.join(out, '02-run', 'seats', seat.id)
  fs.rmSync(root, {recursive: true, force: true})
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
      }
    }
  } else if (seat.group === 'R') {
    const draft = state.drafts.at(-1)
    if (draft) {
      const src = path.join(out, draft.path)
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(root, 'selected', 'Solution.lean'))
    }
    const grade = state.selected?.gate?.out
    if (grade && fs.existsSync(path.join(grade, 'grade.json'))) fs.copyFileSync(path.join(grade, 'grade.json'), path.join(root, 'selected', 'grade.json'))
  }
  entries.sort((a, b) => a.path.localeCompare(b.path))
  const manifest: Manifest = {seat: seat.id, group: seat.group, root, entries, sha256: sha256(JSON.stringify({seat: seat.id, group: seat.group, root, entries}))}
  fs.writeFileSync(path.join(root, 'MANIFEST.json'), json(manifest), {mode: 0o444})
  state.manifests[seat.id] = manifest
  return manifest
}

function recordPlan(state: State, seat: Seat, plan: {statement: string, representation: {name: string, definitions: string[]}}, at: string, out: string) {
  if (!plan?.statement?.trim() || !plan.representation?.name?.trim()) return
  const p: InitialPlan = {seat: seat.id, plan_id: 'plan-' + seat.id, statement: plan.statement, statement_sha: statementSha(plan.statement), representation: plan.representation, created_at: at}
  state.plans[seat.id] = p
  writeJson(path.join(out, '02-run', 'work', seat.id, 'plan.json'), p)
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

function applyDecision(state: State, seat: Seat, decision: Record<string, unknown>, at: string, out: string, turn: number, prepared: PreparedV4, auditFn: AuditFn, mode: Mode, auditEnabled: boolean): {action: string, events: CostRow['events'], checked: boolean, leanPass: boolean, checkCount: number} {
  const events: CostRow['events'] = []
  let checked = false
  let leanPass = false
  let checkCount = 0
  let lastPublishedClaim: string | null = null
  let lastPublishedKind: string | null = null
  const notes = String(decision.notes ?? '')
  try {
    if (typeof decision.plan === 'object' && decision.plan) recordPlan(state, seat, decision.plan as {statement: string, representation: {name: string, definitions: string[]}}, at, out)
    const checks = Array.isArray(decision.checks)
      ? decision.checks.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 4)
      : typeof decision.lean === 'string' && decision.lean.trim() ? [decision.lean] : []
    for (let i = 0; i < checks.length; i++) {
      const dir = path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'check-' + (i + 1))
      mkdir(dir)
      const work = path.join(dir, 'Work.lean')
      fs.writeFileSync(work, checks[i], {mode: 0o600})
      const audit = mode === 'dry-run' && !auditEnabled
        ? {pass: false, compiled: false, hasSolution: false, solutionTypeOk: false, axioms: [], axiomsOk: false, timeout: false, diagnostics: 'dry-run: Lean check skipped', root: 'solution', type: prepared.target ?? 'True', kernel: false}
        : auditFn(seat.id, work, prepared.dir, {target: prepared.target ?? 'True', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')})
      leanPass = audit.pass
      checked = true
      checkCount++
      writeJson(path.join(dir, 'check.json'), audit)
      state.checks.push({seat: seat.id, turn, index: i + 1, pass: audit.pass, compiled: audit.compiled, axioms: audit.axioms, target: prepared.target ?? 'True', at, reason: audit.pass ? undefined : audit.diagnostics.slice(0, 600), work: path.relative(out, work)})
      const artifactName = checks[i].match(/^\s*(?:theorem|lemma|def)\s+([A-Za-z_][\w'.]*)/m)?.[1]
      for (const artifact of state.index.artifacts.filter((a) => a.author !== seat.id && visible(a, seat) && a.status === 'published' && state.claims.claims.some((c) => c.id === 'claim-' + a.id && (c.status === 'local' || c.status === 'kernel')))) {
        const mentioned = checks[i].includes(artifact.id) || checks[i].includes(artifact.summary) || (artifactName ? checks[i].includes(artifactName) : false) || notes.includes(artifact.id) || notes.includes(artifact.summary)
        if (audit.pass && mentioned) {
          state.handoffs.push({at, from: artifact.author, to: seat.id, claim: 'claim-' + artifact.id, artifact_sha: artifact.sha256, used_in_check: true, evidence: `turn ${turn} check ${i + 1} passed and mentions ${artifact.id}`})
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
      const pass = leanPass && !p.failed
      const deps = (p.deps ?? []).map((d) => typeof d === 'string' ? {id: d, mode: (p.dep_mode ?? 'and') as 'and' | 'or'} : d)
        .filter((d) => state.claims.claims.some((c) => c.id === d.id))
      const claim: Claim = {
        id: 'claim-' + id, author: seat.id, arm: seat.group,
        kind: kind === 'bridge' ? 'bridge' : kind === 'H' ? 'H' : 'lemma',
        statement: p.summary ?? artifact.id, lean_name: artifact.id, artifact_sha: artifact.sha256,
        checker: {kind: 'local', pass, at}, checked: pass ? 'local' : 'draft',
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
        obligations: asArray<HRecord['obligations'][number]>(h.obligations).filter((o) => o && typeof o === 'object' && typeof o.id === 'string' && typeof o.statement === 'string' && (o.status === 'open' || o.status === 'local' || o.status === 'kernel' || o.status === 'failed') && typeof o.evidence === 'string'),
        amendments: [],
        dependencies: asArray<string>(h.dependencies).filter((x) => typeof x === 'string'),
        bridge_claim: bridgeClaim,
        verification: {local: null, kernel: null, verifier: null, at: null},
        novelty,
        controller_written: false,
      }
      state.hs.push(record)
      // A real elaboration check for the H statement, distinct from the
      // seat's mathematical obligation. It counts toward the 4-check budget.
      if (record.statement_lean.trim() && auditEnabled && checkCount < 4) {
        const dir = path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'h-statement')
        mkdir(dir)
        const work = path.join(dir, 'HStatement.lean')
        fs.writeFileSync(work, `import Problem\n\nexample : Prop := ${record.statement_lean}\n`, {mode: 0o600})
        const audit = auditFn(seat.id, work, prepared.dir, {target: 'True', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')})
        checkCount++
        state.checks.push({seat: seat.id, turn, index: checkCount, pass: audit.pass, compiled: audit.compiled, axioms: audit.axioms, target: 'H-statement', at, reason: audit.pass ? undefined : audit.diagnostics.slice(0, 600), work: path.relative(out, work)})
        if (audit.pass) {
          record.verification.local = path.relative(out, work)
          if (!record.obligations.some((o) => (o.status === 'local' || o.status === 'kernel') && o.evidence.trim())) {
            record.obligations.push({id: 'h-statement-elaborates', statement: 'H statement elaborates against the public Problem', status: 'local', evidence: path.relative(out, work)})
          }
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
      const s = decision.submit as {solution: string, notes?: string}
      if (typeof s.solution === 'string' && s.solution.trim()) {
        const rel = `02-run/selected/${seat.id}-${String(turn).padStart(6, '0')}.lean`
        const file = path.join(out, rel)
        mkdir(path.dirname(file))
        fs.writeFileSync(file, s.solution, {mode: 0o600})
        state.drafts = selectDraft(state.drafts, {seat: seat.id, at, path: rel, sha256: sha256(s.solution)})
      }
    }
    return {action, events, checked, leanPass, checkCount}
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    state.errors.push({at, seat: seat.id, turn, error: message})
    return {action: String(decision.action ?? 'MORE'), events, checked, leanPass, checkCount}
  }
}

async function runWithTrace<T>(dir: string, run: () => Promise<T>): Promise<T> {
  mkdir(dir)
  const trace = path.join(dir, 'progress.jsonl')
  const started = Date.now()
  let stopped = false
  const loop = (async () => {
    while (!stopped) {
      await wait(2000)
      if (stopped) break
      const row = {at: now(), elapsed_ms: Date.now() - started}
      fs.appendFileSync(trace, JSON.stringify(row) + '\n', {mode: 0o600})
    }
  })()
  try {
    const result = await run()
    stopped = true
    await loop
    writeJson(path.join(dir, 'timing.json'), {started_at: new Date(started).toISOString(), finished_at: now(), elapsed_ms: Date.now() - started})
    return result
  } catch (error) {
    stopped = true
    await loop
    writeJson(path.join(dir, 'turn-failure.json'), {at: now(), elapsed_ms: Date.now() - started, error: error instanceof Error ? error.message : String(error)})
    throw error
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
  const out = path.resolve(options.out)
  if (fs.existsSync(path.join(out, 'run.json'))) throw new Error('output already contains a run: ' + out)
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
  const turnTimeout = options.turnTimeoutMs ?? 15 * 60 * 1000
  const deadline = Date.now() + (options.caseTimeoutMs ?? 90 * 60 * 1000)
  const state: State = {
    index: emptyIndex(), demand: emptyDemand(), claims: emptyClaims(), plans: {}, hs: [], turns: [],
    ledger: new Map(), prompts: {}, readLogs: {...(options.readLogs ?? {})}, manifests: {}, drafts: [],
    timeline: [], checks: [], handoffs: [], errors: [], sessions: new Set(), active: 0, peak: 0,
    fork: null, forkResults: [], forkComparison: null, selected: null, stopped: new Set(), timeCap: false,
  }
  const mcp: SeatMcp[] = []
  const startedAt = now()
  const offline = options.mode === 'dry-run' && !options.turnImpl && !options.responses
  const useMcp = options.startMcp ?? (options.mode !== 'dry-run')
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
      const scripted = options.responses?.[seat.id]?.[turn - 1]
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
      try {
        const result = scripted !== undefined
          ? {text: scripted}
          : offline
            ? {text: scriptedTurn(seat, turn)}
            : await runWithTrace(nativeDir, () => turnFn(nativeDir, String(turn).padStart(6, '0'), cfg.model, prompt, {filesUrl: server?.url, deadlineMs: Math.max(1000, Math.min(turnTimeout, deadline - Date.now()))}))
        text = result.text
        session = result.session ?? null
        gatewayTurn = result.turn ?? null
        if (session) state.sessions.add(session)
      } catch (error) {
        status = 'failed'
        errorText = error instanceof Error ? error.message : String(error)
        state.errors.push({at: now(), seat: seat.id, turn, error: errorText})
      } finally {
        if (server) state.readLogs[seat.id] = readSeatLog(server.readLog)
        state.active--
      }
      const ended = now()
      const duration = Date.now() - startedMs
      if (status === 'completed') {
        writeJson(path.join(out, '02-run', 'responses', seat.id, String(turn).padStart(6, '0') + '.json'), {seat: seat.id, turn, at: ended, text})
        const decision = parse(text)
        writeJson(path.join(out, '02-run', 'work', seat.id, 'turns', String(turn), 'reply.json'), decision)
        const applied = applyDecision(state, seat, decision, ended, out, turn, prepared, auditFn, options.mode, Boolean(options.auditImpl) || options.mode !== 'dry-run')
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
        state.turns.push({seat: seat.id, group: seat.group, turn, action: applied.action, at: ended, start: started, end: ended, duration_ms: duration, session, gatewayTurn, key: `${seat.id}:${turn}`, response: text, prompt_sha: sha256(prompt), status, checks: applied.checkCount})
        state.timeline.push({case: options.caseId, phase: 'research', seat: seat.id, group: seat.group, turn, start: started, end: ended, duration_ms: duration, status, model: cfg.model, session, gateway_turn: gatewayTurn, checks: applied.checkCount})
        if (applied.action === 'STOP' || applied.action === 'WITHDRAW') state.stopped.add(seat.id)
        if (decision.parse_error) state.errors.push({at: ended, seat: seat.id, turn, error: 'parse_error'})
      } else {
        const row = state.ledger.get(seat.id) ?? costRow({seat: seat.id, group: seat.group})
        row.turns = Math.max(row.turns, turn)
        row.wall_clock_ms += duration
        state.ledger.set(seat.id, row)
        state.turns.push({seat: seat.id, group: seat.group, turn, action: 'ERROR', at: ended, start: started, end: ended, duration_ms: duration, session, gatewayTurn, key: `${seat.id}:${turn}`, response: '', prompt_sha: sha256(prompt), status, checks: 0, error: errorText})
        state.timeline.push({case: options.caseId, phase: 'research', seat: seat.id, group: seat.group, turn, start: started, end: ended, duration_ms: duration, status, model: cfg.model, session, gateway_turn: gatewayTurn, checks: 0})
      }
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
        const gateResult = gate(prepared, path.join(out, state.drafts.at(-1)!.path), path.join(out, '03-review', 'gate'))
        state.selected = {path: state.drafts.at(-1)!.path, sha256: state.drafts.at(-1)!.sha256, gate: gateResult, target: {path: state.drafts.at(-1)!.path, sha256: state.drafts.at(-1)!.sha256, kind: gateResult.kind === 'kernel' ? 'kernel' : 'local', pass: gateResult.pass, target: prepared.target ?? 'none', root: 'solution', axioms: gateResult.axioms, reviews: [], replay: false}}
        const v = seats.find((s) => s.role === 'verify')!
        buildSeatRoot(out, v, prepared, state, 'both')
        if (useMcp) mcp.push(await startSeatMcp({slot: v.slot, root: path.join(out, '02-run', 'seats', v.id), session: `v4-${options.caseId}-${v.id}`}))
        const prompt = promptFor(v, prepared, state, 1, 1)
        const nativeDir = path.join(out, '02-run', 'native', v.id, '000001')
        const started = now()
        try {
          const result = options.responses?.[v.id]?.[0] !== undefined ? {text: options.responses[v.id][0]} : await runWithTrace(nativeDir, () => turnFn(nativeDir, '000001', cfg.model, prompt, {filesUrl: mcp.find((m) => m.slot === v.slot)?.url, deadlineMs: Math.min(turnTimeout, Math.max(1000, deadline - Date.now()))}))
          writeJson(path.join(out, '03-review', 'verifier.json'), {seat: v.id, at: now(), prompt_sha: sha256(prompt), response: parse(result.text), text: result.text})
          state.timeline.push({case: options.caseId, phase: 'verify', seat: v.id, group: v.group, turn: 1, start: started, end: now(), duration_ms: Date.now() - Date.parse(started), status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: 0})
        } catch (error) {
          writeJson(path.join(out, '03-review', 'verifier.json'), {seat: v.id, at: now(), error: error instanceof Error ? error.message : String(error)})
        }
        const reviews: Array<{seat: string, decision: string, reasons: string}> = []
        for (const r of seats.filter((s) => s.role === 'review')) {
          buildSeatRoot(out, r, prepared, state, 'both')
          if (useMcp) mcp.push(await startSeatMcp({slot: r.slot, root: path.join(out, '02-run', 'seats', r.id), session: `v4-${options.caseId}-${r.id}`}))
          const rp = promptFor(r, prepared, state, 1, 1)
          const nd = path.join(out, '02-run', 'native', r.id, '000001')
          const rs = now()
          try {
            const result = options.responses?.[r.id]?.[0] !== undefined ? {text: options.responses[r.id][0]} : await runWithTrace(nd, () => turnFn(nd, '000001', cfg.model, rp, {filesUrl: mcp.find((m) => m.slot === r.slot)?.url, deadlineMs: Math.min(turnTimeout, Math.max(1000, deadline - Date.now()))}))
            const decision = parse(result.text)
            const row = {seat: r.id, decision: String(decision.decision ?? 'REJECT'), reasons: String(decision.reasons ?? decision.notes ?? '')}
            reviews.push(row)
            writeJson(path.join(out, '03-review', 'reviews', r.id + '.json'), {...row, at: now(), prompt_sha: sha256(rp), text: result.text})
            state.timeline.push({case: options.caseId, phase: 'review', seat: r.id, group: r.group, turn: 1, start: rs, end: now(), duration_ms: Date.now() - Date.parse(rs), status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: 0})
          } catch (error) {
            reviews.push({seat: r.id, decision: 'REJECT', reasons: 'review turn failed: ' + (error instanceof Error ? error.message : String(error))})
          }
        }
        if (state.selected) {
          state.selected.target.reviews = reviews.filter((x) => x.decision === 'ACCEPT').map((x) => x.seat)
          if (state.selected.target.reviews.length >= 2 && state.selected.target.pass) {
            const replay = gate(prepared, path.join(out, state.selected.path), path.join(out, '03-review', 'replay'))
            state.selected.target.replay = replay.pass
          }
        }
      } else {
        writeJson(path.join(out, '03-review', 'skipped.json'), {reason: 'no submission selected', at: now()})
      }
    }
    // Fork: freeze at the first handoff actually used in a passing check.
    if (options.enableFork && options.mode !== 'smoke') {
      const handoff = state.handoffs.find((h) => h.used_in_check)
      if (handoff) {
        const receiver = seats.find((s) => s.id === handoff.to)
        if (receiver) {
          // The counterfactual allocates the same branch budget to A/B/C. The
          // freeze records that branch budget explicitly instead of pretending
          // it is the receiver's unused research turns.
          const remaining = Object.fromEntries(chosen.map((s) => [s.id, Math.max(0, s.turns - (state.ledger.get(s.id)?.turns ?? 0))]))
          remaining[receiver.id] = cfg.fork.receiverTurns
          const frozen = freeze({
            at: now(),
            handoff: {from: handoff.from, to: handoff.to, claim: handoff.claim, artifact_sha: handoff.artifact_sha, used_in_check: true},
            pool_manifest: sha256(JSON.stringify(state.index.artifacts)),
            workspaces: Object.fromEntries(chosen.map((s) => [s.id, state.manifests[s.id]?.sha256 ?? sha256('missing:' + s.id)])),
            remaining,
            model: cfg.model, build: cfg.build, lean: cfg.lean, prompt_sha: sha256(JSON.stringify({case: options.caseId, target: prepared.target})), seed: null,
          })
          state.fork = createFork(frozen)
          const artifact = state.index.artifacts.find((a) => 'claim-' + a.id === handoff.claim)
          const results = await Promise.all((['A', 'B', 'C'] as const).map(async (branch) => {
            const branchState = {checks: 0, turns: 0, drafts: [] as Array<{path: string, sha256: string}>, hFormed: false, local: [] as string[]}
            const budget = cfg.fork.receiverTurns
            const branchDir = path.join(out, '02-run', 'forks', branch)
            const root = path.join(branchDir, 'seat')
            fs.rmSync(root, {recursive: true, force: true})
            mkdir(root)
            fs.cpSync(prepared.dir, path.join(root, 'case'), {recursive: true})
            mkdir(path.join(root, 'materials'))
            const own = path.join(out, '02-run', 'work', receiver.id)
            if (fs.existsSync(own)) fs.cpSync(own, path.join(root, 'own', receiver.id), {recursive: true})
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
              const mats = state.index.artifacts.filter((a) => visible(a, receiver))
              const includeHandoff = branch === 'A' || (branch === 'B' && t > 2)
              for (const a of mats) {
                if (artifact && a.id === artifact.id && !includeHandoff) continue
                const from = path.join(out, '02-run', 'pool', a.path)
                if (!fs.existsSync(from)) continue
                const to = path.join(root, a.path)
                mkdir(path.dirname(to))
                fs.copyFileSync(from, to)
              }
              const promptState: State = {...state, index: {...state.index, artifacts: mats.filter((a) => !artifact || a.id !== artifact.id || includeHandoff)}}
              const prompt = promptFor(receiver, prepared, promptState, t, budget, {branch, materials: branch === 'A' ? 'immediate' : branch === 'B' ? 'delayed' : 'never', handoff: artifact ? artifact.id : handoff.claim})
              const nd = path.join(branchDir, 'native', String(t).padStart(6, '0'))
              const started = now()
              try {
                const result = options.responses?.[branchSeat.id]?.[t - 1] !== undefined ? {text: options.responses[branchSeat.id][t - 1]} : await runWithTrace(nd, () => turnFn(nd, String(t).padStart(6, '0'), cfg.model, prompt, {filesUrl: branchMcp?.url, deadlineMs: Math.min(turnTimeout, Math.max(1000, deadline - Date.now()))}))
                if (result.session) state.sessions.add(result.session)
                const decision = parse(result.text)
                branchState.turns++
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
                  branchState.drafts.push({path: path.relative(out, rel), sha256: sha256((decision.submit as {solution: string}).solution)})
                }
                state.timeline.push({case: options.caseId, phase: 'fork', branch, seat: branchSeat.id, group: 'FORK', turn: t, start: started, end: now(), duration_ms: Date.now() - Date.parse(started), status: 'completed', model: cfg.model, session: result.session ?? null, gateway_turn: result.turn ?? null, checks: checks.length})
              } catch (error) {
                state.timeline.push({case: options.caseId, phase: 'fork', branch, seat: branchSeat.id, group: 'FORK', turn: t, start: started, end: now(), duration_ms: Date.now() - Date.parse(started), status: 'failed', model: cfg.model, session: null, gateway_turn: null, checks: 0})
                state.errors.push({at: now(), seat: branchSeat.id, turn: t, error: error instanceof Error ? error.message : String(error)})
                break
              }
            }
            let solved = false
            if (branchState.drafts.length) {
              const last = branchState.drafts.at(-1)!
              const g = gate(prepared, path.join(out, last.path), path.join(branchDir, 'gate'))
              solved = g.pass
            }
            return {branch, solved, localClaims: branchState.local, hFormed: branchState.hFormed, turns: branchState.turns, checks: branchState.checks, tokens: {in: 0, out: 0, total: 0, source: 'unknown' as const}}
          }))
          state.forkResults = results as BranchResult[]
          state.forkComparison = state.forkResults.length === 3 ? compareBranches(state.fork, state.forkResults) : null
          writeJson(path.join(out, '02-run', 'forks', 'fork.json'), state.fork)
          writeJson(path.join(out, '02-run', 'forks', 'results.json'), state.forkResults)
          writeJson(path.join(out, '02-run', 'forks', 'comparison.json'), state.forkComparison)
        }
      } else {
        writeJson(path.join(out, '02-run', 'forks', 'fork.json'), {triggered: false, reason: 'no handoff used in a passing check', at: now()})
      }
    }
  } finally {
    for (const server of mcp) await stopSeatMcp(server)
  }

  // Positive gate / process-only compile of the last selected draft.
  let negative: NegativeGate
  if (!state.selected && state.drafts.length) {
    const draft = state.drafts.at(-1)!
    const gateResult = gate(prepared, path.join(out, draft.path), path.join(out, '03-review', 'gate'))
    state.selected = {path: draft.path, sha256: draft.sha256, gate: gateResult, target: {path: draft.path, sha256: draft.sha256, kind: gateResult.kind === 'kernel' ? 'kernel' : 'local', pass: gateResult.pass, target: prepared.target ?? 'none', root: 'solution', axioms: gateResult.axioms, reviews: [], replay: false}}
  }
  negative = options.mode === 'dry-run' ? {applicable: Boolean(prepared.target), pass: true, badAxiomRejected: false, localLemmaRejected: false, detail: 'dry-run: negative gate skipped', lean: {}} : negativeGateV4(prepared, path.join(out, '03-review', 'negative'))
  writeJson(path.join(out, '03-review', 'negative.json'), negative)
  for (const s of seats.filter((x) => x.role === 'verify' || x.role === 'review')) {
    if (!state.ledger.has(s.id)) state.ledger.set(s.id, costRow({seat: s.id, group: s.group, turns: 1}))
  }
  for (const [i, r] of state.forkResults.entries()) {
    state.ledger.set('fork' + r.branch, costRow({seat: 'fork' + r.branch, group: 'FORK', turns: r.turns, checks: r.checks}))
  }
  if (state.forkResults.length) state.peak = Math.max(state.peak, Math.min(3, state.forkResults.length))
  const target: TargetEvidence | null = state.selected?.target ?? null
  const auditInput: AuditInput = {
    seats: allSeats, config: cfg, manifests: state.manifests, initialPlans: state.plans, index: state.index,
    demand: state.demand, claims: state.claims, hs: state.hs, fork: state.fork, forkResults: state.forkResults,
    ledger: [...state.ledger.values()], readLogs: state.readLogs, prompts: state.prompts, target,
    delta: deltaCase(false, Boolean(target?.pass)), scope: cfg.scope,
  }
  const audit = auditV4(auditInput)
  const settlement = settleRun({
    capability: audit.rows, selected: state.selected?.path ?? null,
    targetKernelPass: Boolean(target?.pass && target.kind === 'kernel'),
    reviewed: target?.reviews.length ?? 0, replayed: target?.replay ?? false,
    solvedS: false, solvedH: Boolean(target?.pass), costs: [...state.ledger.values()],
  })
  const endedAt = now()
  const result = prepared.kind === 'process-only' ? 'process-only'
    : target?.pass && target.reviews.length >= 2 && target.replay ? 'proof'
      : state.drafts.length ? 'incomplete' : 'incomplete'
  const forkTurns = state.forkResults.reduce((n, r) => n + r.turns, 0)
  const forkChecks = state.forkResults.reduce((n, r) => n + r.checks, 0)
  const counts = {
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
    turn_failures: state.errors.filter((e) => e.error !== 'parse_error').length,
    parse_errors: state.errors.filter((e) => e.error === 'parse_error').length,
    time_cap: state.timeCap,
  }
  writeJson(path.join(out, '04-output', 'data', 'ledger.json'), [...state.ledger.values()])
  writeJson(path.join(out, '04-output', 'data', 'timeline.json'), state.timeline)
  writeJson(path.join(out, '04-output', 'data', 'capability.json'), audit)
  writeJson(path.join(out, '04-output', 'data', 'settlement.json'), settlement)
  writeJson(path.join(out, '04-output', 'data', 'checks.json'), state.checks)
  writeJson(path.join(out, '04-output', 'data', 'evidence.json'), {
    plans: state.plans, demand: state.demand, claims: state.claims, hs: state.hs,
    handoffs: state.handoffs, fork: state.fork, fork_results: state.forkResults, fork_comparison: state.forkComparison,
    negative, target, errors: state.errors,
  })
  const modelActual = actualModel(out, chosen)
  const caseDoc = {
    case: options.caseId, archived: true, not_a_new_sample: true,
    source: `.archive/${options.caseId}/public`, scope: 'V4.2+V4.3 technical sweep; not V4.4',
    title: options.caseTitle ?? firstLine(path.join(publicCase, 'TASK.md')),
    target: {declared: prepared.target, source: prepared.info.targetSource, process_only: prepared.kind === 'process-only', reason: prepared.reason, claim: prepared.info.claim, counterexample: prepared.info.counterexample, archive_target: 'sealed/unknown', prior_counterexample: priorCounterexample},
    seats: {research: chosen.map((s) => s.id), verifier: seats.filter((s) => s.role === 'verify').map((s) => s.id), reviewers: seats.filter((s) => s.role === 'review').map((s) => s.id), fork: forkSeats.map((s) => s.id)},
    budgets: researchBudget(cfg), model: cfg.model, model_actual: modelActual.model, model_source: modelActual.source,
    started_at: startedAt, ended_at: endedAt, result, counts, incomplete: settlement.incomplete,
    gate: state.selected?.gate ?? null, target_evidence: state.selected?.target ?? null, negative,
  }
  writeJson(path.join(out, 'case.json'), caseDoc)
  writeJson(path.join(out, 'run.json'), {
    case: options.caseId, mode: options.mode, out, started_at: startedAt, ended_at: endedAt,
    seats: chosen.map((s) => s.id), budgets: researchBudget(cfg), model: cfg.model, model_actual: modelActual.model, model_source: modelActual.source,
    target: prepared.target, process_only: prepared.kind === 'process-only',
    mechanism: audit.pass, mathematics: settlement.mathematics.pass, incomplete: settlement.incomplete,
    delta: settlement.delta, counts, result,
  })
  fs.writeFileSync(path.join(out, '01-intake', 'registration.md'), registrationMarkdown(prepared, publicCase, cfg, priorCounterexample), {mode: 0o600})
  fs.writeFileSync(path.join(out, 'REPORT.md'), reportMarkdown(caseDoc, state, audit, settlement, prepared, negative), {mode: 0o600})
  fs.copyFileSync(path.join(out, 'REPORT.md'), path.join(out, '04-output', 'REPORT.md'))
  writeJson(path.join(out, 'deployment.json'), {
    case: options.caseId, mode: options.mode, build: cfg.build, model_requested: cfg.model, model_actual: modelActual.model,
    lean: cfg.lean, target: prepared.target, target_receipt: prepared.receipt, archive_target: 'sealed/unknown',
    public_problem_sha256: prepared.publicProblem, frozen_problem_sha256: prepared.frozenProblem,
    scope: 'V4.2+V4.3 technical sweep; not V4.1/V4.4', image: process.env.MATH_EXP_IMAGE ?? 'unknown',
  })
  return {out, state, audit, settlement, prepared, negative}
}

function actualModel(out: string, seats: Seat[]): {model: string, source: string} {
  for (const seat of seats) {
    const created = path.join(out, '02-run', 'native', seat.id, '000001', 'created.json')
    if (!fs.existsSync(created)) continue
    try {
      const v = JSON.parse(fs.readFileSync(created, 'utf8'))
      const model = v?.value?.agent?.model
      if (typeof model === 'string' && model.trim()) return {model, source: 'gateway_projection'}
    } catch {}
  }
  return {model: process.env.MINI_MODEL_ACTUAL?.trim() || 'unknown', source: 'unknown'}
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
    prepared.target
      ? `- 公开 \`Problem.lean\` 声明 \`${prepared.target}\`（${prepared.info.targetSource}）；正向 gate 检查该声明。`
      : `- 公开 \`Problem.lean\` 没有 \`Target\` 声明；本 case 为 process-only。${prepared.info.claim ? `公开决策命题：\`${prepared.info.claim}\`${prepared.info.counterexample ? ` / \`${prepared.info.counterexample}\`` : ''}。` : ''}`,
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
    '| 明确证明 | 本次运行记录；只有完整 public Target kernel check + 双审 + 干净重放才算 |',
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
  const c = caseDoc as {case: number, title: string, target: {declared: string | null, process_only: boolean, reason: string}, counts: Record<string, number>, result: string}
  lines.push(`# Case ${c.case} · V4.2+V4.3 技术 sweep`)
  lines.push('')
  lines.push(`- 题面（public TASK 首行）：${c.title || 'unknown'}`)
  lines.push(`- 目标：${c.target.declared ? '`' + c.target.declared + '`' : 'process-only'}；${c.target.reason}`)
  lines.push(`- 模型：${String(caseDoc.model)}（实际 ${String(caseDoc.model_actual)}）`)
  lines.push(`- 结果：${c.result}；机制矩阵 ${audit.pass ? 'pass' : 'not all rows'}；数学 ${settlement.mathematics.pass ? 'closed' : 'incomplete'}`)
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
  lines.push('- public Target 由原文件提供；Case 28/37 无 Target，process-only。')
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
  const config = {...SWEEP_CONFIG, caseId, model: process.env.MINI_MODEL?.trim() || SWEEP_CONFIG.model, build: process.env.MINI_BUILD?.trim() || SWEEP_CONFIG.build}
  return runV4Case({
    caseId, caseDir: value('case') ?? '/workspace/case', out, mode, config,
    seat: value('seat'), maxTurns: value('turns') ? Number(value('turns')) : undefined,
    confirmFull: argv.includes('--confirm-full'), enableFork: argv.includes('--fork'),
    concurrency: value('concurrency') ? Number(value('concurrency')) : undefined,
    turnTimeoutMs: value('turn-timeout-ms') ? Number(value('turn-timeout-ms')) : undefined,
    caseTimeoutMs: value('case-timeout-ms') ? Number(value('case-timeout-ms')) : undefined,
    startMcp: !argv.includes('--no-mcp'),
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli(process.argv.slice(2)).then((r) => {
    console.log(JSON.stringify({out: r.out, case: r.prepared.info.caseId, target: r.prepared.target, process_only: r.prepared.kind === 'process-only', mechanism: r.audit.pass, mathematics: r.settlement.mathematics.pass, incomplete: r.settlement.incomplete}))
  }).catch((error) => {
    console.error(String(error instanceof Error ? error.message : error))
    process.exitCode = 2
  })
}

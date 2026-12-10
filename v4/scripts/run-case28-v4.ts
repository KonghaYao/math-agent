// Case 28 V4.2/V4.3 technical-rerun controller. Configuration-driven: the
// roster comes from SeatConfig, there is no fixed 33-role matrix, no A/B/C
// SUBMIT protocol and no private/archive read. Modes:
//   dry-run : build roots/manifests and execute supplied/scripted turns offline
//   smoke   : one real turn for one seat with its own MCP root
//   full    : explicit only; refuses without --confirm-full
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {turn as realTurn} from '../src/mini/src/transport.ts'
import {auditWork} from './lean-audit.ts'
import {startSeatMcp, stopSeatMcp, readSeatLog, type SeatMcp, type ReadLogRow} from './seat-mcp.ts'
import {gate as realGate, prepare as prepareCase, type GateResult} from './gate28.ts'
import {DEFAULT_CONFIG, buildSeats, loadConfig, researchBudget, type Seat, type SeatConfig} from '../src/lab/coop/seats.ts'
import {emptyIndex, publish, visible, sha256, type Artifact, type MaterialIndex, type Manifest, type ManifestEntry} from '../src/lab/coop/materials.ts'
import {emptyDemand, addDemand, offer, respond, suggest, type DemandIndex} from '../src/lab/coop/demand.ts'
import {addClaim, emptyClaims, evaluateClaims, retract as retractClaim, type Claim, type ClaimState} from '../src/lab/coop/claims.ts'
import {accept, amend, hGate, needsRevision, statementSha, type HRecord, type InitialPlan} from '../src/lab/coop/cocreate.ts'
import {createFork, freeze, type Fork} from '../src/lab/coop/fork.ts'
import {costRow, deltaCase, selectDraft, settleRun, type CostRow, type DraftRecord, type RunSettlement} from '../src/lab/coop/settle.ts'
import {auditV4, promptLeak, type AuditInput, type AuditReport, type TargetEvidence} from '../src/lab/coop/audit.ts'

export type Mode = 'dry-run' | 'smoke' | 'full'
// `plan` is the Stage 1.5 h1 probe profile: read the two public files and
// return a PLAN object only. The full profile keeps the V4 action schema.
export type Profile = 'full' | 'plan'

export interface TurnLike {
  text: string
  session?: string
  turn?: string
}

export type TurnFn = (dir: string, key: string, model: string, input: string, opts: {filesUrl?: string}) => Promise<TurnLike>
export type AuditFn = (role: string, work: string, caseDir: string, opts: {target: string, strict: boolean, kernel: boolean, tmpRoot?: string}) => {pass: boolean, compiled: boolean, hasSolution: boolean, solutionTypeOk: boolean, axioms: string[], axiomsOk: boolean, timeout: boolean, diagnostics: string, root: string, type: string, kernel: boolean}
export type GateFn = (caseDir: string, work: string, out: string, final: boolean) => GateResult

export interface RunOptions {
  caseDir: string
  out: string
  mode: Mode
  config?: SeatConfig
  seat?: string
  maxTurns?: number
  confirmFull?: boolean
  enableFork?: boolean
  profile?: Profile
  turnImpl?: TurnFn
  auditImpl?: AuditFn
  gateImpl?: GateFn
  responses?: Record<string, string[]>
  startMcp?: boolean
}

export interface TurnRecord {
  seat: string
  group: string
  turn: number
  action: string
  at: string
  session: string | null
  gatewayTurn: string | null
  key: string
  response: string
  prompt_sha: string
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
  fork: Fork | null
  selected: {path: string, sha256: string, target: TargetEvidence} | null
}

const now = () => new Date().toISOString()
const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
const mkdir = (p: string) => fs.mkdirSync(p, {recursive: true, mode: 0o700})

function listFiles(root: string, rel = ''): string[] {
  if (!fs.existsSync(root)) return []
  return fs.readdirSync(path.join(root, rel), {withFileTypes: true}).sort((a, b) => a.name.localeCompare(b.name)).flatMap((e) => {
    const r = rel ? rel + '/' + e.name : e.name
    return e.isDirectory() ? listFiles(root, r) : [r]
  })
}

export const TARGET_STATEMENT = 'Case28.Target: ∀ (m : Int) (x : Case28.Point), Case28.Domain m x → (Case28.A m x ↔ Case28.B m x)'

export function promptFor(seat: Seat, options: {turns: number, target: string, profile?: Profile}): string {
  const boundary: Record<string, string> = {
    S: 'Only /workspace/case (public) and /workspace/own/' + seat.id + '. No pool, demand or other seats.',
    I: 'Only /workspace/case (public) and /workspace/own/' + seat.id + '. No pool, demand or other seats.',
    F: 'Public /workspace/case, your /workspace/own/' + seat.id + ', and the shared /workspace/materials pool. No demand or H workspace.',
    H: 'Public /workspace/case, your /workspace/own/' + seat.id + ', the /workspace/materials pool, /workspace/demand and /workspace/h. Do not read another seat\'s own workspace.',
    V: 'Public /workspace/case, H statements/proofs under /workspace/materials and /workspace/h. You do not solve.',
    R: 'Public /workspace/case and only this arm\'s selected material. Do not read other arms.',
  }
  // Stage 1.5 probe: one small PLAN reply. No long action enum and no
  // multi-field optional schema; the point is to verify the real turn after a
  // per-seat MCP read, not to constrain the mathematical route.
  if (options.profile === 'plan' && seat.role === 'research') {
    return JSON.stringify({
      role: seat.role,
      seat: seat.id,
      group: seat.group,
      target: options.target,
      budget_turns: options.turns,
      input_boundary: boundary[seat.group] ?? boundary.H,
      instruction: 'Use at most one case_files tool call per assistant message. Read /workspace/case/TASK.md first; after its result, read /workspace/case/Problem.lean; then reply with one JSON object and no other text.',
      reply: '{"action":"PLAN","notes":"<what you read and your first observations>","plan":{"statement":"<one-line mathematical statement you will pursue>","representation":{"name":"<short representation name>","definitions":["<definition or reduction>"]}}}',
    })
  }
  return JSON.stringify({
    role: seat.role,
    seat: seat.id,
    group: seat.group,
    target: options.target,
    budget_turns: options.turns,
    input_boundary: boundary[seat.group] ?? boundary.H,
    instruction: 'Read /workspace/case/TASK.md and /workspace/case/Problem.lean. Work on the stated target. There is no prescribed mathematical route. The controller writes files from your reply and runs Lean; you cannot run Lean yourself. Use at most one case_files tool call per assistant message.',
    reply: 'Reply with one JSON object and no surrounding prose. Fields: action (PLAN|MORE|PUBLISH|DEMAND|OFFER|RESPOND|PROPOSE_H|AMEND_H|ACCEPT_H|RETRACT|SUBMIT|STOP|WITHDRAW|CONTINUE_SOLO), notes, lean (optional Lean fragment beginning with import Problem), plan (optional {statement, representation:{name,definitions}}), demand (optional {statement,purpose,acceptable_weakening}), offer (optional {demand,note}), response (optional {supply,decision,reason}), publish (optional {kind,summary,visibility,failed}), h (optional H record fields), amend (optional {h,diff,reason}), retract (optional {claim,reason}), submit (optional {solution,notes}).',
    rules: 'Do not invent sealed or historical material. Do not use sorry, extra axioms, unsafe, partial, meta or added imports. Report any recognition or prior familiarity in notes.',
  })
}

function parse(text: string): Record<string, unknown> {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  const raw = fenced?.[1] ?? text
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown> } catch {}
  }
  return {action: 'MORE', notes: text, parse_error: true}
}

function caseFiles(caseDir: string) {
  return listFiles(caseDir).map((rel) => ({path: 'case/' + rel, sha256: sha256(fs.readFileSync(path.join(caseDir, rel))), visibility: 'public' as const, arm: 'public'}))
}

function writeJson(file: string, value: unknown) {
  mkdir(path.dirname(file))
  fs.writeFileSync(file, json(value), {mode: 0o600})
}

function appendTurnLedger(state: State, seat: Seat, turn: number, response: string, at: string, events: CostRow['events']) {
  const row = state.ledger.get(seat.id) ?? costRow({seat: seat.id, group: seat.group})
  row.turns = Math.max(row.turns, turn)
  row.events = [...new Set([...row.events, ...events])]
  state.ledger.set(seat.id, row)
  state.turns.push({seat: seat.id, group: seat.group, turn, action: String(parse(response).action), at, session: null, gatewayTurn: null, key: `${seat.id}:${turn}`, response, prompt_sha: sha256(state.prompts[seat.id] ?? '')})
}

function selectedVisibility(group: string): Artifact['visibility'] {
  if (group === 'H') return 'H'
  if (group === 'R') return 'review'
  if (group === 'V') return 'verifier'
  return 'public'
}

// Build the seat's read-only root from the public case, its own workspace and
// the artifacts visible to that seat. Never copies private or another arm.
function buildSeatRoot(out: string, seat: Seat, caseDir: string, state: State): Manifest {
  const root = path.join(out, 'seats', seat.id)
  fs.rmSync(root, {recursive: true, force: true})
  mkdir(root)
  fs.cpSync(caseDir, path.join(root, 'case'), {recursive: true})
  mkdir(path.join(root, 'materials'))
  if (seat.group === 'H') {
    mkdir(path.join(root, 'demand'))
    mkdir(path.join(root, 'h'))
  }
  const own = path.join(out, 'work', seat.id)
  if (fs.existsSync(own)) fs.cpSync(own, path.join(root, 'own', seat.id), {recursive: true})
  const entries: ManifestEntry[] = caseFiles(caseDir)
  for (const rel of listFiles(path.join(root, 'own', seat.id))) {
    entries.push({path: 'own/' + seat.id + '/' + rel, sha256: sha256(fs.readFileSync(path.join(root, 'own', seat.id, rel))), visibility: 'public', arm: 'public'})
  }
  if (seat.group === 'H' || seat.group === 'F' || seat.group === 'V') {
    for (const a of state.index.artifacts.filter((x) => visible(x, seat))) {
      const from = path.join(out, 'pool', a.path)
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
    // The verifier sees H statements, H proofs and the pool index, but never
    // the demand channel or another arm's own workspace.
    mkdir(path.join(root, 'h'))
    writeJson(path.join(root, 'h', 'h.json'), state.hs)
    for (const rel of listFiles(path.join(root, 'h'))) entries.push({path: 'h/' + rel, sha256: sha256(fs.readFileSync(path.join(root, 'h', rel))), visibility: 'H', arm: 'H'})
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
  writeJson(path.join(out, 'work', seat.id, 'plan.json'), p)
}

function apply(state: State, seat: Seat, decision: Record<string, unknown>, at: string, out: string, turn: number, caseDir: string, auditFn: AuditFn) {
  const events: CostRow['events'] = []
  let checked = false
  let leanPass = false
  if (typeof decision.plan === 'object' && decision.plan) recordPlan(state, seat, decision.plan as {statement: string, representation: {name: string, definitions: string[]}}, at, out)
  if (typeof decision.lean === 'string' && decision.lean.trim()) {
    const dir = path.join(out, 'work', seat.id, 'turns', String(turn))
    mkdir(dir)
    const work = path.join(dir, 'Work.lean')
    fs.writeFileSync(work, decision.lean, {mode: 0o600})
    const audit = auditFn(seat.id, work, caseDir, {target: 'Case28.Target', strict: false, kernel: false, tmpRoot: path.join(out, 'tmp')})
    leanPass = audit.pass
    checked = true
    writeJson(path.join(dir, 'check.json'), audit)
  }
  if (typeof decision.publish === 'object' && decision.publish) {
    const p = decision.publish as {kind?: string, summary?: string, visibility?: string, failed?: boolean}
    const id = `artifact-${seat.id}-${state.index.artifacts.length + 1}`
    const rel = `materials/${id}.lean`
    const file = path.join(out, 'work', seat.id, 'publish', id + '.lean')
    mkdir(path.dirname(file))
    const body = typeof decision.lean === 'string' && decision.lean.trim() ? decision.lean : 'import Problem\n'
    fs.writeFileSync(file, body, {mode: 0o600})
    const dest = path.join(out, 'pool', rel)
    mkdir(path.dirname(dest))
    fs.copyFileSync(file, dest)
    const artifact: Artifact = {
      id, author: seat.id, arm: seat.group, kind: (p.kind as Artifact['kind']) ?? 'lemma', path: rel,
      sha256: sha256(fs.readFileSync(dest)), visibility: (p.visibility as Artifact['visibility']) ?? selectedVisibility(seat.group),
      status: p.failed ? 'abandoned' : 'published', created_at: at, summary: p.summary ?? 'published artifact', tags: [],
    }
    publish(state.index, artifact, {baseDir: path.join(out, 'pool')})
    const pass = leanPass && !p.failed
    const claim: Claim = {
      id: 'claim-' + id, author: seat.id, arm: seat.group, kind: artifact.kind === 'bridge' ? 'bridge' : 'lemma',
      statement: p.summary ?? artifact.id, lean_name: artifact.id, artifact_sha: artifact.sha256,
      checker: {kind: 'local', pass, at}, checked: pass ? 'local' : 'draft',
      status: pass ? 'local' : 'draft', deps: [], visibility: artifact.visibility === 'public' ? 'public' : seat.group === 'H' ? 'H' : 'verifier',
      supersedes: null, retracted_by: null,
    }
    addClaim(state.claims, claim)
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
    const record: HRecord = {
      id: h.id ?? 'h-' + String(state.hs.length + 1).padStart(4, '0'),
      arm: 'H', authors: h.authors ?? [seat.id], proposer: seat.id, created_at: at, status: 'proposed',
      source_goals: h.source_goals ?? [], incompatibility: h.incompatibility ?? {kind: 'cannot_compose', evidence: []},
      statement_lean: h.statement_lean ?? '', representation: h.representation ?? {name: '', definitions: []},
      hypotheses: h.hypotheses ?? [], obligations: h.obligations ?? [], amendments: [],
      dependencies: h.dependencies ?? [], bridge_claim: h.bridge_claim ?? null,
      verification: {local: null, kernel: null, verifier: null, at: null},
      novelty: h.novelty ?? {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'},
      controller_written: false,
    }
    state.hs.push(record)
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
  if (action === 'STOP' || action === 'WITHDRAW' || action === 'CONTINUE_SOLO') events.push(action)
  if (action === 'SUBMIT' && typeof decision.submit === 'object' && decision.submit) {
    const s = decision.submit as {solution: string, notes?: string}
    const rel = `selected/${seat.id}-${String(turn).padStart(6, '0')}.lean`
    const file = path.join(out, rel)
    mkdir(path.dirname(file))
    fs.writeFileSync(file, s.solution, {mode: 0o600})
    state.drafts = selectDraft(state.drafts, {seat: seat.id, at, path: rel, sha256: sha256(s.solution)})
  }
  return {action, events, checked}
}

export async function runCase28(options: RunOptions): Promise<{out: string, state: State, audit: AuditReport, settlement: RunSettlement}> {
  const cfg = loadConfig(options.config ?? DEFAULT_CONFIG)
  const seats = buildSeats(cfg)
  const mode = options.mode
  if (mode === 'full' && !options.confirmFull) throw new Error('full mode requires --confirm-full (Stage 1 runs dry-run/smoke only)')
  const out = path.resolve(options.out)
  if (fs.existsSync(path.join(out, 'run.json'))) throw new Error('output already contains a run: ' + out)
  mkdir(out)
  const publicCase = path.resolve(options.caseDir)
  const prepared = prepareCase(publicCase, path.join(out, 'case'))
  const chosen = options.seat ? seats.filter((s) => s.id === options.seat) : seats.filter((s) => s.role === 'research')
  if (options.seat && !chosen.length) throw new Error('unknown seat ' + options.seat)
  if (mode === 'smoke' && chosen.length !== 1) throw new Error('smoke mode runs exactly one seat')
  const turnFn: TurnFn = options.turnImpl ?? realTurn
  const auditFn: AuditFn = options.auditImpl ?? ((role, work, caseDir, opts) => auditWork(role, work, caseDir, opts))
  const gateFn: GateFn = options.gateImpl ?? realGate

  const state: State = {
    index: emptyIndex(), demand: emptyDemand(), claims: emptyClaims(), plans: {}, hs: [], turns: [],
    ledger: new Map(), prompts: {}, readLogs: {}, manifests: {}, drafts: [], fork: null, selected: null,
  }

  const mcp: SeatMcp[] = []
  const offline = mode === 'dry-run' && !options.turnImpl && !options.responses
  try {
    for (const seat of chosen) {
      buildSeatRoot(out, seat, prepared.dir, state)
      if (!(options.startMcp ?? (mode !== 'dry-run'))) continue
      mcp.push(await startSeatMcp({slot: seat.slot, root: path.join(out, 'seats', seat.id), session: `case28-${seat.id}`}))
    }
    for (const seat of offline ? [] : chosen) {
      const server = mcp.find((m) => m.slot === seat.slot)
      const total = Math.max(1, Math.min(seat.turns, options.maxTurns ?? seat.turns))
      for (let n = 1; n <= total; n++) {
        const prompt = promptFor(seat, {turns: total, target: TARGET_STATEMENT, profile: options.profile})
        state.prompts[seat.id] = prompt
        if (promptLeak(prompt)) throw new Error('prompt leak rejected: ' + promptLeak(prompt))
        const promptDir = path.join(out, 'prompts', seat.id)
        mkdir(promptDir)
        fs.writeFileSync(path.join(promptDir, String(n).padStart(6, '0') + '.txt'), prompt + '\n', {mode: 0o600, flag: 'wx'})
        const scripted = options.responses?.[seat.id]?.[n - 1]
        const nativeDir = path.join(out, 'native', seat.id, String(n).padStart(6, '0'))
        let text = ''
        try {
          text = scripted ?? (mode === 'dry-run'
            ? (await turnFn(nativeDir, String(n).padStart(6, '0'), cfg.model, prompt, {filesUrl: server?.url})).text
            : (await runWithTrace(nativeDir, () => turnFn(nativeDir, String(n).padStart(6, '0'), cfg.model, prompt, {filesUrl: server?.url}))).text)
        } finally {
          // Read evidence survives a stalled turn; it is the seat's own log,
          // never another seat's material.
          if (server) state.readLogs[seat.id] = readSeatLog(server.readLog)
        }
        const at = now()
        writeJson(path.join(out, 'responses', seat.id, String(n).padStart(6, '0') + '.json'), {seat: seat.id, turn: n, at, text})
        const decision = parse(text)
        writeJson(path.join(out, 'work', seat.id, 'turns', String(n), 'reply.json'), decision)
        const applied = apply(state, seat, decision, at, out, n, prepared.dir, auditFn)
        appendTurnLedger(state, seat, n, text, at, applied.events)
        const cost = state.ledger.get(seat.id)
        if (cost && applied.checked) cost.checks += 1
        buildSeatRoot(out, seat, prepared.dir, state)
        if (applied.action === 'STOP' || applied.action === 'WITHDRAW') break
      }
    }
  } finally {
    for (const server of mcp) await stopSeatMcp(server)
  }

  // First real handoff triggers a freeze skeleton. Branch turns are NOT
  // fabricated; Stage 1 records the frozen state and leaves results empty.
  if (options.enableFork) {
    const used = state.index.artifacts.find((a) => a.status === 'published')
    if (used) {
      const receiver = chosen.find((s) => s.group === 'H' && s.id !== used.author)
      if (receiver) {
        const frozen = freeze({
          at: now(),
          handoff: {from: used.author, to: receiver.id, claim: used.id, artifact_sha: used.sha256, used_in_check: true},
          pool_manifest: sha256(JSON.stringify(state.index.artifacts)),
          workspaces: Object.fromEntries(chosen.map((s) => [s.id, manifestHashOf(state, s.id)])),
          remaining: Object.fromEntries(chosen.map((s) => [s.id, Math.max(0, s.turns - (state.ledger.get(s.id)?.turns ?? 0))])),
          model: cfg.model, build: cfg.build, lean: cfg.lean, prompt_sha: sha256(TARGET_STATEMENT), seed: null,
        })
        state.fork = createFork(frozen)
      }
    }
  }

  // A selected draft is gated by the frozen target. Reviews and clean replay
  // are separate stages; Stage 1 leaves them absent rather than inventing them.
  if (state.drafts.length) {
    const draft = state.drafts.at(-1)!
    const file = path.join(out, draft.path)
    const gateOut = path.join(out, 'gate')
    const g = gateFn(prepared.dir, file, gateOut, true)
    const grade = g.grade as {axioms?: string[]} | undefined
    state.selected = {
      path: draft.path,
      sha256: draft.sha256,
      target: {
        path: draft.path, sha256: draft.sha256, kind: g.kind === 'full' ? 'kernel' : 'local',
        pass: g.pass, target: 'Case28.Target', root: 'Submission/solution',
        axioms: grade?.axioms ?? [], reviews: [], replay: false,
      },
    }
  }

  const target: TargetEvidence | null = state.selected?.target ?? null
  const auditInput: AuditInput = {
    seats, config: cfg, manifests: state.manifests, initialPlans: state.plans, index: state.index,
    demand: state.demand, claims: state.claims, hs: state.hs, fork: state.fork, forkResults: [],
    ledger: [...state.ledger.values()], readLogs: state.readLogs, prompts: state.prompts, target,
    delta: deltaCase(false, Boolean(target?.pass)),
  }
  const audit = auditV4(auditInput)
  const capability = audit.rows
  const settlement = settleRun({
    capability, selected: state.selected?.path ?? null, targetKernelPass: Boolean(target?.pass && target?.kind === 'kernel'),
    reviewed: target?.reviews.length ?? 0, replayed: target?.replay ?? false,
    solvedS: false, solvedH: Boolean(target?.pass), costs: [...state.ledger.values()],
  })

  writeJson(path.join(out, 'state', 'materials.json'), state.index)
  writeJson(path.join(out, 'state', 'demand.json'), state.demand)
  writeJson(path.join(out, 'state', 'claims.json'), state.claims)
  writeJson(path.join(out, 'state', 'h.json'), state.hs)
  writeJson(path.join(out, 'state', 'plans.json'), state.plans)
  writeJson(path.join(out, 'state', 'manifests.json'), state.manifests)
  writeJson(path.join(out, 'state', 'fork.json'), state.fork)
  writeJson(path.join(out, 'turns.json'), state.turns)
  writeJson(path.join(out, 'ledger.json'), [...state.ledger.values()])
  writeJson(path.join(out, 'capabilities.json'), audit)
  writeJson(path.join(out, 'settlement.json'), settlement)
  const actual = actualModel(out, chosen)
  writeJson(path.join(out, 'deployment.json'), {
    case: 28, mode, profile: options.profile ?? 'full', build: cfg.build, model_requested: cfg.model, model_actual: actual.model,
    lean: cfg.lean, target: prepared.target, target_receipt: 'Problem/Case28.Target',
    public_problem_sha256: prepared.publicProblem, frozen_problem_sha256: prepared.frozenProblem,
    target_source_sha256: prepared.targetSourceSha,
    archive_target: 'sealed/unknown', scope: 'V4.2+V4.3 technical rerun; not V4.1/V4.4',
  })
  writeJson(path.join(out, 'run.json'), {case: 28, mode, out, seats: chosen.map((s) => s.id), budgets: researchBudget(cfg), model: cfg.model, model_actual: actual.model, started_target: prepared.target, mechanism: audit.pass, mathematics: settlement.mathematics.pass, incomplete: settlement.incomplete, delta: settlement.delta})
  return {out, state, audit, settlement}
}

function manifestHashOf(state: State, seat: string): string {
  return state.manifests[seat]?.sha256 ?? sha256('missing:' + seat)
}

interface TraceRow {
  at: string
  elapsed_ms: number
  session?: string
  session_status?: string
  last_item_seq?: number
  turn_status?: string
  turn_http?: number
  model_calls?: number
  output_tokens?: number
  request_ids?: number
  error?: string
}

// Poll the gateway while a turn is pending. This is evidence, not control:
// the turn's own terminal state remains owned by the Mini transport. Each
// sample distinguishes a slow model call (usage grows) from a gateway turn
// that never issues a follow-up call (model_calls stays put).
async function sampleTurn(dir: string): Promise<TraceRow> {
  const row: TraceRow = {at: now(), elapsed_ms: 0}
  const sessionFile = path.join(dir, 'session.json')
  if (!fs.existsSync(sessionFile)) return row
  const base = process.env.PERI_SWARM_BASE_URL?.replace(/\/+$/, '')
  const key = process.env.PERI_SWARM_API_KEY
  if (!base || !key) return {...row, error: 'missing gateway binding'}
  let s: {id?: string}
  try { s = JSON.parse(fs.readFileSync(sessionFile, 'utf8')) } catch { return {...row, error: 'unreadable session intent'} }
  if (!s.id) return {...row, error: 'session intent has no id'}
  row.session = s.id
  const headers = {authorization: 'Bearer ' + key, 'x-peri-swarm-expect': '1'}
  try {
    const res = await fetch(base + '/agents/sessions/' + s.id, {headers, redirect: 'error'})
    if (res.ok) {
      const v = await res.json() as {status?: string, lastItemSeq?: number}
      row.session_status = v.status
      row.last_item_seq = v.lastItemSeq
    } else row.error = 'session HTTP ' + res.status
  } catch (error) { row.error = 'session ' + (error instanceof Error ? error.message : String(error)) }
  const steps = path.join(dir, 'steps')
  const step = fs.existsSync(steps) ? fs.readdirSync(steps).sort().at(-1) : undefined
  const requestFile = step ? path.join(steps, step, 'request.json') : ''
  if (requestFile && fs.existsSync(requestFile)) {
    try {
      const r = JSON.parse(fs.readFileSync(requestFile, 'utf8')) as {inputId?: string}
      if (r.inputId) {
        const res = await fetch(base + '/agents/sessions/' + s.id + '/turns/turn_input_' + r.inputId, {headers, redirect: 'error'})
        row.turn_http = res.status
        if (res.ok) {
          const t = await res.json() as {status?: string, usage?: {model_calls?: number, output_tokens?: number, request_ids?: string[]}}
          row.turn_status = t.status
          row.model_calls = t.usage?.model_calls
          row.output_tokens = t.usage?.output_tokens
          row.request_ids = t.usage?.request_ids?.length
        } else if (res.status !== 404) row.error = 'turn HTTP ' + res.status
      }
    } catch (error) { row.error = 'turn ' + (error instanceof Error ? error.message : String(error)) }
  }
  return row
}

async function runWithTrace<T>(dir: string, run: () => Promise<T>): Promise<T> {
  mkdir(dir)
  const trace = path.join(dir, 'progress.jsonl')
  const started = Date.now()
  let stopped = false
  let last: TraceRow = {at: now(), elapsed_ms: 0}
  const loop = (async () => {
    while (!stopped) {
      await wait(2000)
      if (stopped) break
      const row = {...await sampleTurn(dir), elapsed_ms: Date.now() - started}
      last = row
      fs.appendFileSync(trace, JSON.stringify(row) + '\n', {mode: 0o600})
    }
  })()
  try {
    const result = await run()
    stopped = true
    await loop
    const final = {...await sampleTurn(dir), elapsed_ms: Date.now() - started}
    fs.appendFileSync(trace, JSON.stringify(final) + '\n', {mode: 0o600})
    writeJson(path.join(dir, 'timing.json'), {started_at: new Date(started).toISOString(), finished_at: now(), elapsed_ms: Date.now() - started, samples: fs.readFileSync(trace, 'utf8').split(/\r?\n/).filter(Boolean).length})
    return result
  } catch (error) {
    stopped = true
    await loop
    writeJson(path.join(dir, 'turn-failure.json'), {at: now(), elapsed_ms: Date.now() - started, error: error instanceof Error ? error.message : String(error), last_sample: last})
    throw error
  }
}

function actualModel(out: string, seats: Seat[]): {model: string, source: string} {  for (const seat of seats) {
    const created = path.join(out, 'native', seat.id, '000001', 'created.json')
    if (!fs.existsSync(created)) continue
    try {
      const v = JSON.parse(fs.readFileSync(created, 'utf8'))
      const model = v?.value?.agent?.model
      if (typeof model === 'string' && model.trim()) return {model, source: 'gateway_projection'}
    } catch {}
  }
  return {model: process.env.MINI_MODEL_ACTUAL?.trim() || 'unknown', source: 'unknown'}
}

export function cli(argv: string[]) {
  const value = (name: string) => {
    const i = argv.indexOf('--' + name)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const mode = (value('mode') ?? 'dry-run') as Mode
  if (!['dry-run', 'smoke', 'full'].includes(mode)) throw new Error('invalid mode ' + mode)
  const profile = (value('profile') ?? 'full') as Profile
  if (!['full', 'plan'].includes(profile)) throw new Error('invalid profile ' + profile)
  const out = value('out')
  if (!out) throw new Error('--out is required')
  const configFile = value('config')
  const config = configFile
    ? JSON.parse(fs.readFileSync(configFile, 'utf8'))
    : {...DEFAULT_CONFIG, model: process.env.MINI_MODEL?.trim() || DEFAULT_CONFIG.model, build: process.env.MINI_BUILD?.trim() || DEFAULT_CONFIG.build}
  const model = value('model')?.trim()
  if (model) config.model = model
  return runCase28({
    caseDir: value('case') ?? '/workspace/case',
    out,
    mode,
    config,
    seat: value('seat'),
    maxTurns: value('turns') ? Number(value('turns')) : undefined,
    confirmFull: argv.includes('--confirm-full'),
    enableFork: argv.includes('--fork'),
    profile,
    startMcp: !argv.includes('--no-mcp'),
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli(process.argv.slice(2)).then((r) => {
    console.log(JSON.stringify({out: r.out, mechanism: r.audit.pass, mathematics: r.settlement.mathematics.pass, incomplete: r.settlement.incomplete}))
    // Stage 1 intentionally leaves the mathematical target open; a completed
    // controller run is not a solved case unless the gate and reviews closed.
  }).catch((error) => {
    console.error(String(error instanceof Error ? error.message : error))
    process.exitCode = 2
  })
}

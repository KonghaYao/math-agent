import { createHash } from 'node:crypto'

// Actors, verified receipts and policy callbacks come from the controller only.
// Snapshots and event sinks are operator-only. Never use them as seat prompts.
export type Actor = { participant: string, context: string }
type Emit = (event: { type: string, [key: string]: unknown }) => void
type Task = { problem: string, target: string, constraints: string }
export type FailureKind = 'seat_stop' | 'source_reject' | 'compile_failure' |
  'gateway_timeout' | 'infrastructure' | 'blocked'
export type FailureReport = {
  goal: string, attempts: string, lastVerified: string, firstMissing: string,
  diagnostic: string, receipt: string, missing: string[], impact: string
}
type Failure = { actor: Actor, kind: FailureKind, report: FailureReport, remaining: number }
type Policy = {
  graph?: DependencyGraph
  checkImplication?: (from: string, to: string) => string | undefined
  researchStatus?: (p: string) => { status: 'open' | 'settled', receipt: string } | undefined
  canSuspend?: (scope: string, missing: string[]) => boolean
}
type Request = { action: 'terminate' | 'suspend', scope: string, hardness?: string }
type Plan = { feasibility: string, plan: string }
type Finding = { finding: string, alternative?: string }
type Proposal = Request & {
  failureId: string, proposer: Actor, reviewer?: Actor, sealed?: Plan, read?: boolean,
  counter?: Finding, decision?: 'approve' | 'reject', revision?: string, resumed?: boolean
}

function requireTrue(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
function required(s: string) {
  requireTrue(typeof s === 'string' && s.trim(), 'nonempty text required')
  return s.trim()
}
function hash(...values: unknown[]) {
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}
function units(n: number) {
  requireTrue(Number.isSafeInteger(n) && n >= 0, 'invalid budget')
  return n
}
function identity(a: Actor) {
  return { participant: required(a.participant), context: required(a.context) }
}
function same(a: Actor | undefined, b: Actor) {
  return a?.participant === b.participant && a.context === b.context
}

export class ReviewDesk {
  #task: Task
  #emit: Emit
  #policy: Policy
  #failures = new Map<string, Failure>()
  #proposals = new Map<string, Proposal>()
  #exposed = new Set<string>()
  #blind = new Set<string>()
  #final = new Set<string>()
  #state: 'active' | 'pending' | 'suspended' | 'terminated' = 'active'

  constructor(task: Task, emit: Emit = () => {}, policy: Policy = {}) {
    this.#task = { problem: task.problem, target: required(task.target), constraints: task.constraints }
    this.#emit = emit
    this.#policy = policy
  }

  record(actor: Actor, kind: FailureKind, input: Partial<FailureReport>, remaining: number) {
    requireTrue(['seat_stop','source_reject','compile_failure','gateway_timeout','infrastructure','blocked'].includes(kind), 'invalid failure')
    const value = (s?: string) => typeof s === 'string' && s.trim() ? s.trim() : 'unknown'
    const report = {
      goal: value(input.goal), attempts: value(input.attempts), lastVerified: value(input.lastVerified),
      firstMissing: value(input.firstMissing), diagnostic: value(input.diagnostic), receipt: value(input.receipt),
      missing: [...new Set((input.missing ?? []).map(required))].sort(), impact: value(input.impact)
    }
    const failure = { actor: identity(actor), kind, report, remaining: units(remaining) }
    const failureId = hash(this.#failures.size, failure)
    this.#failures.set(failureId, failure)
    this.expose(failure.actor)
    const infrastructure = kind === 'gateway_timeout' || kind === 'infrastructure'
    this.#emit({ type: kind, failureId, ...structuredClone(failure), infrastructure, state: this.#state })
    return failureId
  }

  // Register prior access (including external reads) before assigning blind work.
  expose(actor: Actor) {
    const a = identity(actor)
    this.#exposed.add(a.context)
  }

  propose(actor: Actor, failureId: string, request: Request) {
    const proposer = identity(actor)
    const f = this.#failures.get(failureId)
    requireTrue(f && !['gateway_timeout','infrastructure'].includes(f.kind), 'mathematical evidence required')
    requireTrue(['terminate','suspend'].includes(request.action), 'invalid action')
    const scope = required(request.scope)
    const hardness = request.hardness === undefined ? undefined : required(request.hardness)
    const revision = this.#policy.graph?.revision(scope, f.report.missing)
    const id = hash(this.#task, f.report, scope, revision)
    const prior = this.#proposals.get(id)
    if (prior) {
      requireTrue(prior.action === request.action && prior.hardness === hardness, 'conflicting proposal')
      return id
    }
    requireTrue(this.#state === 'active' || this.#state === 'pending', 'main line closed')
    this.expose(proposer)
    const p = { action: request.action, scope, hardness, failureId, proposer, revision }
    this.#proposals.set(id, p)
    this.#state = 'pending'
    this.#emit({ type: 'proposal', id, ...structuredClone(p), remaining: f.remaining })
    return id
  }

  #pending(id: string) {
    const p = this.#proposals.get(id)
    requireTrue(p && !p.decision && this.#state === 'pending', 'no pending proposal')
    return p
  }

  blind(id: string, actor: Actor) {
    const p = this.#pending(id)
    const reviewer = identity(actor)
    const who = reviewer.participant
    requireTrue(!p.reviewer && !this.#exposed.has(reviewer.context) && !this.#final.has(who) &&
      who !== p.proposer.participant && who !== this.#failures.get(p.failureId)!.actor.participant &&
      ![...this.#proposals.values()].some(x => x.reviewer?.context === reviewer.context), 'not blind')
    this.#blind.add(who)
    p.reviewer = reviewer
    this.#emit({ type: 'blind_start', id, actor: { ...reviewer } })
    return { ...this.#task }
  }

  seal(id: string, actor: Actor, plan: Plan) {
    const p = this.#pending(id)
    requireTrue(same(p.reviewer, actor) && !p.sealed && !this.#exposed.has(actor.context), 'cannot seal')
    p.sealed = { feasibility: required(plan.feasibility), plan: required(plan.plan) }
    this.#emit({ type: 'blind_seal', id, actor, at: Date.now(), digest: hash(p.sealed), plan: { ...p.sealed } })
  }

  read(id: string, actor: Actor) {
    const p = this.#pending(id)
    requireTrue(same(p.reviewer, actor) && p.sealed && !p.counter, 'sealed reviewer required')
    this.expose(actor)
    p.read = true
    this.#emit({ type: 'evidence_read', id, actor, at: Date.now(), failureId: p.failureId })
    return structuredClone(this.#failures.get(p.failureId)!.report)
  }

  counter(id: string, actor: Actor, result: Finding) {
    const p = this.#pending(id)
    requireTrue(same(p.reviewer, actor) && p.read && !p.counter, 'review out of order')
    p.counter = { finding: required(result.finding), alternative: result.alternative && required(result.alternative) }
    this.#emit({ type: 'counter', id, actor, ...p.counter })
  }

  // A conditional route is recorded separately from a verified lower bound.
  implication(p: string) {
    const t = this.#task.target
    const claim = required(p)
    const route = this.#policy.checkImplication?.(claim, t)
    const lowerBound = this.#policy.checkImplication?.(t, claim)
    const research = this.#policy.researchStatus?.(claim)
    const status = research?.receipt?.trim() ? research.status : 'unknown'
    const missing = [!lowerBound?.trim() && 'T => P', status === 'unknown' && 'research status'].filter(Boolean)
    this.#emit({ type: 'implication', t, claim, route, lowerBound, status, receipt: research?.receipt, missing })
    return { route, lowerBound, status, missing, eligible: !!lowerBound?.trim() && status === 'open' }
  }

  // Check before sending any approval material, and again at commit time.
  assertApprover(id: string, actor: Actor) {
    const p = this.#pending(id)
    const f = this.#failures.get(p.failureId)!
    const approver = identity(actor)
    requireTrue(p.counter, 'counter required')
    requireTrue([p.proposer, p.reviewer!, f.actor].every(a =>
      a.participant !== approver.participant && a.context !== approver.context), 'independent approver required')
    this.expose(approver)
    return approver
  }

  decide(id: string, actor: Actor, decision: 'approve' | 'reject', reason: string) {
    const approver = this.assertApprover(id, actor)
    const p = this.#pending(id)
    const f = this.#failures.get(p.failureId)!
    requireTrue(decision === 'approve' || decision === 'reject', 'invalid decision')
    required(reason)
    if (decision === 'approve') {
      requireTrue(!p.counter!.alternative, 'untried alternative')
      if (p.hardness) requireTrue(this.implication(p.hardness).eligible, 'unverified hardness')
      if (p.action === 'suspend') {
        const graph = this.#policy.graph
        requireTrue(graph && p.revision && graph.status(p.scope) === 'waiting' &&
          p.revision === graph.revision(p.scope, f.report.missing) &&
          (this.#policy.canSuspend?.(p.scope, [...f.report.missing]) ?? true), 'verified dependency required')
      }
      this.#state = p.action === 'terminate' ? 'terminated' : 'suspended'
    }
    p.decision = decision
    if (decision === 'reject' && ![...this.#proposals.values()].some(x => !x.decision)) this.#state = 'active'
    this.#emit({ type: 'decision', id, approver, decision, reason, state: this.#state })
    return this.#state
  }

  // Reopen for assessment only. Dispatch still checks readiness, lease, ACL and cost.
  wake(id: string) {
    const p = this.#proposals.get(id)
    const graph = this.#policy.graph
    if (!graph || !p || p.resumed || this.#state !== 'suspended' ||
        p.action !== 'suspend' || p.decision !== 'approve') return false
    const revision = graph.revision(p.scope, this.#failures.get(p.failureId)!.report.missing)
    if (!revision || revision === p.revision) return false
    p.resumed = true
    this.#state = [...this.#proposals.values()].some(x => !x.decision) ? 'pending' : 'active'
    this.#emit({ type: 'wake', id, revision, state: this.#state })
    return true
  }

  assertFinal(actor: Actor) {
    const a = identity(actor)
    requireTrue(!this.#blind.has(a.participant) &&
      ![...this.#proposals.values()].some(p => p.reviewer?.context === a.context), 'blind reviewer cannot be final')
    this.#final.add(a.participant)
    this.expose(a)
  }

  snapshot() {
    return structuredClone({ state: this.#state, failures: Object.fromEntries(this.#failures),
      proposals: Object.fromEntries(this.#proposals) })
  }
}

type Evidence = 'proved' | 'refuted' | 'withdrawn' | 'changed'
type Status = 'ready' | 'waiting' | 'invalid'
type Route = { target: string, route: string, dependencies: string[] }
type Gates = {
  verify?: (id: string, state: Evidence, content: string) => boolean
  allowed?: (target: string, actor: Actor) => boolean
  lease?: (target: string, actor: Actor) => boolean
}

// A node is either a controller-assigned stable evidence ID or an OR of AND routes.
export class DependencyGraph {
  #remaining: number
  #emit: Emit
  #gates: Gates
  #routes = new Map<string, Route[]>()
  #parents = new Map<string, Route[]>()
  #facts = new Map<string, { state: Evidence, digest: string }>()
  #seen = new Set<string>()
  #issued = new Set<string>()

  constructor(budget: number, emit: Emit = () => {}, gates: Gates = {}) {
    this.#remaining = units(budget)
    this.#emit = emit
    this.#gates = gates
  }

  #affected(id: string) {
    const touched = new Set<Route>()
    const nodes = new Set([id])
    for (const node of nodes) {
      for (const edge of this.#parents.get(node) ?? []) {
        touched.add(edge)
        nodes.add(edge.target)
      }
    }
    return { nodes, touched }
  }

  add(target: string, route: string, dependencies: string[]) {
    target = required(target)
    route = required(route)
    const deps = [...new Set(dependencies.map(required))].sort()
    const edges = this.#routes.get(target) ?? []
    requireTrue(!this.#facts.has(target) && deps.length && !edges.some(x => x.route === route), 'invalid route')
    requireTrue(!edges.some(x => hash(x.dependencies) === hash(deps)), 'duplicate route')
    const { nodes } = this.#affected(target)
    requireTrue(!deps.some(d => nodes.has(d)), 'dependency cycle')
    const edge = { target, route, dependencies: deps }
    this.#routes.set(target, [...edges, edge])
    for (const d of deps) this.#parents.set(d, [...this.#parents.get(d) ?? [], edge])
    this.#emit({ type: 'dependency', ...structuredClone(edge), remaining: this.#remaining })
  }

  #routeStatus(edge: Route, memo: Map<string, Status>): Status {
    const states = edge.dependencies.map(d => this.#evaluate(d, memo))
    return states.includes('invalid') ? 'invalid' : states.includes('waiting') ? 'waiting' : 'ready'
  }

  #evaluate(target: string, memo: Map<string, Status>): Status {
    const known = memo.get(target)
    if (known) return known
    const fact = this.#facts.get(target)?.state
    const routes = this.#routes.get(target)?.map(r => this.#routeStatus(r, memo))
    const status = routes
      ? routes.includes('ready') ? 'ready' : routes.includes('waiting') ? 'waiting' : 'invalid'
      : fact === 'proved' ? 'ready' : !fact || fact === 'changed' ? 'waiting' : 'invalid'
    memo.set(target, status)
    return status
  }

  status(target: string) {
    return this.#evaluate(required(target), new Map())
  }

  revision(target: string, missing: string[]) {
    if (!missing.length || !this.#routes.has(target) ||
        missing.some(d => d === target || !this.#affected(d).nodes.has(target))) return undefined
    return this.#version(missing)
  }

  #version(nodes: string[]) {
    const versions = new Map<string, unknown>()
    const visit = (id: string) => {
      if (versions.has(id)) return
      const edges = this.#routes.get(id)
      versions.set(id, edges ?? this.#facts.get(id) ?? null)
      for (const edge of edges ?? []) edge.dependencies.forEach(visit)
    }
    nodes.forEach(visit)
    return hash([...versions])
  }

  notify(id: string, state: Evidence, content: string) {
    id = required(id)
    required(content)
    requireTrue(!this.#routes.has(id) && ['proved','refuted','withdrawn','changed'].includes(state), 'invalid evidence')
    const digest = hash(content)
    const key = hash(id, state, digest)
    const event = { id, state, digest, remaining: this.#remaining }
    if (this.#seen.has(key)) {
      this.#emit({ type: 'duplicate', ...event })
      return []
    }
    requireTrue(this.#gates.verify?.(id, state, content) === true, 'unverified evidence')
    this.#seen.add(key)
    this.#facts.set(id, { state, digest })
    const memo = new Map<string, Status>()
    const affected = Array.from(this.#affected(id).touched, edge => ({
      target: edge.target, route: edge.route, status: this.#routeStatus(edge, memo),
      targetStatus: this.#evaluate(edge.target, memo)
    }))
    this.#emit({ type: 'reassess', ...event, affected: structuredClone(affected) })
    return affected
  }

  dispatch(target: string, actor: Actor, cost: number) {
    target = required(target)
    const recipient = identity(actor)
    requireTrue(this.#routes.has(target) && this.status(target) === 'ready', 'dependencies unavailable')
    requireTrue(this.#gates.allowed?.(target, recipient) === true &&
      this.#gates.lease?.(target, recipient) === true, 'permission or lease denied')
    const key = hash(target, recipient.participant, this.#version([target]))
    requireTrue(!this.#issued.has(key), 'already dispatched')
    requireTrue(units(cost) > 0 && cost <= this.#remaining, 'insufficient budget')
    this.#issued.add(key)
    this.#remaining -= cost
    this.#emit({ type: 'dispatch', key, target, recipient, cost, remaining: this.#remaining })
    return this.#remaining
  }

  snapshot() {
    return structuredClone({ remaining: this.#remaining, facts: Object.fromEntries(this.#facts),
      routes: [...this.#routes.values()].flat(), seen: [...this.#seen], issued: [...this.#issued] })
  }
}

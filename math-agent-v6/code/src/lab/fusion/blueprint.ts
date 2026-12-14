// An H group owns one instance. Only the controller supplies identities, time,
// frozen source, the Lean runner and a trusted checkpoint. Never deserialize a
// checkpoint from a participant. The final file still needs independent review.
import { createHash } from 'node:crypto'

export type BlueprintCheck = (lean: string, kind: 'draft' | 'local' | 'final') =>
  { pass: boolean, evidence: string }
export type BlueprintConfig = { members: string[], prelude: string, target: string }
export type BlueprintNode = { id: string, declaration: string, depends: string[], owner: string }
export type BlueprintAction =
  | { op: 'seal', goal: string, statement: string, representation: string, limits: string }
  | { op: 'propose', version: 0, peer: string, conflict: string, bridge: string, nodes: BlueprintNode[], environment?: string }
  | { op: 'revise', version: number, reason: string, evidence: string, nodes: BlueprintNode[], environment?: string }
  | { op: 'assign', version: number, id: string, decision: 'accept' | 'reject' | 'question', reason: string }
  | { op: 'fill', version: number, id: string, body: string }
  | { op: 'recheck', version: number, id: string }
  | { op: 'draft' | 'assemble', version: number }

type Receipt = { pass: boolean, version: number, evidence: string, lean?: string, hash?: string }
type Check = { kind: Parameters<BlueprintCheck>[1], hash: string, pass: boolean, evidence: string }
type Entry = { at: string, actor: string, action: BlueprintAction, checks: Check[] }
type Seal = { actor: string, at: string, hash: string, plan: Extract<BlueprintAction, { op: 'seal' }> }
type Proof = { body: string, author: string, from: number, check: Check }
type Node = BlueprintNode & {
  decision?: 'accept' | 'reject' | 'question', candidate?: Proof, proof?: Proof
}
type Revision = {
  version: number, parent: number, author: string, at: string,
  conflict: { text: string, proposer: string, peer: string, sources: string[] },
  bridge: string, environment: string, reason: string, evidence: string,
  changed: string[], invalidated: string[], revisedBridge: boolean,
  nodes: Node[], draft?: Check, final?: Check
}

function ensure(value: unknown, reason: string): asserts value {
  if (!value) throw new Error('Blueprint: ' + reason)
}
function hash(data: string) {
  return createHash('sha256').update(data).digest('hex')
}
function validText(value: unknown): asserts value is string {
  ensure(typeof value === 'string' && value.trim(), 'expected non-empty text')
}
function fields(value: unknown, names: string) {
  ensure(value && typeof value === 'object' && !Array.isArray(value), 'expected object')
  const keys = names.split(' ')
  ensure(Object.keys(value).every(k => keys.includes(k)), 'unexpected field')
  ensure(keys.every(k => k === 'environment' || Object.hasOwn(value, k)), 'missing field')
}
function declaration(s: string) {
  validText(s)
  return s.trim().replace(/\s*:=\s*$/u, '')
}
// Restrict untrusted fragments to a small, indentation-safe Lean surface.
// The callback must independently enforce the source policy and check axioms.
function fragment(s: string, definitions = false) {
  validText(s)
  ensure(!/[\p{Cf}\u0000-\u0008\u000b-\u001f\u2028\u2029#«»"`]|--|\/-|-\//u.test(s),
    'unsupported syntax in Lean fragment')
  ensure(!/\b(?:sorry|admit|sorryAx|axiom|axioms|constant|constants|postulate|opaque|unsafe|partial|extern|implemented_by|theorem|lemma|example|instance|class|structure|inductive|abbrev|macro|syntax|elab|run_cmd|run_tac|set_option|attribute|namespace|section|end|open|export|import|prelude|notation|initialize|builtin_initialize|deriving|mutual|where)\b/u.test(s),
    'placeholder or command in Lean fragment')
  ensure(definitions || !/\bdef\b/u.test(s), 'definition in Lean fragment')
}
function signature(s: string) {
  return s.replace(/^(?:theorem|lemma)\s+\S+?(?=\s|:|\(|\{|\[)/u, '').replace(/\s+/gu, '')
}
function dependencies(nodes: Node[], roots: string[]) {
  const keep = new Set(roots)
  for (const node of [...nodes].reverse()) {
    if (keep.has(node.id)) for (const id of node.depends) keep.add(id)
  }
  return nodes.filter(n => keep.has(n.id))
}
function affected(nodes: Node[], changed: string[]) {
  const stale = new Set(changed)
  for (const n of nodes) if (n.depends.some(id => stale.has(id))) stale.add(n.id)
  return stale
}

export class Blueprint {
  #config: BlueprintConfig
  #check: BlueprintCheck
  #plans: Seal[] = []
  #current?: Revision
  #log: Entry[] = []
  #busy = false

  constructor(config: BlueprintConfig, check: BlueprintCheck, snapshot?: unknown) {
    const { members, prelude, target } = config
    ensure(Array.isArray(members) && members.length >= 2 && new Set(members).size === members.length,
      'expected distinct H participants')
    members.forEach(validText)
    ensure(typeof prelude === 'string', 'invalid frozen prelude')
    this.#config = { members: [...members], prelude, target: declaration(target) }
    this.#check = check
    if (snapshot === undefined) return
    const data = snapshot as ReturnType<Blueprint['snapshot']>
    ensure(data?.configHash === hash(JSON.stringify(this.#config)) && Array.isArray(data.log),
      'checkpoint configuration mismatch')
    // Replay accepted actions. Each recorded result is bound to its exact
    // invocation, including failed checks. Replay spends no new Lean budget.
    for (const entry of data.log) {
      const pending = [...entry.checks]
      this.#check = (source, kind) => {
        const saved = pending.shift()
        ensure(saved && saved.kind === kind && saved.hash === hash(source), 'checkpoint source mismatch')
        return saved
      }
      this.apply(entry.actor, entry.action, entry.at)
      ensure(!pending.length, 'unused checkpoint checks')
    }
    this.#check = check
  }

  snapshot() {
    return { configHash: hash(JSON.stringify(this.#config)), log: structuredClone(this.#log) }
  }

  #member(actor: string) {
    ensure(this.#config.members.includes(actor), 'actor outside H group')
  }

  view(actor: string) {
    this.#member(actor)
    const ready = this.#plans.length === this.#config.members.length
    const plans = this.#plans.filter(p => ready || p.actor === actor)
    const v = this.#current
    return structuredClone({
      ready, plans, version: v?.version ?? 0, current: v ?? null,
      open: v?.nodes.filter(n => !n.proof).map(n => n.id) ?? [],
      coCreated: !!(v?.revisedBridge && v.nodes.find(n => n.id === v.bridge)?.proof),
      // Show the group's previous proposals, objections and source versions
      // only after all participants have sealed independent inputs.
      history: ready ? this.#log.map(({ actor, at, action }) => ({ actor, at, action })) : []
    })
  }

  #graph(raw: BlueprintNode[], bridge: string): Node[] {
    ensure(Array.isArray(raw), 'nodes must be an array')
    const byId = new Map<string, Node>()
    const names = new Set<string>()
    for (const n of raw) {
      fields(n, 'id declaration depends owner')
      validText(n.id)
      this.#member(n.owner)
      ensure(!byId.has(n.id), 'duplicate node')
      const d = declaration(n.declaration)
      const m = /^(?:theorem|lemma)\s+([\p{L}_][\p{L}\p{N}_'.]*)(?=\s|:|\(|\{|\[)/u.exec(d)
      ensure(m && m[1] && !names.has(m[1]) && d.includes(':'), 'invalid or duplicate theorem')
      names.add(m[1])
      if (n.id === 'target') ensure(d === this.#config.target, 'frozen target mismatch')
      else {
        fragment(d.slice(m[0].length))
        ensure(!d.includes(':='), 'proof in declaration')
      }
      ensure(Array.isArray(n.depends) && new Set(n.depends).size === n.depends.length, 'invalid dependencies')
      n.depends.forEach(validText)
      byId.set(n.id, { ...n, declaration: d, depends: [...n.depends].sort() })
    }
    ensure(bridge !== 'target' && byId.has(bridge) && byId.has('target'), 'missing bridge or target')
    const seen = new Set<string>()
    const visiting = new Set<string>()
    const sorted: Node[] = []
    const visit = (id: string) => {
      if (seen.has(id)) return
      const n = byId.get(id)
      ensure(n && !visiting.has(id), 'missing or cyclic dependency')
      visiting.add(id)
      for (const dep of n.depends) visit(dep)
      visiting.delete(id)
      seen.add(id)
      sorted.push(n)
    }
    visit('target')
    ensure(sorted.length === raw.length, 'disconnected node')
    return sorted
  }

  #revision(actor: string, action: Extract<BlueprintAction, {op: 'propose' | 'revise'}>, at: string): Revision {
    const prev = this.#current
    const proposal = action.op === 'propose'
    fields(action, proposal ? 'op version peer conflict bridge nodes environment' : 'op version reason evidence nodes environment')
    let conflict: Revision['conflict']
    let bridge: string
    if (proposal) {
      ensure(!prev && action.peer !== actor, 'proposal requires an independent peer')
      this.#member(action.peer)
      validText(action.conflict)
      bridge = action.bridge
      conflict = { text: action.conflict, proposer: actor, peer: action.peer,
        sources: [actor, action.peer].map(id => this.#plans.find(p => p.actor === id)!.hash) }
    } else {
      ensure(prev && prev.author !== actor && [prev.conflict.peer, prev.conflict.proposer].includes(actor),
        'revision requires another conflict author')
      validText(action.reason)
      validText(action.evidence)
      conflict = prev.conflict
      bridge = prev.bridge
    }
    const nodes = this.#graph(action.nodes, bridge)
    const environment = action.environment === undefined ? prev?.environment ?? '' : action.environment
    ensure(typeof environment === 'string', 'invalid environment')
    if (environment) {
      ensure(/^def\s/u.test(environment), 'only additional definitions allowed')
      fragment(environment, true)
    }
    const environmentChanged = environment !== (prev?.environment ?? '')
    const before = new Map(prev?.nodes.map(n => [n.id, n]))
    const changed = nodes.filter(n => {
      const old = before.get(n.id)
      return environmentChanged || !old || n.declaration !== old.declaration ||
        JSON.stringify(n.depends) !== JSON.stringify(old.depends)
    }).map(n => n.id)
    for (const id of before.keys()) if (!nodes.some(n => n.id === id)) changed.push(id)
    const invalid = affected(nodes, changed)
    const substantive = nodes.filter(n => {
      const old = before.get(n.id)
      return !old || signature(old.declaration) !== signature(n.declaration) ||
        JSON.stringify(n.depends) !== JSON.stringify(old.depends)
    }).map(n => n.id)
    const definitionsChanged = environment.replace(/\s/gu, '') !== (prev?.environment ?? '').replace(/\s/gu, '')
    const reassigned = nodes.some(n => {
      const old = before.get(n.id)
      return old && n.owner !== old.owner && (old.decision === 'reject' || old.decision === 'question')
    })
    ensure(substantive.length || definitionsChanged || reassigned, 'no substantive change')
    for (const n of nodes) {
      const old = before.get(n.id)
      const candidate = old?.proof ?? old?.candidate
      if (!invalid.has(n.id) && candidate) n.candidate = candidate
    }
    return {
      author: actor, parent: action.version, version: action.version + 1, at, conflict, bridge, environment,
      reason: proposal ? '' : action.reason, evidence: proposal ? '' : action.evidence,
      changed, invalidated: [...invalid], nodes,
      revisedBridge: !!(prev && (prev.revisedBridge ||
        (actor === conflict.peer && affected(nodes, substantive).has(bridge))))
    }
  }

  #source(v: Revision, nodes: Node[], draft = false) {
    const items = nodes.map(n => {
      if (!n.proof) {
        ensure(draft, 'open proof obligation')
        return n.declaration + ' := by sorry'
      }
      fragment(n.proof.body)
      return n.declaration + ' :=\n' + n.proof.body.split('\n').map(line => '  ' + line).join('\n')
    })
    return [this.#config.prelude, v.environment, ...items].filter(Boolean).join('\n\n') + '\n'
  }

  apply(actor: string, input: unknown, at: string): Receipt {
    this.#member(actor)
    validText(at)
    ensure(!this.#busy, 'reentrant action')
    const action = structuredClone(input) as BlueprintAction
    const checks: Check[] = []
    const verify = (lean: string, kind: Check['kind']): Check => {
      const { pass, evidence } = this.#check(lean, kind)
      ensure(typeof pass === 'boolean', 'invalid checker response')
      validText(evidence)
      const record = { kind, hash: hash(lean), pass, evidence }
      checks.push(record)
      return record
    }
    this.#busy = true
    try {
      const result = this.#execute(actor, action, at, verify)
      this.#log.push({ actor, action, at, checks })
      return result
    } finally {
      this.#busy = false
    }
  }

  #execute(actor: string, a: BlueprintAction, at: string,
    verify: (lean: string, kind: Check['kind']) => Check): Receipt {
    ensure(a && typeof a === 'object', 'invalid action')
    if (a.op === 'seal') {
      fields(a, 'op goal statement representation limits')
      for (const field of [a.goal, a.statement, a.representation, a.limits]) validText(field)
      ensure(!this.#plans.some(p => p.actor === actor), 'already sealed')
      const digest = hash(JSON.stringify(a))
      this.#plans.push({ actor, at, plan: a, hash: digest })
      return { pass: true, version: 0, evidence: digest }
    }
    ensure(this.#plans.length === this.#config.members.length, 'plans not sealed')
    const v = this.#current
    ensure(a.version === (v?.version ?? 0), 'stale blueprint version')
    if (a.op === 'propose' || a.op === 'revise') {
      const revision = this.#revision(actor, a, at)
      this.#current = revision
      return { pass: true, version: revision.version, evidence: hash(JSON.stringify(revision)) }
    }
    ensure(v, 'no blueprint')
    const version = v.version
    if (a.op === 'draft') {
      fields(a, 'op version')
      const checked = verify(this.#source(v, v.nodes, true), 'draft')
      v.draft = checked
      return { version, pass: checked.pass, evidence: checked.evidence }
    }
    if (a.op === 'assign') {
      fields(a, 'op version id decision reason')
      const n = v.nodes.find(n => n.id === a.id)
      ensure(n && n.owner === actor && !n.proof, 'assignment unavailable')
      validText(a.reason)
      ensure(['accept', 'reject', 'question'].includes(a.decision), 'invalid decision')
      n.decision = a.decision
      return { version, pass: true, evidence: a.decision }
    }
    ensure(v.draft?.pass, 'draft check required')
    if (a.op === 'fill' || a.op === 'recheck') {
      fields(a, a.op === 'fill' ? 'op version id body' : 'op version id')
      const n = v.nodes.find(n => n.id === a.id)
      ensure(n && n.owner === actor && n.decision === 'accept' && !n.proof, 'accepted open assignment required')
      const item = a.op === 'fill' ? { body: a.body, from: version, author: actor } : n.candidate
      ensure(item, 'no eligible proof candidate')
      fragment(item.body)
      const closure = dependencies(v.nodes, [n.id])
      const temporary = { ...n, proof: { ...item, check: v.draft } }
      const local = verify(this.#source(v, closure.map(other => other === n ? temporary : other)), 'local')
      if (local.pass) {
        n.proof = { ...item, check: local }
        delete n.candidate
      }
      return { version, pass: local.pass, evidence: local.evidence }
    }
    ensure(a.op === 'assemble', 'unknown operation')
    fields(a, 'op version')
    const lean = this.#source(v, v.nodes)
    for (const n of v.nodes) {
      const source = this.#source(v, dependencies(v.nodes, [n.id]))
      ensure(n.proof?.check.pass && n.proof.check.hash === hash(source), 'proof input drift')
      const local = verify(source, 'local')
      if (!local.pass) {
        const invalid = affected(v.nodes, [n.id])
        for (const other of v.nodes) if (invalid.has(other.id)) delete other.proof
        delete v.final
        return { version, pass: false, evidence: local.evidence }
      }
    }
    const final = verify(lean, 'final')
    v.final = final
    return { version, pass: final.pass, evidence: final.evidence, ...(final.pass ? { lean, hash: final.hash } : {}) }
  }
}

import { createHash } from 'node:crypto'

const seats = ['s1','i1','i2','f1','f2','h1','h2','h3','v1','r1','r2'] as const
const labels = ['public','H','verifier','fork','review','private'] as const
export type Scope = typeof labels[number]
export interface Material {
  id: string
  author: string
  body: string
  scope: string
  summary?: string
  sources?: readonly string[]
  withdrawn?: boolean
  version?: string | number
}
export interface PolicyOptions {
  /** Controller supplies true only once every participating H plan is sealed. */
  hSealed?: boolean
  /** Explicit assignments for controlled recipients, never provided by the author. */
  designated?: readonly string[]
}
export interface Receipt {
  accepted: boolean
  requested: string | null
  effective: Scope | null
  recipients: string[]
  reason: string | null
  sources: string[]
  digest: string
}
const validSeat = (name: string) => seats.some(s => s === name)
const isScope = (v: unknown): v is Scope => labels.some(s => s === v)
const strings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every(x => typeof x === 'string' && x.trim() !== '')
export const materialDigest = (body: string): string => createHash('sha256').update(body).digest('hex')

function reject(r: Receipt, reason: string): Receipt {
  return { ...r, accepted: false, effective: null, recipients: [], reason }
}

export function publicationPolicy(author: string, requested: unknown, options: PolicyOptions = {}): Receipt {
  const receipt: Receipt = {
    accepted: true, requested: typeof requested === 'string' ? requested : null,
    effective: isScope(requested) ? requested : null, recipients: [], reason: null,
    sources: [], digest: ''
  }
  if (!validSeat(author)) return reject(receipt, 'unknown-author')
  if (!isScope(requested)) return reject(receipt, 'unknown-visibility')
  const designated = new Set(options.designated ?? [])
  receipt.recipients = seats.filter(seat => {
    if (requested === 'private') return seat === author
    const h = seat.startsWith('h') && options.hSealed === true
    const f = seat.startsWith('f')
    switch (requested) {
      case 'public': return f || h
      case 'H': return h
      case 'fork': return (f || h) && designated.has(seat)
      case 'verifier': return seat === 'v1' && designated.has(seat)
      case 'review': return seat.startsWith('r') && designated.has(seat)
    }
  })
  return receipt
}

// A copied body or a recorded digest is an additional edge, even after renaming.
// Compact formatting differences without trying to infer semantic equivalence.
const compact = (text: string) => text.normalize('NFKC').replace(/[\s\u200B-\u200D\uFEFF]+/gu, '')
export function hasControlledContent(text: string, controlled: Material): boolean {
  const needle = compact(controlled.body)
  const haystack = compact(text)
  if (!needle || haystack.includes(needle) || text.includes(materialDigest(controlled.body))) return true
  if (controlled.summary && compact(controlled.summary) && haystack.includes(compact(controlled.summary))) return true
  if (controlled.id && (text === controlled.id || (controlled.id.length >= 8 && text.includes(controlled.id)))) return true
  // Replies and checkpoints are also stored as JSON. Escaped line breaks in
  // nested source strings must not conceal a copy from the plaintext scan.
  if (text.includes('\\')) {
    const encoded = (value:string) => JSON.stringify(value).slice(1,-1)
    for (const value of [controlled.body, controlled.summary]) {
      if (value && (text.includes(encoded(value)) || text.includes(encoded(encoded(value))))) return true
    }
  }
  // Catch extracted paragraphs as well as full-file copies.
  return controlled.body.split(/\r?\n/).some(line => {
    const part = compact(line)
    return part.length >= 64 && haystack.includes(part)
  })
}

function wellFormed(item: Material): boolean {
  return !!item && typeof item.id === 'string' && !!item.id.trim() && validSeat(item.author) &&
    typeof item.body === 'string' && !!item.body.trim() && isScope(item.scope) &&
    (item.sources === undefined || strings(item.sources)) &&
    (item.summary === undefined || typeof item.summary === 'string') &&
    (item.version === undefined || typeof item.version === 'string' || Number.isSafeInteger(item.version)) &&
    (item.withdrawn === undefined || item.withdrawn === false)
}
const materialKeys = new Set(['id','author','body','scope','summary','sources','version','withdrawn'])
function knownFields(p: Material): boolean {
  return wellFormed(p) && Object.keys(p).every(k => materialKeys.has(k))
}
function visibleText(p: Material): string[] {
  return [p.id, p.body, p.summary ?? '', String(p.version ?? '')]
}
function contentSources(texts: readonly string[], prior: readonly Material[]): string[] {
  return prior.filter(p => typeof p.body === 'string' && p.body.trim() &&
    texts.some(t => hasControlledContent(t, p))).map(p => p.id)
}
const unique = (ids: readonly string[]) => [...new Set(ids)].sort()
const same = (a: Material, b: Material): boolean =>
  a.id === b.id && a.author === b.author && a.scope === b.scope && a.body === b.body &&
  a.summary === b.summary && a.version === b.version &&
  JSON.stringify(unique(a.sources ?? [])) === JSON.stringify(unique(b.sources ?? []))

/** Catalog order is the immutable publication order. Forward references fail closed. */
export function canRead(receiver: string, item: Material, prior: readonly Material[] = [],
                        options: PolicyOptions = {}): boolean {
  if (!validSeat(receiver) || !wellFormed(item)) return false
  const catalog = new Map<string, Material>()
  for (const p of prior) {
    if (catalog.has(p.id)) return false
    catalog.set(p.id, p)
  }
  const registered = catalog.get(item.id)
  if (registered && (!wellFormed(registered) || !same(registered, item))) return false
  if (!registered) catalog.set(item.id, item)
  const earlier: Material[] = []
  const visible = new Map<string, Set<string>>()
  for (const p of catalog.values()) {
    const readers = new Set<string>()
    if (wellFormed(p)) {
      const refs = unique([...(p.sources ?? []), ...contentSources(visibleText(p), earlier)])
      const policy = publicationPolicy(p.author, p.scope, options)
      for (const candidate of [...policy.recipients, p.author]) {
        if (refs.every(id => visible.get(id)?.has(candidate) && visible.get(id)?.has(p.author))) {
          readers.add(candidate)
        }
      }
    }
    visible.set(p.id, readers)
    if (p.id === item.id) return readers.has(receiver)
    earlier.push(p)
  }
  return false
}

/** Raw publication from Mini. Only explicit source IDs are authoritative.
 *  deps also contains arbitrary Lean names, so resolve only known catalog IDs there. */
export function validatePublication(author: string, publication: unknown,
                                    prior: readonly Material[] = [], options: PolicyOptions = {}): Receipt {
  const raw = publication && typeof publication === 'object' && !Array.isArray(publication)
    ? publication as Record<string, unknown> : {}
  const receipt = publicationPolicy(author, raw.visibility, options)
  const body = raw.lean
  if (typeof body === 'string') receipt.digest = materialDigest(body)
  if (!receipt.accepted) return receipt
  if (typeof body !== 'string' || !body.trim()) return reject(receipt, 'empty-body')
  if (raw.sources !== undefined && !strings(raw.sources)) return reject(receipt, 'invalid-sources')
  if (raw.summary !== undefined && typeof raw.summary !== 'string') return reject(receipt, 'invalid-summary')
  const fields: string[] = []
  function collect(value: unknown): void {
    if (typeof value === 'string') fields.push(value)
    else if (value && typeof value === 'object') Object.values(value).forEach(collect)
  }
  for (const [k, v] of Object.entries(raw)) if (k !== 'visibility') collect(v)
  const ids = new Map(prior.map(p => [p.id, p]))
  if (ids.size !== prior.length) return reject(receipt, 'ambiguous-source')
  receipt.sources = unique([...(raw.sources ?? []), ...fields.filter(s => ids.has(s)),
    ...contentSources(fields, prior)])
  // Test the full eventual audience too. Unsealing H or assigning a reviewer
  // tomorrow must not broaden any source's scope.
  const eventual = { hSealed: true, designated: seats }
  const audience = publicationPolicy(author, raw.visibility, eventual).recipients
  for (const id of receipt.sources) {
    const source = ids.get(id)
    if (!source) return reject(receipt, 'unknown-source')
    if (source.withdrawn) return reject(receipt, 'withdrawn-source')
    if (!canRead(author, source, prior, options)) return reject(receipt, 'unauthorized-source')
    if (audience.some(seat => !canRead(seat, source, prior, eventual))) {
      return reject(receipt, 'source-scope-conflict')
    }
  }
  return receipt
}

export type ForkBranch = 'A' | 'B' | 'C'
export interface ForkInput {
  branch: ForkBranch
  round: number
  receiver: string
  controlled: Material
  history: readonly Material[]
  feedback?: readonly Material[]
  actual: readonly Material[]
  phase: 'before' | 'after'
  previous?: readonly ForkVerdict[]
  /** Trusted catalog, not included in delivery. */
  prior?: readonly Material[]
}
export interface ForkVerdict {
  ok: boolean
  invalidated: boolean
  release: boolean
  reasons: string[]
  allowed: Material[]
}

/** Compare the complete candidate/observed material inventory with the trusted
 *  frozen history, current self-feedback, and at most one released object. Pass
 *  verdicts from all three arms of the same freeze point back in previous. */
export function auditFork(input: ForkInput): ForkVerdict {
  const { branch, round, receiver, controlled, history, actual, phase } = input
  const reasons = new Set<string>()
  const feedback = input.feedback ?? []
  const release = branch === 'A' || (branch === 'B' && round >= 3)
  if (input.previous?.some(v => v.invalidated)) reasons.add('triplet-quarantined')
  if (!['A','B','C'].includes(branch) || !Number.isSafeInteger(round) || round < 1 ||
      !['before','after'].includes(phase)) reasons.add('invalid-fork')
  const options = { hSealed: true, designated: [receiver] }
  if (!/^[fh]/.test(receiver) || controlled.author === receiver ||
      !['public','H','fork'].includes(controlled.scope) ||
      !canRead(receiver, controlled, input.prior, options)) reasons.add('unapproved-control')
  const catalog = new Map((input.prior ?? []).map(p => [p.id, p]))
  const upstream = new Set([controlled.id])
  function markOrigins(p: Material): void {
    for (const id of p.sources ?? []) {
      if (upstream.has(id)) continue
      upstream.add(id)
      const parent = catalog.get(id)
      if (parent) markOrigins(parent)
    }
  }
  markOrigins(controlled)
  function suspect(p: Material, released = false, path = new Set<string>()): boolean {
    if (!knownFields(p) || path.has(p.id) || upstream.has(p.id) || p.author !== receiver) return true
    if (!released && visibleText(p).some(text => hasControlledContent(text, controlled))) return true
    const next = new Set(path).add(p.id)
    return (p.sources ?? []).some(id => {
      if (released && id === controlled.id) return false
      const parent = catalog.get(id)
      return !parent || suspect(parent, released, next)
    })
  }
  const allowed = [...history, ...feedback, ...(release ? [controlled] : [])]
  if (history.some(p => suspect(p))) reasons.add('unsafe-frozen-history')
  const alreadyReleased = release && (phase === 'after' || round > (branch === 'B' ? 3 : 1))
  if (feedback.some(p => suspect(p, alreadyReleased))) {
    reasons.add('unsafe-self-feedback')
  }
  const expected = new Map(allowed.map(p => [p.id, p]))
  if (expected.size !== allowed.length) reasons.add('duplicate-expected-id')
  const seen = new Set<string>()
  for (const item of actual) {
    const match = expected.get(item.id)
    if (seen.has(item.id)) reasons.add('duplicate-delivery')
    seen.add(item.id)
    if (!knownFields(item) || !match || !knownFields(match) || !same(item, match)) {
      reasons.add(!release && suspect(item) ? 'premature-exposure' : 'unapproved-input')
    }
  }
  if ([...expected.keys()].some(id => !seen.has(id))) reasons.add('missing-delivery')
  const ok = reasons.size === 0
  const invalidated = reasons.has('triplet-quarantined') || (!ok && phase === 'after')
  return { ok, invalidated, release, reasons: [...reasons], allowed: ok ? allowed : [] }
}

export interface MaterialLog {
  publications: readonly { action: string, item: Material, receipt: Receipt }[]
  deliveries: readonly { id: string, receiver: string, digest: string }[]
  checks: readonly {
    check: string, receiver: string, passed: boolean, body: string, digest: string,
    /** Only dependency edges emitted by the trusted checker, never author claims,
     *  file opens, lexical matches, or a declaration-name inventory. */
    used: readonly { id: string, digest: string, declaration: string }[]
  }[]
}

/** All counts are within one run. Replays carry the original action/check IDs. */
export function materialStats(log: MaterialLog) {
  const actions = new Set<string>(), objects = new Map<string, Material>()
  const authorized = new Set<string>(), delivered = new Set<string>()
  const reuse = new Set<string>(), pairs = new Set<string>()
  const key = (...ids: string[]) => JSON.stringify(ids)
  const conflict = new Set<string>()
  for (const { action, item, receipt } of log.publications) {
    if (action.trim()) actions.add(action)
    if (!receipt.accepted || !wellFormed(item) || receipt.effective !== item.scope ||
        receipt.digest !== materialDigest(item.body)) continue
    const existing = objects.get(item.id)
    if (existing && !same(existing, item)) conflict.add(item.id)
    objects.set(item.id, item)
  }
  for (const id of conflict) objects.delete(id)
  for (const { item, receipt } of log.publications) {
    if (!receipt.accepted || !objects.has(item.id) || receipt.effective !== item.scope ||
        receipt.digest !== materialDigest(item.body)) continue
    for (const receiver of receipt.recipients) {
      if (receiver !== item.author && validSeat(receiver)) authorized.add(key(item.id, receiver))
    }
  }
  for (const { id, receiver, digest } of log.deliveries) {
    const item = objects.get(id)
    if (item && authorized.has(key(id, receiver)) && digest === materialDigest(item.body)) {
      delivered.add(key(id, receiver))
    }
  }
  for (const evidence of log.checks) {
    if (evidence.passed !== true || !evidence.check.trim() || !evidence.body.trim() ||
        materialDigest(evidence.body) !== evidence.digest) continue
    for (const { id, digest, declaration } of evidence.used) {
      const item = objects.get(id)
      if (!item || !delivered.has(key(id, evidence.receiver)) || !declaration.trim() ||
          materialDigest(item.body) !== digest) continue
      reuse.add(key(evidence.check, evidence.receiver, digest))
      pairs.add(key(item.author, evidence.receiver))
    }
  }
  return { actions: actions.size, objects: objects.size, authorized: authorized.size,
    delivered: delivered.size, checkedReuse: reuse.size, pairs: pairs.size }
}

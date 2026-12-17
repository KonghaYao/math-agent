import { createHash } from 'node:crypto'

type Branch = 'claim' | 'counterexample'
type Role = 'v1' | 'r1' | 'r2'
type Decision = 'ACCEPT' | 'REJECT'
type Check = { pass: boolean, evidence: string, branch?: Branch }
type Options = {
  problemSha: string
  environment: string
  gate: (source: string) => Check
  emit: (name: string, data: unknown) => void
  excluded?: (actor: string) => boolean
}
type Vote = { role: Role, actor: string, decision: Decision, reason: string, evidence: string }
type Entry = {
  hash: string
  source: string
  origins: { author: string, notes: string }[]
  check: Check
  votes: Map<Role, Vote>
  invalid?: string
  readSource?: () => string
}
export type Candidate = {
  hash: string, source: string, authors: string[], notes: string[], branch: Branch
}
const roles: Role[] = ['v1', 'r1', 'r2']
const sha = (source: string) => createHash('sha256').update(source, 'utf8').digest('hex')
function required(s: string) {
  if (typeof s !== 'string' || !s.trim()) throw Error('nonempty text required')
  return s.trim()
}

// The controller supplies authenticated participant IDs and the frozen Lean gate.
// A queue belongs to exactly one problem/environment. Reviewers receive only the
// selected bytes from select(), never another reviewer's vote or evidence log.
export class Candidates {
  #options: Options
  #entries = new Map<string, Entry>()
  #selected?: Entry

  constructor(options: Options) {
    this.#options = { ...options, problemSha: required(options.problemSha), environment: required(options.environment) }
  }

  #emit(name: string, hash: string | null, detail: object) {
    const { problemSha, environment, emit } = this.#options
    emit(name, structuredClone({ problemSha, environment, hash, ...detail }))
  }

  #check(source: string, hash: string, stage: Role | 'intake' | 'replay', branch?: Branch): Check {
    let result: Check
    try {
      const checked = this.#options.gate(source)
      const evidence = required(checked.evidence)
      const ok = checked.pass === true && (checked.branch === 'claim' || checked.branch === 'counterexample')
        && (!branch || checked.branch === branch)
      result = { pass: ok, branch: checked.branch, evidence }
    } catch (error) {
      result = { pass: false, evidence: 'gate unavailable: ' + String(error) }
    }
    this.#emit('candidate_check', hash, { stage, ...result })
    return result
  }

  add(source: string, author: string, notes: string): string {
    if (typeof source !== 'string' || Buffer.from(source, 'utf8').toString('utf8') !== source) {
      throw Error('invalid candidate encoding')
    }
    author = required(author)
    if (typeof notes !== 'string') throw Error('invalid provenance')
    const hash = sha(source)
    let entry = this.#entries.get(hash)
    const duplicate = !!entry
    if (!entry) {
      entry = { hash, source, origins: [], check: this.#check(source, hash, 'intake'), votes: new Map() }
      this.#entries.set(hash, entry)
    }
    entry.origins.push({ author, notes })
    this.#emit('candidate_submission', hash, { author, notes, duplicate, pass: entry.check.pass })
    if ([...entry.votes.values()].some(v => v.actor === author)) this.#invalidate(entry, 'reviewer_is_author')
    return hash
  }

  select(): Candidate | null {
    const eligible = (e: Entry) => e.check.pass && !e.invalid &&
      ![...e.votes.values()].some(v => v.decision === 'REJECT')
    if (!this.#selected || !eligible(this.#selected)) {
      const chosen = [...this.#entries.values()].find(eligible)
      if (!chosen) return null
      this.#selected = chosen
      this.#emit('candidate_selected', chosen.hash, { branch: chosen.check.branch, origins: chosen.origins })
    }
    const e = this.#selected
    if (e.invalid || !this.#intact(e)) return null
    return { hash: e.hash, source: e.source, branch: e.check.branch!,
      authors: [...new Set(e.origins.map(o => o.author))], notes: e.origins.map(o => o.notes) }
  }

  #current(hash: string): Entry {
    const e = this.#selected
    if (!e || e.invalid || hash !== e.hash) throw Error('no matching live candidate')
    return e
  }

  // Optional binding to a *dedicated* selected file, never to a mutable latest-draft slot.
  bind(hash: string, readSource: () => string): boolean {
    const e = this.#current(hash)
    if (e.readSource || e.votes.size) throw Error('bind once before review')
    e.readSource = readSource
    return this.#intact(e)
  }

  #invalidate(e: Entry, reason: string): false {
    e.invalid = reason
    this.#emit('candidate_invalidated', e.hash, { reason, revoked: [...e.votes.keys()] })
    e.votes.clear()
    return false
  }

  #intact(e: Entry): boolean {
    if (e.readSource) {
      let contents: string
      try { contents = e.readSource() }
      catch { return this.#invalidate(e, 'selected_file_unavailable') }
      if (contents !== e.source) return this.#invalidate(e, 'selected_bytes_changed')
    }
    return sha(e.source) === e.hash || this.#invalidate(e, 'candidate_hash_mismatch')
  }

  review(role: Role, actor: string, hash: string, decision: Decision, reason: string): boolean {
    const e = this.#current(hash)
    actor = required(actor)
    reason = required(reason)
    if (!roles.includes(role) || e.votes.has(role) || !['ACCEPT', 'REJECT'].includes(decision)) {
      throw Error('invalid or duplicate review')
    }
    if (role !== 'v1' && e.votes.get('v1')?.decision !== 'ACCEPT') throw Error('verification required first')
    if (e.origins.some(o => o.author === actor) || this.#options.excluded?.(actor)
      || [...e.votes.values()].some(v => v.actor === actor)) throw Error('independent participant required')
    if (!this.#intact(e)) return false
    const check = this.#check(e.source, hash, role, e.check.branch)
    if (!check.pass) return this.#invalidate(e, 'recheck_failed')
    if (!this.#intact(e)) return false
    const vote = { role, actor, decision, reason, evidence: check.evidence }
    this.#emit('candidate_review', hash, vote)
    e.votes.set(role, vote)
    return decision === 'ACCEPT'
  }

  finish() {
    const e = this.#selected
    const hash = e?.hash ?? null
    const outcome = (pass: boolean, reason: string, replay?: Check) => {
      const summary = {
        pass, reason, hash, branch: e?.check.branch ?? null,
        kernel: e?.check.pass ? 'pass' : 'not_run',
        reviews: Object.fromEntries(roles.map(role => [role, e?.votes.get(role)?.decision ?? 'not_run'])),
        replay: replay ? (replay.pass ? 'pass' : 'failed') : 'not_run'
      }
      this.#emit('candidate_outcome', hash, summary)
      return summary
    }
    if (!e) return outcome(false, this.#entries.size ? 'no_candidate_selected' : 'no_candidate')
    if (e.invalid || !this.#intact(e)) return outcome(false, e.invalid ?? 'invalid')
    for (const vote of e.votes.values()) {
      if (this.#options.excluded?.(vote.actor)) {
        this.#invalidate(e, 'reviewer_ineligible')
        return outcome(false, 'reviewer_ineligible')
      }
      if (vote.decision !== 'ACCEPT') return outcome(false, 'rejected')
    }
    if (!roles.every(role => e.votes.has(role))) return outcome(false, 'missing_review')
    const replay = this.#check(e.source, e.hash, 'replay', e.check.branch)
    if (!replay.pass) {
      this.#invalidate(e, 'replay_failed')
      return outcome(false, 'replay_failed', replay)
    }
    if (!this.#intact(e)) return outcome(false, 'invalid_after_replay', replay)
    return outcome(true, 'accepted', replay)
  }
}

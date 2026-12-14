import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export interface Dispatch {
  seat: string
  round: number
  key: string
  path: string
  input: unknown
  cost?: number
}

interface Identity {
  seat: string
  round: number
  key: string
  path: string
  inputHash: string
  cost: number
  epoch: number
  owner: string
  expiresAt: number
}

export interface Lease extends Identity {
  status: 'new' | 'resume' | 'done'
  checkpoint: unknown
  result: unknown
}

type Action = 'open' | 'claim' | 'resume' | 'heartbeat' | 'checkpoint' | 'release'
  | 'settle' | 'rejected' | 'save' | 'event' | 'pause' | 'unpause'

export interface JournalEvent {
  version: 1
  id: number
  previous: string | null
  digest: string
  at: number
  run: string
  actor: string
  action: Action
  kind: string
  remaining: number
  lease: Identity | null
  data: unknown
}

type Options = { ttlMs?: number, now?: () => number, owner?: string }
type Row = { body: string, digest: string }

function json(value: unknown): string {
  const body = JSON.stringify(value, (_, item: unknown) => {
    if (typeof item === 'number' && !Number.isFinite(item)) throw new Error('non-finite journal value')
    return item
  })
  if (body === undefined) throw new Error('expected a JSON value')
  return body
}

function hash(body: string): string {
  return createHash('sha256').update(body).digest('hex')
}

function parse(row: Row): JournalEvent {
  if (hash(row.body) !== row.digest) throw new Error('journal digest mismatch')
  return { ...JSON.parse(row.body), digest: row.digest }
}

function natural(n: number, min = 0): number {
  if (!Number.isSafeInteger(n) || n < min) throw new Error('invalid journal integer')
  return n
}

function required(value: string): string {
  if (typeof value !== 'string' || !value.trim() || value.includes('\0')) throw new Error('invalid journal identifier')
  return value
}

// One DB per run. All durable state, including budget debits, is derived from
// immutable records. Never hold the SQLite write lock across a Mini API call.
export class Journal {
  private readonly db: DatabaseSync
  private readonly run: string
  private readonly owner: string
  private readonly now: () => number
  private readonly ttl: number
  private stateVersion = 0

  constructor(dbPath: string, run: string, budget: number, options: Options = {}) {
    this.run = required(run)
    this.owner = required(options.owner ?? randomUUID())
    this.now = options.now ?? Date.now
    this.ttl = natural(options.ttlMs ?? 120_000, 1)
    natural(budget)
    mkdirSync(dirname(required(dbPath)), { recursive: true, mode: 0o700 })
    this.db = new DatabaseSync(dbPath)
    try {
      this.db.exec('PRAGMA busy_timeout=10000; PRAGMA synchronous=FULL')
      this.atomic(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS entries(
            id INTEGER PRIMARY KEY, body TEXT NOT NULL, digest TEXT NOT NULL,
            action TEXT GENERATED ALWAYS AS (json_extract(body,'$.action')),
            key TEXT GENERATED ALWAYS AS (json_extract(body,'$.lease.key')),
            seat TEXT GENERATED ALWAYS AS (json_extract(body,'$.lease.seat')),
            round INTEGER GENERATED ALWAYS AS (json_extract(body,'$.lease.round'))
          ) STRICT;
          CREATE UNIQUE INDEX IF NOT EXISTS request ON entries(key) WHERE action='claim';
          CREATE UNIQUE INDEX IF NOT EXISTS turn ON entries(seat,round) WHERE action='claim';
          CREATE UNIQUE INDEX IF NOT EXISTS settlement ON entries(key) WHERE action='settle';
          CREATE INDEX IF NOT EXISTS byKey ON entries(key,id);
          CREATE INDEX IF NOT EXISTS byAction ON entries(action,id);
          CREATE TRIGGER IF NOT EXISTS immutable_update BEFORE UPDATE ON entries
            BEGIN SELECT RAISE(ABORT,'append only'); END;
          CREATE TRIGGER IF NOT EXISTS immutable_delete BEFORE DELETE ON entries
            BEGIN SELECT RAISE(ABORT,'append only'); END;
        `)
        const first = this.events()[0]
        if (!first) this.append('open', { budget }, null, budget)
        else if (first.run !== run || first.action !== 'open' || first.remaining !== budget) {
          throw new Error('frozen run or budget mismatch')
        }
      })
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  private atomic<T>(write: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = write()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private latest(where = '1', ...args: (string | number)[]): JournalEvent | null {
    const row = this.db.prepare('SELECT body,digest FROM entries WHERE ' + where + ' ORDER BY id DESC LIMIT 1')
      .get(...args) as Row | undefined
    return row ? parse(row) : null
  }

  private time(): number {
    return Math.max(natural(this.now()), this.latest()?.at ?? 0)
  }

  private append(action: Action, data: unknown, lease: Identity | null = null,
    remaining = this.remaining(), kind: string = action, at = this.time()): JournalEvent {
    const last = this.latest()
    const id = (last?.id ?? 0) + 1
    const body = json({ version: 1, id, previous: last?.digest ?? null, at,
      run: this.run, actor: this.owner, action, kind, remaining, lease, data })
    const digest = hash(body)
    this.db.prepare('INSERT INTO entries(id,body,digest) VALUES (?,?,?)').run(id, body, digest)
    return parse({ body, digest })
  }

  events(): JournalEvent[] {
    const rows = this.db.prepare('SELECT body,digest FROM entries ORDER BY id').all() as Row[]
    let prev: string | null = null
    return rows.map((row, i) => {
      const e = parse(row)
      if (e.id !== i + 1 || e.previous !== prev || e.run !== this.run || e.version !== 1) {
        throw new Error('journal chain or run mismatch')
      }
      prev = e.digest
      return e
    })
  }

  remaining(): number { return this.latest()!.remaining }

  event(kind: string, data: unknown): JournalEvent {
    return this.atomic(() => this.append('event', data, null, this.remaining(), required(kind)))
  }

  pause(reason: string): void { this.atomic(() => this.append('pause', required(reason))) }
  unpause(reason: string): void { this.atomic(() => this.append('unpause', required(reason))) }

  private current(key: string): JournalEvent | null {
    return this.latest("key=? AND action IN ('claim','resume','heartbeat','checkpoint','release','settle')", key)
  }

  claim(request: Dispatch): Lease {
    const { seat, round, key, path, input, cost = 1 } = request
    required(seat)
    required(key)
    required(path)
    natural(round)
    natural(cost, 1)
    const inputHash = hash(json(input))
    return this.atomic(() => {
      const prior = this.current(key)
      const old = prior?.lease
      const at = this.time()
      if (old && (old.seat !== seat || old.round !== round || old.inputHash !== inputHash
        || old.cost !== cost || old.path !== path)) throw new Error('request identity or input mismatch')
      if (!old && this.latest("seat=? AND round=? AND action='claim'", seat, round)) {
        throw new Error('turn already bound to another request')
      }
      const snapshot = old ? this.latest("key=? AND action='checkpoint'", key) : null
      const checkpoint = snapshot?.data ?? null
      if (old && prior?.action === 'settle') return { ...old, status: 'done', checkpoint, result: prior.data }
      if (old && prior?.action !== 'release' && old.expiresAt > at) throw new Error('active lease')
      if (this.latest("action IN ('pause','unpause')")?.action === 'pause') throw new Error('dispatch paused')
      const remaining = this.remaining() - (old ? 0 : cost)
      if (remaining < 0) throw new Error('budget exhausted')
      const lease = { seat, round, key, path, inputHash, cost, owner: this.owner,
        epoch: (old?.epoch ?? 0) + 1, expiresAt: natural(at + this.ttl) }
      this.append(old ? 'resume' : 'claim', { prior: prior?.id ?? null, checkpoint: snapshot?.id ?? null },
        lease, remaining, old ? 'resume' : 'claim', at)
      return { ...lease, status: old ? 'resume' : 'new', checkpoint, result: null }
    })
  }

  private write(token: Lease, action: 'heartbeat' | 'checkpoint' | 'settle' | 'release' | 'save', data: unknown): void {
    // Commit the denial before throwing, so an expired writer leaves audit evidence.
    const accepted = this.atomic(() => {
      const prior = this.current(token.key)
      const live = prior?.lease
      const at = this.time()
      if (!live || live.owner !== this.owner || live.owner !== token.owner || live.epoch !== token.epoch ||
        live.inputHash !== token.inputHash || live.seat !== token.seat || live.round !== token.round ||
        live.path !== token.path || live.cost !== token.cost || live.expiresAt <= at ||
        prior?.action === 'release' || prior?.action === 'settle') {
        this.append('rejected', { action, key: token.key, epoch: token.epoch,
          current: prior?.id ?? null, payloadHash: hash(json(data)) })
        return false
      }
      if (action === 'save') this.saveState(data, live)
      else {
        const lease = action === 'heartbeat' ? { ...live, expiresAt: natural(at + this.ttl) } : live
        this.append(action, data, lease, this.remaining(), action, at)
      }
      return true
    })
    if (!accepted) throw new Error('stale or closed lease')
  }

  heartbeat(lease: Lease): void { this.write(lease, 'heartbeat', null) }
  checkpoint(lease: Lease, data: unknown): void { this.write(lease, 'checkpoint', data) }
  settle(lease: Lease, result: unknown): void { this.write(lease, 'settle', result) }
  release(lease: Lease, reason: string): void { this.write(lease, 'release', required(reason)) }

  private saveState(state: unknown, lease: Identity | null): void {
    if ((this.latest("action='save'")?.id ?? 0) !== this.stateVersion) throw new Error('stale controller state')
    this.stateVersion = this.append('save', state, lease).id
  }

  // Global controller snapshots use compare-and-swap. Workers can additionally
  // provide a lease for fencing. Per-turn recovery uses checkpoint() instead.
  save(state: unknown, lease?: Lease): void {
    if (lease) this.write(lease, 'save', state)
    else this.atomic(() => this.saveState(state, null))
  }

  load<T>(): T | null {
    const snapshot = this.latest("action='save'")
    this.stateVersion = snapshot?.id ?? 0
    return snapshot ? snapshot.data as T : null
  }

  close(): void { this.db.close() }
}

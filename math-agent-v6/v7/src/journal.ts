// Private append-only protocol journal. No Peri database access.
// The hash chain detects accidental drift, not replacement of the entire store.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {isDeepStrictEqual} from 'node:util'

export type Row<T> = {seq: number; at: number; key: string; prev: string; digest: string; event: T}
type Stored = Omit<Row<string>, 'event'> & {body: string; request: string}
type Guard<T> = (rows: Row<T>[], next: Row<T>) => void
const file = (dir: string) => join(dir, 'journal-v7.sqlite')
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const schema = `
  CREATE TABLE events(
    seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, key TEXT NOT NULL UNIQUE,
    prev TEXT NOT NULL, request TEXT NOT NULL, body TEXT NOT NULL, digest TEXT NOT NULL
  ) STRICT;
  CREATE TRIGGER immutable_update BEFORE UPDATE ON events
    BEGIN SELECT RAISE(ABORT, 'append only'); END;
  CREATE TRIGGER immutable_delete BEFORE DELETE ON events
    BEGIN SELECT RAISE(ABORT, 'append only'); END;`

// A rejected first transaction leaves an empty database with schema_version 0.
const fresh = (db: DatabaseSync) => db.prepare('PRAGMA schema_version').get()?.schema_version === 0

function encode(data: unknown): string {
  const text = JSON.stringify(data)
  assert(text !== undefined && isDeepStrictEqual(data, JSON.parse(text)), 'journal requires lossless JSON')
  return text
}

function identify(key: string) {
  assert(typeof key === 'string' && key.trim() && !key.includes('\0') && key.isWellFormed(), 'invalid journal key')
}

function digest(r: Omit<Stored, 'digest'>) {
  return hash(JSON.stringify(['math-v7', r.seq, r.at, r.key, r.prev, r.request, r.body]))
}

// Both queries must share a snapshot. AUTOINCREMENT records the high water
// mark, so even deleting only the last row cannot silently shorten the log.
function read<T>(db: DatabaseSync) {
  const entries = db.prepare('SELECT * FROM events ORDER BY seq').all() as Stored[]
  const mark = db.prepare("SELECT seq FROM sqlite_sequence WHERE name='events'").get()
  assert.equal(mark?.seq ?? 0, entries.length, 'journal high water mismatch')
  let head = '0', time = 0
  const rows = entries.map((r, index): Row<T> => {
    const {seq, at, key, prev, body} = r
    identify(key)
    assert(seq === index + 1 && prev === head, 'journal chain mismatch')
    assert(Number.isSafeInteger(at) && at >= time, 'journal time regression')
    assert(/^[a-f0-9]{64}$/.test(r.request) && digest(r) === r.digest, 'journal digest mismatch')
    head = r.digest
    time = at
    return {seq, at, key, prev, digest: head, event: JSON.parse(body)}
  })
  return {rows, entries}
}

export function history<T>(dir: string): Row<T>[] {
  if (!existsSync(file(dir))) return []
  const db = new DatabaseSync(file(dir), {readOnly: true})
  try {
    db.exec('PRAGMA busy_timeout=10000; BEGIN')
    return fresh(db) ? [] : read<T>(db).rows
  } finally {
    db.close()
  }
}

// prepare and guard run synchronously under a write lock. Reserve before
// external work and commit its receipt separately; never send from a callback.
function commit<T>(dir: string, key: string, request: string,
                   prepare: (rows: Row<T>[], at: number) => T, guard?: Guard<T>): Row<T> {
  identify(key)
  mkdirSync(dir, {recursive: true, mode: 0o700})
  const db = new DatabaseSync(file(dir))
  try {
    db.exec('PRAGMA busy_timeout=10000; PRAGMA synchronous=FULL; BEGIN IMMEDIATE')
    if (fresh(db)) db.exec(schema)
    const {rows, entries} = read<T>(db)
    const old = entries.find(r => r.key === key)
    if (old) {
      assert.equal(old.request, request, 'journal input conflict')
      db.exec('COMMIT')
      return rows[old.seq - 1]!
    }
    const at = Date.now()
    assert(Number.isSafeInteger(at) && at >= (entries.at(-1)?.at ?? 0), 'journal time regression')
    const seq = entries.length + 1, prev = entries.at(-1)?.digest ?? '0'
    const body = encode(prepare(rows, at))
    const sum = digest({seq, at, key, prev, request, body})
    const next: Row<T> = {seq, at, key, prev, digest: sum, event: JSON.parse(body)}
    if (guard) {
      const result: unknown = guard(rows, structuredClone(next))
      assert(!(result instanceof Promise), 'journal guard must be synchronous')
    }
    db.prepare('INSERT INTO events(seq,at,key,prev,request,body,digest) VALUES(?,?,?,?,?,?,?)')
      .run(seq, at, key, prev, request, body, sum)
    db.exec('COMMIT')
    return next
  } finally {
    // Closing also rolls back any transaction interrupted by a callback.
    db.close()
  }
}

export function append<T>(dir: string, key: string, event: T, guard: Guard<T>): Row<T> {
  const body = encode(event)
  return commit<T>(dir, key, hash('append:' + body), () => JSON.parse(body), guard)
}

// Idempotency binds the submitted input, not the derived response.
export function transact<T>(dir: string, key: string, input: unknown,
                            prepare: (rows: Row<T>[], at: number) => T): Row<T> {
  return commit<T>(dir, key, hash('transact:' + encode(input)), prepare)
}

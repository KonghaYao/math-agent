import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
import { Journal, type Lease } from '../../src/lab/fusion/journal.ts'

const request = { seat: 'H1', round: 1, key: 'req1', path: '/private/request1', input: { prompt: 'x' }, cost: 2 }
const native = { session: 'session1', turn: 'turn1', phase: 'waiting' }

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(process.cwd(), '.fusion-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return join(dir, 'journal.db')
}

test('R01 expired owner and simultaneous processes recover one checkpoint and settle once', async t => {
  const db = fixture(t)
  let time = 0
  const old = new Journal(db, 'run1', 2, { now: () => time, ttlMs: 10 })
  const token = old.claim(request)
  assert.equal(token.status, 'new')
  old.checkpoint(token, native)
  time = 9
  old.heartbeat(token)
  time = 11
  assert.throws(() => old.claim(request), /active lease/)
  time = 19
  assert.throws(() => old.checkpoint(token, { session: 'wrong' }), /stale/)

  const url = new URL('../../src/lab/fusion/journal.ts', pathToFileURL(process.argv[1]!)).href
  const child = `
    import { Journal } from ${JSON.stringify(url)}
    const j = new Journal(process.argv[1], 'run1', 2, { now: () => 19 })
    try {
      console.log(JSON.stringify(j.claim(${JSON.stringify(request)})))
    } catch (error) {
      if (!error.message.includes('active lease')) throw error
      console.log('null')
    } finally { j.close() }
  `
  const replies = await Promise.all(Array.from({ length: 5 }, async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', child, db])
    return JSON.parse(stdout) as Lease | null
  }))
  const winners = replies.filter((v): v is Lease => v !== null)
  assert.equal(winners.length, 1)
  const winner = winners[0]!
  assert.equal(winner.status, 'resume')
  assert.equal(winner.epoch, 2)
  assert.deepEqual(winner.checkpoint, native)
  assert.equal(winner.path, token.path)
  assert.equal(winner.key, token.key)
  assert.equal(winner.inputHash, token.inputHash)
  const current = new Journal(db, 'run1', 2, { now: () => time, owner: winner.owner })
  assert.throws(() => old.settle(token, 'late'), /stale/)
  assert.throws(() => old.save({ bad: true }, token), /stale/)
  current.settle(winner, { verified: true })
  assert.throws(() => current.settle(winner, 'again'), /closed/)
  old.close()
  current.close()

  const replay = new Journal(db, 'run1', 2)
  const done = replay.claim(request)
  assert.equal(done.status, 'done')
  assert.deepEqual(done.result, { verified: true })
  assert.equal(replay.remaining(), 0)
  const log = replay.events()
  assert.equal(log.filter(e => e.action === 'claim').length, 1)
  assert.equal(log.filter(e => e.action === 'resume').length, 1)
  assert.equal(log.filter(e => e.action === 'settle').length, 1)
  assert.equal(log.filter(e => e.action === 'rejected').length, 4)
  replay.close()
})

test('R01 interrupted dispatch preserves identity, input, paused state and budget', t => {
  const db = fixture(t)
  const a = new Journal(db, 'run1', 3)
  const lease = a.claim(request)
  a.checkpoint(lease, native)
  a.release(lease, 'gateway timeout')
  a.pause('maintenance')
  a.close()
  assert.throws(() => new Journal(db, 'run1', 4), /budget/)
  assert.throws(() => new Journal(db, 'other', 3), /run/)
  const b = new Journal(db, 'run1', 3)
  assert.throws(() => b.claim(request), /paused/)
  b.unpause('resumed')
  for (const change of [{ key: 'other' }, { input: { prompt: 'z' } }, { seat: 'H2' },
    { round: 2 }, { cost: 1 }, { path: '/other' }]) {
    assert.throws(() => b.claim({ ...request, ...change }), /mismatch|bound/)
  }
  const next = b.claim(request)
  assert.deepEqual(next.checkpoint, native)
  b.settle(next, 'ok')
  assert.throws(() => b.claim({ ...request, round: 2, key: 'req2' }), /budget/)
  assert.equal(b.remaining(), 1)
  b.close()
})

test('controller state is versioned and custom events cannot impersonate internal operations', t => {
  const db = fixture(t)
  const a = new Journal(db, 'run1', 2)
  const b = new Journal(db, 'run1', 2)
  assert.equal(b.load(), null)
  a.save({ round: 1 })
  b.event('save', { round: 99 })
  assert.throws(() => b.save({ round: 0 }), /stale controller/)
  assert.deepEqual(b.load(), { round: 1 })
  b.save({ round: 2 })
  assert.deepEqual(a.load(), { round: 2 })
  a.close()
  b.close()
  const raw = new DatabaseSync(db)
  assert.throws(() => raw.exec('UPDATE entries SET digest = 0'), /append only/)
  assert.throws(() => raw.exec('DELETE FROM entries'), /append only/)
  raw.exec("DROP TRIGGER immutable_update; UPDATE entries SET digest = 'tamper' WHERE id=2")
  raw.close()
  assert.throws(() => new Journal(db, 'run1', 2), /digest mismatch/)
})

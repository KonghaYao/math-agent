import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {mkdtempSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {test, type TestContext} from 'node:test'
import {promisify} from 'node:util'
import {append, history, transact} from '../src/journal.ts'

function directory(t: TestContext) {
  const dir = mkdtempSync('.test-v7-journal-')
  t.after(() => rmSync(dir, {force: true, recursive: true}))
  return dir
}

test('journal: bind derived receipts to exact input, replay without recomputing', t => {
  const dir = directory(t)
  const receipt = transact<{issued:number}>(dir, 'request', {id: 1}, (rows, at) => {
    assert.deepEqual(rows, [])
    return {issued: at}
  })
  assert.equal(receipt.at, receipt.event.issued)
  const next = append(dir, 'settle', {status: 'partial'}, (rows, row) => {
    assert.deepEqual(rows, [receipt])
    assert.equal(row.prev, receipt.digest)
    assert.equal(row.seq, 2)
    assert(row.at >= receipt.at)
  })
  assert.deepEqual(transact(dir, 'request', {id: 1}, () => assert.fail()), receipt)
  assert.deepEqual(append(dir, 'settle', next.event, () => assert.fail()), next)
  assert.throws(() => transact(dir, 'request', {id: 2}, () => assert.fail()), /input conflict/)
  assert.throws(() => append(dir, 'settle', {status: 'pass'}, () => assert.fail()), /input conflict/)
  assert.throws(() => append(dir, 'request', {id: 1}, () => assert.fail()), /input conflict/)
  assert.deepEqual(history(dir), [receipt, next])
})

test('journal: failed preparations/guards and time rollback leave no event', t => {
  const dir = directory(t)
  const fail = () => { throw Error('reject') }
  assert.deepEqual(history(dir), [])
  assert.throws(() => append(dir, 'a', 3, fail), /reject/)
  assert.deepEqual(history(dir), [])
  const first = append(dir, 'a', 1, () => {})
  assert.throws(() => transact(dir, 'b', {}, fail), /reject/)
  assert.throws(() => append(dir, 'b', 4, fail), /reject/)
  assert.throws(() => append(dir, 'b', 5, async () => {}), /synchronous/)
  assert.throws(() => transact(dir, 'b', {}, () => ({miss: undefined})), /lossless JSON/)
  assert.throws(() => transact(dir, 'c', {n: Infinity}, () => 0), /lossless JSON/)
  assert.throws(() => append(dir, ' ', 1, () => {}), /invalid journal key/)
  t.mock.method(Date, 'now', () => first.at - 1)
  assert.throws(() => append(dir, 'b', 2, () => assert.fail()), /time regression/)
  assert.deepEqual(history(dir), [first])
})

test('journal: reject sqlite writes, altered event, digest mismatch and tail deletion', t => {
  for (const [mutation, expected] of [
    ["DROP TRIGGER immutable_update; UPDATE events SET body='1' WHERE seq=2", /digest mismatch/],
    ["DROP TRIGGER immutable_update; UPDATE events SET request=lower(hex(zeroblob(32))) WHERE seq=1", /digest mismatch/],
    ["DROP TRIGGER immutable_update; UPDATE events SET prev='0' WHERE seq=2", /chain mismatch/],
    ['DROP TRIGGER immutable_update; UPDATE events SET at=0 WHERE seq=2', /time regression/],
    ['DROP TRIGGER immutable_delete; DELETE FROM events WHERE seq=2', /high water/],
  ] as const) {
    const dir = directory(t)
    append(dir, 'a', 1, () => {})
    append(dir, 'b', 2, () => {})
    const db = new DatabaseSync(join(dir, 'journal-v7.sqlite'))
    try {
      assert.throws(() => db.exec('DELETE FROM events'), /append only/)
      assert.throws(() => db.exec("UPDATE events SET body='3'"), /append only/)
      db.exec(mutation)
    } finally {
      db.close()
    }
    assert.throws(() => history(dir), expected)
    assert.throws(() => append(dir, 'c', 3, () => assert.fail()), expected)
  }
})

test('journal: process contention cannot spend the last reservation twice', async t => {
  const dir = directory(t)
  const src = `
    import {transact} from ${JSON.stringify(new URL('../src/journal.ts', import.meta.url).href)}
    const [dir,key] = process.argv.slice(1)
    try {
      transact(dir, key, {cost: 1}, rows => {
        if (rows.length) throw Error('full')
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50)
        return {cost: 1}
      })
      console.log('ok')
    } catch (e) {
      if (e.message !== 'full') throw e
      console.log('full')
    }
  `
  const replies = await Promise.all(['a', 'b'].map(key =>
    promisify(execFile)(process.execPath, ['--input-type=module', '-e', src, dir, key])))
  assert.deepEqual(replies.map(r => r.stdout.trim()).sort(), ['full', 'ok'])
  assert.equal(history(dir).length, 1)
})

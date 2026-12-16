import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync,
  writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { verifyBase } from '../src/base.ts'

const root = resolve(process.env.V7_TEST_BASE ?? join(import.meta.dirname, '../..'))
const blind = 'Math-Agent-v6-Blind.zip'
const original = 'original/math-v4-fusion-20261211(1).zip'
const manifest = readFileSync(join(root, 'SHA256SUMS'), 'utf8').trimEnd().split('\n')
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

test('verify every listed byte and distinguish a checkout from a full release', () => {
  const absent = [blind, original].filter(path => !existsSync(join(root, path)))
  const report = verifyBase(root)
  assert.deepEqual(report, {
    verified: manifest.length - absent.length, absent, originalVerified: !absent.includes(original)
  })
  if (absent.length) assert.throws(() => verifyBase(root, true), /Missing release archive/)
  else assert.deepEqual(verifyBase(root, true), report)
})

test('an appended release cannot edit ancestry, hide a ZIP, or drop the transport pin', t => {
  const dir = mkdtempSync(join(tmpdir(), 'math-v7-base-'))
  t.after(() => rmSync(dir, {recursive: true, force: true}))
  const fork = join(dir, 'project')
  const copy = (path: string) => {
    mkdirSync(dirname(join(fork, path)), {recursive: true})
    copyFileSync(join(root, path), join(fork, path), constants.COPYFILE_FICLONE)
  }
  for (const path of ['../v4/src/mini/src/transport.ts', '../v4/package-lock.json']) copy(path)
  const rows = manifest.slice(0, 637)
  for (const line of rows) {
    const path = line.slice(66)
    if (path !== original && path !== blind) copy(path)
  }
  const save = (path: string, data: string | Buffer) => {
    mkdirSync(dirname(join(fork, path)), {recursive: true})
    writeFileSync(join(fork, path), data)
    return digest(data) + '  ' + path
  }
  const sums = (records: string[]) => save('SHA256SUMS', records.join('\n') + '\n')
  const old = readFileSync(join(root, 'PROGRESS.md')).subarray(0, 7012)
  const idx = rows.findIndex(l => l.endsWith('  PROGRESS.md'))
  rows[idx] = save('PROGRESS.md', old.toString() + '\nAdditional record.\n')
  rows.push(save('code/scripts/fusion-v7.ts', '// entry'), save('v7/src/base.ts', '// source'))
  sums(rows)
  assert.equal(verifyBase(fork).verified, rows.length - 2)
  assert.throws(() => verifyBase(fork, true), /Missing release archive/)
  for (const path of [blind, original]) {
    save(path, 'wrong archive')
    assert.throws(() => verifyBase(fork), /Digest mismatch/)
    rmSync(join(fork, path))
  }
  const withoutV7 = rows.slice(0,637)
  withoutV7[idx] = save('PROGRESS.md', old)
  sums(withoutV7)
  assert.throws(() => verifyBase(fork), /Missing v7 manifest rows/)
  save('PROGRESS.md', old.toString() + '\nAdditional record.\n')
  sums(rows.slice(1))
  assert.throws(() => verifyBase(fork), /manifest drift/)
  sums([...rows, rows.at(-1)!])
  assert.throws(() => verifyBase(fork), /Duplicate path/)
  sums([...rows, digest('') + '  v7/../escape'])
  assert.throws(() => verifyBase(fork), /Unsafe manifest path/)
  const changed = [...rows]
  changed[idx] = save('PROGRESS.md', 'rewritten')
  sums(changed)
  assert.throws(() => verifyBase(fork), /progress overwritten/)
  sums(rows)
  save('PROGRESS.md', old.toString() + '\nAdditional record.\n')
  save('v7/src/base.ts', 'edited source')
  assert.throws(() => verifyBase(fork), /Digest mismatch: v7/)
  save('v7/src/base.ts', '// source')
  for (const path of ['../v4/package-lock.json', '../v4/src/mini/src/transport.ts']) {
    save(path, 'changed')
    assert.throws(() => verifyBase(fork), /Changed v4/)
    copy(path)
  }
})

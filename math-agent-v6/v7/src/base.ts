// Pin the parent tree independently of the editable v7 manifest. GitHub
// excludes two archives. Their absence is explicit and never a hash waiver.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const parent = '904ffdd4389f4ae6226336e1e13d739870890b0a8f5fa0f3c82f20651edfb98a'
const progress = '12dbc9586417eba04ca1b0fce9e7775458b0e4b9b7a4ef1f291f224b4fe85377'
const original = 'original/math-v4-fusion-20261211(1).zip'
const blind = 'Math-Agent-v6-Blind.zip'
const entry = 'code/scripts/fusion-v7.ts'
const parentCount = 637
const pins = {
  'src/mini/src/transport.ts': 'ccfa97b248c07ed3806e279c9d1702d0084040791cd416f4df89f4359d7941af',
  'package-lock.json': '1339225d2e258e8cf1c2a0b084cd0cd6aa3122849f0c1f8f536b0eec45d41926'
}
const sha = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')

// Check every component before reading. A dangling link is not an absent ZIP.
function file(root: string, path: string, optional = false): Buffer | undefined {
  assert(lstatSync(root).isDirectory(), 'Invalid base directory')
  const parts = path.split('/')
  let name = root
  for (const [i, segment] of parts.entries()) {
    assert(segment && segment !== '..' && segment !== '.' && !/[\\:\p{C}]/u.test(segment), 'Unsafe manifest path')
    name = join(name, segment)
    const stat = lstatSync(name, {throwIfNoEntry: false})
    if (optional && !stat && i === parts.length - 1) return
    assert(i === parts.length - 1 ? stat?.isFile() : stat?.isDirectory(), 'Missing or unsafe file: ' + path)
  }
  return readFileSync(name)
}

export function verifyBase(root: string, requireZip = false) {
  assert(isAbsolute(root) && typeof requireZip === 'boolean', 'Expected absolute base path and boolean ZIP policy')
  root = resolve(root)
  const data = file(root, 'SHA256SUMS')!
  const text = data.toString('utf8')
  assert(data.equals(Buffer.from(text)) && text.endsWith('\n'), 'Invalid SHA256SUMS')
  const lines = text.slice(0, -1).split('\n')
  const prior = lines.slice(0, parentCount).map(line =>
    line.replace(/^[0-9a-f]{64}  PROGRESS\.md$/, progress + '  PROGRESS.md'))
  assert.equal(sha(prior.join('\n') + '\n'), parent, 'Cumulative v6 manifest drift')
  const patched = lines.length > parentCount
  if (!patched) {
    assert.equal(sha(data), parent, 'Incomplete v7 manifest')
    assert(!lstatSync(join(root,entry),{throwIfNoEntry:false}) &&
      !lstatSync(join(root,'v7'),{throwIfNoEntry:false}), 'Missing v7 manifest rows')
  }

  const files = new Map<string, string>()
  for (const [index, line] of lines.entries()) {
    const m = /^([a-f0-9]{64})  (.+)$/.exec(line)
    assert(m, 'Invalid manifest row')
    const [, expected, path] = m
    assert(!files.has(path), 'Duplicate path: ' + path)
    if (index >= parentCount) assert(path === entry || path === 'history/2026-12-16-v7.json' || path.startsWith('v7/'), 'Unexpected addition: ' + path)
    files.set(path, expected)
  }
  const v4 = join(dirname(root), 'v4')
  for (const [path, expected] of Object.entries(pins)) {
    assert.equal(sha(file(v4, path)!), expected, 'Changed v4/' + path)
  }

  const absent: string[] = []
  for (const [path, expected] of files) {
    const bytes = file(root, path, path === original || path === blind)
    if (!bytes) { absent.push(path); continue }
    assert.equal(sha(bytes), expected, 'Digest mismatch: ' + path)
    if (path === 'PROGRESS.md') {
      assert.equal(sha(bytes.subarray(0, 7012)), progress, 'Original progress overwritten')
    }
  }
  if (patched) {
    assert(files.has(entry) && files.has('v7/src/base.ts'), 'Incomplete v7 manifest')
    // An omitted source file must not silently escape verification.
    for (const name of readdirSync(join(root, 'v7/src'))) {
      assert(files.has('v7/src/' + name), 'Unlisted v7 source: ' + name)
    }
  }
  assert(!requireZip || !absent.length, 'Missing release archive(s): ' + absent.join(', '))
  return {verified: files.size - absent.length, absent, originalVerified: !absent.includes(original)}
}

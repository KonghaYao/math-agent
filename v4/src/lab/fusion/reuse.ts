import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { freezeLeanInputs, screen, type LeanOptions } from './lean.ts'
import { materialDigest, type Material } from './materials.ts'

type Use = { id: string, digest: string, declaration: string }
type Row = { file: number, name: string, start: number, stop: number, uses: string[] }

// Only the controller's numeric file count enters executable source. The
// received artifacts are parsed as data, without evaluation or elaboration.
// Work.olean supplies the kernel terms. Eliminate dead lets and beta-redexes
// before looking up direct body dependencies in the receiving module.
function audit(count: number) {
  return `import Lean
import Work
open Lean
run_meta do
  let env ← getEnv
  let some idx := env.header.moduleNames.idxOf? \`Work | throwError "missing module"
  let mut rows : Array Json := #[]
  for i in [0:${count}] do
    let file := if i == 0 then "Work.lean" else "Input" ++ toString i ++ ".txt"
    let parsed ← Parser.testParseFile env file
    for cmd in parsed.raw[1].getArgs do
      unless cmd.isOfKind \`\`Lean.Parser.Command.declaration do continue
      let name := cmd[1][1][0].getId
      if name.isAnonymous then continue
      let some span := cmd.getRange? | throwError "missing declaration range"
      let mut deps : Array Name := #[]
      if i == 0 then
        unless env.getModuleIdxFor? name == some idx do throwError "foreign declaration"
        let some value := (env.find? name).bind (·.value?) | throwError "missing definition"
        let cleaned ← Core.transform value (pre := fun e => do
          if let .letE _ _ rhs b _ := e then return .visit (b.instantiate1 rhs)
          if e.isHeadBetaTarget then return .visit e.headBeta
          return .continue)
        deps := cleaned.getUsedConstants.filter (fun n => env.getModuleIdxFor? n == some idx)
      rows := rows.push <| Json.mkObj [
        ("file", toJson i), ("name", toJson name.toString), ("uses", toJson (deps.map Name.toString)),
        ("start", toJson span.start.byteIdx), ("stop", toJson span.stop.byteIdx)]
  IO.println (toJson rows).compress
`
}

// Lean reports UTF-8 positions after CRLF conversion. Restore the byte offsets
// in the original file, preserving even internal line endings in the match.
function offsets(source: Buffer) {
  if (!source.includes(13)) return
  const positions = new Uint32Array(source.length + 1)
  let normal = 0
  for (let i = 0; i < source.length; i++) {
    positions[normal++] = i
    if (source[i] === 13 && source[i + 1] === 10) i++
  }
  positions[normal] = source.length
  return positions.subarray(0, normal + 1)
}

function match(rows: Row[], sources: Buffer[], materials: readonly Material[]): Use[] {
  const maps = sources.map(offsets)
  const fromWork = new Map<string, Row>()
  const origins = new Map<string, Row[]>()
  for (const row of rows) {
    const bytes = sources[row.file]
    if (!bytes || !Number.isSafeInteger(row.file) || !Number.isSafeInteger(row.start) ||
        !Number.isSafeInteger(row.stop) || row.start < 0 || row.start >= row.stop || row.stop > bytes.length ||
        !row.name || typeof row.name !== 'string' || !Array.isArray(row.uses)) return []
    const map = maps[row.file]
    if (map) {
      if (row.stop >= map.length) return []
      row.start = map[row.start]!
      row.stop = map[row.stop]!
    }
    if (row.file === 0) {
      if (fromWork.has(row.name)) return []
      fromWork.set(row.name, row)
    } else {
      const prior = origins.get(row.name) ?? []
      prior.push(row)
      origins.set(row.name, prior)
    }
  }
  const used = new Set<string>()
  for (const row of fromWork.values()) {
    // An internal edge between two copied declarations is not a handoff.
    if (!origins.has(row.name)) for (const name of row.uses) used.add(name)
  }
  const found: Use[] = []
  const slice = (r: Row) => sources[r.file]!.subarray(r.start, r.stop)
  for (const [name, work] of fromWork) {
    if (!used.has(name)) continue
    const exact = origins.get(name)?.filter(r => slice(work).equals(slice(r)))
    if (exact?.length !== 1) continue
    const material = materials[exact[0]!.file - 1]!
    found.push({ id: material.id, digest: materialDigest(material.body), declaration: name })
  }
  return found
}

/** Pass only the authorized delivery history predating this check. No match
 * certifies mathematical necessity. The evidence is a direct compiled edge
 * from a new named declaration to an unambiguous byte-identical declaration. */
export function traceReuse(options: LeanOptions, body: string, received: readonly Material[]): Use[] {
  try {
    screen(body, false)
    if (!received.length || new Set(received.map(m => m.id)).size !== received.length) return []
    const materials = received.filter(m => m.id.trim() && !m.withdrawn && m.body.trim())
    if (!materials.length) return []
    const sources = [Buffer.from(body)]
    for (const m of materials) {
      // Material may be a fragment without an import. Never grant it broader
      // syntax than the submitted file, even though we only parse it.
      try { screen(m.body, false) } catch { screen('import Problem\n' + m.body, false) }
      sources.push(Buffer.from(m.body))
    }
    const frozen = freezeLeanInputs(options)
    frozen.verify()
    mkdirSync(frozen.base, { recursive: true, mode: 0o700 })
    const dir = mkdtempSync(join(frozen.base, 'reuse-'))
    try {
      const write = (file: string, data: string | Buffer) =>
        writeFileSync(join(dir, file), data, { flag: 'wx', mode: 0o600 })
      write('Problem.lean', frozen.problem)
      write('lean-toolchain', frozen.pin)
      sources.forEach((bytes, i) => write(i ? 'Input' + i + '.txt' : 'Work.lean', bytes))
      write('Audit.lean', audit(sources.length))
      const run = (...args: string[]) => {
        const result = spawnSync(frozen.exe, args, {
          cwd: dir, timeout: 30000, killSignal: 'SIGKILL', encoding: 'utf8', maxBuffer: 1024 * 1024,
          env: { PATH: process.env.PATH, HOME: process.env.HOME, ELAN_HOME: process.env.ELAN_HOME,
            LEAN_PATH: dir, LANG: 'C.UTF-8', TMPDIR: dir }
        })
        if (result.status !== 0 || result.signal || result.error) throw Error('reuse audit failed')
        return result.stdout
      }
      if (!/^Lean \(version 4\.24\.0(?:[, )]|$)/.test(run('--version'))) return []
      run('-o', 'Problem.olean', 'Problem.lean')
      run('-o', 'Work.olean', 'Work.lean')
      const rows: Row[] = JSON.parse(run('Audit.lean'))
      frozen.verify()
      return match(rows, sources, materials)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  } catch {
    return []
  }
}

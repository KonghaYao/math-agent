// Run at the research root. Only public/Problem.lean contributes to the registry.
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex')
const identifier = /(?:[\p{L}_][\p{L}\p{M}\p{N}_'!?]*|«[^»]*»)/uy
const literal = /"(?:\\[\s\S]|[^"\\])*"/uy
const number = /[0-9]+/y

// Conservative syntactic screen for the archive's Lean subset. Keep strings,
// operators and numbers. Consistent identifier substitutions preserve the key.
export function shape(source: string) {
  const tokens: (string | number)[] = []
  const names = new Map<string, number>()
  for (let i = 0; i < source.length;) {
    if (/\s/.test(source[i])) { i++; continue }
    if (source.startsWith('--', i)) {
      while (i < source.length && !/[\r\n]/.test(source[i])) i++
      continue
    }
    if (source.startsWith('/-', i)) {
      let depth = 1
      i += 2
      while (depth && i < source.length) {
        if (source.startsWith('/-', i)) { depth++; i += 2 }
        else if (source.startsWith('-/', i)) { depth--; i += 2 }
        else i++
      }
      if (depth) throw Error('unterminated Lean comment')
      continue
    }
    identifier.lastIndex = literal.lastIndex = number.lastIndex = i
    const name = identifier.exec(source)?.[0]
    if (name) {
      if (!names.has(name)) names.set(name, names.size)
      tokens.push(names.get(name)!)
      i += name.length
      continue
    }
    const atom = literal.exec(source)?.[0] ?? number.exec(source)?.[0] ?? source[i]
    if (atom === '"' || atom === '«') throw Error('unterminated Lean literal or identifier')
    tokens.push(atom)
    i += atom.length
  }
  if (!tokens.length) throw Error('empty public statement')
  return sha(JSON.stringify(tokens))
}

function inventory(root: string, limit: number) {
  const rows: {id:number, path:string, sha256:string, shapeSha256:string}[] = []
  function walk(dir: string) {
    for (const entry of fs.readdirSync(path.join(root, dir), {withFileTypes:true})) {
      const name = entry.name
      if (name.startsWith('.') || ['private','work','packets','native-runs','node_modules'].includes(name)) continue
      const sub = path.join(dir, name)
      if (!/^\d+$/.test(name)) {
        if (entry.isDirectory()) walk(sub)
        continue
      }
      const id = Number(name)
      if (id > limit) continue
      if (entry.isSymbolicLink()) throw Error('linked case '+sub)
      if (!entry.isDirectory()) continue
      const pub = path.join(root, sub, 'public')
      const stat = fs.lstatSync(pub, {throwIfNoEntry:false})
      if (!stat) continue
      if (!stat.isDirectory()) throw Error('invalid public directory '+sub)
      const file = path.join(sub, 'public', 'Problem.lean')
      const full = path.join(root, file)
      const st = fs.lstatSync(full)
      if (!st.isFile() || st.nlink !== 1) throw Error('expected unlinked public file '+file)
      const bytes = fs.readFileSync(full)
      rows.push({id, path:file, sha256:sha(bytes), shapeSha256:shape(new TextDecoder('utf-8',{fatal:true}).decode(bytes))})
    }
  }
  walk('')
  return rows.sort((a,b)=>a.id-b.id || a.path.localeCompare(b.path))
}

export function screen(root:string, id:number) {
  if (!Number.isSafeInteger(id) || id < 1) throw Error('supply a positive case number')
  const rows = inventory(root,id)
  const candidates = rows.filter(x=>x.id===id)
  if (candidates.length !== 1) throw Error('expected exactly one public candidate for '+id)
  const candidate = candidates[0]
  const prior = rows.filter(x=>x.id<id)
  if (!prior.length) throw Error('no earlier public statements found')
  const matches = prior.filter(x=>x.shapeSha256===candidate.shapeSha256).map(x=>({
    path:x.path, kind:x.sha256===candidate.sha256?'exact':'normalized'
  }))
  return {
    format:1, candidate, prior, matches,
    decision: matches.length?'reject_duplicate':'pending_independent_topic_review',
    approved:false
  }
}

if (import.meta.main) {
  if (process.argv.length !== 3) throw Error('usage: node lab/fresh.ts CASE_NUMBER')
  const result = screen('.',Number(process.argv[2]))
  console.log(JSON.stringify(result,null,2))
  process.exitCode = result.matches.length ? 1 : 2
}

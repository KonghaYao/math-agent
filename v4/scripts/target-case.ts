// Public-only target detection for the V4 sweep. The archived Case 28 has no
// target declaration; Cases 29-36 declare a root `Target`; Case 37 declares
// `Claim` and `Counterexample`. This module never reads `.archive/<case>/private`
// or any sealed report. It only parses the mounted public Problem.lean.
import fs from 'node:fs'
import path from 'node:path'
import {sha256} from '../src/lab/coop/materials.ts'

export interface Declaration {
  name: string
  kind: string
  line: number
}

export type TargetKind = 'positive' | 'decision' | 'process-only'

export interface TargetInfo {
  caseId: number
  kind: TargetKind
  target: string | null
  targetDeclaration: Declaration | null
  targetSource: 'Case<NN>.Target' | 'root Target' | null
  declarations: Declaration[]
  claim: string | null
  counterexample: string | null
  processOnly: boolean
  reason: string
  source: 'public Problem.lean'
  sha256: string
}

const DECL =
  /^\s*(?:@\[[^\]]*\]\s*)?(?:private\s+|protected\s+|noncomputable\s+|partial\s+|unsafe\s+)*(def|theorem|lemma|abbrev|opaque|structure|inductive|class)\s+([A-Za-z_][\w'.]*)/

// Track only namespaces and sections. `end Foo` closes the matching section or
// namespace; a bare `end` closes the innermost one. This is enough for the
// archived public files and stays fail-closed: an ambiguous end simply pops.
function scan(text: string): Declaration[] {
  const out: Declaration[] = []
  const stack: Array<{kind: 'namespace' | 'section', name: string}> = []
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const ns = /^\s*namespace\s+([A-Za-z_][\w'.]*)\s*$/.exec(line)
    if (ns) { stack.push({kind: 'namespace', name: ns[1]}); continue }
    const sec = /^\s*section(?:\s+([A-Za-z_][\w'.]*))?\s*$/.exec(line)
    if (sec) { stack.push({kind: 'section', name: sec[1] ?? ''}); continue }
    const end = /^\s*end(?:\s+([A-Za-z_][\w'.]*))?\s*$/.exec(line)
    if (end) {
      const wanted = end[1]
      if (wanted) {
        for (let k = stack.length - 1; k >= 0; k--) {
          if (stack[k].name === wanted) { stack.splice(k); break }
        }
      } else stack.pop()
      continue
    }
    const decl = DECL.exec(line)
    if (!decl) continue
    const prefix = stack.filter((s) => s.kind === 'namespace').map((s) => s.name).join('.')
    const name = prefix ? prefix + '.' + decl[2] : decl[2]
    out.push({name, kind: decl[1], line: i + 1})
  }
  return out
}

function pick(declarations: Declaration[], name: string): Declaration | null {
  return declarations.find((d) => d.name === name) ?? null
}

export function detectTarget(caseDir: string, caseId: number): TargetInfo {
  const file = path.join(caseDir, 'Problem.lean')
  if (!fs.existsSync(file)) throw new Error('missing public Problem.lean: ' + file)
  const text = fs.readFileSync(file, 'utf8')
  const declarations = scan(text)
  const namespaced = pick(declarations, 'Case' + caseId + '.Target')
  const root = pick(declarations, 'Target')
  const targetDeclaration = namespaced ?? root
  const claim = pick(declarations, 'Claim') ?? pick(declarations, 'Case' + caseId + '.Claim')
  const counterexample = pick(declarations, 'Counterexample') ?? pick(declarations, 'Case' + caseId + '.Counterexample')
  // A decision case needs both public propositions. A single Claim or a single
  // Counterexample is ambiguous, so it fails closed to process-only instead of
  // guessing which branch the public problem intended.
  const decision = Boolean(claim && counterexample)
  if (targetDeclaration && (claim || counterexample)) {
    throw new Error('ambiguous public target: Target cannot coexist with Claim/Counterexample declarations')
  }
  const kind: TargetKind = targetDeclaration ? 'positive' : decision ? 'decision' : 'process-only'
  const reason = targetDeclaration
    ? `public ${namespaced ? 'Case<NN>.Target' : 'root Target'} used unchanged`
    : decision
      ? `public decision pair ${claim!.name} / ${counterexample!.name} used unchanged`
      : claim || counterexample
        ? `incomplete decision pair: ${claim?.name ?? 'missing Claim'} / ${counterexample?.name ?? 'missing Counterexample'}`
        : 'no Target or Claim/Counterexample in public Problem.lean'
  return {
    caseId,
    kind,
    target: targetDeclaration?.name ?? null,
    targetDeclaration,
    targetSource: namespaced ? 'Case<NN>.Target' : root ? 'root Target' : null,
    declarations,
    claim: claim?.name ?? null,
    counterexample: counterexample?.name ?? null,
    processOnly: kind === 'process-only',
    reason,
    source: 'public Problem.lean',
    sha256: sha256(text),
  }
}

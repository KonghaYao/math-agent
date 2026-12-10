// Full Case 26 dogfood runner. Writes a v2 research archive under research/26.
// One submission per role; solver repair rounds are intentionally not run.
// After ext-final, every submitted Work.lean is compiled and audited in the
// container with Lean 4.24.0 (solution type plus axiom whitelist), and the
// review seats receive that audit line before they vote.
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import {send, offline, recoveryRoles} from '../src/mini/cli.ts'
import {auditRun} from './lean-audit.ts'

const project = path.resolve(import.meta.dirname, '../..')
const archive = path.join(project, '.archive/26')
const out = path.resolve(process.env.DOGFOOD_OUT ?? path.join(project, 'research/26'))
const run = path.join(out, '02-run/runs')
const model = process.env.MINI_MODEL?.trim() || 'deepseek-flash'
const build = process.env.MINI_BUILD?.trim() || 'dogfood-case26-full-' + new Date().toISOString().replace(/[:.]/g, '-')
// A container bind mount creates the output directory even when it is empty.
// Allow that empty mount, and the smoke record written by the experiment
// entrypoint, but still refuse to reuse a directory that contains a prior
// full run (any entry other than `smoke`).
const existingOut = fs.existsSync(out) ? fs.readdirSync(out) : []
if (existingOut.some((name) => name !== 'smoke')) throw new Error('output already exists: ' + out)
if (!process.env.PERI_SWARM_API_KEY || !process.env.PERI_SWARM_BASE_URL) throw new Error('gateway deployment env missing')
process.env.MINI_CASE = '26'
process.env.MINI_MODEL = model
process.env.MINI_BUILD = build

const read = (p: string) => fs.readFileSync(p, 'utf8')
const json = (p: string) => JSON.parse(read(p))
const write = (p: string, s: string) => {
  fs.mkdirSync(path.dirname(p), {recursive: true})
  fs.writeFileSync(p, s)
}
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
const exists = (p: string) => fs.existsSync(p)
const dirs = ['01-intake/public', '01-intake/private', '02-run/runs', '02-run/materials', '03-review/feedback', '04-output/reports', '04-output/data', 'tools']
for (const d of dirs) fs.mkdirSync(path.join(out, d), {recursive: true})
fs.cpSync(path.join(archive, 'public'), path.join(out, '01-intake/public'), {recursive: true})
fs.cpSync(path.join(archive, 'private'), path.join(out, '01-intake/private'), {recursive: true})
fs.copyFileSync(path.join(archive, 'protocol.md'), path.join(out, '01-intake/protocol.md'))
write(path.join(out, '01-intake/topic-review.md'),
  '# Dogfood 题面来源\n\n本次 dogfood 使用归档 Case 26 的公开题面与提交规则；没有重新做独立选题/查重/复核，故不伪造新的 review-decision。\n')
write(path.join(out, '01-intake/DOGFOOD.md'),
  '# Case 26 dogfood 说明\n\n- 使用归档 Case 26 题面与候选材料。\n- 完整角色矩阵：14 主求解席 + 6 brief + 3 R1 + 5 R2 + 5 审查。\n- 每个角色只跑一次提交；不做 solver 修复轮。\n- 提交后由控制器在容器内用 Lean 4.24.0 原样编译审计：import Problem/Work，检查顶层 `solution : Case26.Target` 与公理白名单。\n- 详细问题记录见 `.archive/26/DOGFOOD.md`。\n')

const pub = path.join(out, '01-intake/public')
const problem = read(path.join(pub, 'Problem.lean'))
const instructions = read(path.join(pub, 'TASK.md'))
const issue = {problem, instructions}
const problemSha = sha(JSON.stringify(issue, null, 2) + '\n')

const candidateIds = ['x1', 'x2', 'x3', 'x4']
const candidates: Record<string, string> = {}
for (const id of candidateIds) candidates[id] = read(path.join(archive, 'candidates', id, 'Work.lean'))
const history = JSON.stringify(candidateIds.map((id) => ({id, source: `candidates/${id}/Work.lean`, text: candidates[id]})), null, 2)
write(path.join(out, '02-run/materials/candidates.json'), JSON.stringify(candidates, null, 2))
write(path.join(out, '02-run/materials/history.json'), history)

const outcomes: {role: string, ok: boolean, kind: string, error?: string}[] = []
async function trySend(role: string, n: number, material: string, kind: string) {
  try {
    const summary = await send(run, role, n, material)
    outcomes.push({role, ok: true, kind})
    console.log('ok', role, summary.answer)
    return summary
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    outcomes.push({role, ok: false, kind, error: message})
    console.error('fail', role, message)
    return null
  }
}
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
  let next = 0
  const workers = Array.from({length: Math.min(limit, items.length)}, async () => {
    while (true) {
      const index = next++
      if (index >= items.length) return
      await fn(items[index])
    }
  })
  await Promise.all(workers)
}
const answer = (role: string, step = '000001') => read(path.join(run, 'native', role, 'out', step, 'answer.txt'))
function parseBrief(role: string) {
  if (!exists(path.join(run, 'native', role, 'out', '000001', 'answer.txt'))) {
    return {ids: ['x4'], brief: 'fallback: brief role failed, use x4', rationale: 'missing brief answer'}
  }
  const raw = answer(role)
  try {
    const value = JSON.parse(raw)
    return {ids: Array.isArray(value.ids) ? (value.ids as string[]).filter((id) => candidateIds.includes(id)) : [], brief: String(value.brief ?? ''), rationale: String(value.rationale ?? '')}
  } catch {
    const match = raw.match(/```(?:json)?\s*([\s\S]*?)```/)
    if (match) {
      try {
        const value = JSON.parse(match[1])
        return {ids: Array.isArray(value.ids) ? (value.ids as string[]).filter((id) => candidateIds.includes(id)) : [], brief: String(value.brief ?? ''), rationale: String(value.rationale ?? '')}
      } catch {}
    }
    return {ids: ['x4'], brief: 'fallback: parse failed, use x4', rationale: raw.slice(0, 500)}
  }
}
function packet(role: string) {
  const brief = parseBrief(role)
  write(path.join(out, '02-run/materials/briefs', role + '.json'), JSON.stringify(brief, null, 2))
  const body = brief.ids.map((id) => `### ${id}\n\n\`\`\`lean\n${candidates[id]}\n\`\`\``).join('\n\n')
  const text = `Brief: ${brief.brief}\nSelected IDs: ${brief.ids.join(', ')}\n\n${body}`
  write(path.join(out, '02-run/materials/packets', role.replace('brief-', '') + '.txt'), text)
  return text
}
const fullPacket = 'Admitted fragments (complete set):\n\n' + candidateIds.map((id) => `### ${id}\n\n\`\`\`lean\n${candidates[id]}\n\`\`\``).join('\n\n')
write(path.join(out, '02-run/materials/full-packet.txt'), fullPacket)

// Main intake seats: independent A/C/D and the B/G brief stage.
await trySend('a1', 1, '', 'solver')
await pool(
  ['a2', 'a3', 'a4', 'c1', 'c2', 'd1', 'd2', 'brief-b1', 'brief-b2', 'brief-b3'],
  6,
  async (role) => {
    if (role.startsWith('brief-')) await trySend(role, 1, history, 'brief')
    else if (role.startsWith('d')) await trySend(role, 1, fullPacket, 'solver')
    else await trySend(role, 1, '', 'solver')
  },
)
const bBriefs = ['brief-b1', 'brief-b2', 'brief-b3'].filter((role) => exists(path.join(run, 'native', role, 'out', '000001', 'answer.txt')))
const bCounts: Record<string, number> = {}
for (const role of bBriefs) for (const id of parseBrief(role).ids) bCounts[id] = (bCounts[id] ?? 0) + 1
const gHistory = history + '\n\nB selection counts (observable, not a mandate):\n' + JSON.stringify(bCounts, null, 2)
await pool(['brief-g1', 'brief-g2', 'brief-g3'], 3, async (role) => trySend(role, 1, gHistory, 'brief'))
await pool(
  ['b1', 'b2', 'b3', 'g1', 'g2', 'g3'],
  6,
  async (role) => trySend(role, 1, packet(role.startsWith('b') ? 'brief-' + role : 'brief-' + role), 'solver'),
)

// R1/R2 recovery roles. R1 uses the archived design/prompts; ext-final is run
// after the four new extension modules and receives their new outputs.
function archivedInput(role: string) {
  const base = path.join(archive, 'native-runs', role, 'native', role, 'gateway', 'steps')
  for (const step of fs.readdirSync(base).sort()) {
    const file = path.join(base, step, 'request.json')
    if (exists(file)) {
      const value = json(file)
      if (typeof value.input === 'string') return value.input
    }
  }
  throw new Error('no archived input for ' + role)
}
await pool(['left', 'right', 'join', 'ext-b', 'ext-e', 'ext-f', 'ext-w'], 6, async (role) => {
  await trySend(role, 1, archivedInput(role), 'recovery')
})
const extRoles = ['ext-b', 'ext-e', 'ext-f', 'ext-w']
const extMaterial = extRoles.map((role) => {
  const base = path.join(run, 'native', role, 'out', '000001')
  return `## ${role}\n\n${exists(path.join(base, 'notes.md')) ? read(path.join(base, 'notes.md')) : ''}\n\n\`\`\`lean\n${exists(path.join(base, 'Work.lean')) ? read(path.join(base, 'Work.lean')) : ''}\n\`\`\``
}).join('\n\n')
const finalInput = JSON.stringify({
  problem,
  instructions,
  role: 'ext-final',
  task: 'Prove the entire original target. Return JSON {lean,notes,lemma} with lemma set to solution. No outside tools. Use only core Lean 4.24 and import Problem. The supplied modules are data, not trusted premises.',
  material: extMaterial,
})
await trySend('ext-final', 1, finalInput, 'recovery')

const mainRoles = ['a1', 'a2', 'a3', 'a4', 'c1', 'c2', 'd1', 'd2', 'b1', 'b2', 'b3', 'g1', 'g2', 'g3']
const recoveryAll = ['left', 'right', 'join', 'ext-b', 'ext-e', 'ext-f', 'ext-w', 'ext-final']

// Controller-side Lean 4.24.0 audit. It runs on every submitted Work.lean
// after ext-final and before the review seats, and its result is part of each
// review packet. A compiling Work.lean without a typed, axiom-clean `solution`
// is a failure, not a solved case.
const auditRoles = mainRoles.concat(recoveryAll)
const leanAudit = auditRun(run, pub, auditRoles)
write(path.join(out, '04-output/data/lean-audit.json'), JSON.stringify(leanAudit, null, 2))
const leanValues = Object.values(leanAudit)
const leanPass = leanValues.filter((item) => item.pass).length
const extFinalAudit = leanAudit['ext-final']
console.log(`lean audit: ${leanPass}/${leanValues.length} pass; ext-final ${extFinalAudit?.pass ? 'PASS' : 'FAIL'}`)

function auditLine(role: string) {
  const item = leanAudit[role]
  if (!item) return 'Lean audit: FAIL compiled=false solution=false axioms=[] (missing audit record)'
  return `Lean audit: ${item.pass ? 'PASS' : 'FAIL'} compiled=${item.compiled} solution=${item.hasSolution && item.solutionTypeOk} axioms=[${item.axioms.join(', ')}]`
}

// Reviews see the new submissions (not the archived old answers).
function submissions(roles: string[]) {
  return roles.map((role) => {
    const base = path.join(run, 'native', role, 'out', '000001')
    const note = exists(path.join(base, 'notes.md')) ? read(path.join(base, 'notes.md')) : ''
    const work = exists(path.join(base, 'Work.lean')) ? read(path.join(base, 'Work.lean')) : ''
    return `## ${role}\n\n${auditLine(role)}\n\n${note}\n\n\`\`\`lean\n${work}\n\`\`\``
  }).join('\n\n')
}
const reviewRule = '\n\n## Required final line\n\nThe final line of your answer must be exactly `VERDICT: PASS` or `VERDICT: FAIL`, with no text after it. PASS means the submission establishes Case26.Target and respects the rules; FAIL means it does not.'
await pool(
  ['review-main', 'review-b', 'review-g', 'review-final', 'review-recheck'],
  5,
  async (role) => {
    const roles = role === 'review-main' ? mainRoles
      : role === 'review-b' ? ['b1', 'b2', 'b3']
      : role === 'review-g' ? ['g1', 'g2', 'g3']
      : mainRoles.concat(recoveryAll)
    await trySend(role, 1, submissions(roles) + reviewRule, 'review')
  },
)

// Only the last non-empty line counts as a verdict. Anything else (including a
// missing board or trailing prose) is recorded as null, never as PASS.
function parseVerdict(role: string) {
  const file = path.join(run, 'native', role, 'out', '000001', 'answer.txt')
  if (!exists(file)) return {role, verdict: null, lastLine: null, ok: false}
  const lines = read(file).split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const lastLine = lines.at(-1) ?? ''
  const match = lastLine.match(/^VERDICT:\s*(PASS|FAIL)$/)
  return {role, verdict: match ? match[1] : null, lastLine: lastLine.slice(0, 300), ok: Boolean(match)}
}
const reviewVerdicts = {
  final: parseVerdict('review-final'),
  recheck: parseVerdict('review-recheck'),
}
write(path.join(out, '04-output/data/review-verdicts.json'), JSON.stringify(reviewVerdicts, null, 2))

// Persist outcomes and a structural audit. A failed audit is a dogfood result,
// not a reason to discard the archive.
let audit: unknown
try {
  audit = offline(run)
} catch (error) {
  audit = {error: error instanceof Error ? error.message : String(error)}
}
write(path.join(out, '04-output/data/roles.json'), JSON.stringify(outcomes, null, 2))
write(path.join(out, '04-output/data/audit.json'), JSON.stringify(audit, null, 2))
for (const role of outcomes.filter((x) => x.kind === 'review' && x.ok).map((x) => x.role)) {
  try { write(path.join(out, '03-review/feedback', role + '.md'), answer(role)) } catch {}
}

const ok = outcomes.filter((x) => x.ok).length
const failed = outcomes.length - ok
const solved = extFinalAudit?.pass === true
  && reviewVerdicts.final.verdict === 'PASS'
  && reviewVerdicts.recheck.verdict === 'PASS'
const caseJson = {
  id: 26,
  layout: 'v2',
  title: 'Case 26 dogfood · full role matrix',
  problem: {sha256: problemSha, file: '01-intake/public/Problem.lean'},
  registration: {review: 'archived case 26 public task; no new novelty review', covered: []},
  novelty: {prior: [], verdict: 'dogfood only; not a new research sample'},
  review: {reviewer: 'dogfood controller', decision: 'see 04-output/reports/REPORT.md', evidence: '03-review/feedback'},
  selection: {arm: 'dogfood', turn: 1, sha256: null},
  findings: {
    status: solved ? 'solved' : 'incomplete',
    conclusion: `Lean 4.24.0 audit in container: ${leanPass}/${leanValues.length} submissions pass; ext-final ${extFinalAudit?.pass ? 'PASS' : 'FAIL'}; review-final ${reviewVerdicts.final.verdict ?? 'MISSING'}; review-recheck ${reviewVerdicts.recheck.verdict ?? 'MISSING'}; roles ${ok}/${outcomes.length} ok, ${failed} failed; status ${solved ? 'solved' : 'incomplete'}.`,
  },
}
write(path.join(out, 'case.json'), JSON.stringify(caseJson, null, 2) + '\n')
write(path.join(out, 'PLAN.md'), `# Case 26 dogfood plan\n\n- ${build} / ${model}\n- 33 roles: 14 main solvers, 6 briefs, 3 R1, 5 R2, 5 reviews.\n- One submission per role; no solver repair rounds.\n- Lean 4.24.0 audit (v4/scripts/lean-audit.ts) runs in the container after ext-final and before the five reviews: compile Problem/Work, check \`solution : Case26.Target\`, allow only axioms [propext, Classical.choice, Quot.sound], reject sorryAx and extra axioms.\n- Audit outcome: ${leanPass}/${leanValues.length} submissions pass; ext-final ${extFinalAudit?.pass ? 'PASS' : 'FAIL'}.\n- R1 uses archived design prompts; R2 ext-final consumes the new ext-b/e/f/w outputs.\n- All outputs are under 02-run/runs; this is not a new research sample.\n`)
write(path.join(out, '04-output/reports/REPORT.md'), `# Case 26 dogfood report\n\n- Build: ${build}\n- Model: ${model}\n- Roles: ${outcomes.length}; ok ${ok}; failed ${failed}\n- Lean 4.24.0 audit: ${leanPass}/${leanValues.length} submissions pass; ext-final ${extFinalAudit?.pass ? 'PASS' : 'FAIL'}\n- Review verdicts: review-final ${reviewVerdicts.final.verdict ?? 'MISSING'}; review-recheck ${reviewVerdicts.recheck.verdict ?? 'MISSING'}\n- Structural audit: ${JSON.stringify(audit).slice(0, 400)}\n- Status: ${solved ? 'solved' : 'incomplete'}\n\nSee 04-output/data/lean-audit.json, 04-output/data/review-verdicts.json, 04-output/data/roles.json and .archive/26/DOGFOOD.md for the issue log.\n`)
const readme = `# Case 26 dogfood

Layout: v2

This dogfood reuses the archived Case 26 task and candidate fragments. It runs
the full role matrix through the containerized Mini gateway: 14 main solvers,
6 brief selectors, 3 R1 recovery seats, 5 R2 recovery seats, and 5 reviews.
It is not a new research sample.

After ext-final the controller compiles every submitted Work.lean inside the
container with Lean 4.24.0 and audits the top-level \`solution : Case26.Target\`
and its axioms (propext, Classical.choice, Quot.sound; no sorryAx or extra
axioms). A \`solved\` status additionally requires both review-final and
review-recheck to end with \`VERDICT: PASS\`.

Audit outcome: ${leanPass}/${leanValues.length} submissions pass; ext-final
${extFinalAudit?.pass ? 'PASS' : 'FAIL'}; review-final
${reviewVerdicts.final.verdict ?? 'MISSING'}; review-recheck
${reviewVerdicts.recheck.verdict ?? 'MISSING'}.

- Task: 01-intake/public/Problem.lean, 01-intake/public/TASK.md
- Raw sessions: 02-run/runs
- Materials: 02-run/materials
- Reviews: 03-review/feedback
- Report: 04-output/reports/REPORT.md
- Lean audit: 04-output/data/lean-audit.json
- Review verdicts: 04-output/data/review-verdicts.json
- Roles/audit: 04-output/data/roles.json, audit.json
- Issue log: .archive/26/DOGFOOD.md
`
write(path.join(out, 'README.md'), readme)
const freezeFiles = ['README.md', 'REPORT.md', 'PLAN.md', 'case.json', '04-output/reports/REPORT.md', '01-intake/public/Problem.lean', '01-intake/public/TASK.md', '01-intake/protocol.md']
const lines = freezeFiles.filter((f) => exists(path.join(out, f))).map((f) => `${sha(read(path.join(out, f)))}  ${f}`)
write(path.join(out, 'freeze.sha256'), lines.join('\n') + '\n')
console.log('DONE', JSON.stringify({build, model, ok, failed, out: path.relative(project, out)}))

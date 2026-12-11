// One-turn V4.x file-read smoke test.
//
// This is deliberately smaller than the 33-role controller: it asks one agent
// turn to read /workspace/case/TASK.md through the read-only `case_files` MCP
// server and to return the first line verbatim. It uses the same transport and
// gateway session contract as the real Mini runs; the turn record, gateway
// proof and answer are written below DOGFOOD_OUT so the run is inspectable.
import fs from 'node:fs'
import path from 'node:path'
import {turn} from '../src/mini/src/transport.ts'
import {auditWork, type LeanAudit} from '../scripts/lean-audit.ts'

const out = process.env.SMOKE_OUT?.trim()
const model = process.env.MINI_MODEL?.trim()
const build = process.env.MINI_BUILD?.trim()
const caseDir = process.env.CASE_DIR?.trim() || '/workspace/case'
// An empty TARGET means the case is process-only (no public root theorem);
// Case 28 uses this. Do not substitute a default target for such a case.
const target = process.env.TARGET?.trim() ?? ''
const taskPath = path.join(caseDir, 'TASK.md')
if (!out) throw new Error('SMOKE_OUT is required')
if (!model) throw new Error('MINI_MODEL is required')
if (!build) throw new Error('MINI_BUILD is required')
if (!fs.existsSync(taskPath)) throw new Error('missing case task: ' + taskPath)

const taskText = fs.readFileSync(taskPath, 'utf8')
const firstLine = (taskText.split(/\r?\n/, 1)[0] ?? '').trim()
if (!firstLine) throw new Error('TASK.md first line is empty')

// The prompt contains paths, not the task text. The only way to obtain the
// first line is to call the declared MCP tool against the mounted case.
const input = JSON.stringify({
  role: 'a1',
  mode: 'smoke-file-read',
  problemPath: '/workspace/case/Problem.lean',
  instructionsPath: '/workspace/case/TASK.md',
  caseFiles: 'Use only the case_files MCP tools read_text_file and list_directory. Do not use other tools or external searches.',
  task: 'Read /workspace/case/TASK.md with the case_files read_text_file tool. Reply with exactly the first line of TASK.md, then a final line containing only SMOKE_OK. Do not summarize and do not add other text.',
})

fs.mkdirSync(out, {recursive: true, mode: 0o700})
fs.writeFileSync(path.join(out, 'prompt.txt'), input + '\n', {mode: 0o600, flag: 'wx'})

const result = await turn(out, '000001', model, input)
fs.writeFileSync(path.join(out, 'answer.txt'), result.text + '\n', {mode: 0o600, flag: 'wx'})

const proofPath = path.join(out, 'steps', '000001', 'proof.json')
const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'))
const rows = proof.pages.flatMap((page: {rows?: Array<{kind?: string}>}) => page.rows ?? [])
const toolCalls = rows.filter((row: {kind?: string}) => row.kind === 'tool_call').length
const toolResults = rows.filter((row: {kind?: string}) => row.kind === 'tool_result').length
const normalize = (value: string) => value.replace(/\s+/g, ' ').trim()
const exact = result.text.includes(firstLine)
const normalized = normalize(result.text).includes(normalize(firstLine))
const mcpOk = (exact || normalized) && toolCalls > 0 && toolResults > 0

// Lean self-check: the container must reject a Work.lean that adds an axiom to
// reach the target. When X1_WORK points at an x1 fragment (compiles, no
// solution), that fragment must compile but not pass. Artifacts stay under the
// smoke output directory. Process-only cases declare no target, so they skip
// this check instead of inventing one.
const leanDir = path.join(out, 'lean-audit')
const x1Path = process.env.X1_WORK?.trim()
const x1Present = x1Path !== undefined && fs.existsSync(x1Path)
let badAudit: LeanAudit | null = null
let x1Audit: LeanAudit | null = null
let badRejected = false
let x1Compiled = false
let leanSkipped: string | null = null
if (target !== '') {
  fs.mkdirSync(leanDir, {recursive: true, mode: 0o700})
  const badWork = path.join(leanDir, 'bad', 'Work.lean')
  fs.mkdirSync(path.dirname(badWork), {recursive: true, mode: 0o700})
  fs.writeFileSync(badWork, [
    'import Problem',
    '',
    `axiom smoke_bad : ${target}`,
    '',
    `theorem solution : ${target} := smoke_bad`,
    '',
  ].join('\n'), {mode: 0o600})
  const auditOptions = {tmpRoot: path.join(leanDir, 'tmp'), target}
  badAudit = auditWork('smoke-bad', badWork, caseDir, auditOptions)
  x1Audit = x1Present ? auditWork('smoke-x1', x1Path, caseDir, auditOptions) : null
  badRejected = badAudit.pass === false && badAudit.axioms.includes('smoke_bad')
  x1Compiled = x1Audit ? x1Audit.compiled === true : true
} else {
  leanSkipped = 'no target (process-only case)'
}
const leanOk = leanSkipped !== null || (badRejected && x1Compiled)
const ok = mcpOk && leanOk

const summary = {
  kind: 'smoke',
  build,
  model,
  target,
  session: result.session,
  turn: result.turn,
  task: taskPath,
  firstLine,
  exactFirstLine: exact,
  normalizedFirstLine: normalized,
  toolCalls,
  toolResults,
  mcpOk,
  leanSkipped,
  leanAudit: {
    ok: leanOk,
    badRejected: leanSkipped === null ? badRejected : null,
    badAxioms: badAudit ? badAudit.axioms : [],
    x1Present,
    x1Path: x1Present ? x1Path : null,
    x1Compiled: leanSkipped === null ? x1Compiled : null,
    bad: badAudit,
    x1: x1Audit,
  },
  ok,
  at: new Date().toISOString(),
}
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n', {mode: 0o600, flag: 'wx'})
console.log('SMOKE ' + JSON.stringify(summary))
if (!ok) process.exitCode = 1

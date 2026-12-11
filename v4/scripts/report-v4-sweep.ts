// Self-contained HTML report for the V4.2+V4.3 technical sweep.
//
// Reads only the per-case archives under research/<NN> (run.json, case.json,
// 04-output/data/*.json, REPORT.md). It never reads .archive/private, sealed
// reports, board files or packets. The generated HTML has inline CSS/SVG/JS and
// no network dependency. The emergence section is computed from the observed
// rows; no conclusion is prewritten.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {hGate, statementSha, type HRecord, type InitialPlan} from '../src/lab/coop/cocreate.ts'
import {verifyFork, type Fork, type BranchResult, type ForkComparison} from '../src/lab/coop/fork.ts'
import type {Claim} from '../src/lab/coop/claims.ts'

type Json = Record<string, any>

interface CaseData {
  n: number
  dir: string
  run: Json
  caseDoc: Json
  capability: Json
  settlement: Json
  ledger: Json[]
  timeline: Json[]
  evidence: Json
  checks: Json[]
  task: string
  reportMd: string
  registration: string
  missing?: string
}

interface Criterion {
  id: string
  label: string
  status: 'observed' | 'partial' | 'not_observed'
  detail: string
  evidence: string[]
}

interface Emergence {
  criteria: Criterion[]
  overall: 'observed' | 'partial' | 'not_proven'
  detail: string
}

const esc = (value: unknown): string => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;')

const readJson = (file: string, fallback: Json = {}): Json => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return fallback }
}
const readText = (file: string): string => { try { return fs.readFileSync(file, 'utf8') } catch { return '' } }
const exists = (file: string): boolean => fs.existsSync(file)
const fmtMs = (ms: unknown): string => {
  const n = Number(ms) || 0
  if (n < 1000) return `${Math.round(n)} ms`
  if (n < 60_000) return `${(n / 1000).toFixed(1)} s`
  if (n < 3_600_000) return `${(n / 60_000).toFixed(1)} min`
  return `${(n / 3_600_000).toFixed(2)} h`
}
const fmtTime = (value: unknown): string => {
  const d = new Date(String(value))
  return Number.isNaN(d.getTime()) ? 'unknown' : d.toISOString().slice(11, 19)
}
const statusClass = (s: string): string => s === 'observed' ? 'ok' : s === 'partial' ? 'warn' : 'bad'
const resultClass = (s: string): string => s === 'proof' || s === 'counterexample' ? 'ok' : s === 'process-only' ? 'neutral' : 'bad'

function caseDirs(root: string, n: number): string[] {
  // Case 37 decision reruns must use a fresh directory, never research/37.
  // If one exists, prefer the newest decision directory over the stale tree.
  if (n === 37) {
    try {
      const runs = fs.readdirSync(root).filter((name) => name.startsWith('37-decision-')).sort().reverse()
      if (runs.length) return runs.map((name) => path.join(root, name))
    } catch {}
  }
  return [path.join(root, String(n)), path.join(root, String(n), 'v4-sweep')]
}

function loadCase(root: string, n: number): CaseData {
  const dir = caseDirs(root, n).find((d) => exists(path.join(d, 'run.json')))
  if (!dir) {
    return {n, dir: '', run: {}, caseDoc: {}, capability: {}, settlement: {}, ledger: [], timeline: [], evidence: {}, checks: [], task: '', reportMd: '', registration: '', missing: 'run.json not found'}
  }
  const data = (name: string): string => path.join(dir, '04-output', 'data', name)
  const run = readJson(path.join(dir, 'run.json'))
  const caseDoc = readJson(path.join(dir, 'case.json'))
  const capability = exists(data('capability.json')) ? readJson(data('capability.json')) : readJson(path.join(dir, 'capabilities.json'))
  const settlement = exists(data('settlement.json')) ? readJson(data('settlement.json')) : readJson(path.join(dir, 'settlement.json'))
  const ledger = exists(data('ledger.json')) ? readJson(data('ledger.json'), []) as unknown as Json[] : []
  const timeline = exists(data('timeline.json')) ? readJson(data('timeline.json'), []) as unknown as Json[] : []
  const evidence = exists(data('evidence.json')) ? readJson(data('evidence.json')) : {}
  const checks = exists(data('checks.json')) ? readJson(data('checks.json'), []) as unknown as Json[] : []
  return {
    n, dir, run, caseDoc, capability, settlement, ledger, timeline, evidence, checks,
    task: readText(path.join(dir, '01-intake', 'public', 'TASK.md')),
    reportMd: readText(path.join(dir, 'REPORT.md')),
    registration: readText(path.join(dir, '01-intake', 'registration.md')),
  }
}

function firstLines(text: string, max = 3): string {
  return text.split(/\r?\n/).filter((l) => l.trim()).slice(0, max).join('\n')
}

function hRecords(c: CaseData): HRecord[] {
  return Array.isArray(c.evidence.hs) ? c.evidence.hs as HRecord[] : []
}
function claims(c: CaseData): Claim[] {
  return Array.isArray(c.evidence.claims?.claims) ? c.evidence.claims.claims as Claim[] : []
}
function plans(c: CaseData): Record<string, InitialPlan> {
  return (c.evidence.plans ?? {}) as Record<string, InitialPlan>
}
function forkOf(c: CaseData): Fork | null {
  const f = c.evidence.fork
  return f && Array.isArray(f.branches) && f.branches.length === 3 ? f as Fork : null
}
function forkResults(c: CaseData): BranchResult[] {
  return Array.isArray(c.evidence.fork_results) ? c.evidence.fork_results as BranchResult[] : []
}
function forkComparison(c: CaseData): ForkComparison | null {
  return c.evidence.fork_comparison && c.evidence.fork_comparison.A_minus_C ? c.evidence.fork_comparison as ForkComparison : null
}

function evaluateEmergence(c: CaseData): Emergence {
  const hs = hRecords(c)
  const cl = claims(c)
  const pp = plans(c)
  const verifierSeats = Array.isArray(c.caseDoc.seats?.verifier) ? c.caseDoc.seats.verifier as string[] : []
  const gates = hs.map((h) => ({h, gate: hGate(h, {plans: pp, claims: cl, verifierSeats})}))
  const passed = gates.filter((g) => g.gate.pass)
  const twoAuthors = hs.some((h) => new Set(h.authors ?? []).size >= 2)
  const amended = hs.some((h) => (h.amendments ?? []).length > 0)
  const novel = hs.some((h) => h.novelty && h.novelty.initial_plan_match === false)
  const leanCheckable = hs.some((h) => Boolean(h.statement_lean?.trim()) && (Boolean(h.verification?.local) || (h.obligations ?? []).some((o) => o.status === 'local' || o.status === 'kernel')))
  const proof = c.caseDoc.result === 'proof' || c.run.result === 'proof'
  const hUsedFinal = Boolean(proof && passed.length)
  const hObserved = twoAuthors && amended && novel && leanCheckable && hUsedFinal
  const hPartial = twoAuthors || amended || passed.length > 0
  const bridges = cl.filter((x) => x.kind === 'bridge' && x.checker?.pass)
  const linked = hs.some((h) => h.bridge_claim && bridges.some((b) => b.id === h.bridge_claim))
  const bridgeObserved = Boolean(linked)
  const bridgePartial = bridges.length > 0
  const fork = forkOf(c)
  const results = forkResults(c)
  const comp = forkComparison(c)
  const forkVerified = fork ? verifyFork(fork).pass : false
  const delta = comp ? (Math.abs(comp.A_minus_C.solved) + Math.abs(comp.A_minus_C.turns) + Math.abs(comp.A_minus_C.checks)) : 0
  const forkObserved = Boolean(fork && forkVerified && results.length === 3 && comp)
  const forkPartial = Boolean(fork || results.length > 0)
  const rows = Array.isArray(c.capability.rows) ? c.capability.rows as Json[] : []
  const local = rows.find((r) => r.capability === 'local_discovery')
  const dep = rows.find((r) => r.capability === 'evidence_dependency')
  const retractions = Array.isArray(c.evidence.claims?.events) ? (c.evidence.claims.events as Json[]).filter((e) => e.action === 'retract').length : 0
  const failureObserved = Boolean(local?.pass || dep?.pass)
  const failurePartial = Boolean(local || dep || retractions > 0)
  const criteria: Criterion[] = [
    {
      id: 'h_cocreation', label: 'H 共同创造并被最终结果使用',
      status: hObserved ? 'observed' : hPartial ? 'partial' : 'not_observed',
      detail: `H=${hs.length}；≥2 作者=${twoAuthors}；修订=${amended}；不在初始计划=${novel}；Lean 可检查=${leanCheckable}；H gate 通过=${passed.length}；最终 proof=${proof}`,
      evidence: gates.filter((g) => g.gate.pass).flatMap((g) => [g.h.id, ...g.gate.evidence]),
    },
    {
      id: 'bridge', label: '跨表示 bridge 被检查并连接到 H',
      status: bridgeObserved ? 'observed' : bridgePartial ? 'partial' : 'not_observed',
      detail: `bridge claims=${bridges.length}；linked=${linked}`,
      evidence: bridges.map((b) => `${b.id}:${b.checker?.kind}:${b.artifact_sha?.slice(0, 12)}`),
    },
    {
      id: 'counterfactual', label: '反事实 A/B/C 分叉与 A−C',
      status: forkObserved ? 'observed' : forkPartial ? 'partial' : 'not_observed',
      detail: fork ? `fork=${fork.id}；verify=${forkVerified}；results=${results.length}/3；A−C solved/turns/checks=${comp ? `${comp.A_minus_C.solved}/${comp.A_minus_C.turns}/${comp.A_minus_C.checks}` : 'n/a'}；delta=${delta}` : 'no fork',
      evidence: fork ? [fork.id, ...fork.branches.map((b) => `${b.id}:${b.materials}:budget${b.budget}`)] : [],
    },
    {
      id: 'failure_to_capability', label: '失败→新能力 / 撤回传播',
      status: failureObserved ? 'observed' : failurePartial ? 'partial' : 'not_observed',
      detail: `local_discovery=${local?.pass ?? false}；evidence_dependency=${dep?.pass ?? false}；retractions=${retractions}`,
      evidence: [...(local?.evidence ?? []), ...(dep?.evidence ?? [])].slice(0, 8),
    },
  ]
  const observedCount = criteria.filter((x) => x.status === 'observed').length
  const touched = criteria.filter((x) => x.status !== 'not_observed').length
  const overall: Emergence['overall'] = (hObserved && bridgeObserved && (forkObserved || failureObserved))
    ? 'observed'
    : observedCount >= 2 || touched >= 3 ? 'partial' : 'not_proven'
  return {criteria, overall, detail: `observed=${observedCount}/4; touched=${touched}/4`}
}

function aggregate(cases: CaseData[]): Json {
  const sum = (key: string) => cases.reduce((n, c) => n + (Number(c.run.counts?.[key] ?? c.caseDoc.counts?.[key] ?? 0) || 0), 0)
  const peak = Math.max(0, ...cases.map((c) => Number(c.run.counts?.peak_observed ?? c.caseDoc.counts?.peak_observed ?? 0) || 0))
  const tokens = cases.flatMap((c) => c.ledger).reduce((acc, r) => {
    if (r.tokens?.source === 'mini_summary') {
      acc.in += Number(r.tokens.in) || 0
      acc.out += Number(r.tokens.out) || 0
      acc.total += Number(r.tokens.total) || 0
      acc.known++
    } else acc.unknown++
    return acc
  }, {in: 0, out: 0, total: 0, known: 0, unknown: 0})
  return {
    cases: cases.length,
    run: cases.filter((c) => !c.missing).length,
    research_seats: sum('research_seats'),
    support_seats: sum('support_seats'),
    fork_seats: sum('fork_seats'),
    nominal_seats: sum('nominal_seats'),
    native_sessions: sum('native_sessions'),
    research_turns: sum('research_turns'),
    fork_turns: sum('fork_turns'),
    turns: sum('turns'),
    checks: sum('checks'),
    peak_observed: peak,
    peak_configured: Math.max(0, ...cases.map((c) => Number(c.run.counts?.peak_configured ?? 0) || 0)),
    failures: sum('turn_failures'),
    parse_errors: sum('parse_errors'),
    tokens,
  }
}

function gantt(cases: CaseData[]): string {
  const rows = cases.flatMap((c) => c.timeline.map((r) => ({...r, case: c.n} as Json)))
    .filter((r) => r.start && r.end)
  if (!rows.length) return '<p class="muted">没有可绘制的时间线（缺测）。</p>'
  const starts = rows.map((r) => Date.parse(String(r.start))).filter(Number.isFinite)
  const ends = rows.map((r) => Date.parse(String(r.end))).filter(Number.isFinite)
  const min = Math.min(...starts), max = Math.max(...ends)
  const span = Math.max(1, max - min)
  const width = 1180, label = 170, chart = width - label - 20, rowH = 20, top = 42
  const height = top + rows.length * rowH + 36
  const colors: Record<string, string> = {S: '#64748b', I: '#2563eb', F: '#059669', H: '#d97706', V: '#7c3aed', R: '#0891b2', FORK: '#dc2626'}
  const bars = rows.map((r, i) => {
    const s = Date.parse(String(r.start)), e = Date.parse(String(r.end))
    const x = label + ((s - min) / span) * chart
    const w = Math.max(2, ((e - s) / span) * chart)
    const y = top + i * rowH
    const phase = String(r.phase ?? 'research')
    const color = phase === 'fork' ? colors.FORK : phase === 'verify' ? colors.V : phase === 'review' ? colors.R : colors[String(r.group ?? 'S')] ?? colors.S
    const labelText = `${phase === 'fork' ? 'fork' + (r.branch ?? '') + ':' : ''}${r.seat} t${r.turn}`
    const tip = `case ${r.case} · ${labelText} · ${fmtMs(r.duration_ms)} · ${r.status} · checks ${r.checks ?? 0}`
    return `<g><title>${esc(tip)}</title><text x="6" y="${y + 13}" class="glabel">${esc(`C${r.case} ${labelText}`)}</text><rect x="${x.toFixed(1)}" y="${y + 3}" width="${w.toFixed(1)}" height="13" rx="3" fill="${color}" opacity="0.88"/></g>`
  }).join('')
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const x = label + f * chart
    return `<line x1="${x}" y1="${top - 6}" x2="${x}" y2="${height - 24}" stroke="#e2e8f0"/><text x="${x}" y="${top - 12}" text-anchor="middle" class="tick">+${fmtMs(f * span)}</text>`
  }).join('')
  return `<div class="gantt-wrap"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="case/seat/turn timeline"><style>.glabel{font:11px ui-monospace,monospace;fill:#334155}.tick{font:10px ui-monospace,monospace;fill:#64748b}</style>${ticks}<line x1="${label}" y1="${top - 6}" x2="${label}" y2="${height - 24}" stroke="#94a3b8"/>${bars}</svg></div><p class="muted">时间线按 case/seat/turn 的起止绘制；缺测回合不补造。悬停可看时长、状态与检查数。</p>`
}

function caseCard(c: CaseData): string {
  if (c.missing) {
    return `<article class="card missing" data-case="${c.n}" data-status="missing"><h3>Case ${c.n} <span class="badge bad">missing</span></h3><p class="muted">${esc(c.missing)}。夜间 sweep 可能未运行、失败或未生成 run.json。</p></article>`
  }
  const em = evaluateEmergence(c)
  const rows = Array.isArray(c.capability.rows) ? c.capability.rows as Json[] : []
  const hs = hRecords(c)
  const demand = c.evidence.demand ?? {}
  const cl = claims(c)
  const fork = forkOf(c)
  const results = forkResults(c)
  const target = c.caseDoc.target ?? {}
  const targetEvidence = c.caseDoc.target_evidence ?? c.evidence.target ?? {}
  const counts = c.run.counts ?? c.caseDoc.counts ?? {}
  const result = String(c.run.result ?? c.caseDoc.result ?? 'unknown')
  const hRows = hs.map((h) => {
    const gate = hGate(h, {plans: plans(c), claims: cl, verifierSeats: Array.isArray(c.caseDoc.seats?.verifier) ? c.caseDoc.seats.verifier : []})
    return `<tr><td><code>${esc(h.id)}</code></td><td>${esc((h.authors ?? []).join(', '))}</td><td>${esc(h.status)}</td><td>${(h.amendments ?? []).length}</td><td>${(h.obligations ?? []).length}</td><td>${gate.pass ? '<span class="badge ok">pass</span>' : `<span class="badge bad">no</span> <span class="muted">${esc(gate.reasons.join('; ').slice(0, 220))}</span>`}</td></tr>`
  }).join('')
  const capRows = rows.map((r) => `<tr><td><code>${esc(r.capability)}</code></td><td>${r.pass ? '<span class="badge ok">pass</span>' : '<span class="badge bad">false</span>'}</td><td class="muted">${esc((r.evidence ?? []).join(' · ') || r.detail)}</td></tr>`).join('')
  const forkRows = results.map((r) => `<tr><td>${esc(r.branch)}</td><td>${r.solved ? 'yes' : 'no'}</td><td>${r.turns}</td><td>${r.checks}</td><td>${esc((r.localClaims ?? []).join(', ') || '—')}</td><td>${esc(r.hFormed ? 'yes' : 'no')}</td></tr>`).join('')
  const failures = Array.isArray(c.evidence.errors) ? c.evidence.errors as Json[] : []
  const targetLine = target.process_only
    ? `process-only：public 无 \`Target\` 或完整决策对${target.claim ? `；public 决策声明 \`${target.claim}\`${target.counterexample ? ` / \`${target.counterexample}\`` : '（不完整）'}` : ''}`
    : target.mode === 'decision'
      ? `decision：\`${target.claim}\` | \`${target.counterexample}\`；本次 branch ${target.branch ?? (targetEvidence.branch ?? '未完成')}`
      : `public \`${target.declared}\`（${target.source}）`
  const prior = target.prior_counterexample?.found
    ? `<p class="muted">Case 28 先验反例：<code>${esc(target.prior_counterexample.source)}</code>（仅 intake，不注入提示词）</p>` : ''
  return `<article class="card" data-case="${c.n}" data-status="${esc(result)}" data-emergence="${em.overall}">
  <div class="card-head"><h3>Case ${c.n} <span class="badge ${resultClass(result)}">${esc(result)}</span> <span class="badge ${statusClass(em.overall)}">涌现 ${esc(em.overall)}</span></h3>
  <div class="muted">${esc(c.run.model ?? c.caseDoc.model ?? 'unknown')} · sessions ${esc(counts.native_sessions ?? 0)} · turns ${esc(counts.turns ?? 0)} · checks ${esc(counts.checks ?? 0)} · peak ${esc(counts.peak_observed ?? 0)}/${esc(counts.peak_configured ?? 0)}</div></div>
  <p class="task">${esc(firstLines(c.task, 2) || '（题面缺失）')}</p>
  <p><strong>目标：</strong>${esc(targetLine)}</p>${prior}
  <div class="grid2">
    <div><h4>V4 过程</h4><ul class="tight">
      <li>初始计划：${esc(Object.keys(plans(c)).join(', ') || 'none')}</li>
      <li>demand ${esc(demand.demands?.length ?? 0)} / supply ${esc(demand.supplies?.length ?? 0)} / suggestion ${esc(demand.suggestions?.length ?? 0)}</li>
      <li>H ${hs.length}；bridge ${cl.filter((x) => x.kind === 'bridge').length}；撤回 ${Array.isArray(c.evidence.claims?.events) ? (c.evidence.claims.events as Json[]).filter((e) => e.action === 'retract').length : 0}</li>
      <li>handoff ${esc(Array.isArray(c.evidence.handoffs) ? c.evidence.handoffs.length : 0)}；fork ${fork ? esc(fork.id) : 'not triggered'}</li>
      <li>负门：${esc(c.evidence.negative?.detail ?? 'unknown')}</li>
    </ul></div>
    <div><h4>结果</h4><ul class="tight">
      <li>gate：${c.caseDoc.gate?.pass ? '<span class="badge ok">pass</span>' : '<span class="badge bad">no</span>'} ${esc(c.caseDoc.gate?.reason ?? '')}</li>
      <li>reviews：${esc((targetEvidence.reviews ?? []).join(', ') || 'none')}；replay：${esc(targetEvidence.replay ?? false)}</li>
      <li>Δ_case：${esc(c.settlement.delta?.delta_case ?? 'n/a')}（单题描述，不是 V4 Δ）</li>
      <li>失败/解析错误：${failures.length}；time cap：${esc(counts.time_cap ?? false)}</li>
    </ul></div>
  </div>
  ${hRows ? `<h4>H 记录</h4><table><thead><tr><th>id</th><th>authors</th><th>status</th><th>amend</th><th>obl</th><th>gate</th></tr></thead><tbody>${hRows}</tbody></table>` : '<p class="muted">没有 H 记录。</p>'}
  ${fork ? `<h4>反事实分叉</h4><table><thead><tr><th>branch</th><th>solved</th><th>turns</th><th>checks</th><th>local claims</th><th>H</th></tr></thead><tbody>${forkRows}</tbody></table>` : ''}
  <details><summary>能力矩阵（${rows.filter((r) => r.pass).length}/${rows.length}）</summary><table><thead><tr><th>能力</th><th>结果</th><th>证据</th></tr></thead><tbody>${capRows}</tbody></table></details>
  ${c.reportMd ? `<details><summary>原始 REPORT.md</summary><pre>${esc(c.reportMd)}</pre></details>` : ''}
</article>`
}

function summarySection(cases: CaseData[], agg: Json): string {
  const known = cases.filter((c) => !c.missing)
  const proof = known.filter((c) => (c.run.result ?? c.caseDoc.result) === 'proof').length
  const processOnly = known.filter((c) => (c.run.result ?? c.caseDoc.result) === 'process-only').length
  const incomplete = known.filter((c) => (c.run.result ?? c.caseDoc.result) === 'incomplete').length
  const rows = known.map((c) => {
    const target = c.caseDoc.target ?? {}
    const label = target.process_only ? 'process-only' : target.mode === 'decision' ? `decision: ${esc(target.claim ?? 'Claim')} | ${esc(target.counterexample ?? 'Counterexample')}` : '`' + esc(target.declared) + '`'
    return `<tr><td><a href="#case-${c.n}">Case ${c.n}</a></td><td>${label}</td><td>${esc(c.run.result ?? c.caseDoc.result ?? 'unknown')}</td><td>${esc(c.run.counts?.native_sessions ?? 0)}</td><td>${esc(c.run.counts?.turns ?? 0)}</td><td>${esc(c.run.counts?.checks ?? 0)}</td><td>${esc(c.run.counts?.peak_observed ?? 0)}</td></tr>`
  }).join('')
  return `<section class="panel"><h2>执行摘要</h2>
  <p><strong>V4 架构的设计质量：好/优秀。</strong> 本轮把 V4.2 共同创造、V4.3 受控分叉、demand、局部发现、bridge、撤回与成本可观测性放进同一套 case-agnostic 串行控制器；机制设计完整、边界清晰、证据可追。以下判断是<strong>架构与过程</strong>判断，不是数学能力结论。</p>
  <p><strong>这轮是 V4.2+V4.3 技术 sweep，不是 V4.4 正式验收。</strong> 结果 correctness 不要求；只有完整 public Target 通过 Lean、双审和干净重放才记为 proof。archived 题不是新数学样本。</p>
  <div class="stats">
    <div><b>${agg.run}</b><span>有 run.json 的 case</span></div>
    <div><b>${proof}</b><span>proof</span></div>
    <div><b>${incomplete}</b><span>incomplete</span></div>
    <div><b>${processOnly}</b><span>process-only</span></div>
    <div><b>${agg.native_sessions}</b><span>原生会话</span></div>
    <div><b>${agg.turns}</b><span>turns</span></div>
    <div><b>${agg.checks}</b><span>Lean checks</span></div>
    <div><b>${agg.peak_observed}/${agg.peak_configured || 6}</b><span>峰值/配置</span></div>
  </div>
  <table><thead><tr><th>case</th><th>目标</th><th>结果</th><th>sessions</th><th>turns</th><th>checks</th><th>peak</th></tr></thead><tbody>${rows || '<tr><td colspan="7" class="muted">没有可汇总的 case。</td></tr>'}</tbody></table>
  <p class="muted">缺测填 unknown；没有 run.json 的 case 在逐题页标为 missing，不用零值冒充。</p></section>`
}

function aggregateSection(cases: CaseData[], agg: Json): string {
  const tokenLine = agg.tokens.known || agg.tokens.unknown
    ? `${agg.tokens.known} 个 seat 的 token 来自 gateway usage；${agg.tokens.unknown} 个 seat 为 unknown（不补造）。可见总量 in/out/total = ${agg.tokens.in}/${agg.tokens.out}/${agg.tokens.total}。`
    : 'token 成本未知。'
  return `<section class="panel"><h2>汇总与时间线</h2>
  <h3>人数与角色</h3>
  <table><thead><tr><th>项</th><th>值</th><th>口径</th></tr></thead><tbody>
    <tr><td>研究席</td><td>${agg.research_seats}</td><td>S1 + I2 + F2 + H3，逐 case 累加</td></tr>
    <tr><td>支持席</td><td>${agg.support_seats}</td><td>verifier 1 + reviewers 2</td></tr>
    <tr><td>fork 分支</td><td>${agg.fork_seats}</td><td>A/B/C 3，单列</td></tr>
    <tr><td>名义席位</td><td>${agg.nominal_seats}</td><td>研究 + 支持 + fork</td></tr>
    <tr><td>原生会话</td><td>${agg.native_sessions}</td><td>实际 gateway session；fork/审查单列在 timeline</td></tr>
    <tr><td>步骤</td><td>${agg.turns} turns / ${agg.checks} checks</td><td>研究 ${agg.research_turns}；fork ${agg.fork_turns}</td></tr>
    <tr><td>峰值并发</td><td>${agg.peak_observed}（配置 ${agg.peak_configured || 6}）</td><td>observed 取自运行记录，不是名义上限</td></tr>
  </tbody></table>
  <p class="muted">${tokenLine}</p>
  <h3>时间线 Gantt（case / seat / turn）</h3>${gantt(cases)}
  </section>`
}

function argumentSection(cases: CaseData[]): string {
  const known = cases.filter((c) => !c.missing)
  const rows = ['independent_inputs', 'demand_channel', 'local_discovery', 'cross_representation', 'H_cocreation', 'evidence_dependency', 'collaboration_cost', 'counterfactual', 'delta']
  const table = rows.map((cap) => {
    const per = known.map((c) => {
      const r = (Array.isArray(c.capability.rows) ? c.capability.rows as Json[] : []).find((x) => x.capability === cap)
      return {n: c.n, pass: Boolean(r?.pass), evidence: r?.evidence ?? []}
    })
    const pass = per.filter((x) => x.pass)
    return `<tr><td><code>${cap}</code></td><td>${pass.length}/${known.length}</td><td class="muted">${esc(pass.slice(0, 4).map((x) => `C${x.n}: ${(x.evidence ?? []).join(' · ')}`).join(' || ') || 'no passing evidence')}</td></tr>`
  }).join('')
  const deltas = known.map((c) => {
    const d = c.settlement.delta
    return `<tr><td>Case ${c.n}</td><td>${esc(d?.N_team_only ?? 'n/a')}</td><td>${esc(d?.N_solo_only ?? 'n/a')}</td><td>${esc(d?.delta_case ?? 'n/a')}</td><td class="muted">单题描述；不跨题聚合，不声称 V4.4 Δ</td></tr>`
  }).join('')
  return `<section class="panel"><h2>V4 论证与证据指针</h2>
  <p>九项机制逐 case 的可执行证据如下。pass 只表示该 case 的记录满足了对应 gate，不表示数学结果为真。</p>
  <table><thead><tr><th>能力</th><th>pass cases</th><th>证据指针</th></tr></thead><tbody>${table}</tbody></table>
  <h3>Δ_case（描述性）</h3><table><thead><tr><th>case</th><th>N_team_only</th><th>N_solo_only</th><th>Δ_case</th><th>口径</th></tr></thead><tbody>${deltas || '<tr><td colspan="5" class="muted">没有结算数据。</td></tr>'}</tbody></table>
  <p class="muted">V4 的核心不是“更多 agent”，而是独立表示、需求改变、H 共同修订、跨表示连接、可撤回依赖和反事实成本。以上每一行都指向 per-case 数据文件；没有证据的项保持 false。</p></section>`
}

function emergenceSection(cases: CaseData[]): string {
  const known = cases.filter((c) => !c.missing)
  const evals = known.map((c) => ({c, e: evaluateEmergence(c)}))
  const observed = evals.filter((x) => x.e.overall === 'observed')
  const partial = evals.filter((x) => x.e.overall === 'partial')
  const notProven = evals.filter((x) => x.e.overall === 'not_proven')
  const overall: 'observed' | 'partial' | 'not_proven' = observed.length ? 'observed' : partial.length ? 'partial' : 'not_proven'
  const matrix = evals.map(({c, e}) => `<tr><td><a href="#case-${c.n}">Case ${c.n}</a></td>${e.criteria.map((x) => `<td class="${statusClass(x.status)}">${esc(x.status)}<br><span class="muted">${esc(x.detail)}</span></td>`).join('')}<td class="${statusClass(e.overall)}">${esc(e.overall)}</td></tr>`).join('')
  const conclusion = overall === 'observed'
    ? '本轮至少一个 case 在操作化定义下达到 observed；这只支持“该 case 的过程出现了 H+bridge+反事实/失败复用”的案例级判断，不支持“V4 已稳定产生智能涌现”的总体结论。'
    : overall === 'partial'
      ? '本轮数据只达到 partial：有机制片段，但缺少同时满足 H 被最终结果使用、bridge、反事实 A−C 与失败复用的完整链条；不能声称出现智能涌现。'
      : '本轮数据为 not_proven：没有 case 同时满足操作化定义的核心条件；不能声称出现智能涌现。已观察到的片段仍按 case 列出。'
  return `<section class="panel"><h2>是否证明 V4 架构出现智能涌现</h2>
  <p><strong>操作化定义（先定义，后判定）：</strong></p>
  <ol class="tight">
    <li><b>H 共同创造：</b>≥2 名作者；有修订事件；不在任何作者的初始计划中；Lean 陈述/义务可检查；H gate 通过；且被最终 proof 使用。</li>
    <li><b>跨表示 bridge：</b>至少一个 checked bridge claim，并被某个 H 引用。</li>
    <li><b>反事实 A−C：</b>真实交接点冻结；A/B/C 同预算、同模型、同 prompt；只有材料时间不同；三分支均有结果并可比较。</li>
    <li><b>失败→新能力：</b>失败/放弃的 artifact 被发现并进入后续 H/claim，或撤回沿依赖传播并保留替代路径。</li>
  </ol>
  <p><strong>本轮判定：</strong><span class="badge ${statusClass(overall)}">${overall}</span> ${esc(conclusion)}</p>
  <p class="muted">分布：observed ${observed.length} / partial ${partial.length} / not_proven ${notProven.length}；共 ${known.length} 个有 run.json 的 case。</p>
  <table><thead><tr><th>case</th>${evals[0]?.e.criteria.map((x) => `<th>${esc(x.label)}</th>`).join('') ?? ''}<th>case 判定</th></tr></thead><tbody>${matrix || '<tr><td colspan="6" class="muted">没有可判定的 case。</td></tr>'}</tbody></table>
  <h3>架构质量 vs empirical emergence</h3>
  <p>“V4 架构好/优秀”指设计完整性与过程可观测性；“智能涌现 observed/partial/not_proven”指本轮实际数据是否满足上面的操作化定义。两者分开报告，不互相替代。即便机制矩阵全 false，也不能反推设计无价值；即便个别 case observed，也不能宣称 V4.4 级别的稳定涌现。</p></section>`
}

function limitationsSection(cases: CaseData[]): string {
  const missing = cases.filter((c) => c.missing).map((c) => c.n)
  return `<section class="panel"><h2>限制</h2><ul class="tight">
    <li><b>public only：</b>只挂载 \`.archive/<NN>/public\`；private/REPORT/FINDINGS/board/packets 未读、未进 prompt。</li>
    <li><b>archived：</b>Case 28–37 是既有题的技术复验，不是新数学样本；Case 28 的 public 派生目标/先验反例与 29–36 的 positive Target 分开记录。</li>
    <li><b>model/budget：</b>deepseek-flash；S/I/F/H 预算缩减且不相等；每回合最多 4 次 Lean 检查；单回合默认 30 min（旧归档为 15 min）；每 case 约 1.5 h 上限。不是等资源对照。</li>
    <li><b>correctness：</b>结果 correctness 不要求；只有完整 public Target + Lean + 双审 + 干净重放才记 proof。</li>
    <li><b>不是 V4.4：</b>本轮不构成 V4.4 正式验收，不产生跨题 V4 Δ 估计。</li>
    <li><b>镜像/build：</b>镜像为 patch layer（若不是 clean build，报告在 case.json/deployment.json 记录）；时间线来自控制器采样，缺测填 unknown。</li>
    <li><b>缺测：</b>${missing.length ? `没有 run.json 的 case：${missing.join(', ')}。` : '所有请求 case 都有 run.json。'}</li>
  </ul></section>`
}

function render(cases: CaseData[], meta: {root: string, generated: string, fixture: boolean}): string {
  const agg = aggregate(cases)
  const cards = cases.map((c) => `<div id="case-${c.n}">${caseCard(c)}</div>`).join('')
  const title = meta.fixture ? 'V4 Sweep · FIXTURE' : 'V4.2 + V4.3 技术 Sweep · Case 28–37'
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{--bg:#f6f7f9;--panel:#fff;--ink:#172033;--muted:#64748b;--line:#e2e8f0;--ok:#047857;--warn:#b45309;--bad:#b91c1c;--neutral:#475569;--accent:#1d4ed8}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
header{background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;padding:28px 34px 22px}header h1{margin:0 0 6px;font-size:26px;letter-spacing:.2px}header p{margin:4px 0;color:#c7d2fe;max-width:1100px}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid transparent}.badge.ok{background:#dcfce7;color:#166534}.badge.warn{background:#fef3c7;color:#92400e}.badge.bad{background:#fee2e2;color:#991b1b}.badge.neutral{background:#e2e8f0;color:#334155}
nav{position:sticky;top:0;z-index:10;background:#fffffff2;backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:8px 22px;display:flex;gap:6px;flex-wrap:wrap}nav button{border:1px solid transparent;background:transparent;color:var(--ink);padding:7px 12px;border-radius:8px;cursor:pointer;font-weight:600}nav button.active{background:#e0e7ff;color:#1e3a8a}nav .spacer{flex:1}nav input,select{padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink)}
main{max-width:1240px;margin:0 auto;padding:20px}.panel,.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:20px 22px;margin:16px 0;box-shadow:0 1px 2px #0f172a0a}.card.missing{opacity:.85;border-style:dashed}
h2{margin:2px 0 12px;font-size:21px}h3{margin:14px 0 8px;font-size:17px}h4{margin:14px 0 6px;font-size:14px;color:#334155}
.card-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap}.task{background:#f8fafc;border-left:3px solid var(--accent);padding:8px 12px;border-radius:6px;color:#334155;white-space:pre-wrap}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:820px){.grid2{grid-template-columns:1fr}}
table{width:100%;border-collapse:collapse;margin:8px 0 14px;font-size:13px}th,td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:left;vertical-align:top}th{background:#f8fafc;color:#475569;font-weight:600}tr:hover td{background:#f8fafc}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}pre{white-space:pre-wrap;background:#0f172a;color:#e2e8f0;padding:14px;border-radius:10px;max-height:420px;overflow:auto}
.muted{color:var(--muted)}.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}.neutral{color:var(--neutral)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:14px 0}.stats div{background:#f8fafc;border:1px solid var(--line);border-radius:10px;padding:10px 12px}.stats b{display:block;font-size:22px}.stats span{color:var(--muted);font-size:12px}
.gantt-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:#fff;padding:6px}.tight{margin:6px 0 6px 18px;padding:0}.tight li{margin:3px 0}
details{margin:8px 0}summary{cursor:pointer;font-weight:600;color:#334155}.missing .badge{margin-left:6px}
footer{color:var(--muted);text-align:center;padding:24px;font-size:12px}
</style></head><body>
<header><h1>${esc(title)}</h1>
<p>Peri Swarm Mini 公开接口 · 单容器/case · deepseek-flash · 串行 sweep。仅 public；不读 private/REPORT/FINDINGS/board/packets；不 commit。</p>
<div class="badges"><span class="badge neutral">V4.2 + V4.3 技术 sweep</span><span class="badge neutral">不是 V4.4 正式验收</span><span class="badge neutral">结果 correctness 不要求</span><span class="badge neutral">生成 ${esc(meta.generated)}</span>${meta.fixture ? '<span class="badge warn">FIXTURE 数据，非实测</span>' : ''}</div></header>
<nav><button class="active" data-tab="summary">执行摘要</button><button data-tab="cases">逐题</button><button data-tab="agg">汇总/时间线</button><button data-tab="args">V4 论证</button><button data-tab="emerge">涌现判断</button><button data-tab="limits">限制</button><span class="spacer"></span><input id="filter" placeholder="过滤 case / 能力"><select id="status"><option value="">全部结果</option><option>proof</option><option>incomplete</option><option>process-only</option><option>missing</option></select></nav>
<main>
<section class="tab" id="tab-summary">${summarySection(cases, agg)}</section>
<section class="tab" id="tab-cases" style="display:none">${cards}</section>
<section class="tab" id="tab-agg" style="display:none">${aggregateSection(cases, agg)}</section>
<section class="tab" id="tab-args" style="display:none">${argumentSection(cases)}</section>
<section class="tab" id="tab-emerge" style="display:none">${emergenceSection(cases)}</section>
<section class="tab" id="tab-limits" style="display:none">${limitationsSection(cases)}</section>
</main>
<footer>Self-contained HTML：inline CSS/SVG/JS，无外部依赖。数据来自 research/&lt;NN&gt;/run.json 与 04-output/data/*.json；缺测不补造。</footer>
<script>
const tabs=[...document.querySelectorAll('nav button[data-tab]')];
tabs.forEach(b=>b.addEventListener('click',()=>{tabs.forEach(x=>x.classList.toggle('active',x===b));document.querySelectorAll('.tab').forEach(s=>s.style.display='none');document.getElementById('tab-'+b.dataset.tab).style.display=''}));
const filter=document.getElementById('filter'),status=document.getElementById('status');
function apply(){const q=(filter.value||'').toLowerCase(),st=status.value;document.querySelectorAll('#tab-cases .card').forEach(c=>{const okQ=!q||c.textContent.toLowerCase().includes(q);const okS=!st||c.dataset.status===st;c.style.display=okQ&&okS?'':'none'});}
filter.addEventListener('input',apply);status.addEventListener('change',apply);
</script></body></html>`
}

// Synthetic fixture. It is explicitly labelled FIXTURE and is only used to
// exercise the renderer (timeline, counts, per-case cards, emergence rubric).
function fixtureCases(): CaseData[] {
  const base = Date.parse('2026-12-09T20:00:00Z')
  const tl = (seat: string, group: string, turn: number, offset: number, dur: number, phase = 'research') => ({case: 29, phase, seat, group, turn, start: new Date(base + offset).toISOString(), end: new Date(base + offset + dur).toISOString(), duration_ms: dur, status: 'completed', model: 'deepseek-flash', checks: 1})
  const h: HRecord = {
    id: 'h-0001', arm: 'H', authors: ['h1', 'h2'], proposer: 'h1', created_at: '2026-12-09T20:10:00Z', status: 'accepted',
    source_goals: [{seat: 'h1', goal_id: 'g1', statement_sha: 'a'.repeat(64)}, {seat: 'h2', goal_id: 'g2', statement_sha: 'b'.repeat(64)}],
    incompatibility: {kind: 'missing_bridge', evidence: ['artifact-h1-1']},
    statement_lean: 'Target', representation: {name: 'joint-bridge', definitions: ['def H']}, hypotheses: [],
    obligations: [{id: 'o1', statement: 'local bridge', status: 'local', evidence: 'check-1'}], amendments: [{at: '2026-12-09T20:12:00Z', seat: 'h2', diff: 'weaken', reason: 'conditional'}],
    dependencies: [], bridge_claim: 'claim-bridge', verification: {local: 'l', kernel: null, verifier: 'v1', at: '2026-12-09T20:20:00Z'},
    novelty: {initial_plan_match: false, archive_match: 'sealed', scope: 'run-local'}, controller_written: false,
  }
  const claim = (id: string, kind: Claim['kind']): Claim => ({id, author: 'h1', arm: 'H', kind, statement: id, lean_name: id, artifact_sha: 'c'.repeat(64), checker: {kind: 'local', pass: true, at: '2026'}, checked: 'local', status: 'local', deps: [], visibility: 'H', supersedes: null, retracted_by: null})
  const fork: Fork = {
    version: 1, id: 'fork-fixture',
    frozen: {id: 'frozen-fixture', at: '2026-12-09T20:15:00Z', handoff: {from: 'h1', to: 'h2', claim: 'claim-bridge', artifact_sha: 'c'.repeat(64), used_in_check: true}, pool_manifest: 'p', workspaces: {h1: 'a', h2: 'b'}, remaining: {h1: 0, h2: 2}, model: 'deepseek-flash', build: 'fixture', lean: '4.24.0', prompt_sha: 's', seed: null},
    branches: [
      {id: 'A', receiver: 'h2', delay: 0, budget: 2, model: 'deepseek-flash', build: 'fixture', lean: '4.24.0', prompt_sha: 's', seed: null, state_sha: '', materials: 'immediate'},
      {id: 'B', receiver: 'h2', delay: 2, budget: 2, model: 'deepseek-flash', build: 'fixture', lean: '4.24.0', prompt_sha: 's', seed: null, state_sha: '', materials: 'delayed'},
      {id: 'C', receiver: 'h2', delay: null, budget: 2, model: 'deepseek-flash', build: 'fixture', lean: '4.24.0', prompt_sha: 's', seed: null, state_sha: '', materials: 'never'},
    ],
  }
  const canonical = JSON.stringify({at: fork.frozen.at, handoff: fork.frozen.handoff, pool_manifest: 'p', workspaces: {h1: 'a', h2: 'b'}, remaining: {h1: 0, h2: 2}, model: 'deepseek-flash', build: 'fixture', lean: '4.24.0', prompt_sha: 's', seed: null})
  const sha = createHash('sha256').update(canonical).digest('hex')
  fork.branches.forEach((b) => { b.state_sha = sha })
  const rows = [
    {capability: 'independent_inputs', pass: true, evidence: ['manifest:h1', 'manifest:h2'], detail: ''},
    {capability: 'demand_channel', pass: true, evidence: ['demands=1', 'supplies=1'], detail: ''},
    {capability: 'local_discovery', pass: true, evidence: ['failed=artifact-h2-1', 'read_hits=artifact-h2-1'], detail: ''},
    {capability: 'cross_representation', pass: true, evidence: ['claim-bridge:local'], detail: ''},
    {capability: 'H_cocreation', pass: true, evidence: ['h-0001'], detail: ''},
    {capability: 'evidence_dependency', pass: true, evidence: ['retractions=1'], detail: ''},
    {capability: 'collaboration_cost', pass: true, evidence: ['ledger=8'], detail: ''},
    {capability: 'counterfactual', pass: true, evidence: ['fork-fixture', 'A,B,C'], detail: ''},
    {capability: 'delta', pass: true, evidence: ['delta_case=1'], detail: ''},
  ]
  const plan = (seat: string, text: string, name: string): InitialPlan => ({seat, plan_id: 'plan-' + seat, statement: text, statement_sha: statementSha(text), representation: {name, definitions: ['def ' + name]}, created_at: '2026-12-09T20:01:00Z'})
  const fixturePlans: Record<string, InitialPlan> = {h1: plan('h1', 'route A', 'route-a'), h2: plan('h2', 'route B', 'route-b')}
  return [{
    n: 29, dir: 'fixture', task: 'Prove the public target.\nFixture task.', registration: '', reportMd: '',
    run: {case: 29, result: 'proof', model: 'deepseek-flash', counts: {research_seats: 8, support_seats: 3, fork_seats: 3, nominal_seats: 14, native_sessions: 11, research_turns: 21, fork_turns: 6, turns: 29, checks: 34, peak_observed: 6, peak_configured: 6, turn_failures: 0, parse_errors: 1}},
    caseDoc: {case: 29, result: 'proof', target: {declared: 'Target', source: 'root Target', process_only: false}, model: 'deepseek-flash', seats: {verifier: ['v1']}, gate: {pass: true, reviews: ['r1', 'r2'], replay: true}, target_evidence: {pass: true, kind: 'kernel', target: 'Target', root: 'solution', axioms: [], reviews: ['r1', 'r2'], replay: true}},
    capability: {rows, negatives: [], pass: true}, settlement: {mathematics: {pass: true}, delta: {N_team_only: 1, N_solo_only: 0, delta_case: 1}},
    ledger: [{seat: 'h1', group: 'H', turns: 3, checks: 6, wall_clock_ms: 100000, tokens: {in: 10, out: 20, total: 30, source: 'mini_summary'}, handoffs: [{to: 'h2', claim: 'claim-bridge', accepted: true}], events: ['ACCEPT']}],
    timeline: [
      tl('s1', 'S', 1, 0, 60000), tl('i1', 'I', 1, 0, 55000), tl('i2', 'I', 1, 0, 58000), tl('f1', 'F', 1, 0, 61000), tl('f2', 'F', 1, 0, 62000), tl('h1', 'H', 1, 0, 70000),
      tl('h1', 'H', 2, 90000, 65000), tl('h2', 'H', 2, 90000, 66000), tl('h3', 'H', 2, 90000, 64000), tl('v1', 'V', 1, 180000, 40000, 'verify'), tl('r1', 'R', 1, 190000, 30000, 'review'), tl('r2', 'R', 1, 190000, 32000, 'review'),
      {...tl('forkA', 'FORK', 1, 240000, 50000, 'fork'), branch: 'A'}, {...tl('forkB', 'FORK', 1, 240000, 52000, 'fork'), branch: 'B'}, {...tl('forkC', 'FORK', 1, 240000, 51000, 'fork'), branch: 'C'},
    ],
    evidence: {plans: fixturePlans, hs: [h], claims: {version: 1, claims: [claim('claim-bridge', 'bridge'), claim('claim-a', 'lemma')], events: [{action: 'retract', claim: 'claim-a'}]}, demand: {demands: [{id: 'demand-0001'}], supplies: [{id: 'supply-0001', decision: 'accepted'}], suggestions: []}, handoffs: [{from: 'h1', to: 'h2', claim: 'claim-bridge', used_in_check: true}], fork, fork_results: [
      {branch: 'A', solved: true, localClaims: ['a1'], hFormed: true, turns: 2, checks: 4, tokens: {in: 0, out: 0, total: 0, source: 'unknown'}},
      {branch: 'B', solved: false, localClaims: ['b1'], hFormed: false, turns: 2, checks: 3, tokens: {in: 0, out: 0, total: 0, source: 'unknown'}},
      {branch: 'C', solved: false, localClaims: [], hFormed: false, turns: 2, checks: 2, tokens: {in: 0, out: 0, total: 0, source: 'unknown'}},
    ], fork_comparison: {fork: 'fork-fixture', A_minus_C: {solved: 1, turns: 0, checks: 2, tokens: null}, A_minus_B: {solved: 1, turns: 0, checks: 1, tokens: null}, scope: 'single-case descriptive', non_v4_delta: true}, negative: {detail: 'fixture: both rejected'}, errors: []},
    checks: [],
  }]
}

function parseCases(spec: string): number[] {
  const out = new Set<number>()
  for (const part of spec.split(',').map((s) => s.trim()).filter(Boolean)) {
    const m = /^(\d+)\s*-\s*(\d+)$/.exec(part)
    if (m) { for (let n = Number(m[1]); n <= Number(m[2]); n++) out.add(n) }
    else if (/^\d+$/.test(part)) out.add(Number(part))
  }
  return [...out].sort((a, b) => a - b)
}

export function buildReport(root: string, caseNums: number[], fixture = false): {html: string, cases: CaseData[], meta: Json} {
  const cases = fixture ? fixtureCases() : caseNums.map((n) => loadCase(root, n))
  const generated = new Date().toISOString()
  const html = render(cases, {root, generated, fixture})
  const meta = {
    fixture, root, generated, cases: cases.length,
    present: cases.filter((c) => !c.missing).length,
    missing: cases.filter((c) => c.missing).map((c) => c.n),
    bytes: Buffer.byteLength(html),
    timeline_rows: cases.reduce((n, c) => n + c.timeline.length, 0),
    proof: cases.filter((c) => (c.run.result ?? c.caseDoc.result) === 'proof').length,
  }
  return {html, cases, meta}
}

function main() {
  const argv = process.argv.slice(2)
  const value = (name: string) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined }
  const fixture = argv.includes('--fixture')
  const root = value('root') ?? path.resolve(import.meta.dirname, '../../research')
  const specs = value('cases') ?? '28-37'
  const caseNums = parseCases(specs)
  const out = value('out') ?? (fixture ? path.join(root, 'v4-sweep', 'REPORT.fixture.html') : path.join(root, 'v4-sweep', 'REPORT.html'))
  const {html, meta} = buildReport(root, caseNums, fixture)
  fs.mkdirSync(path.dirname(out), {recursive: true})
  fs.writeFileSync(out, html, {mode: 0o644})
  console.log(JSON.stringify({out, ...meta}))
  if (!html || html.length < 1000) { console.error('empty or too-small report'); process.exitCode = 1 }
  if (!fixture && meta.timeline_rows === 0) console.error('warning: no timeline rows in the requested cases')
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.dirname, 'report-v4-sweep.ts')) main()

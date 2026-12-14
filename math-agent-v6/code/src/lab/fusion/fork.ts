import { randomBytes } from 'node:crypto'
import type { Ask } from './mini.ts'
import { auditFork, hasControlledContent, materialDigest, type ForkBranch, type ForkVerdict, type Material } from './materials.ts'

type Kind = 'local' | 'final'
type Outcome = { pass: boolean, evidence: string }
export interface ForkOptions {
  ask: Ask
  receiver: string
  history: Material[]
  controlled: Material
  prior: Material[]
  task: string
  problem: string
  turns: number
  check: (source: string, kind: Kind) => Outcome
  emit: (name: string, data: unknown) => void
  /** Reuse the persisted seed only when resuming the same run and freeze point. */
  seed?: string
}
export interface ForkCandidate {
  branch: ForkBranch
  seat: string
  round: number
  digest: string
  source: string
  evidence: string
}
interface BranchResult { seat: string, rounds: number, checks: number, passed: number, candidates: string[] }
export interface ForkResult {
  invalidated: boolean
  blocked: boolean
  reasons: string[]
  branches: Record<ForkBranch, BranchResult>
  candidates: ForkCandidate[]
}
const arms = ['A','B','C'] as const
const hash = (x: unknown) => materialDigest(JSON.stringify(x))
const instruction = [
  'Work only from the public task, problem, supplied file, and your own history and feedback.',
  'Reply with one JSON object. In turn 1 provide {"PLAN":"your independent plan"}.',
  'On later turns use {"lean":"local source"}, {"checks":[{"lean":"local source"}]},',
  'or {"submit":{"solution":"complete Lean source"}}. A successful local check is not final acceptance.'
].join(' ')

function requests(answer: Record<string, unknown>): { kind: Kind, source: string }[] {
  const out: { kind: Kind, source: string }[] = []
  const seen = new Set<string>()
  function add(kind: Kind, source: unknown) {
    if (typeof source !== 'string' || !source.trim()) return
    const key = hash([kind, source])
    if (!seen.has(key)) out.push({kind, source})
    seen.add(key)
  }
  add('local',answer.lean)
  if (Array.isArray(answer.checks)) for (const entry of answer.checks) {
    add('local',entry && typeof entry === 'object' ? entry.lean : entry)
  }
  const submit = answer.submit
  if (submit && typeof submit === 'object' && 'solution' in submit) add('final',submit.solution)
  return out
}

/** Operator-only audit events stay outside model packets. The Mini adapter binds
 *  a seat to its own directory, verifies the submitted bytes on API readback,
 *  and has no tools. This layer additionally verifies the allowed material set. */
export async function runFork(options: ForkOptions): Promise<ForkResult> {
  const { ask, emit, check, receiver, task, problem, turns } = options
  if (!Number.isSafeInteger(turns) || turns < 1 || !task.trim() || !problem.trim()) {
    throw Error('invalid fork settings')
  }
  const { controlled, history, prior } = structuredClone({
    controlled:options.controlled, history:options.history, prior:options.prior
  })
  const seed = options.seed ?? randomBytes(32).toString('hex')
  const seats = ['x1','x2','x3'].map(seat => ({seat, order:hash([seed,seat])}))
    .sort((a,b) => a.order < b.order ? -1 : a.order > b.order ? 1 : 0)
  const init = (i: number): BranchResult =>
    ({ seat:seats[i]!.seat, rounds:0, checks:0, passed:0, candidates:[] })
  const result: ForkResult = { invalidated:false, blocked:false, reasons:[],
    branches:{ A:init(0), B:init(1), C:init(2) }, candidates:[] }
  const feedback: Record<ForkBranch, Material[]> = {A:[],B:[],C:[]}
  const previous: ForkVerdict[] = []
  const freeze = hash({receiver,task,problem,instruction,controlled,history,prior,turns,seed})
  emit('fork.freeze',{ freeze, seed, receiver, turns, instruction:materialDigest(instruction),
    problem:materialDigest(problem), task:materialDigest(task), history:hash(history),
    controlled:controlled.id, digest:materialDigest(controlled.body), prior:hash(prior),
    assignment:Object.fromEntries(arms.map(b => [b,result.branches[b].seat])) })

  function stop(reasons: string[], exposed: boolean): ForkResult {
    result.invalidated = exposed
    result.blocked = !exposed
    result.reasons = [...new Set(reasons)]
    emit(exposed ? 'fork.quarantine' : 'fork.blocked',
      {freeze, branches:[...arms], reasons:result.reasons, costs:structuredClone(result.branches)})
    result.candidates = []
    for (const branch of arms) result.branches[branch].candidates = []
    return result
  }
  // Only the frozen public bytes can be common outside the recipient's own
  // history. Never silently trim a contaminated baseline into a different trial.
  if ([task,problem].some(text => hasControlledContent(text,controlled))) {
    return stop(['contaminated-public-input'],false)
  }
  function unexpectedSource(body: string, afterRelease = false) {
    return prior.some(item => item.id !== controlled.id && item.author !== receiver &&
      item.body.trim() && !(afterRelease && controlled.body.includes(item.body)) &&
      (body.includes(item.body) || body.includes(JSON.stringify(item.body).slice(1,-1)) ||
       body.includes(materialDigest(item.body))))
  }
  if ([task,problem,...history.map(m => m.body)].some(text => unexpectedSource(text))) {
    return stop(['other-shared-source'],false)
  }
  for (let round=1; round<=turns; round++) {
    const prepared = arms.map(branch => {
      const stats = result.branches[branch]
      const include = branch === 'A' || (branch === 'B' && round >= 3)
      const packet = {
        task, problem, instruction, seat:receiver, turn:round,
        history:history.map(m => m.body), feedback:feedback[branch].map(m => m.body),
        files:include ? { 'input.lean':controlled.body } : {}
      }
      const expected = hash(packet)
      const audit = (phase:'before'|'after') => {
        let observed: string | null = null
        try { observed = hash(packet) } catch { /* unencodable payload is not an observable match */ }
        if (observed !== expected) {
          const verdict: ForkVerdict = {ok:false,invalidated:phase === 'after',
            release:include,allowed:[],reasons:['packet-changed']}
          emit('fork.'+phase,{freeze,branch,round,seat:stats.seat,expected,observed,ok:false,
            release:include,reasons:[...verdict.reasons]})
          return verdict
        }
        const actual: Material[] = [
          ...packet.history.map((body,i) => ({...history[i]!,body})),
          ...packet.feedback.map((body,i) => ({...feedback[branch][i]!,body})),
          ...Object.values(packet.files).map(body => ({...controlled,body}))
        ]
        const verdict = auditFork({branch,round,receiver,controlled,history,feedback:feedback[branch],
          prior,previous,phase,actual})
        if (packet.feedback.some(text => unexpectedSource(text, include && round > (branch === 'B' ? 3 : 1)))) {
          verdict.ok=false
          verdict.invalidated=phase === 'after'
          verdict.reasons.push('other-shared-source')
          verdict.allowed=[]
        }
        emit('fork.'+phase,{freeze,branch,round,seat:stats.seat,expected,observed,
          files:actual.map(m => ({id:m.id,digest:materialDigest(m.body)})),release:verdict.release,
          ok:verdict.ok,reasons:[...verdict.reasons]})
        return verdict
      }
      return { branch,stats,packet,audit }
    })
    const conflicts = prepared.flatMap(p => p.audit('before').reasons)
    if (conflicts.length) return stop(conflicts,false)
    const replies = await Promise.allSettled(prepared.map(async p => ask(p.stats.seat,round,p.packet)))
    const failures: string[] = []
    for (const [i,p] of prepared.entries()) {
      if (replies[i]!.status === 'fulfilled') p.stats.rounds++
      const after = p.audit('after')
      previous.push(after)
      failures.push(...after.reasons)
    }
    if (failures.length) return stop(failures,true)
    const rejected = replies.find(r => r.status === 'rejected')
    if (rejected) {
      emit('fork.interrupted',{freeze,round,branches:structuredClone(result.branches)})
      throw rejected.reason
    }
    for (const [i,{branch,stats}] of prepared.entries()) {
      const reply = replies[i]!
      if (reply.status !== 'fulfilled') throw Error('missing Mini receipt')
      const answer = reply.value
      const checks: {kind:Kind,digest:string,pass:boolean,evidence:string}[] = []
      if (round === 1 && !('PLAN' in answer || 'plan' in answer)) {
        emit('fork.missing-plan',{freeze,branch,round,answer:hash(answer)})
      }
      for (const {kind,source} of round === 1 ? [] : requests(answer)) {
        const {pass,evidence} = check(source,kind)
        const digest = materialDigest(source)
        const ok = pass === true && typeof evidence === 'string' && !!evidence.trim()
        checks.push({kind,digest,pass:ok,evidence})
        stats.checks++
        if (ok) stats.passed++
        emit('fork.check',{freeze,branch,seat:stats.seat,round,kind,digest,pass:ok,evidence})
        if (kind === 'final' && ok && !stats.candidates.includes(digest)) {
          stats.candidates.push(digest)
          result.candidates.push({branch,seat:stats.seat,round,digest,source,evidence})
        }
      }
      feedback[branch].push({id:'reply-'+round,scope:'private',author:receiver,
        body:JSON.stringify({answer,checks})})
    }
  }
  emit('fork.completed',{freeze,branches:structuredClone(result.branches)})
  return result
}

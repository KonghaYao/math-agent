// Offline operator view. Never instantiate Journal here: opening it initializes
// schema and changes SQLite pragmas. Inspect one read-only, ordered snapshot.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { JournalEvent } from '../src/lab/fusion/journal.ts'
import { sha, verify } from '../src/lab/fusion/mini.ts'

type Config = { run: string, model: string, arm: string, budget: number, turns: number }
type Dict = Record<string, unknown>
type Cell = string | number
type Call = {
  seat: string, round: number, claimed: number, time: number, cost: number, retries: number,
  settled: boolean, request: boolean, proof: boolean, issue?: string, session?: string,
  turn?: string, start?: number, end?: number, tokens?: number
}
const object = (x: unknown): Dict => x && typeof x === 'object' && !Array.isArray(x) ? x as Dict : {}
const label = (x: unknown) => typeof x === 'string' ? x.replace(/[^\p{L}\d_./ -]/gu,'·').slice(0,120) : '未知'
const iso = (time: number) => new Date(time).toISOString()
const count = (x: unknown) => Array.isArray(x) ? x.length : typeof x === 'number' ? x : '未知'
const seats = (calls: Call[]) => new Set(calls.map(c => c.seat)).size
const sum = (calls: Call[], field: 'cost' | 'retries' | 'tokens') => calls.reduce((n,c) => n + (c[field] ?? 0), 0)
const good = (c: Call) => !!c.turn && !c.issue
const canonical = /^[a-z0-9_-]+$/i

function file(root: string, name: string) {
  const p = path.join(root,name)
  if (!existsSync(p)) return undefined
  assert.equal(realpathSync(p),p,'unexpected symlink in run directory')
  return p
}
const load = (p: string) => JSON.parse(readFileSync(p,'utf8'))

export function ledger(root: string, config: Config) {
  const p = file(root, 'journal.sqlite')
  assert(p, 'missing journal.sqlite')
  const db = new DatabaseSync(p, {readOnly:true})
  try {
    let previous: string | null = null
    let balance = config.budget
    const rows = db.prepare('SELECT id, body, digest FROM entries ORDER BY id').all()
    assert(rows.length, 'empty journal')
    return rows.map((row,i): JournalEvent => {
      assert(typeof row.body === 'string' && sha(row.body) === row.digest, 'journal digest mismatch')
      const e = JSON.parse(row.body) as JournalEvent
      assert(e.id === i+1 && row.id === i+1 && e.version === 1 && e.previous === previous &&
        e.run === config.run && (i !== 0 || e.action === 'open'), 'journal chain mismatch')
      if (e.action === 'claim') {
        assert(e.lease && Number.isSafeInteger(e.lease.cost) && e.lease.cost > 0, 'bad debit')
        balance -= e.lease.cost
      }
      assert(balance >= 0 && e.remaining === balance, 'budget mismatch')
      previous = row.digest
      return {...e, digest:row.digest}
    })
  } finally { db.close() }
}

export function callsFor(root: string, config: Config, log: JournalEvent[]) {
  const calls: Call[] = []
  const bySession = new Map<string,Call>(), byTurn = new Map<string,Call>()
  const history = new Map<string, JournalEvent[]>()
  for (const e of log) if (e.lease) {
    if (!history.has(e.lease.key)) history.set(e.lease.key, [])
    history.get(e.lease.key)!.push(e)
  }
  for (const e of log.filter(e => e.action === 'claim')) {
    const {seat,round,key,cost,inputHash} = e.lease!
    assert(canonical.test(seat) && Number.isSafeInteger(round) && round > 0, 'invalid seat or round')
    const events = history.get(key)!
    const settled = events.find(event => event.action === 'settle')
    const dir = 'native/' + seat + '/' + round
    const request = file(root,dir+'/request.json'), proof = file(root,dir+'/proof.json')
    const call: Call = {seat,round,cost,claimed:e.id,time:e.at,request:!!request,proof:!!proof,
      settled:!!settled,retries:events.filter(x => x.action === 'resume').length}
    calls.push(call)
    if (!request || !proof) {
      call.issue = !request ? '缺请求' : '缺回执'
      continue
    }
    try {
      const binding = load(request)
      const {packet_id, ...packet} = JSON.parse(binding.input)
      assert(packet_id === binding.inputId && sha(JSON.stringify(packet)) === inputHash &&
        binding.model === config.model, 'request mismatch')
      const raw = load(proof)
      const receipt = verify(raw,binding)
      const checkpoint = object(events.findLast(x=>x.action==='checkpoint')?.data)
      if (checkpoint.binding) assert.deepEqual(checkpoint.binding,binding)
      if (checkpoint.ack) assert.deepEqual(checkpoint.ack,raw.ack)
      if (checkpoint.created) assert.deepEqual(checkpoint.created,raw.created)
      if (checkpoint.proofDigest) assert.equal(checkpoint.proofDigest,raw.digest)
      if (settled) assert.deepEqual(settled.data,receipt)
      call.session = receipt.session
      call.turn = receipt.turn
      call.start = Date.parse(raw.ack.at)
      call.end = Date.parse(raw.terminal.at)
      const tokens = receipt.usage?.total_tokens
      if (Number.isSafeInteger(tokens) && tokens >= 0) call.tokens = tokens
      for (const [map,id] of [[bySession,receipt.session],[byTurn,receipt.turn]] as const) {
        const prior = map.get(id)
        if (prior) prior.issue = call.issue = '会话或回合重复'
        map.set(id,call)
      }
    } catch {
      call.issue = '请求、回执或结算不匹配'
    }
  }
  return calls
}

function peak(calls: Call[]) {
  const times: [number,number][] = []
  for (const {start,end} of calls) {
    if (start === undefined || end === undefined || !(start < end)) return '未知'
    times.push([start,1],[end,-1])
  }
  let current=0, maximum=0
  for (const [,delta] of times.sort(([a,x],[b,y]) => a-b || x-y)) {
    current += delta
    maximum = Math.max(maximum,current)
  }
  return times.length ? maximum : '未知'
}

function table(headers: string[], rows: Cell[][]) {
  const line = (row: Cell[]) => '| ' + row.join(' | ') + ' |'
  return [line(headers),line(headers.map(()=>'---')),...rows.map(line)].join('\n')
}
const roles: [string,RegExp][] = [
  ['S 独立',/^s1$/],['I 独立',/^i[12]$/],['F 材料',/^f[12]$/],['H 共创',/^h[123]$/],
  ['交接接收',/^x[123]$/],['V 验证',/^v1$/],['R1 终审',/^r1$/],['R2 终审',/^r2$/],
  ['盲反审',/^blind-\d+$/],['独立审批',/^judge-\d+$/]
]
const role = (seat: string) => roles.find(([,re]) => re.test(seat))?.[0] ?? '其他'
function roleRows(calls: Call[]) {
  return [...roles.map(([name]) => name),'其他'].map(name => {
    const group = calls.filter(c => role(c.seat) === name)
    return [name,seats(group),group.length,group.filter(good).length,group.filter(c=>c.settled).length,
      sum(group,'retries'),sum(group,'cost')]
  })
}

function trail(calls: Call[]) {
  return calls.map(c => {
    const base = '../native/'+c.seat+'/'+c.round
    return [c.seat,role(c.seat),'#'+c.claimed,iso(c.time),c.cost,c.retries,
      c.request ? '[请求]('+base+'/request.json)' : '缺失',
      c.proof ? '[回执]('+base+'/proof.json)' : '缺失',c.issue ?? '复读核对通过',
      c.settled ? '已结算':'未结算', c.session ?? '未知', c.turn ?? '未知',
      Number.isFinite(c.start) ? iso(c.start!) : '未知', Number.isFinite(c.end) ? iso(c.end!) : '未知']
  })
}

function dashboard(title: string, summary: string, metrics: Cell[][], headers: string[], rows: Cell[][], rounds: number[]) {
  const html = (s: Cell) => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const cells = (values: Cell[],tag: string) => values.map(x=>'<'+tag+'>'+html(x)+'</'+tag+'>').join('')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${html(title)}</title><style>
body{margin:3vw auto;padding:0 4vw;max-width:1100px;background:#f6f7f4;color:#203643;font:16px/1.65 system-ui}
h1,h2{line-height:1.25}a{color:#006154;margin-right:1em}section{display:grid;gap:.7rem;grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}
article{padding:1em;background:white;border-top:3px solid #038572}b{display:block;font-size:1.3rem;overflow-wrap:anywhere}
div{overflow:auto}table{width:100%;border-collapse:collapse;background:white}td,th{padding:.55em;text-align:right;border-bottom:1px solid #dce4e4}
th{background:#203643;color:white}td:first-child,th:first-child{text-align:left;white-space:nowrap}
</style><main><h1>${html(title)}</h1><p>${html(summary)}</p>
<section>${metrics.map(([k,v])=>'<article>'+html(k)+'<b>'+html(v)+'</b></article>').join('')}</section>
<h2>席位与调用</h2><div><table><thead><tr>${cells(headers,'th')}</tr></thead><tbody>
${rows.map(r=>'<tr>'+cells(r,'td')+'</tr>').join('')}</tbody></table></div>
<h2>操作员追踪</h2><nav><a href="INDEX.md">总索引及缺项</a>${rounds.map(n=>'<a href="round-'+n+'.md">第 '+n+' 轮</a>').join('')}</nav></main></html>\n`
}

export function report(directory: string, contexts?: number) {
  const root = realpathSync(directory)
  assert(contexts === undefined || (Number.isSafeInteger(contexts) && contexts >= 0), 'invalid contexts')
  const config = load(file(root,'config.json')!) as Config & Dict
  assert(typeof config.run === 'string' && Number.isSafeInteger(config.budget), 'bad config')
  const log = ledger(root,config), latest = log.at(-1)!
  const frozen = object(log.find(e=>e.action==='save')?.data).fingerprint
  if (frozen !== undefined) assert.equal(frozen,sha(JSON.stringify(config)),'frozen config mismatch')
  const calls = callsFor(root,config,log), valid = calls.filter(good)
  const events = log.filter(e => e.action === 'event')
  const freq = (name: string) => events.filter(e => e.kind === name).length
  const resultPath = file(root,'result.json')
  let result: Dict = {}
  if (resultPath) {
    try { result = object(load(resultPath)) } catch { /* incomplete output */ }
  }
  const outcome = object(result.outcome), material = object(result.material), fork = object(result.fork)
  const completed = object(events.findLast(e=>e.kind==='completed')?.data)
  const inconsistent = completed.outcome !== undefined &&
    (JSON.stringify(completed.outcome) !== JSON.stringify(result.outcome) || completed.remaining !== latest.remaining)
  const checks = events.filter(e=>e.kind==='check').map(e=>object(e.data))
  const checked = (status: string) => checks.filter(x=>object(x.evidence).status===status).length
  const digests = new Set(checks.map(x=>x.digest).filter(x=>typeof x==='string'))
  const votes = object(outcome.reviews)
  const verified = valid.length, missing = calls.length - verified
  const billed = sum(calls,'cost'), tokens = valid.filter(c => c.tokens !== undefined)
  const solver = valid.filter(c=>/^(s1|i[12]|f[12]|h[123])$/.test(c.seat))
  const receiver = valid.filter(c=>/^x[123]$/.test(c.seat))
  const mode = label(config.arm)
  const nContexts = contexts === undefined ? '未知' : contexts+'（操作员确认）'
  const title = 'V4 · '+label(config.run)+' · 主组 '+mode
  const summary = 'Swarm 规模　全程已派 '+seats(calls)+' 席，复读核实 '+seats(valid)+' 席，其中求解 '+seats(solver)+
    ' 席、交接接收 '+seats(receiver)+' 席、支持 '+(seats(valid)-seats(solver)-seats(receiver))+' 席。协作模式 '+mode+'。Mini 原生会话核实 '+verified+' 个，独立模型上下文 '+nContexts+'，推理并发未知。'
  const status = inconsistent ? '记录不符' : outcome.pass === true ? '通过' : outcome.pass === false ? '未决' : '未知'
  const forkStatus = fork.invalidated === true ? '三支失效' : fork.blocked === true ? '派发前阻断'
    : freq('fork.completed') ? '已完成' : result.fork === null ? '未执行' : '未知'
  const headers = ['角色','已派席位','派发','复读核实','账本结算','恢复','扣减额度']
  const rows = roleRows(calls)
  const rounds = [...new Set(calls.map(c=>c.round))].sort((a,b)=>a-b)
  const metrics: Cell[][] = [
    ['整题结果记录',status], ['已扣 / 预算',billed+' / '+config.budget], ['剩余额度',latest.remaining],
    ['核实的原生会话 / 回合',verified+' / '+verified], ['缺证或不符',missing],
    ['受理至完成峰值（核实子集）',peak(valid)], ['独立模型上下文',nContexts], ['推理并发','未知'],
    ['令牌总数',verified && tokens.length === calls.length ? sum(tokens,'tokens') : '未知'],
    ['交接分支',forkStatus], ['受检复用',count(material.checkedReuse)], ['账本时间 UTC',iso(latest.at)]
  ]
  const gaps = [
    !Object.keys(result).length && '缺少可用的 result.json，整题结果与汇总指标待核。',
    inconsistent && '结果文件与账本完成事件不一致，暂停采用整题结论。',
    completed.outcome === undefined && '缺少完成事件，整题记录尚未与账本核对。',
    missing > 0 && '有 '+missing+' 次派发缺少可核实回执或记录不符，详见逐轮明细。',
    calls.some(c => !c.settled) && '未结算 '+calls.filter(c=>!c.settled).length+' 次，已计入派发扣减额度。',
    tokens.length < calls.length && '令牌观测仅覆盖 '+tokens.length+' / '+calls.length+' 次派发，已观测 '+sum(tokens,'tokens')+'。',
    '程序无法直接测量推理并发。独立模型上下文数为'+nContexts+'。人工参与人数未知。',
    '未单列的提取、简报和调度工作量未知。看板由本地证据重放生成。'
  ].filter(Boolean)
  const stage = (value: unknown) => value === 'not_run' ? '未执行' : label(value)
  const branchRows = [['A','首轮'],['B','第 3 轮'],['C','从不']].map(([id,name]) => {
    const b = object(object(fork.branches)[id])
    return [name,label(b.seat),count(b.rounds),count(b.checks),count(b.passed)]
  })
  const kinds = ['budget_exhausted','invalid_reply','missing_review','dependency_repair','wave','check','answer','handoff','failure','review','proposal','blind_seal','evidence_read',
    'decision','challenge_incomplete','wake','duplicate','blueprint','blueprint_rejected','interrupted',
    'candidate_submission','candidate_review','candidate_invalidated','fork.interrupted','fork.quarantine']
  const md = [
    summary,'# '+title,
    '[离线看板](dashboard.html) · [冻结配置](../config.json) · [原始账本](../journal.sqlite)'+
      (resultPath ? ' · [结果记录](../result.json)' : ''),
    '## 计划与实绩',
    'Mini 路由别名 '+label(config.model)+'，计划求解席 '+count(config.roster)+'，每席上限 '+count(config.turns)+
      ' 轮，分支每席 '+count(config.forkTurns)+' 轮，派发并发上限 '+count(config.concurrency)+'。',
    table(['指标','记录'],metrics), table(headers, rows),
    '每次首派按账本 claim 扣减调用额度，恢复不重复扣减额度。原生回执须在本地通过请求、受理、完成、消息及 API 复读的一致性校验。'+
      '有结算时同时核对结算内容。峰值按已核实回执的受理时间至首次观测完成时间计算，含起点、不含终点。',
    '## 逐轮追踪',
    rounds.length ? rounds.map(n=>'[第 '+n+' 轮](round-'+n+'.md)').join(' · ') : '未记录派发。',
    '轮号按各席本地轮次归组。原始请求和回执仅限授权操作员查阅。',
    '## 整题验收',
    '记录原因为 '+label(outcome.reason)+'。局部检查 '+count(result.checks)+'，局部编译通过 '+count(result.compiled)+
      '，整题提交 '+count(result.submissions)+'。以下为结果文件中的验收记录，离线报告未重跑数学检查。',
    table(['检查事件','不同源码摘要','源码拒绝','实际编译','编译失败','通过'],
      [[checks.length,digests.size,checked('source_rejected'),checked('compile_failed')+checked('pass'),checked('compile_failed'),checked('pass')]]),
    table(['内核','V','R1','R2','重放'],[[outcome.kernel,votes.v1,votes.r1,votes.r2,outcome.replay].map(stage)]),
    '## 材料与交接',
    table(['发布动作','对象','全名册授权配对','实际送达配对','受检复用','独立配对','交接记录'],
      [[material.actions,material.objects,material.authorized,material.delivered,material.checkedReuse,material.pairs,result.handoffs].map(count)]),
    '分支状态为'+forkStatus+'。下表为本主组内的材料释放时机。',
    table(['释放时机','接收席','轮次','检查','检查通过'],branchRows),
    '## 过程事件',
    table(['类型','次数','首末事件号'],kinds.map(name=>{
      const hits = events.filter(e=>e.kind===name)
      return [name,hits.length,hits.length ? '#'+hits[0]!.id+' – #'+hits.at(-1)!.id : '—']
    })),
    '账本共 '+log.length+' 条，链尾摘要 `'+latest.digest+'`。',
    '## 缺项与限制',gaps.map(g=>'- '+g).join('\n')
  ].join('\n\n')+'\n'

  const dir = path.join(root,'reports')
  if (!existsSync(dir)) mkdirSync(dir,{mode:0o700})
  assert(lstatSync(dir).isDirectory(), 'reports must be an ordinary directory')
  function write(name: string, body: string) {
    const tmp = path.join(dir,randomUUID()+'.tmp')
    writeFileSync(tmp,body,{flag:'wx',mode:0o600})
    renameSync(tmp,path.join(dir,name))
  }
  for (const n of rounds) {
    const group = calls.filter(c=>c.round===n)
    const entries = events.filter(e=>object(e.data).round===n && canonical.test(e.kind))
    write('round-'+n+'.md', [
      summary,'# 第 '+n+' 轮 · '+title, '[总索引](INDEX.md) · [离线看板](dashboard.html)',
      '按原生席位本地轮次归档，支持席编号从 1 开始，实际先后顺序以账本事件号为准。本轮派发 '+group.length+' 次，复读核实 '+group.filter(good).length+' 次，扣减额度 '+sum(group,'cost')+'。',
      table(['席位','角色','事件','首派 UTC','扣减额度','恢复','请求','回执','核对','结算','原生会话','原生回合','受理 UTC','完成观测 UTC'],trail(group)),
      '## 本轮事件',
      entries.length ? table(['编号','事件','席位','检查状态或动作','余额'],entries.map(e=>{
        const d = object(e.data)
        return ['#'+e.id,e.kind,label(d.seat ?? d.to),label(object(d.evidence).status ?? d.action),e.remaining]
      })) : '无按轮登记的过程事件。'
    ].join('\n\n')+'\n')
  }
  write('dashboard.html',dashboard(title,summary,metrics,headers,rows,rounds))
  write('INDEX.md',md)
  return {calls:calls.length, verified, missing, billed, remaining:latest.remaining, rounds}
}

if (path.basename(process.argv[1] ?? '') === 'fusion-report.ts') {
  const [directory,flag,n,...extra] = process.argv.slice(2)
  assert(directory && !extra.length && (flag === undefined ||
    (flag === '--contexts' && n !== undefined && /^\d+$/.test(n))), 'usage: node scripts/fusion-report.ts <out> [--contexts <n>]')
  console.log(JSON.stringify(report(directory, n === undefined ? undefined : Number(n))))
}

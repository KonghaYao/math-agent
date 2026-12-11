import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'

export type Edge = readonly [number, number]
export type Instance = {n: number, E: Edge[], T: number[], u: number, v: number}
export type Counts = {countFalse: bigint, countTrue: bigint, delta: bigint, total: bigint}
export type Gadget = readonly [number, number]
export const GADGETS: readonly Gadget[] = [[1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [3, 2], [3, 3]]
type Matrix = {same: bigint[][], cross: bigint[][], total: bigint}
type MacroEdge = {edge: Edge, weights: readonly bigint[]}

// 独立检查公开 Valid：规范方向、无重复，以及单层 BFS 连通。
export function validGraph(n: number, E: readonly Edge[]): boolean {
  if (!Number.isSafeInteger(n) || n < 0) return false
  if (n === 0) return E.length === 0
  const seen = new Set<string>()
  const adj: number[][] = Array.from({length: n}, () => [])
  for (const [x, y] of E) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x >= y || y >= n) return false
    const key = `${x},${y}`
    if (seen.has(key)) return false
    seen.add(key)
    adj[x]!.push(y)
    adj[y]!.push(x)
  }
  const reached = new Set([0]), queue = [0]
  for (let i = 0; i < queue.length; i++) for (const y of adj[queue[i]!]!) {
    if (!reached.has(y)) { reached.add(y); queue.push(y) }
  }
  return reached.size === n
}

function checkInput(c: Instance) {
  if (!validGraph(c.n, c.E)) throw new Error('输入不满足公开 Valid')
  if (![c.u, c.v, ...c.T].every(x => Number.isInteger(x) && x >= 0 && x < c.n) || new Set(c.T).size !== c.T.length) {
    throw new Error('端点或 T 非法')
  }
}

function matrix(n: number, total: bigint): Matrix {
  return {same: Array.from({length: n}, () => Array<bigint>(n).fill(0n)),
    cross: Array.from({length: n}, () => Array<bigint>(n).fill(0n)), total}
}
function select(m: Matrix, u: number, v: number): Counts {
  const countFalse = m.same[u]![v]!, countTrue = m.cross[u]![v]!
  if (countFalse < 0n || countTrue < 0n || countFalse > m.total || countTrue > m.total) throw new Error('计数越界')
  return {countFalse, countTrue, delta: countFalse - countTrue, total: m.total}
}

// 实现一：枚举有序 (A,B)，每个配置在实际 2n 顶点邻接表上 BFS。
// 不调用分区合并、DP 或 gadget 权重代码。
export function bfsMatrix(n: number, E: readonly Edge[], T: readonly number[]): Matrix {
  if (E.length > 12) throw new Error('独立 BFS 复算上限为 12 条边；不能冒充已复核')
  const subsets = 2 ** E.length, result = matrix(n, 4n ** BigInt(E.length))
  for (let A = 0; A < subsets; A++) for (let B = 0; B < subsets; B++) {
    const adj: number[][] = Array.from({length: 2 * n}, () => [])
    const add = (x: number, y: number) => { adj[x]!.push(y); adj[y]!.push(x) }
    E.forEach(([x, y], i) => {
      if (Math.floor(A / 2 ** i) % 2) add(x, y)
      if (Math.floor(B / 2 ** i) % 2) add(x + n, y + n)
    })
    for (const t of T) add(t, t + n)
    for (let u = 0; u < n; u++) {
      const seen = new Uint8Array(2 * n), queue = [u]
      seen[u] = 1
      for (let i = 0; i < queue.length; i++) for (const y of adj[queue[i]!]!) {
        if (!seen[y]) { seen[y] = 1; queue.push(y) }
      }
      for (let v = 0; v < n; v++) {
        if (seen[v]) result.same[u]![v]!++
        if (seen[v + n]) result.cross[u]![v]!++
      }
    }
  }
  return result
}
export function countBfs(c: Instance): Counts { checkInput(c); return select(bfsMatrix(c.n, c.E, c.T), c.u, c.v) }

// 实现二：连通分区的 canonical labels；相同分区精确汇总 bigint 质量。
function merge(p: number[], x: number, y: number): number[] {
  const a = p[x]!, b = p[y]!
  if (a === b) return p
  const renamed = p.map(z => z === b ? a : z), labels = new Map<number, number>()
  return renamed.map(z => {
    if (!labels.has(z)) labels.set(z, labels.size)
    return labels.get(z)!
  })
}
function dpMatrix(n: number, edges: MacroEdge[], T: readonly number[]): Matrix {
  let initial = Array.from({length: 2 * n}, (_, i) => i)
  for (const t of T) initial = merge(initial, t, t + n)
  let states = new Map<string, {p: number[], w: bigint}>([[initial.join(','), {p: initial, w: 1n}]])
  let total = 1n
  for (const {edge: [x, y], weights} of edges) {
    const next = new Map<string, {p: number[], w: bigint}>()
    for (const {p, w} of states.values()) {
      const a = merge(p, x, y), b = merge(p, x + n, y + n)
      const targets = [p, a, b, merge(a, x + n, y + n)]
      targets.forEach((q, i) => {
        const key = q.join(','), weight = w * weights[i]!, old = next.get(key)
        if (old) old.w += weight
        else next.set(key, {p: q, w: weight})
      })
    }
    total *= weights.reduce((a, b) => a + b, 0n)
    if ([...next.values()].reduce((s, x) => s + x.w, 0n) !== total) throw new Error('DP 前缀质量不守恒')
    states = next
  }
  const result = matrix(n, total)
  for (const {p, w} of states.values()) for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) {
    if (p[u] === p[v]) result.same[u]![v]! += w
    if (p[u] === p[v + n]) result.cross[u]![v]! += w
  }
  return result
}
export function countDp(c: Instance): Counts {
  checkInput(c)
  return select(dpMatrix(c.n, c.E.map(edge => ({edge, weights: [1n, 1n, 1n, 1n]})), c.T), c.u, c.v)
}

export function gadgetWeights([r, l]: Gadget): readonly bigint[] {
  if (!GADGETS.some(([a, b]) => a === r && b === l)) throw new Error('非固定参数')
  const d = 2n ** BigInt(r * l), b = (2n ** BigInt(l) - 1n) ** BigInt(r), a = d - b
  return [b * b, a * b, a * b, a * a]
}
export function expand(c: Instance, gadgets: readonly Gadget[]): Instance {
  if (gadgets.length !== c.E.length) throw new Error('参数长度不符')
  let n = c.n
  const E: Edge[] = []
  c.E.forEach(([x, y], i) => {
    const [r, l] = gadgets[i]!
    gadgetWeights([r, l])
    for (let j = 0; j < r; j++) {
      let last = x
      for (let s = 1; s <= l; s++) {
        const next = s === l ? y : n++
        E.push(last < next ? [last, next] : [next, last])
        last = next
      }
    }
  })
  return {...c, n, E: E.sort(([a, b], [x, y]) => a - x || b - y), T: [...c.T]}
}
export function countWeighted(c: Instance, gadgets: readonly Gadget[]): Counts {
  checkInput(c)
  if (gadgets.length !== c.E.length) throw new Error('参数长度不符')
  return select(dpMatrix(c.n, c.E.map((edge, i) => ({edge, weights: gadgetWeights(gadgets[i]!)})), c.T), c.u, c.v)
}

// 用单层显式子集 + BFS 验证每种 gadget 的连接/不连接 fiber；内部点没有竖边。
export function validateGadgetFibers() {
  return GADGETS.map(g => {
    const c = expand({n: 2, E: [[0, 1]], T: [], u: 0, v: 1}, [g])
    let open = 0n, closed = 0n
    for (let mask = 0; mask < 2 ** c.E.length; mask++) {
      const adj: number[][] = Array.from({length: c.n}, () => [])
      c.E.forEach(([x, y], i) => { if (Math.floor(mask / 2 ** i) % 2) { adj[x]!.push(y); adj[y]!.push(x) } })
      const seen = new Set([0]), queue = [0]
      for (let j = 0; j < queue.length; j++) for (const y of adj[queue[j]!]!) if (!seen.has(y)) { seen.add(y); queue.push(y) }
      if (seen.has(1)) open++
      else closed++
    }
    const weights = [closed * closed, open * closed, open * closed, open * open]
    if (!validGraph(c.n, c.E) || weights.some((w, i) => w !== gadgetWeights(g)[i])) throw new Error('gadget fiber 校验失败')
    return {gadget: g, expanded: c, open, closed, weights, valid: true}
  })
}

export const KNOWN: {name: string, c: Instance, expected: bigint}[] = [
  {name: 'path-3 7/7', c: {n: 3, E: [[0, 1], [1, 2]], T: [0, 2], u: 0, v: 2}, expected: 7n},
  {name: 'path-3 9/9', c: {n: 3, E: [[0, 1], [1, 2]], T: [0, 1, 2], u: 0, v: 2}, expected: 9n},
  {name: 'path-3 12/12', c: {n: 3, E: [[0, 1], [1, 2]], T: [0, 1], u: 0, v: 1}, expected: 12n},
  {name: 'C4 126/126', c: {n: 4, E: [[0, 1], [0, 3], [1, 2], [2, 3]], T: [1, 3], u: 0, v: 2}, expected: 126n},
  {name: 'K4-uv 558/558', c: {n: 4, E: [[0, 2], [0, 3], [1, 2], [1, 3], [2, 3]], T: [2, 3], u: 0, v: 1}, expected: 558n},
]
function universe(n: number): Edge[] {
  const edges: Edge[] = []
  for (let x = 0; x < n; x++) for (let y = x + 1; y < n; y++) edges.push([x, y])
  return edges
}
function bits(mask: number, n: number): number[] {
  return Array.from({length: n}, (_, i) => i).filter(i => Math.floor(mask / 2 ** i) % 2 === 1)
}
export function* graphs(minN: number, maxN: number, maxEdges: number) {
  for (let n = minN; n <= maxN; n++) {
    const all = universe(n)
    for (let m = n - 1; m <= Math.min(maxEdges, all.length); m++) {
      // 游标按 (n,m,edgeMask) 排序；不使用图同构约简。
      for (let edgeMask = 0; edgeMask < 2 ** all.length; edgeMask++) {
        const indexes = bits(edgeMask, all.length)
        if (indexes.length !== m) continue
        const E = indexes.map(i => all[i]!)
        if (validGraph(n, E)) yield {n, m, edgeMask, E}
      }
    }
  }
}
export function validateSmall(maxN = 4, onCase?: (receipt: unknown) => void) {
  let graphCount = 0, groups = 0, cases = 0, negative = 0
  for (const {n, E} of graphs(1, maxN, 6)) {
    graphCount++
    for (let t = 0; t < 2 ** n; t++) {
      const T = bits(t, n), bfs = bfsMatrix(n, E, T)
      const dp = dpMatrix(n, E.map(edge => ({edge, weights: [1n, 1n, 1n, 1n]})), T)
      groups++
      for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) {
        const a = select(bfs, u, v), b = select(dp, u, v)
        if (stringify(a) !== stringify(b)) throw new Error(`双实现不一致：${stringify({n, E, T, u, v, bfs: a, dp: b})}`)
        onCase?.({n, E, T, u, v, bfs: a, dp: b, consistent: true, valid: validGraph(n, E), witness: a.delta < 0n ? {n, E, T, u, v, ...a} : null})
        if (a.delta < 0n) negative++
        cases++
      }
    }
  }
  const known = KNOWN.map(({name, c, expected}) => {
    const a = countBfs(c), b = countDp(c)
    if (stringify(a) !== stringify(b) || a.countFalse !== expected || a.countTrue !== expected) throw new Error(`已知计数失败：${name}`)
    return {name, ...c, ...a, valid: validGraph(c.n, c.E)}
  })
  return {maxN, graphCount, groups, cases, negative, consistent: true, known}
}
export function stringify(x: unknown): string { return JSON.stringify(x, (_k, v) => typeof v === 'bigint' ? v.toString() : v) }

export function* assignments(m: number): Generator<Gadget[]> {
  const base = () => Array.from({length: m}, () => GADGETS[0]!)
  yield base()
  for (let i = 0; i < m; i++) for (const g of GADGETS.slice(1)) { const a = base(); a[i] = g; yield a }
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
    for (const g of GADGETS.slice(1)) for (const h of GADGETS.slice(1)) { const a = base(); a[i] = g; a[j] = h; yield a }
  }
}
export type Cursor = {n: number, m: number, edgeMask: number, assignment: number, t: number}
type SearchOptions = {mode: 'simple' | 'gadget', minN: number, maxN: number, maxEdges: number,
  maxGroups: number, milliseconds: number, out: string, start?: Cursor}
function compare(a: Cursor, b: Cursor) {
  for (const k of ['n', 'm', 'edgeMask', 'assignment', 't'] as const) if (a[k] !== b[k]) return a[k] - b[k]
  return 0
}

// 命中后不再扩域。首稿与每次严格负差守卫下的缩减分开保存。
export function minimize(c: Instance): {instance: Instance, counts: Counts, steps: unknown[]} {
  let current = c, counts = countDp(c)
  const steps: unknown[] = []
  if (counts.delta >= 0n) throw new Error('最小化需要严格负差')
  let changed = true
  while (changed) {
    changed = false
    const candidates: Instance[] = []
    for (let i = 0; i < current.E.length; i++) candidates.push({...current, E: current.E.filter((_e, j) => j !== i)})
    for (const t of current.T) candidates.push({...current, T: current.T.filter(x => x !== t)})
    for (let x = 0; x < current.n; x++) {
      if (x === current.u || x === current.v) continue
      const relabel = (y: number) => y > x ? y - 1 : y
      candidates.push({n: current.n - 1, E: current.E.filter(([a, b]) => a !== x && b !== x).map(([a, b]) => [relabel(a), relabel(b)]),
        T: current.T.filter(y => y !== x).map(relabel), u: relabel(current.u), v: relabel(current.v)})
    }
    if (candidates.some(candidate => candidate.E.length < current.E.length)) {
      // 非端点、非 T 的二度点可压缩为直接边；仅接受仍简单且严格负差者。
      for (let x = 0; x < current.n; x++) {
        if (x === current.u || x === current.v || current.T.includes(x)) continue
        const neighbors = current.E.flatMap(([a, b]) => a === x ? [b] : b === x ? [a] : [])
        if (neighbors.length !== 2) continue
        const [a, b] = neighbors.sort((a, b) => a - b)
        if (current.E.some(([y, z]) => y === a && z === b)) continue
        const relabel = (y: number) => y > x ? y - 1 : y
        candidates.push({n: current.n - 1,
          E: [...current.E.filter(([y, z]) => y !== x && z !== x), [a!, b!] as Edge].map(([y, z]) => [relabel(y), relabel(z)]),
          T: current.T.map(relabel), u: relabel(current.u), v: relabel(current.v)})
      }
    }
    for (const candidate of candidates) {
      if (!validGraph(candidate.n, candidate.E)) continue
      const next = countDp(candidate)
      if (next.delta < 0n) { steps.push({instance: candidate, counts: next}); current = candidate; counts = next; changed = true; break }
    }
  }
  return {instance: current, counts, steps}
}
function witness(c: Instance, counts: Counts, out: string, provenance: unknown) {
  fs.writeFileSync(`${out}.first-witness.json`, stringify({instance: c, counts, provenance, valid: validGraph(c.n, c.E)}), {flag: 'wx'})
  const reduced = minimize(c)
  let independent: Counts | null = null
  if (reduced.instance.E.length <= 12) {
    independent = countBfs(reduced.instance)
    if (stringify(independent) !== stringify(reduced.counts)) throw new Error('负差独立复算不一致')
  }
  const result = {...reduced, independent, valid: validGraph(reduced.instance.n, reduced.instance.E),
    verified: independent !== null, lean: {target: 'Counterexample', ...reduced.instance,
      remaining: '需证明有限 BFS/分区计算与 Path、Choices、Count 等价，再以公开定义构造 Valid 和严格计数不等式；当前不是 Lean 证书'},
    blocker: independent === null ? '展开图仍超过独立 BFS 的 12 边上限；不能认定原题反例，需另一个精确算法或证书' : null}
  fs.writeFileSync(`${out}.witness.json`, stringify(result), {flag: 'wx'})
  return result
}

export function search(options: SearchOptions) {
  const {mode, minN, maxN, maxEdges, out} = options
  // 每次执行均重新通过 C1；失败时绝不开始大搜索。
  const validation = validateSmall(), fibers = mode === 'gadget' ? validateGadgetFibers() : []
  fs.mkdirSync(path.dirname(out), {recursive: true})
  const fd = fs.openSync(`${out}.jsonl`, 'wx'), started = Date.now()
  let groups = 0, cases = 0, graphsVisited = 0, expandedChecks = 0, next: Cursor | null = null
  let last: Cursor | null = null, stopped: 'exhausted' | 'budget' | 'negative' = 'exhausted', hit: unknown = null
  const reasons: Record<string, number> = {none: 0, endpoint: 0, emptyT: 0}
  const summaryPath = `${out}.summary.json`
  // 不覆盖旧归档；summary 在相应 JSONL 成功独占创建后写入。
  try {
    outer: for (const graph of graphs(minN, maxN, maxEdges)) {
      const {n, m, edgeMask, E} = graph
      let visited = false, index = 0
      for (const params of mode === 'gadget' ? assignments(m) : [E.map(() => GADGETS[0]!)]) {
        const assignment = index++
        for (let t = 0; t < 2 ** n; t++) {
          const cursor: Cursor = {n, m, edgeMask, assignment, t}
          if (options.start && compare(cursor, options.start) < 0) continue
          if (groups >= options.maxGroups || Date.now() - started >= options.milliseconds) { next = cursor; stopped = 'budget'; break outer }
          if (!visited) { graphsVisited++; visited = true }
          const T = bits(t, n), source = {n, E, T, u: 0, v: 1}
          const expanded = mode === 'gadget' ? expand(source, params) : source
          if (!validGraph(expanded.n, expanded.E)) throw new Error('展开图不满足 Valid')
          const dp = dpMatrix(n, E.map((edge, i) => ({edge, weights: gadgetWeights(params[i]!)})), T)
          if (dp.total !== 4n ** BigInt(expanded.E.length)) throw new Error('展开质量不一致')
          // 对小展开图逐组再以完整 BFS 校验，不仅检查宏观权重。
          let expandedBfs: Matrix | null = null
          if (mode === 'gadget' && expanded.E.length <= 6) { expandedBfs = bfsMatrix(expanded.n, expanded.E, T); expandedChecks++ }
          for (let u = 0; u < n; u++) for (let v = u + 1; v < n; v++) {
            const counts = select(dp, u, v)
            if (expandedBfs && stringify(counts) !== stringify(select(expandedBfs, u, v))) throw new Error('展开 Count 不一致')
            const reason = T.includes(u) || T.includes(v) ? 'endpoint' : T.length === 0 ? 'emptyT' : 'none'
            reasons[reason]!++
            // 首版不真正剪枝；标记可剪枝理由但仍精确计算两边，包括所有 |T|=1。
            if (reason === 'endpoint' && counts.delta !== 0n) throw new Error('端点事实回归失败')
            if (reason === 'emptyT' && counts.countTrue !== 0n) throw new Error('空 T 回归失败')
            fs.writeSync(fd, stringify({cursor: {...cursor, u, v}, n, E, T, u, v, ...counts,
              valid: true, witness: counts.delta < 0n ? {...expanded, u, v, ...counts} : null,
              pruning: {applied: false, eligible: reason}, ...(mode === 'gadget' ? {gadgets: params, expandedN: expanded.n, expandedE: expanded.E} : {})}) + '\n')
            cases++
            if (counts.delta < 0n) {
              if (mode === 'gadget' && stringify(countDp({...expanded, u, v})) !== stringify(counts)) throw new Error('负差展开图 Count 与加权 DP 不一致')
              hit = witness({...expanded, u, v}, counts, out, {cursor: {...cursor, u, v}, skeleton: source, gadgets: params})
              stopped = 'negative'; last = cursor; break outer
            }
          }
          groups++; last = cursor
        }
      }
    }
  } finally { fs.closeSync(fd) }
  const summary = {options, validation, fibers, groups, cases, graphsVisited, expandedChecks, reasons, last, next,
    completed: stopped === 'exhausted', stopped, elapsedMs: Date.now() - started, witness: hit,
    sourceSha256: createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex'),
    cursorOrder: ['n', 'm', 'edgeMask', 'assignment', 't', 'u', 'v'],
    scope: '只对已完成游标阴性，不是 Claim 证明；|T|=1 全保留；u<v 按任务指定，不作额外同构约简'}
  fs.writeFileSync(summaryPath, stringify(summary), {flag: 'wx'})
  return summary
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), command = args.shift()
  const arg = (name: string, fallback: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1]! : fallback }
  if (command === 'validate') {
    const out = arg('out', '')
    let fd: number | undefined
    if (out) { fs.mkdirSync(path.dirname(path.resolve(out)), {recursive: true}); fd = fs.openSync(`${out}.jsonl`, 'wx') }
    try {
      const result = {validation: validateSmall(4, fd === undefined ? undefined : receipt => fs.writeSync(fd!, stringify(receipt) + '\n')), fibers: validateGadgetFibers(),
        sourceSha256: createHash('sha256').update(fs.readFileSync(fileURLToPath(import.meta.url))).digest('hex')}
      if (out) fs.writeFileSync(`${out}.summary.json`, stringify(result), {flag: 'wx'})
      console.log(stringify(result))
    } finally { if (fd !== undefined) fs.closeSync(fd) }
  }
  else if (command === 'search') {
    const mode = arg('mode', 'simple')
    if (mode !== 'simple' && mode !== 'gadget') throw new Error('mode 必须是 simple 或 gadget')
    const minN = Number(arg('min-n', '4')), maxN = Number(arg('max-n', mode === 'simple' ? '6' : '7'))
    const maxEdges = Number(arg('max-edges', '10')), maxGroups = Number(arg('max-groups', '1000000000')), milliseconds = Number(arg('ms', '60000'))
    if (![minN, maxN, maxEdges, maxGroups, milliseconds].every(Number.isSafeInteger) || minN < 4 || maxN < minN || maxN > (mode === 'simple' ? 6 : 7) || maxEdges < 1 || maxEdges > 10 || maxGroups < 1 || milliseconds < 1) throw new Error('搜索边界非法')
    const startText = arg('start', ''), start = startText ? JSON.parse(startText) as Cursor : undefined
    if (start && (!Object.values(start).every(Number.isSafeInteger) || start.n < minN || start.n > maxN || start.m < 0 || start.edgeMask < 0 || start.assignment < 0 || start.t < 0)) throw new Error('游标非法')
    console.log(stringify(search({mode, minN, maxN, maxEdges, maxGroups, milliseconds, out: path.resolve(arg('out', 'finite-check-run')), start})))
  } else throw new Error('用法：finite-check.ts validate | search --mode simple|gadget --out PATH [--min-n N --max-n N --max-edges M --max-groups K --ms MS --start JSON]')
}

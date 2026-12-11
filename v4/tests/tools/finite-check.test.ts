import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  KNOWN, GADGETS, countBfs, countDp, countWeighted, expand, validGraph,
  validateSmall, validateGadgetFibers, assignments, graphs, search,
  type Instance, type Gadget,
} from '../../tools/finite-check.ts'

for (const {name, c, expected} of KNOWN) test(name, () => {
  const bfs = countBfs(c), dp = countDp(c)
  assert.deepEqual(bfs, dp)
  assert.equal(bfs.countFalse, expected)
  assert.equal(bfs.countTrue, expected)
  assert.equal(bfs.delta, 0n)
  assert.equal(bfs.total, 4n ** BigInt(c.E.length))
})

test('全部 n≤4 连通标号简单图、全部 T、全部有序端点逐项一致', () => {
  const result = validateSmall()
  assert.equal(result.graphCount, 44)
  assert.equal(result.consistent, true)
  assert.equal(result.negative, 0)
  assert.ok(result.cases > 10000)
})

test('Valid 独立拒绝重复、自环、逆向、越界和不连通图', () => {
  assert.equal(validGraph(0, []), true)
  assert.equal(validGraph(1, []), true)
  for (const E of [[[0, 1], [0, 1]], [[0, 0]], [[1, 0]], [[0, 2]], []] as Instance['E'][]) {
    assert.equal(validGraph(2, E), false)
  }
  assert.throws(() => countDp({n: 2, E: [[0, 1]], T: [2], u: 0, v: 1}))
  assert.throws(() => countDp({n: 2, E: [[0, 1]], T: [0, 0], u: 0, v: 1}))
})

test('单点 T 不剪枝；空 T 与同端点保留原 Count 语义', () => {
  const base: Instance = {n: 3, E: [[0, 1], [1, 2]], T: [1], u: 0, v: 2}
  assert.deepEqual(countDp(base), countBfs(base))
  assert.equal(countDp({...base, T: []}).countTrue, 0n)
  assert.equal(countDp({...base, u: 1, v: 1}).countFalse, 16n)
})

test('固定全部七种 gadget 的单层 fiber 以独立 BFS 穷举', () => {
  const fibers = validateGadgetFibers()
  assert.equal(fibers.length, 7)
  for (const f of fibers) {
    assert.equal(f.valid, true)
    assert.equal(f.open + f.closed, 2n ** BigInt(f.expanded.E.length))
    assert.ok(f.expanded.T.length === 0)
  }
})

test('七种 gadget 各自完整两层 Count 与展开 BFS 一致', () => {
  const base: Instance = {n: 2, E: [[0, 1]], T: [0], u: 0, v: 1}
  for (const g of GADGETS) {
    const expanded = expand(base, [g])
    assert.equal(validGraph(expanded.n, expanded.E), true)
    assert.deepEqual(countWeighted(base, [g]), countBfs(expanded))
  }
})

test('gadget 展开保持 Valid；小展开完整 BFS 与加权 DP 逐计数一致', () => {
  const base: Instance = {n: 4, E: [[0, 1], [0, 3], [1, 2], [2, 3]], T: [1, 3], u: 0, v: 2}
  for (const g of GADGETS.slice(0, 4)) {
    const params: Gadget[] = [g, [1, 1], [1, 1], [1, 1]]
    const expanded = expand(base, params)
    assert.equal(validGraph(expanded.n, expanded.E), true)
    assert.deepEqual(expanded.T, base.T)
    assert.deepEqual(countWeighted(base, params), countBfs(expanded))
    assert.deepEqual(countWeighted(base, params), countDp(expanded))
  }
  const params: Gadget[] = [[1, 2], [1, 2], [1, 1], [1, 1]]
  assert.deepEqual(countWeighted(base, params), countBfs(expand(base, params)))
})

test('分片游标顺序与最多两条边参数枚举无重复', () => {
  const configs = [...assignments(3)]
  assert.equal(configs.length, 1 + 6 * 3 + 36 * 3)
  assert.equal(new Set(configs.map(c => JSON.stringify(c))).size, configs.length)
  assert.ok(configs.every(c => c.filter(([r, l]) => r !== 1 || l !== 1).length <= 2))
  const gs = [...graphs(4, 4, 3)]
  assert.equal(gs.length, 16)
  assert.equal(gs[0]!.edgeMask, 7)
  assert.ok(gs.every(g => validGraph(g.n, g.E)))
})

test('完整游标可继续：含所有 T 的相邻小分片不重不漏，归档不覆盖', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finite-check-'))
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}))
  const options = {mode: 'simple' as const, minN: 4, maxN: 4, maxEdges: 3, maxGroups: 2, milliseconds: 60000}
  const a = search({...options, out: path.join(dir, 'a')})
  assert.equal(a.groups, 2)
  assert.equal(a.completed, false)
  assert.equal(a.next!.t, 2)
  const b = search({...options, out: path.join(dir, 'b'), start: a.next!})
  assert.equal(b.last!.t, 3)
  const rows = fs.readFileSync(path.join(dir, 'b.jsonl'), 'utf8').trim().split('\n').map(x => JSON.parse(x))
  assert.equal(rows.length, 12)
  assert.ok(rows.every(row => row.cursor.t === 2 || row.cursor.t === 3))
  assert.ok(rows.every(row => row.pruning.applied === false))
  assert.throws(() => search({...options, out: path.join(dir, 'a')}))
})

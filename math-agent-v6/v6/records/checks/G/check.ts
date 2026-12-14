// Node 24. Run "node gvalid/check.ts" from the parent directory.
type Edge = [number, number]
type Instance = {
  n: number, E: Edge[], L: Edge[], R: Edge[], T: number[], sideTrue: number[],
  u: number, v: number, r: number, p: number
}
const range = (k: number) => Array.from({length:k}, (_,i) => i)
const bit = (mask: number, i: number) => ((mask >> i) & 1) === 1

// A vertex i is represented by i below and i+n above. Recoloring a component
// after every edge insertion computes undirected reachability, including x=x.
function labels(n: number, edges: Edge[], T: number[], choices: number) {
  const c = range(2*n)
  function join(x: number, y: number) {
    const a = c[x], b = c[y]
    if (a !== b) for (let i=0; i<c.length; ++i) if (c[i] === b) c[i] = a
  }
  for (const t of T) join(t,t+n)
  for (let i=0; i<edges.length; ++i) {
    const [x,y] = edges[i]
    if (bit(choices,i)) join(x,y)
    if (bit(choices,i+edges.length)) join(x+n,y+n)
  }
  return c
}

type Counts = {configurations: number, lower: number, upper: number, gap: number,
               M_false?: number, M_true?: number}
const cache = new Map<string, Counts>()
function tally(n: number, edges: Edge[], T: number[], x: number, y: number, p?: number) {
  const key = JSON.stringify([n, edges, T, x, y, p])
  const known = cache.get(key)
  if (known) return known
  const configurations = 4 ** edges.length
  let lower=0, upper=0, M_false=0, M_true=0
  for (let mask=0; mask<configurations; ++mask) {
    const c = labels(n,edges,T,mask)
    const a = Number(c[x] === c[y]), b = Number(c[x] === c[y+n])
    lower += a
    upper += b
    if (p !== undefined && (c[y] === c[p] || c[y+n] === c[p])) {
      if (c[x] === c[p]) M_true += a-b
      else M_false += a-b
    }
  }
  const counts: Counts = {configurations, lower, upper, gap:lower-upper}
  if (p !== undefined) Object.assign(counts, {M_false, M_true})
  cache.set(key, counts)
  return counts
}

function check(input: Instance) {
  const {n,E,L,R,T,u,v,r,p} = input
  const left = tally(n,L,T,u,r,p), right = tally(n,R,T,v,r,p)
  const full = tally(n,E,T,u,v)
  const product = left.gap * right.gap
  const correctionFalse = left.M_false! * right.M_false!
  const correctionTrue = left.M_true! * right.M_true!
  const rhs = product - correctionFalse - correctionTrue
  const result = {input, left, right, full, product, correctionFalse, correctionTrue, rhs}
  if (rhs !== full.gap) throw new Error(JSON.stringify(result))
  return result
}

function enumerate(n: number) {
  const vertices = range(n), complete: Edge[] = []
  for (const i of vertices) for (const j of vertices) if (i<j) complete.push([i,j])
  const masks = range(2**n)
  let connectedGraphs=0, partitions=0, instances=0, bothCorrectionsNonzero=0
  for (const em of range(2**complete.length)) {
    const E = complete.filter((_,i) => bit(em,i))
    const base = labels(n,E,[],2**E.length-1)
    if (!vertices.every(i => base[i] === base[0])) continue
    ++connectedGraphs
    for (const r of vertices) for (const p of vertices) if (r !== p) {
      const boundary = (x: number) => x === r || x === p
      for (const s of masks) {
        if (bit(s,r) || bit(s,p)) continue // irrelevant side bits
        const sideTrue = vertices.filter(x => bit(s,x))
        const left = (x: number) => boundary(x) || !bit(s,x)
        const right = (x: number) => boundary(x) || bit(s,x)
        if (E.some(([a,b]) => !(left(a)&&left(b)) && !(right(a)&&right(b)))) continue
        const sharedEdge = E.some(([a,b]) => boundary(a) && boundary(b))
        for (const putSharedLeft of sharedEdge ? [false,true] : [false]) {
          const L = E.filter(([a,b]) => boundary(a)&&boundary(b) ? putSharedLeft : left(a)&&left(b))
          const R = E.filter(e => !L.includes(e))
          ++partitions
          for (const tm of masks) if (bit(tm,p)) {
            const T = vertices.filter(x => bit(tm,x))
            for (const u of vertices.filter(left)) for (const v of vertices.filter(right)) {
              const z = check({n,E,L,R,T,sideTrue,u,v,r,p})
              ++instances
              if (z.correctionFalse !== 0 && z.correctionTrue !== 0) ++bothCorrectionsNonzero
            }
          }
        }
      }
    }
  }
  return {n, connectedGraphs, partitions, instances, bothCorrectionsNonzero}
}

const example = check({
  n:4, E:[[0,2],[0,3],[1,2],[1,3]], L:[[0,2],[1,2]], R:[[0,3],[1,3]],
  T:[1], sideTrue:[3], u:2, v:3, r:0, p:1
})
const bySize = [2,3,4].map(enumerate)
const instances = bySize.reduce((sum,row) => sum+row.instances,0)
console.log(JSON.stringify({example, checks:{bySize, instances, mismatches:0}, notes:[
  'Vertex labels start at zero. T and sideTrue list the vertices assigned true.',
  'Lower and upper count connections from the lower source. The local gap is D, with the right source v.',
  'All connected simple labeled graphs with 2 to 4 vertices, all ordered r and p, all compatible edge partitions and side assignments, all T containing p, and all allowed ordered terminal pairs were tested.',
  'Partitions count choices of graph, ordered boundary, side assignment and edge split before T and terminal choices. Edge lists use lexicographic order and both irrelevant boundary side bits are fixed to false.',
  'Each tally exhausts the ordered pairs of layer subsets. Identical tallies are reused. There is no random sampling. This finite check does not prove the general claim.'
]},null,2))

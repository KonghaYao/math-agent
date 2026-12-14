# A four-cycle with two nonzero corrections

Run `node check.ts` from this directory with Node.js 24. It prints the contents of
`result.json` with no third-party dependencies. To compare a fresh run byte for
byte, use `node check.ts | cmp - result.json`.

Take the cycle r–u–p–v–r with labels r = 0, p = 1, u = 2, v = 3. The left
edges form r–u–p and the right ones r–v–p. Only p links the layers.

For either side write x for its terminal. Of 16 configurations, 8 have the
lower x–r edge. To reach upper r from lower x, the lower x–p edge and both
upper edges must be present. This leaves 2 configurations, so D = 8 − 2 = 6.

* When lower x misses p, the lower x–p edge is absent. Both upper edges must
  be present for any copy of r to reach p. Only the choice with lower x–r
  present contributes, giving M_false = 1.
* When lower x hits p, the lower x–p edge is present. Every connection to
  either copy of r then meets the marking condition. The two counts are 4
  and 2, giving M_true = 2.

In the full graph, lower u reaches lower v along at least one of the two
length-two paths. Of the 16 lower choices, 3 × 3 miss both paths. All upper
choices are free, so the count is 7 × 16 = 112. For a connection to upper v,
each terminal must reach p in its own layer. Each has 8 choices containing the
direct edge and 1 further choice containing all three edges of the detour.
The count is 9 × 9 = 81. The identity gives 112 − 81 = 6 × 6 − 1 × 1 − 2 × 2.

## Coverage

The program checked 137,024 instances over the 43 connected simple labeled
graphs of orders 2 through 4. It visits every admissible ordered boundary,
assignment of interior vertices to sides, edge split, set of permanent links,
and ordered terminal pair, including boundary terminals. It fixes the unused
side bits of r and p to false and uses one sorted order for each edge list.
Every ordered pair of layer subsets is counted, with repeated tallies cached.
These finite checks illustrate the identity. They do not prove it for all n.

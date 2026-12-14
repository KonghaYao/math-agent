# Two-layer connectivity

This engineering regression fixture reconstructs the public statement. Its Lean definitions are new and distinct from the original frozen package.

Let E be a finite connected simple undirected graph on n vertices. Make two copies, called layer 0 and layer 1. Fix an arbitrary subset T of vertices. For each vertex of T, include the edge between its two copies. No other edges connect the layers.

For every ordered pair (A, B) of subsets of E's edges, use A as the edges in layer 0 and B as the edges in layer 1. For u, v in the original graph, count the pairs for which (u, 0) is connected to (v, 0). Separately count the pairs for which (u, 0) is connected to (v, 1). Is the first count always at least the second?

Submit a complete Lean file importing only `Problem` under the pinned Lean 4.24.0 toolchain. Select exactly one top-level result, either `theorem solution : Claim` or `theorem solution : Counterexample`. For the counterexample branch, identify the witness and certify the strict inequality in Lean.

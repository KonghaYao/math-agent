# Two shared vertices in a two-layer graph

Prove `Claim` in the supplied `Problem.lean` for arbitrary finite graphs satisfying its hypotheses.

An undirected graph has one copy on each of two layers. The vertices with `T x = true` have permanent links between their copies. A configuration chooses a subset of the base edges separately on each layer. All ordered pairs of choices are counted once. The signed gap from `x` to `y` is the number of configurations connecting the lower copy of `x` to the lower copy of `y`, minus the number connecting it to the upper copy of `y`.

Partition the edge list, up to permutation, into two sides. Only `r` and `p` may belong to both sides. These vertices are distinct, and `p` has a permanent link. The source `u` lies on the left and the target `v` on the right. Either terminal may lie on the shared boundary. Local counts use the original vertex set and permanent links, with only the specified side's base edges.

For a local terminal `x`, let \(D\) be its local gap to `r`. Let \(M_b\) denote the same gap restricted to configurations in which at least one copy of `r` reaches the lower copy of `p`, and the lower copy of `x` reaches that copy of `p` exactly when \(b\) is true. Use `u` on the left and `v` on the right. Prove the exact identity

\[
\operatorname{Gap}_E(u,v)
=D_L D_R-M_{L,\mathrm{false}}M_{R,\mathrm{false}}
         -M_{L,\mathrm{true}}M_{R,\mathrm{true}}.
\]

## Submission

Submit `Solution.lean` with `import Problem` as its only import and a top-level theorem `theorem solution : Claim`. Auxiliary definitions and proved lemmas may appear in that file. Keep the supplied files unchanged. Use Lean 4.24.0 and its built-in environment. The proof must pass kernel checking without extra axioms, placeholders, unsafe bypasses, or native evaluation as proof. The ordinary axioms of Lean's logic (`propext`, `Classical.choice`, and `Quot.sound`) are permitted. The supplied Lean statement governs all edge and terminal conventions.

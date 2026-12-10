Consider simple undirected graphs on n labeled vertices. For a positive integer r, call a graph allowed if every clique has at most r vertices. The score is the number of ordered adjacent pairs.

Prove that a graph is allowed and maximizes the score among all allowed graphs if and only if its vertices can be assigned r labels so that two vertices are adjacent exactly when their labels differ and the sizes of any two label classes differ by at most one. Empty classes count in this comparison. The number n may be zero.

Submit a Lean 4.24.0 file beginning with `import Problem` and proving the top-level `theorem solution : Target`. Keep Problem.lean unchanged. Use Lean core only, with no other imports, new axioms, placeholders, metaprogramming, native evaluation or outside material.

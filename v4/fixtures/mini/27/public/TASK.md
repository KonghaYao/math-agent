Let `k ≥ 1`, `r ≥ 2`, `n ≥ r * k`, and `q ≥ 0` be integers. Represent each k-element subset of the n-element ground set by its strictly increasing list. Assign each such subset one of q colors. Some colors may go unused.

Prove that an assignment in which no r pairwise disjoint subsets all have the same color exists if and only if

    n ≤ r * (k - 1) + (r - 1) * q.

Submit a Lean 4.24.0 file beginning with `import Problem` and proving the top-level declaration `theorem solution : Case27.Target`. Use Lean core only. No other imports, added axioms, placeholders, metaprogramming, native evaluation, or outside material are allowed.

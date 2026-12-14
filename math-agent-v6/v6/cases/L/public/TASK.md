# Routes on a binary ring

Let \(n\ge 1\) and \(0\le m\le n\) be integers. Place \(m\) ones and \(n-m\) zeros on a ring of \(n\) sites. Write \(w_i\) for the symbol at site \(i\), with indices starting at zero and extended periodically to all nonnegative integers.

For each starting site \(0\le i<n\) and each clockwise distance \(1\le h\le n\), consider the route from \(i\) to \(i+h\). If the two endpoint symbols agree, its score is zero. If they differ, its score is
\[
h\,2^{w_{i+1}+\cdots+w_{i+h-1}}.
\]
An empty sum is zero. Let \(S(w)\) be the sum of the scores of all these routes.

For \(0\le k<n\), let \(q_k,r_k\) be the quotient and remainder on dividing \(km\) by \(n\). Put
\[
B(n,m)=\sum_{k=0}^{n-1}(n+r_k)2^{q_k}.
\]
Prove that
\[
S(w)+2\bigl(B(n,m)+n\bigr)\le 2n(n+1-m)2^m,
\]
with equality if and only if there exists an integer \(0\le b<n\) such that for every \(i\ge0\),
\[
w_i=\left\lfloor\frac{(i+1)m+b}{n}\right\rfloor
    -\left\lfloor\frac{im+b}{n}\right\rfloor .
\]

## Submission

Use Lean 4.24.0 and the supplied Problem.lean unchanged. Submit Solution.lean beginning with

```lean
import Problem
```

You may add helper definitions and lemmas. End with a proof under the unchanged declaration

```lean
theorem solution : Claim := by
  -- your proof
```

Use only the supplied problem and Lean's standard distribution. The proof must check without placeholders, new axioms, or trusted computational shortcuts.

# Distinct outputs of a deletion channel

Let $q ≥ 2$ and $1 ≤ m ≤ n ≤ mq$. For a word $w$ of length $n$ on the alphabet `Fin q`, let $D_m(w)$ be the number of distinct words obtainable by deleting exactly $n-m$ letters without changing the order of the remaining letters. Count each output once, regardless of its number of embeddings.

Let $B(q,n,m)$ be the number of ordered $m$-tuples of integers from $1$ through $q$ whose sum is at most $n$.

Put $h = \min(q,n-m+1)$. Consider the following condition on $w$. For every factorization $w=abc$ into consecutive pieces with $|b|=h$, the letters of $b$ are pairwise distinct whenever there are nonnegative integers $j,k$ satisfying

$$
j + 1 + k = m, \qquad j ≤ |a| ≤ jq, \qquad k ≤ |c| ≤ kq.
$$

Prove that the maximum of $D_m(w)$ over all words of length $n$ is $B(q,n,m)$, and that a word attains this maximum if and only if it satisfies the stated condition.

Provide a Lean 4.24.0 proof in a separate file beginning with

```lean
import Problem

theorem solution : Claim := by
```

Use the supplied declarations unchanged.

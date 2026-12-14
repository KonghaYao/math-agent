# The occupancy spectrum of a batch tank

Let \(a,b,r,n,k\) be positive integers with \(\gcd(a,b)=1\) and \(k\le n\).
A tank has capacity \(C=rab\), where \(C\ge d=a+b\).
At each step exactly \(a\) units enter or exactly \(b\) units leave. The amount in the tank must stay between zero and \(C\), inclusive.

A cycle starts with the tank empty and ends at its first return to empty after at least one step. A schedule consists of exactly \(k\) consecutive cycles lasting a total of \(nd\) steps. Its total occupancy is the sum, over all steps, of the amount in the tank immediately before the step.

Put \(t=n+1-k\) and \(u=\min(t,r)\). Prove that a nonnegative integer \(A\) occurs as the total occupancy of such a schedule if and only if

\[
\begin{aligned}
2A &= nd(d-1)+2(n-k)d+2dj
      &&\text{for some integer }j\ge 0,\\
2A &\le (k-1)abd+u^2abd+(t-u)d(2C+1-d).
\end{aligned}
\]

## Formal submission

Use Lean 4.24.0. Submit a file named `Solution.lean` whose only import is the following line.

```lean
import Problem
```

Give a complete proof with the unchanged declaration `theorem solution : Claim`. You may add helper definitions and lemmas in the submission. Leave `Problem.lean` unchanged. Use only the supplied definitions and Lean's standard library. Do not use placeholders, additional axioms, generated proof data, `native_decide`, or changes to the heartbeat limit.

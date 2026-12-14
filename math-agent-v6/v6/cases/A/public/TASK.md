# A representation of three integers

Let \(a,b,c\) be nonnegative integers satisfying
\[
ac=b^2+21.
\]
Determine the number of ordered quadruples \((x,y,z,w)\) of nonnegative integers satisfying
\[
a=x^2+21y^2,\qquad b=xz+21yw,\qquad c=z^2+21w^2.
\]

Prove that there is exactly one such quadruple if neither \(a\) nor \(c\) is congruent to \(2\) modulo \(3\) or to \(3\) modulo \(4\), and that there are none otherwise.

## Submission

Submit a Lean 4.24.0 file importing the supplied `Problem.lean`. Begin with the following import and prove the indicated theorem. You may put auxiliary definitions and lemmas between them.

```lean
import Problem

theorem solution : Claim := by
  ...
```

Use only Lean core, the standard library, and the supplied definitions. The proof must be complete, without placeholders, added axioms, or changes to the problem.

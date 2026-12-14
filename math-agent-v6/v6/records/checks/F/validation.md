# Case F validation

**Verdict.** The theorem is true. The reference gives a complete mathematical proof, and the Lean statement agrees with the public problem. This is a mathematical and source-level review. I did not check a Lean proof.

## Proof audit

Both moves add \(a\) modulo \(d\). Since \(\gcd(a,d)=1\), a return occurs only at a multiple of \(d\), and the least residues in each full block sum to \(d(d-1)/2\). That sum concerns residues, not necessarily heights. For length \(sd\), each of the \(s-1\) interior zero residues costs at least one extra \(d\). Every additional contribution is a multiple of \(d\). Strict excess requires a height above \(d\), since each residue class has exactly one representative in \([1,d]\). At a global maximum \(M>d\), the neighbors must be \(M-a,M-b\). Substituting \(M-d\) interchanges the moves, preserves strict interior positivity and capacity, and subtracts exactly \(d\). This works even when several indices tie for the maximum.

For \(v=\min(s,r)\), the all-up prefix of \(vb\) steps and all-down suffix of \(va\) steps saturate the bounds from the two endpoints. Both meet height \(vab\). A positive intervening length \(w=(s-v)d\) forces \(vab=C\). Then the least admissible deficit at offset \(j\) is \(jb\bmod d\). These deficits start and end at zero, change by \(b\) or \(-a\), and leave height at least \(C-d+1\). Thus all the pointwise bounds are attained together. Counting each step's start once gives doubled outer sum \(v^2abd\) and doubled middle sum \(w(2C+1-d)\), also valid at \(w=0\).

The doubled maximum has increasing differences up to the change of formula, a jump of \(d(a-1)(b-1)\ge0\) there, and constant differences thereafter. For \(r=1\) only the constant part applies. Transferring units to a longest cycle therefore attains the global bound at lengths \(t,1,\ldots,1\). Starting there, the peak operation realizes every allowed lower total in the same residue class. The argument also covers \(k=n\), \(k=1\), \(C=d\), and unit step sizes.

## Formal statement and independent check

The cycle endpoints are zero, the interior is strictly positive and bounded, and the step equations enforce the two allowed moves. Values beyond the cycle length never enter occupancy or legality. The schedule constructors count cycles and add their lengths and pre-step occupancies. The hypotheses imply \(n\ge k\ge1\), \(t\ge u\), and \(2C+1\ge d\), so natural subtraction changes no intended expression. The existential natural witness gives exactly the required nonnegative progression.

The accompanying Python check tracks reachable totals by height and number of returns after each step, using only the two physical transitions. It compared all 5,832 complete spectra for admissible \(1\le a,b\le7\), \(1\le r\le5\), \(1\le k\le n\le8\) with the claimed sets. All matched, including the worked example.

# The occupancy spectrum of a batch tank

## Residues and cycle lengths

Write \(d=a+b\) and \(C=rab\). In a cycle with heights \(h_0,\ldots,h_m\), each step is congruent to \(a\) modulo \(d\). Induction gives \(h_i\equiv ia\pmod d\). Since \(\gcd(a,d)=\gcd(a,b)=1\) and \(h_m=0\), we have \(m=sd\) for a positive integer \(s\). The unit lengths \(s\) of all cycles sum to \(n\).

In each block of \(d\) consecutive indices, the heights attain each residue once. Indeed, equality of two residues forces the index difference to be a multiple of \(d\). In particular, for \(R_i=ia\bmod d\), the sum in a block is \(d(d-1)/2\). One can also obtain this sum by pairing the indices \(i\) and \(d-i\) for \(1\le i<d\), since the corresponding residues add to \(d\). This argument works for even \(d\) by summing both orders and dividing by two.

## The lower endpoint and all intermediate values

For one cycle of length \(sd\), write \(S=\sum_{i=0}^{sd-1}h_i\). Every height in the sum is at least its least nonnegative residue. At the \(s-1\) positive multiples of \(d\) in this range, the height must be at least \(d\). Thus
\[
L(s)=sd(d-1)/2+(s-1)d\le S,
\qquad S\equiv L(s)\pmod d.
\]
If every height is at most \(d\), equality holds. At an interior index the height is then the unique representative of its residue in \([1,d]\).

If \(S>L(s)\), select an index with largest height \(M\). Then \(M>d\) and the index is interior. Both adjacent heights are strictly smaller since steps are nonzero. They are therefore \(M-a\) and \(M-b\), in that order. Replace just the peak by \(M-d\). The incoming step now removes \(b\), the outgoing step adds \(a\), and the altered height is positive and at most the capacity. This preserves the cycle length and its first-return property while reducing occupancy by exactly \(d\).

Summing over cycles gives
\[
L_* = nd(d-1)/2+(n-k)d.
\]
Every schedule has total occupancy congruent to \(L_*\) modulo \(d\), and whenever the sum is larger than \(L_*\), at least one cycle admits the peak reduction. Consequently, starting at a maximizing schedule, all totals in this residue class down to \(L_*\) can be attained. The next two sections explicitly produce a maximum.

## Maximum for one cycle

Fix \(s\ge1\). Put \(v=\min(s,r)\), \(P=vab\), \(p=vb\), \(q=va\), and \(w=(s-v)d\). Then \(p+w+q=sd\). For any cycle, at time \(i\) we have
\[
h_i\le ia,\qquad h_i\le (sd-i)b,\qquad h_i\le C.
\]
The first two bounds follow from the largest possible gain from the start and largest possible loss until the end. In the first \(p\) steps take only additions, reaching \(P\). In the last \(q\) steps take only removals, starting at \(P\). These portions attain the first and second bounds respectively.

When \(w>0\), necessarily \(v=r\) and \(P=C\). At offsets \(0\le j\le w\) from time \(p\), prescribe
\[
h_{p+j}=C-D_j,\qquad D_j=jb\bmod d.
\]
Both endpoint deficits vanish. Each new deficit is the old one plus \(b\) or minus \(a\), so each step obeys the rule. Every middle height is at least \(C-d+1\ge1\). For an arbitrary cycle the deficit at time \(p+j\) is nonnegative and congruent to \(C-(p+j)a\equiv jb\pmod d\), so it is at least \(D_j\). The prescribed middle heights are therefore pointwise maximal. When \(w=0\), the two outer portions meet at \(P\) and no middle steps are needed. In either case the proposed cycle returns to zero only at its end and simultaneously reaches the pointwise upper bounds on all portions.

The two outer portions contribute
\[
a p(p-1)/2 + b q(q+1)/2
= P(p+q)/2 = v^2abd/2.
\]
The descending portion includes its initial height and excludes the terminal zero. The middle contributes \(w C-w(d-1)/2\), by the block sum for \(b\) in place of \(a\). Twice the maximum occupancy is thus
\[
F(s)=v^2abd+(s-v)d(2C+1-d).
\]

## Distributing the length

The forward differences of \(F\) are nondecreasing. For \(s<r\) the difference is \((2s+1)abd\), and for \(s\ge r\) it is \(d(2rab+1-d)\). The latter exceeds or equals the value at \(r-1\) because their difference is
\[
d(ab+1-a-b)=d(a-1)(b-1)\ge0.
\]
If \(r=1\), the differences on the positive integers are already constant.

Choose a longest cycle. As long as some other cycle has unit length \(y>1\), transfer one unit of length from it to the chosen cycle of unit length \(x\ge y\). The sum of the individual maxima cannot decrease because \(F(x+1)-F(x)\ge F(y)-F(y-1)\). After all transfers the lengths are \(t=n+1-k\) and \(k-1\) copies of one. Thus the maximum doubled occupancy is
\[
F(t)+(k-1)F(1)=u^2abd+(t-u)d(2C+1-d)+(k-1)abd
\]
where \(u=\min(t,r)\). It is attained by concatenating the maximizing cycles just constructed, which is permitted since each starts and ends empty.

Necessity of both conditions now follows. For sufficiency, let the maximum occupancy be \(B\). Both \(B\) and any candidate \(A\) in the statement have the form \(L_*+jd\) for nonnegative integers \(j\), and \(A\le B\). Perform exactly \((B-A)/d\) peak reductions. Before each one the total exceeds \(A\ge L_*\), so a reducible peak exists. The resulting schedule has occupancy \(A\).

## Boundary checks

- If \(k=n\), all cycles have length \(d\). The upper endpoint is \(nabd/2\), and no positive multiple of \(d\) lies strictly inside a cycle.
- For \(k=1\) the result reduces to the one-cycle endpoints. At \(s=r\) the path reaches the capacity without a middle block, so the two formulas meet.
- When \(a=1\) or \(b=1\), the difference at the transition is zero. All arguments allow equality. For \(a=b=1\), \(r=2\), the unique possible total is \(3n-2k\), in agreement with a walk alternating between heights one and two between its initial and final steps.
- If \(C=d\), middle heights can reach one but never zero. A peak of height exactly \(d\) must not be lowered, consistent with the strict threshold in the reduction.
- For \(a=2,b=3,r=2,n=4,k=2\), the lower endpoint is 50 and the upper endpoint is 125. The maximizing lengths in steps are 15 and 5, giving occupancies 110 and 15. There are 16 possible totals in increments of five.

## Familiarity assessment

The residue bound and peak moves are related to standard arguments for rational Dyck paths. The length transfer is elementary discrete convexity. The proposed statement combines a first-return count, a capacity proportional to \(ab\), a sharp change from quadratic to linear growth, and a complete occupancy spectrum. I developed the formulation independently. I have not checked published sources for overlap and cannot guarantee novelty.

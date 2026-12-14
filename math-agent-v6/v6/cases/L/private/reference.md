# Routes on a binary ring

## Reference proof

All sums over starting sites run from 0 through n − 1. Write

\[
X(i,k)=\sum_{j=0}^{k-1} w_{i+j},\qquad
F_k=\sum_i 2^{X(i,k)}.
\]

A function of the starting site with period \(n\) has the same sum after a shift by one, since the discarded first term equals the newly appended term. Iteration allows any nonnegative shift. In particular every \(n\)-site window has sum \(m\), and
\[
F_0=n,\quad F_n=n2^m,\quad F_{n+1}=(n+m)2^m.
\]
The last formula uses \(X(i,n+1)=m+w_i\) and \(2^{w_i}=1+w_i\).

### Recovering the route score

For a route with \(d\) interior sites let \(a=w_i,\ c=w_{i+d+1},\ t=X(i+1,d)\). For the four possible pairs of endpoint symbols,
\[
{\bf1}_{a\ne c}=3(2^a+2^c)-2\cdot 2^{a+c}-4.
\]
In fact the right side gives 0, 1, 1, 0 on 00, 01, 10, 11. Multiply by \(2^t\) and sum over starting sites. The one-end extensions of the interior are length \(d+1\) windows starting at \(i\) and \(i+1\). Extending at both ends gives the length \(d+2\) window starting at \(i\). The identity includes \(d=n-1\), when the two occurrences of the endpoint count separately in that extended window. Thus the score divided by the length for this fixed distance, summed over starts, is
\[
A_d=6F_{d+1}-2F_{d+2}-4F_d .
\]
Interchanging the two finite summations gives \(S=\sum_{d<n}(d+1)A_d\).

For \(L\ge0\), the partial sum is
\[
\sum_{d<L}(d+1)A_d
=(4L+2)F_L-2LF_{L+1}-2\sum_{k<L}F_k-2F_0.
\]
At \(L=0\) the right side vanishes. Replacing \(L\) by \(L+1\) increases it by precisely \((L+1)A_L\). Taking \(L=n\) and using the three boundary values gives the exact identity
\[
S+2\left(\sum_{k<n}F_k+n\right)=2n(n+1-m)2^m. \tag{1}
\]
All signed equations here can be used in natural numbers by moving negative terms to the opposite side.

### Estimating the window sums

For fixed \(k<n\), write \(km=nq+r\) with \(0\le r<n\). By summing over offsets first and shifting the start in each inner sum, one obtains
\[
\sum_i X(i,k)=km.
\]
For every nonnegative integer \(x\),
\[
2^x+q2^q\ \ge\ (x+1)2^q,
\]
with equality exactly at \(x=q,q+1\). For \(x<q\) the second term alone covers the right side. For \(x=q+h\) this reduces to \(2^h\ge h+1\), with equality at 0 and 1 and strict inequality from 2 onwards by doubling.

Summing these inequalities gives \(F_k\ge (n+r)2^q\). Equality requires every summand to attain equality, because all individual slacks are nonnegative. Hence all the window counts must be in \(\{q,q+1\}\), and precisely \(r\) must be \(q+1\) by their total. In particular at \(r=0\) all must be \(q\). Equivalently, equality holds at this length precisely when
\[
-n<nX(i,k)-km<n\qquad(0\le i<n). \tag{2}
\]
Indeed the possible differences for \(q\) and \(q+1\) are \(-r\) and \(n-r\). The latter is allowed only when \(r>0\), and all other counts give differences outside the open interval. Summing over lengths and using (1) gives the asserted bound. Equality holds exactly when (2) holds for every start and length below \(n\).

### A common phase

Let \(P(i)=X(0,i)\) and \(D(i)=nP(i)-mi\), using integers for the deviations. We have \(D(0)=0\) and \(D(i+n)=D(i)\) since \(P(i+n)=P(i)+m\). Also
\[
D(i+k)-D(i)=nX(i,k)-mk.
\]
Under (2), any two deviations at indices below \(n\) differ by less than \(n\) in absolute value. Take the earlier index as the start and their difference in indices as the length. Put \(b=\max_{i<n}D(i)\). This maximum exists since \(n>0\), and comparison with \(D(0)\) gives \(0\le b<n\). Comparison with the maximizing index, followed by periodicity, gives \(0\le b-D(i)<n\) for all nonnegative \(i\). Thus
\[
nP(i)\le im+b<n(P(i)+1),
\]
which yields the claimed formula by differencing consecutive prefix sums.

Conversely, suppose the formula holds for some admissible \(b\). The floors are nondecreasing, so natural subtraction is exact. The differences telescope to \(P(i)=\lfloor(im+b)/n\rfloor\) since the initial floor is zero. Therefore every \(D(i)\) lies in \((b-n,b]\). The difference of any two such values lies strictly between \(-n\) and \(n\), giving (2) and hence equality.

Each admissible phase actually gives a ring. Increasing the floor numerator by \(m\le n\) increases the floor by at most one, shifting the index by \(n\) increases each floor by \(m\), and the first \(n\) differences sum to \(m\). No coprimality is necessary. For \(m=0\) or \(m=n\) the words are constant, the route score is zero, and all phases give equality. This also accounts for \(n=1\).

## Familiarity and novelty

The use of balanced windows and floor differences is classical in the study of mechanical words. The route scoring rule and sharp bound here were designed for this problem. No literature search was conducted, so originality of the entire statement or its equivalents is unverified.

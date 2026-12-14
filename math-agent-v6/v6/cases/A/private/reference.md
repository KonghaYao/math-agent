# Reference proof

Write \(Q(x,y)=x^2+21y^2\) and \(B((x,y),(z,w))=xz+21yw\). A representation is an ordered pair of nonnegative integer vectors \(u,v\) with \(Q(u)=a, B(u,v)=b, Q(v)=c\). Call an integer admissible if its residue modulo 3 is 0 or 1 and its residue modulo 4 is 0, 1, or 2.

Squares modulo 3 and 4 have residues 0 or 1. Since 21 has residues 0 and 1 respectively, every value of \(Q\) is admissible. Thus a representation implies admissibility of both diagonal entries.

For existence and uniqueness under these two admissibility conditions, use strong induction on \(b\). The equation implies \(a,c>0\), and \(a\le b\) and \(c\le b\) cannot hold simultaneously. We can interchange \(a,c\) freely at each induction step because exchanging the two vectors gives a bijection on representations.

## When both diagonal entries exceed the middle entry

Suppose \(b<a\) and \(b<c\), and order \(a\le c\). Write \(f=a-b\), \(g=c-b\). Then
\[
1\le f\le g,\qquad fg+b(f+g)=21.
\]
Consequently \(f\le4\), and \(0\le b\le\lfloor(21-f^2)/(2f)\rfloor\). For each \(f\), the following table keeps exactly the integral values \(g=(21-bf)/(b+f)\) in that range. For an alternative check, \(b+f\) must divide \(21+f^2\), with \(g=(21+f^2)/(b+f)-f\).

| \(f\) | range of \(b\) | \(21+f^2\) | possible \((b,g)\) |
|---|---|---|---|
| 1 | 0 through 10 | 22 | (0,21), (1,10), (10,1) |
| 2 | 0 through 4 | 25 | (3,3) |
| 3 | 0 through 2 | 30 | (0,7), (2,3) |
| 4 | 0 | 37 | none |

The sorted triples are
\[
(1,0,21),\ (2,1,11),\ (11,10,11),\ (5,3,6),\ (3,0,7),\ (5,2,5).
\]
All except the first have first entry congruent to 2 modulo 3 or 3 modulo 4. For \((1,0,21)\), the equation \(Q(u)=1\) forces \(u=(1,0)\). The equation \(B(u,v)=0\) then forces \(z=0\), and \(Q(v)=21\) forces \(w=1\). This gives precisely one representation, including after any exchange of rows. This argument also settles all cases with \(b=0\).

## When a diagonal entry is at most the middle entry

By symmetry take \(a\le b\). Set \(d=b-a\), \(e=c+a-2b\). Although subtraction is written over the integers, the identity
\[
a(c+a)=2ab+(b-a)^2+21
\]
shows \(c+a>2b\). Thus \(e>0\), \(ae=d^2+21\), and \(0\le d<b\).

The new entry \(e\) is admissible. Modulo 3, if \(a=0\) in the residue field, then \(b=0\) there and \(e\equiv c\). If \(a\equiv1\), then \(c\equiv b^2\) and \(e\equiv (b-1)^2\). These are all possible cases. Modulo 4, the product \(ac\) is 1 for even \(b\) and 2 for odd \(b\). In the even case admissibility forces \((a,c)\equiv(1,1)\) so \(e\equiv2\). In the odd case admissibility forces the residues to be 1 and 2 in some order so \(e\equiv1\).

By induction there is exactly one representation \((u,t)\) of \((a,d,e)\). Then \((u,u+t)\) represents \((a,b,c)\) since \(a+d=b\) and \(a+2d+e=c\).

To prove uniqueness it remains to show that every representation arises this way. In any representation \(u=(x,y), v=(z,w)\), expansion gives
\[
21(xw-yz)^2=Q(u)Q(v)-B(u,v)^2=21.
\]
Thus \(|xw-yz|=1\). If \(x>z\) and \(w>y\), then
\[
xw\ge(z+1)(y+1)=zy+z+y+1.
\]
It follows that \(z=y=0\), whence \(b=0\), contradicting \(b\ge a>0\). The opposite crossing of coordinates gives the same contradiction with the vectors exchanged. Therefore one vector is componentwise at most the other. If \(v\le u\) componentwise, then \(c=Q(v)\le B(u,v)=b\), which was ruled out by \(a\le b\) and \(ac>b^2\). Consequently \(u\le v\), and \(t=v-u\) is nonnegative. By expansion, \(B(u,t)=b-a=d\) and \(Q(t)=c+a-2b=e\). The uniqueness for the smaller triple now forces both vectors of the original representation. This completes the induction. The necessary condition at the start gives zero representations in every excluded case, so uniqueness as an implication holds there as well.

## Checks and provenance

* For each natural \(n\), the triple \((1,n,n^2+21)\) has the representation \((1,0,n,1)\). At \(n=1\) this tests equality \(a=b\) in the induction step. Swapping the two vectors tests equality on the other side.
* The triples \((5,2+5n,5+4n+5n^2)\) all satisfy the determinant equation and both modulo 4 tests but fail the modulo 3 test on 5. The triples \((3,3n,7+3n^2)\) satisfy both modulo 3 tests but fail the modulo 4 test on 3. Thus both restrictions have independent force on unbounded families.
* Examples with all four coordinates positive come from \((x,y,z,w)=(n+1,1,n,1)\) for \(n\ge1\). The determinant is 1. The formula used in the proof gives the required equation.
* The problem was constructed directly from the weighted integral quadratic form and a finite analysis of the reduced triples. Reduction of positive binary quadratic forms, local restrictions on represented integers, and unimodular matrices are classical and have substantial conceptual overlap with existing mathematics. A theorem of similar content may follow from classical genus theory at discriminant \(-84\). The specific nonnegative ordered representation count, residue formulation and proof were independently assembled here. No source search was performed and publication novelty is not asserted.

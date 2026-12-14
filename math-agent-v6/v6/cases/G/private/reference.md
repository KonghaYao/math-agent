# Private reference for the two-vertex identity

## Mathematical certificate

Write 0 for false and 1 for true. A state of a side is an ordered pair of sublists, one per layer. We count states with their list multiplicity. Each occurrence of an edge has two independent inclusion bits, with four possibilities in total. This follows by induction on the list, since the two halves of Choices are exactly the exclusions and inclusions of the head. Matching occurrences under any permutation preserves these bits and thus gives a bijection of states that preserves the unordered horizontal adjacencies on each layer. Matching to the concatenation of L and R consequently identifies global states with pairs (l,s) of local states. For fixed (l,s) the global adjacency is the union of the local adjacencies. Duplicating a vertical edge in both relations changes nothing.

All adjacencies in use are symmetric, including the vertical relation. The defined Path is reflexive by its first constructor, transitive by induction on the second path, and symmetric by reversing steps using transitivity. Thus its classes are connected components. In either local state a path starting on its side stays on that side. Indeed a horizontal edge has both ends there by OnSide and inclusion in Choices, and a vertical edge preserves the base vertex. The two side domains intersect exactly in copies of r and p. Every edge of a global path lies wholly in some side and is present in its local adjacency. For vertical steps one can choose any side containing the vertex.

Represent the common boundary by three points a = (r,0), b = (r,1), c = (p,0). The omitted (p,1) reaches c within either side, so replacing it by c at a change of side preserves connectivity in both directions. Let P and Q be the partitions induced on these three points by left and right connectivity. Let X be the points reachable on the left from (u,0), and Y the points reachable on the right from (v,0). Each is empty or one entire block of its corresponding partition. Define

    K(P,X,Q,Y) = 1 if X and Y meet a common component
                     of the union of the two partition relations,
                 0 otherwise.

This is exactly the indicator of lower-to-lower global reachability. For the forward direction, group the steps of a witnessing path into successive local runs. Allow zero-length initial left and final right runs when necessary, including for a length-zero path. The switches are on the common boundary by the side conditions. Replace each switch at (p,1) by c, splicing in the permanent vertical links. The first and last switches belong to X and Y and intervening runs connect switches within P or Q. Conversely concatenate a local path to an element of X, the local witnesses for each partition step and a reverse local path from an element of Y. This argument allows either terminal to be shared, including coincident terminals.

Let τ interchange a and b and fix c. Exchange the two sublists of the right state only. This is a bijection of its summation domain. The map toggling the layer on every vertex identifies right-local paths before and after the exchange by induction on steps. It induces τ on the boundary because both copies of p are connected. In particular the reachable set from (v,1) in the exchanged right state is τY and its partition is τQ. Applying the exchange to the upper-target sum only, the global gap is the sum over (l,s) of

    H = K(P,X,Q,Y) − K(P,X,τQ,τY).

The exchange here concerns a local path relation. It need not define a symmetry of the entire glued graph.

Set d(X) = 1[a ∈ X] − 1[b ∈ X]. Write j_i(P,X) for d(X) when c shares its P-block with a or b and the truth value of c ∈ X is i, and zero otherwise. For every pair of states,

    H = d(X)d(Y) − j_0(P,X)j_0(Q,Y) − j_1(P,X)j_1(Q,Y).        (*)

Here is an exhaustive proof.

1. If either mark is empty, both sides vanish. If P identifies a and b then τ preserves P and each of its blocks. Applying τ to the whole boundary in the second K leaves precisely the first K. Also d(X)=0. If Q identifies them, τQ=Q and τY=Y and d(Y)=0.
2. Otherwise each partition is discrete or pairs c with precisely one of a,b. If P is discrete, X is a singleton and the union partition is Q. The difference is the indicator that this point belongs to Y minus the indicator that it belongs to τY, giving d(X)d(Y), including zero for X={c}. Both j factors associated with P vanish. For Q discrete, Y is a singleton and the difference tests membership of its point and of its exchange in X, with the same result.
3. In the remaining case let α=1 if P pairs c with a and −1 if it pairs c with b. Define β likewise for Q. Put h=1 when X contains c and −1 otherwise, and k likewise for Y. Then d(X)=αh and d(Y)=βk. When α=β the direct partitions agree and the exchanged union connects all three points. Thus H is 0 for h=k and −1 otherwise. When α≠β the direct union connects all points and the exchanged partitions agree. Hence H is 0 for h=k and 1 otherwise. This gives (*) since for h=k exactly one correction product cancels the entire leading product, and for h≠k both correction products vanish and d(X)d(Y)=−αβ.

On summing (*), every product separates into independent left and right sums by integer distributivity. The sum of d on a side is exactly its Gap since the natural sums of indicators cast to integer sums. The sums of j are precisely MarkedGap by the two membership tests in Marked. Substituting gives Claim.

## Nonvacuity and falsifiers

Take n=4, u=0, v=1, r=2, p=3, T true only at 3, and side true only at 1. Use L=[(0,2),(0,3)] and R=[(1,2),(1,3)]. E can alternate the left and right edges. It is a simple connected cycle with all pairs in increasing order. Each side has 16 states. The local same and opposite counts are 8 and 2, and the two marked gaps in false,true order are 1 and 2. Indeed the two r edges (one per layer) and two p edges are independent. The lower terminal reaches the lower r iff its lower r edge is present, and reaches the upper r iff both p edges and the upper r edge are present. With the lower p edge absent, the mark requires the two upper edges and a contribution of +1 also requires the lower r edge. With the lower p edge present, the sum of positive lower-r indicators under the mark is four and the sum of upper-r indicators is two.

Globally the two counts are 112 and 81. Each layer is a four-cycle with p shared. Within the lower layer the two edge-disjoint length-two paths have union probability 7/16 and a detour from p back to p cannot help. Across layers each terminal must reach p in its own layer, of probability 9/16 by a direct edge or the three-edge alternative, independently. Hence the gap is 31 = 36 − 1 − 4. Dropping either term, swapping the two classes on only one side, or using the one-vertex product fails. With T everywhere false the same cycle has gap 112, local gaps 8 and marked gaps 0,4, predicting only 48 if the post hypothesis were dropped. For arbitrarily large n append fresh leaves solely at u on the left with no new posts. Every added edge multiplies left and global counts by four, preserving a nonzero identity with both correction products nonzero.

## Scope, overlap and grading

The claim is an exact reduction along a two-vertex separation with one permanent link. It makes no sign assertion for arbitrary graphs. The three-point connectivity representation is related to ordinary connectivity partition methods and reflection symmetries. No literature priority claim is made. A proof for a single articulation, or for two permanent boundary links, misses the case where the two paired partitions interact differently after a layer swap. The public names and fixed mathematical statement are the only intended overlap with a submitted proof. No private files are dependencies of Problem.

A correct submission should check against the unchanged Problem with the exact top-level target and only permitted logical axioms. Accept any proof architecture. For diagnosis, the main obligations are the factorization of counting under arbitrary edge permutation, a rigorous reduction from unbounded global paths to interface connectivity, layer exchange in the correct summand, the finite interface calculation, and signed summation. Finite checks alone do not prove Claim. Reject changed definitions, strengthened hypotheses, partial proofs, hidden axioms or unchecked computation. The supplied source compiles in Lean 4.24.0 without further imports. This reference is a mathematical proof, not a machine-checked solution.

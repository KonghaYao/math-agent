# Reference proof

Write positions between letters as 0 through n. A block from s to t consists of the letters in positions s+1 through t, inclusive. The recursion defining words lists every length-m word exactly once, by induction using its unique first letter and tail. Thus diversity counts the desired set because Sublist expresses deletion. Adding one to every letter in Fin q is a bijection onto the integers 1 through q, so bound counts precisely the tuples in the question. Call these tuples feasible.

## The embedding and its inverse

After a cursor s, scan left to right, listing letters in order of their first appearance strictly after s. For r from 1 through q let T(s,r) be the position of the r-th entry's first appearance. Set it to infinity if there are too few distinct letters. Equivalently, T(s,r) is the least t such that the block from s to t contains at least r distinct letters. This equivalence follows since exactly one new distinct letter is added at each first appearance and none at any other step. In particular a finite T(s,r) is at least s+r. It equals s+r precisely if the next r letters exist and are pairwise distinct.

Given a length-m subsequence, greedily match its next letter at its first occurrence after the cursor, starting at zero. Each matched position is at most the corresponding position of any fixed embedding, by induction, so this succeeds. Record at each step the rank of the chosen letter in the list just described. The new cursor equals T applied to the old cursor and this rank. Since each step consumes at least its rank, the rank tuple is feasible.

Conversely a rank tuple decodes by successively applying T and reading the letter at each new cursor. Whenever the entire decoding succeeds, these letters form a subsequence whose greedy positions are precisely the successive cursors, because every chosen position is the first occurrence of its letter after the previous cursor. Thus encoding and decoding are mutually inverse between subsequences as distinct words and successfully decoded tuples. This proves the upper bound. Equality is equivalent to successful decoding of every feasible tuple, by finiteness.

## Reduction to exact sums

If s ≤ s' and r ≤ r', then T(s,r) ≤ T(s',r') in the extended order. Indeed if the latter is finite, the block ending there and starting after s contains the block starting after s', hence at least r distinct letters. Consequently, if a tuple decodes then so does every coordinatewise smaller positive tuple. Induct on the coordinates to see that the smaller tuple's cursor is always at most the larger one's. Their decoded letters need not agree.

Every feasible tuple can be increased coordinatewise to one with sum exactly n. Fill the deficit one unit at a time, as long as it is positive. Some entry is still below q since the current sum is less than n ≤ mq. Call tuples with sum n tight. It now suffices and is necessary that every tight tuple decode.

For a tight tuple the blocks of consecutive lengths given by its entries partition the word. If it decodes, every step consumes exactly its rank, since the total of these lower bounds is n. Each block therefore has pairwise distinct letters. Conversely, if every block of this partition has pairwise distinct letters, the cursor at each step advances by exactly the corresponding entry, so decoding succeeds. We have proved that equality holds precisely when every block of every tight partition has pairwise distinct letters.

## Which blocks have to be tested

An integer A can be written as a sum of j entries from 1 through q exactly when j ≤ A ≤ jq. Necessity follows by summing, and sufficiency follows by starting with j ones and increasing them one unit at a time until the total is A. This includes j=0 and A=0.

Suppose equality holds. Take any factorization and numbers j,k in the windows condition. The preceding fact partitions a and c into j and k blocks of admissible lengths. The middle length h lies in [1,q]. Concatenating these partitions with b in the middle gives a tight partition, so b has pairwise distinct letters.

Conversely, assume windows. Consider any block b of length r in any tight partition, with j blocks before it and k after it. Let A and C denote the lengths before and after it. Then j ≤ A ≤ jq and k ≤ C ≤ kq. Also r ≤ q and r ≤ n-(m-1), hence r ≤ h. Enlarge b by h-r letters taken from its immediate surroundings, while retaining at least j letters on the left and k on the right. This is possible because

    (A-j) + (C-k) = n-r-(m-1) ≥ h-r.

Specifically, take min(A-j,h-r) letters from the end of the left piece and the rest from the start of the right piece. The resulting exterior lengths still obey their upper bounds, since they only decreased. The enlarged block thus qualifies for windows with the same j,k, so all its letters are distinct. Its subblock b inherits this property. This proves the required converse.

Finally, take the length-n prefix of the repeated cycle 0,1,...,q-1. Two positions with the same symbol differ by a multiple of q. Every block of length at most q therefore has distinct letters, so this word satisfies windows and realizes the bound.

## Edge cases and nonvacuity

* For n=m the only feasible tuple consists of ones. Every word qualifies, as h=1, and has one output.
* For m=1, h=n and the sole tested block is the entire word. The bound is n.
* For n=mq, the only tight partition consists of m successive blocks of length q. The condition requires each to be a permutation independently, giving all q^m outputs.
* For q=4, m=3, n=11, the tested length-four blocks begin after 0, 3, 4, or 7 letters. The word 01231023012 passes all four tests, though the length-four block starting after one letter repeats 1. Its diversity is 63 because only the tuple (4,4,4) exceeds the budget. A constant word has diversity 1 for these same parameters.

## Overlap risks

The numerical upper bound and cycling construction belong to the classical problem of maximum deletion spheres. Greedy embeddings and recording first-occurrence order are standard ideas. The main additional challenge here is the complete description of equality by a restricted set of contiguous windows for the full parameter range, including the regime close to saturation. This formulation was derived independently. No literature search was made and no claim of priority is intended.

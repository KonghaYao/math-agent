import Std

namespace BatchTank

def occupancy (h : Nat → Nat) : Nat → Nat
  | 0 => 0
  | i + 1 => occupancy h i + h i

def Cycle (a b capacity len : Nat) (h : Nat → Nat) : Prop :=
  0 < len ∧ h 0 = 0 ∧ h len = 0 ∧
  (∀ i, 0 < i → i < len → 0 < h i ∧ h i ≤ capacity) ∧
  (∀ i, i < len → h (i + 1) = h i + a ∨ h i = h (i + 1) + b)

inductive Schedule (a b capacity : Nat) : Nat → Nat → Nat → Prop where
  | empty : Schedule a b capacity 0 0 0
  | cons {len k steps total : Nat} {h : Nat → Nat} :
      Cycle a b capacity len h →
      Schedule a b capacity k steps total →
      Schedule a b capacity (k + 1) (len + steps) (occupancy h len + total)

end BatchTank

def Claim : Prop :=
  ∀ a b r n k A : Nat,
    0 < a → 0 < b → Nat.gcd a b = 1 → 0 < r →
    a + b ≤ r * a * b → 0 < k → k ≤ n →
    let d := a + b
    let C := r * a * b
    let t := n + 1 - k
    let u := min t r
    BatchTank.Schedule a b C k (n * d) A ↔
      (∃ j : Nat, 2 * A = n * d * (d - 1) + 2 * (n - k) * d + 2 * d * j) ∧
      2 * A ≤ (k - 1) * a * b * d + u * u * a * b * d +
        (t - u) * d * (2 * C + 1 - d)

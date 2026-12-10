def Period {A : Type} (w : Nat → A) (n p : Nat) : Prop :=
  ∀ i : Nat, i + p < n → w i = w (i + p)

def Target : Prop :=
  ∀ (A : Type) (w : Nat → A) (n p q : Nat),
    0 < p → 0 < q → p + q ≤ n + Nat.gcd p q →
    Period w n p → Period w n q → Period w n (Nat.gcd p q)

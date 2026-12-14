import Std

namespace RingRoutes

def total (n : Nat) (f : Nat → Nat) : Nat :=
  ((List.range n).map f).sum

def Ring (n m : Nat) (w : Nat → Nat) : Prop :=
  (∀ i, w i ≤ 1) ∧ (∀ i, w (i + n) = w i) ∧ total n w = m

def between (w : Nat → Nat) (i d : Nat) : Nat :=
  total d (fun j => w (i + 1 + j))

def score (n : Nat) (w : Nat → Nat) : Nat :=
  total n fun i =>
    total n fun d =>
      if w i = w (i + d + 1) then 0 else
        (d + 1) * 2 ^ between w i d

def benchmark (n m : Nat) : Nat :=
  total n fun k => (n + (k * m) % n) * 2 ^ ((k * m) / n)

end RingRoutes

open RingRoutes

def Claim : Prop :=
  ∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → Ring n m w →
    let lhs := score n w + 2 * (benchmark n m + n)
    let rhs := 2 * n * (n + 1 - m) * 2 ^ m
    lhs ≤ rhs ∧
      (lhs = rhs ↔ ∃ b : Nat, b < n ∧ ∀ i : Nat,
        w i = ((i + 1) * m + b) / n - (i * m + b) / n)


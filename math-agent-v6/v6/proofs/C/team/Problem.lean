import Std

namespace Deletion

def words (q : Nat) : Nat → List (List (Fin q))
  | 0 => [[]]
  | m + 1 => (List.finRange q).flatMap fun a =>
      (words q m).map (fun u => a :: u)

def diversity {q : Nat} (w : List (Fin q)) (m : Nat) : Nat :=
  (words q m).countP (fun u => decide (u.Sublist w))

def bound (q n m : Nat) : Nat :=
  (words q m).countP (fun u => decide ((u.map (fun a => a.val + 1)).sum ≤ n))

def windows {q : Nat} (w : List (Fin q)) (m : Nat) : Prop :=
  ∀ (a b c : List (Fin q)) (j k : Nat),
    w = a ++ b ++ c →
    j + 1 + k = m →
    j ≤ a.length → a.length ≤ j * q →
    k ≤ c.length → c.length ≤ k * q →
    b.length = min q (w.length - m + 1) →
    b.Nodup

end Deletion

open Deletion

def Claim : Prop :=
  ∀ (q n m : Nat), 2 ≤ q → 1 ≤ m → m ≤ n → n ≤ m * q →
    (∃ w : List (Fin q), w.length = n ∧ diversity w m = bound q n m) ∧
    (∀ w : List (Fin q), w.length = n →
      diversity w m ≤ bound q n m ∧
      (diversity w m = bound q n m ↔ windows w m))

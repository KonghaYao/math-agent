import Std

structure Frame where
  x : Nat
  y : Nat
  z : Nat
  w : Nat

def Represents (a b c : Nat) (r : Frame) : Prop :=
  a = r.x * r.x + 21 * r.y * r.y ∧
  b = r.x * r.z + 21 * r.y * r.w ∧
  c = r.z * r.z + 21 * r.w * r.w

def Admissible (n : Nat) : Prop :=
  n % 3 ≠ 2 ∧ n % 4 ≠ 3

def Claim : Prop :=
  ∀ a b c : Nat, a * c = b * b + 21 →
    ((Admissible a ∧ Admissible c) ↔ ∃ r : Frame, Represents a b c r) ∧
    (∀ r s : Frame, Represents a b c r → Represents a b c s → r = s)

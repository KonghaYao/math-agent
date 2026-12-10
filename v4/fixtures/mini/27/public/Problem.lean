namespace Case27

abbrev Block (n k : Nat) :=
  { s : List (Fin n) // s.length = k ∧ s.Pairwise (· < ·) }

def Separated {n k : Nat} (s t : Block n k) : Prop :=
  ∀ x : Fin n, x ∈ s.val → x ∉ t.val

def Admissible {n k r q : Nat} (color : Block n k → Fin q) : Prop :=
  ∀ family : Fin r → Block n k,
    (∀ i j, i ≠ j → Separated (family i) (family j)) →
    ∃ i j, color (family i) ≠ color (family j)

def Target : Prop :=
  ∀ n k r q : Nat, 0 < k → 2 ≤ r → r * k ≤ n →
    ((∃ color : Block n k → Fin q, Admissible (r := r) color) ↔
      n ≤ r * (k - 1) + (r - 1) * q)

end Case27

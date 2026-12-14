def Claim : Prop :=
  ∀ (n : Nat) (E : List (Edge n)) (T : Fin n → Bool) (u v : Fin n),
    Valid E → Count E T u v true ≤ Count E T u v false

def Counterexample : Prop :=
  ∃ (n : Nat) (E : List (Edge n)) (T : Fin n → Bool) (u v : Fin n),
    Valid E ∧ Count E T u v false < Count E T u v true

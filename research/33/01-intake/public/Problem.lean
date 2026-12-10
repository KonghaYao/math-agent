inductive Formula where
  | atom (i : Nat)
  | neg (p : Formula)
  | conj (p q : Formula)

def Holds (v : Nat → Bool) : Formula → Prop
  | .atom i => v i = true
  | .neg p => ¬ Holds v p
  | .conj p q => Holds v p ∧ Holds v q

def Target : Prop :=
  ∀ T : Formula → Prop,
    (∀ L : List Formula, (∀ p ∈ L, T p) →
      ∃ v : Nat → Bool, ∀ p ∈ L, Holds v p) →
    ∃ v : Nat → Bool, ∀ p, T p → Holds v p

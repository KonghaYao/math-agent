abbrev Word := List Bool

def Begins (x y : Word) : Prop :=
  ∃ t : Word, y = x ++ t

def PrefixCode (C : List Word) : Prop :=
  C.Pairwise (fun x y => ¬ Begins x y ∧ ¬ Begins y x)

def Mass (n : Nat) (C : List Word) : Nat :=
  (C.map (fun w => 2 ^ (n - w.length))).sum

def Target : Prop :=
  ∀ (n : Nat) (C : List Word),
    PrefixCode C → (∀ w ∈ C, w.length ≤ n) →
    Mass n C ≤ 2 ^ n ∧
      (Mass n C = 2 ^ n ↔
        ∀ w : Word, w.length = n → ∃ x ∈ C, Begins x w)

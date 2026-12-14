def Claim : Prop := ∀ a b : Nat, a + b = b + a
def Counterexample : Prop := ∃ a b : Nat, a + b ≠ b + a

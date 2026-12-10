namespace Case26

def Target : Prop :=
  ∀ n : Nat, 0 < n →
    ∀ points : List (Nat × Nat), points.length = 4 * n - 3 →
      ∃ chosen : List (Nat × Nat),
        List.Sublist chosen points ∧
        chosen.length = n ∧
        n ∣ (chosen.map Prod.fst).sum ∧
        n ∣ (chosen.map Prod.snd).sum

end Case26

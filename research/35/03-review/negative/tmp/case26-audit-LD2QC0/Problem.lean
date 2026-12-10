structure Graph (n : Nat) where
  adj : Fin n → Fin n → Bool
  symm : ∀ x y, adj x y = adj y x
  loopless : ∀ x, adj x x = false

def Allowed {n : Nat} (r : Nat) (G : Graph n) : Prop :=
  ∀ L : List (Fin n), L.Pairwise (fun x y => G.adj x y = true) → L.length ≤ r

def Score {n : Nat} (G : Graph n) : Nat :=
  ((List.finRange n).map (fun x =>
    ((List.finRange n).filter (fun y => G.adj x y)).length)).sum

def Size {n r : Nat} (c : Fin n → Fin r) (i : Fin r) : Nat :=
  ((List.finRange n).filter (fun x => decide (c x = i))).length

def Target : Prop :=
  ∀ n r : Nat, 0 < r → ∀ G : Graph n,
    (Allowed r G ∧ ∀ H : Graph n, Allowed r H → Score H ≤ Score G) ↔
    ∃ c : Fin n → Fin r,
      (∀ x y, G.adj x y = true ↔ c x ≠ c y) ∧
      (∀ i j, Size c i ≤ Size c j + 1)

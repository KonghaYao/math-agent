abbrev Edge (n : Nat) := Fin n × Fin n
abbrev Vertex (n : Nat) := Fin n × Bool

inductive Path {V : Type} (adj : V → V → Prop) (s : V) : V → Prop where
  | here : Path adj s s
  | step {x y : V} : Path adj s x → adj x y → Path adj s y

def Joins {n : Nat} (E : List (Edge n)) (x y : Fin n) : Prop :=
  (x,y) ∈ E ∨ (y,x) ∈ E

def Valid {n : Nat} (E : List (Edge n)) : Prop :=
  E.Nodup ∧ (∀ e ∈ E, e.1 < e.2) ∧ ∀ x y, Path (Joins E) x y

def Choices {α : Type} : List α → List (List α)
  | [] => [[]]
  | e :: es => Choices es ++ (Choices es).map (fun F => e :: F)

def Linked {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x y : Vertex n) : Prop :=
  (x.2 = y.2 ∧ Joins (if x.2 then B else A) x.1 y.1) ∨
  (x.1 = y.1 ∧ x.2 ≠ y.2 ∧ T x.1 = true)

open Classical in
noncomputable def Count {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (u v : Fin n) (layer : Bool) : Nat :=
  ((Choices E).map fun A =>
    ((Choices E).map fun B =>
      if Path (Linked T A B) (u,false) (v,layer) then (1 : Nat) else 0).sum).sum

def Claim : Prop :=
  ∀ (n : Nat) (E : List (Edge n)) (T : Fin n → Bool) (u v : Fin n),
    Valid E → Count E T u v true ≤ Count E T u v false

def Counterexample : Prop :=
  ∃ (n : Nat) (E : List (Edge n)) (T : Fin n → Bool) (u v : Fin n),
    Valid E ∧ Count E T u v false < Count E T u v true

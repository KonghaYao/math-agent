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

def Fits {n : Nat} (side : Fin n → Bool) (r p : Fin n) (b : Bool)
    (x : Fin n) : Prop :=
  x = r ∨ x = p ∨ side x = b

def OnSide {n : Nat} (side : Fin n → Bool) (r p : Fin n) (b : Bool)
    (E : List (Edge n)) : Prop :=
  ∀ e ∈ E, Fits side r p b e.1 ∧ Fits side r p b e.2

noncomputable def Gap {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (x y : Fin n) : Int :=
  (Count E T x y false : Int) - (Count E T x y true : Int)

def Marked {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x r p : Fin n) (hit : Bool) : Prop :=
  (∃ b, Path (Linked T A B) (r,b) (p,false)) ∧
  (Path (Linked T A B) (x,false) (p,false) ↔ hit = true)

open Classical in
noncomputable def MarkedGap {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (x r p : Fin n) (hit : Bool) : Int :=
  ((Choices E).map fun A =>
    ((Choices E).map fun B =>
      if Marked T A B x r p hit then
        (if Path (Linked T A B) (x,false) (r,false) then (1 : Int) else 0) -
        (if Path (Linked T A B) (x,false) (r,true) then (1 : Int) else 0)
      else (0 : Int)).sum).sum

def Claim : Prop :=
  ∀ (n : Nat) (E L R : List (Edge n)) (T side : Fin n → Bool) (u v r p : Fin n),
    Valid E → E.Perm (L ++ R) → r ≠ p → T p = true →
    OnSide side r p false L → OnSide side r p true R →
    Fits side r p false u → Fits side r p true v →
    Gap E T u v =
      Gap L T u r * Gap R T v r -
      MarkedGap L T u r p false * MarkedGap R T v r p false -
      MarkedGap L T u r p true * MarkedGap R T v r p true

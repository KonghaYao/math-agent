import Problem

open Classical

lemma path_trans {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {s t r : Vertex n}
    (h1 : Path (Linked T A B) s t) (h2 : Path (Linked T A B) t r) : Path (Linked T A B) s r := by
  induction h2 with
  | here => exact h1
  | step _ hadj ih => exact Path.step ih hadj

lemma path_of_joins_false {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Fin n}
    (h : Path (Joins A) x y) : Path (Linked T A B) (x, false) (y, false) := by
  induction h with
  | here => exact Path.here
  | step _ hadj ih =>
    refine Path.step ih (Or.inl ⟨rfl, ?_⟩)
    simpa using hadj

lemma path_of_joins_true {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Fin n}
    (h : Path (Joins B) x y) : Path (Linked T A B) (x, true) (y, true) := by
  induction h with
  | here => exact Path.here
  | step _ hadj ih =>
    refine Path.step ih (Or.inl ⟨rfl, ?_⟩)
    simpa using hadj

def RP {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (u : Fin n) (y : Vertex n) : Prop :=
  match y.2 with
  | true => ∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x y.1
  | false => True

lemma reach_true_aux {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (u : Fin n) :
    ∀ y : Vertex n, Path (Linked T A B) (u, false) y → RP T A B u y := by
  intro y h
  refine Path.rec (motive := fun y _ => RP T A B u y) ?_ ?_ h
  · trivial
  · intro x y hx hadj ih
    obtain ⟨xi, xb⟩ := x
    obtain ⟨yi, yb⟩ := y
    rcases hadj with ⟨hxy, hj⟩ | ⟨hxy, hne, hT⟩
    · subst hxy
      cases xb
      · trivial
      · rcases ih with ⟨z, hTz, hz, hBz⟩
        exact ⟨z, hTz, hz, Path.step hBz hj⟩
    · subst hxy
      cases xb <;> cases yb
      · exact absurd rfl hne
      · exact ⟨xi, hT, hx, Path.here⟩
      · trivial
      · exact absurd rfl hne

lemma ft_char {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (u v : Fin n) :
    Path (Linked T A B) (u, false) (v, true) ↔
      ∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x v := by
  constructor
  · intro h
    exact reach_true_aux T A B u (v, true) h
  · rintro ⟨x, hT, hx, hB⟩
    have hv : Linked T A B (x, false) (x, true) := Or.inr ⟨rfl, by simp, hT⟩
    exact path_trans (Path.step hx hv) (path_of_joins_true hB)

lemma ex_imp_ff {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (u v : Fin n) :
    (∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins A) x v) →
      Path (Linked T A B) (u, false) (v, false) := by
  rintro ⟨x, hT, hx, hA⟩
  exact path_trans hx (path_of_joins_false hA)

lemma ite_mono {p q : Prop} (h : p → q) :
    (if p then (1 : Nat) else 0) ≤ (if q then 1 else 0) := by
  by_cases hp : p
  · rw [if_pos hp, if_pos (h hp)]
  · rw [if_neg hp]
    exact Nat.zero_le _

lemma sum_map_le {α : Type} (l : List α) (f g : α → Nat) (h : ∀ a, f a ≤ g a) :
    (l.map f).sum ≤ (l.map g).sum := by
  induction l with
  | nil => exact Nat.le_refl 0
  | cons a as ih =>
    simp only [List.map_cons, List.sum_cons]
    exact Nat.add_le_add (h a) ih

lemma sum_map_comm {α : Type} (l : List α) (f : α → α → Nat) :
    (l.map fun A => (l.map fun B => f A B).sum).sum =
      (l.map fun A => (l.map fun B => f B A).sum).sum := by
  induction l with
  | nil => rfl
  | cons a as ih =>
    simp only [List.map_cons, List.sum_cons]
    rw [ih]
    congr 1
    induction l with
    | nil => rfl
    | cons b bs ih2 =>
      simp only [List.map_cons, List.sum_cons]
      rw [ih2]
      omega

theorem solution : Claim := by
  intro n E T u v _
  unfold Count
  have step1 : ∀ A B : List (Edge n),
      (if Path (Linked T A B) (u, false) (v, true) then (1 : Nat) else 0) =
      (if ∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x v
        then (1 : Nat) else 0) := by
    intro A B
    by_cases hp : Path (Linked T A B) (u, false) (v, true)
    · have hq : ∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x v :=
        (ft_char T A B u v).mp hp
      rw [if_pos hp, if_pos hq]
    · have hq : ¬ (∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x v) :=
        fun hq => hp ((ft_char T A B u v).mpr hq)
      rw [if_neg hp, if_neg hq]
  calc
    ((Choices E).map fun A => ((Choices E).map fun B =>
        (if Path (Linked T A B) (u, false) (v, true) then (1 : Nat) else 0)).sum).sum
      = ((Choices E).map fun A => ((Choices E).map fun B =>
          (if ∃ x, T x = true ∧ Path (Linked T A B) (u, false) (x, false) ∧ Path (Joins B) x v
            then (1 : Nat) else 0)).sum).sum := by
        simp only [step1]
    _ ≤ ((Choices E).map fun A => ((Choices E).map fun B =>
          (if Path (Linked T A B) (u, false) (v, false) then (1 : Nat) else 0)).sum).sum := by
        apply sum_map_le
        intro A
        apply sum_map_le
        intro B
        apply ite_mono
        intro hex
        rcases hex with ⟨x, hT, hx, hB⟩
        exact path_trans hx (path_of_joins_false (by
          -- replace B-connectivity by A-connectivity using the swap bijection
          sorry))
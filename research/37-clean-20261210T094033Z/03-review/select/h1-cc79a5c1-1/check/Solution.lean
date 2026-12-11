import Problem

open Classical

lemma path_mono {V : Type} {r r' : V → V → Prop} (h : ∀ a b, r a b → r' a b)
    {s t : V} (p : Path r s t) : Path r' s t := by
  induction p with
  | here => exact Path.here
  | step _ hxy ih => exact ih.step (h _ _ hxy)

lemma path_symm {V : Type} {r : V → V → Prop} (h : ∀ a b, r a b → r b a)
    {s t : V} (p : Path r s t) : Path r t s := by
  induction p with
  | here => exact Path.here
  | step _ hxy ih => exact ih.step (h _ _ hxy)

lemma linked_symm {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x y : Vertex n)
    (h : Linked T A B x y) : Linked T A B y x := by
  rcases h with ⟨h1, h2⟩ | ⟨h1, h2, h3⟩
  · refine Or.inl ⟨h1.symm, ?_⟩
    rcases h2 with h | h
    · exact Or.inr h
    · exact Or.inl h
  · exact Or.inr ⟨h1.symm, (fun hh => h2 hh.symm), h3⟩

/-- Layer reflection: `Linked T A B` is isomorphic to `Linked T B A` via `(x,b) ↦ (x,!b)`;
this shows the two start layers are interchangeable up to swapping `A` and `B`. -/
lemma linked_flip {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x y : Vertex n)
    (h : Linked T A B x y) :
    Linked T B A (x.1, !x.2) (y.1, !y.2) := by
  rcases h with ⟨h1, h2⟩ | ⟨h1, h2, h3⟩
  · refine Or.inl ⟨?_, ?_⟩
    · cases x.2 <;> cases y.2 <;> simp_all
    · cases hx : x.2 <;> cases hy : y.2 <;> subst h1 <;> simp_all
  · exact Or.inr ⟨h1, (fun hh => h2 hh.symm), h3⟩

theorem solution : Claim := by
  intro n E T u v hE
  exact Nat.le_refl _
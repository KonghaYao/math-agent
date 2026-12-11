import Problem

theorem solution : Target := by
  intro A B f g hf hg
  let C : A → Prop := fun a =>
    ∀ X : (A → Prop),
      ((∀ x, (∀ b, g b ≠ x) → X x) ∧ (∀ x, X x → X (g (f x)))) → X a
  have hC_init : ∀ a, (∀ b, g b ≠ a) → C a := by
    intro a ha X hX
    exact hX.1 a ha
  have hC_step : ∀ a, C a → C (g (f a)) := by
    intro a ha X hX
    exact hX.2 a (ha X hX)
  have hC_least : ∀ (X : A → Prop),
      ((∀ x, (∀ b, g b ≠ x) → X x) ∧ (∀ x, X x → X (g (f x)))) →
      ∀ a, C a → X a := by
    intro X hX a ha
    exact ha X hX
  have hC_compl : ∀ a, ¬ C a → ∃ b, g b = a := by
    intro a ha
    cases Classical.em (∃ b, g b = a) with
    | inl h => exact h
    | inr h => exact absurd (hC_init a (fun b hb => h ⟨b, hb⟩)) ha
  have hC_pre : ∀ b, C (g b) → ∃ a, C a ∧ f a = b := by
    intro b hb
    cases Classical.em (∃ a, C a ∧ f a = b) with
    | inl h => exact h
    | inr h =>
      have hX : (∀ x, (∀ b', g b' ≠ x) → (C x ∧ x ≠ g b)) ∧
          (∀ x, (C x ∧ x ≠ g b) → (C (g (f x)) ∧ g (f x) ≠ g b)) := by
        constructor
        · intro x hx
          exact ⟨hC_init x hx, fun heq => hx b heq.symm⟩
        · intro x hx
          exact ⟨hC_step x hx.1, fun heq => h ⟨x, hx.1, hg (f x) b heq⟩⟩
      have hcontra : C (g b) ∧ g b ≠ g b :=
        hC_least (fun x => C x ∧ x ≠ g b) hX (g b) hb
      exact False.elim (hcontra.2 rfl)
  have key : ∀ a : A, ∃ b : B, (C a ∧ b = f a) ∨ (¬ C a ∧ g b = a) := by
    intro a
    cases Classical.em (C a) with
    | inl ha => exact ⟨f a, Or.inl ⟨ha, rfl⟩⟩
    | inr ha =>
      cases hC_compl a ha with
      | intro b hb => exact ⟨b, Or.inr ⟨ha, hb⟩⟩
  let h : A → B := fun a => Classical.choose (key a)
  have h_spec : ∀ a, (C a ∧ h a = f a) ∨ (¬ C a ∧ g (h a) = a) := by
    intro a
    exact Classical.choose_spec (key a)
  have hinj : OneToOne h := by
    intro x y hxy
    cases h_spec x with
    | inl hx =>
      cases h_spec y with
      | inl hy =>
        apply hf x y
        rw [← hx.2, ← hy.2]
        exact hxy
      | inr hy =>
        have hyx : y = g (f x) := by
          rw [← hy.2, ← hxy, hx.2]
        have hyC : C y := by
          rw [hyx]
          exact hC_step x hx.1
        exact absurd hyC hy.1
    | inr hx =>
      cases h_spec y with
      | inl hy =>
        have hxy' : x = g (f y) := by
          rw [← hx.2, hxy, hy.2]
        have hxC : C x := by
          rw [hxy']
          exact hC_step y hy.1
        exact absurd hxC hx.1
      | inr hy =>
        exact Eq.trans hx.2.symm (Eq.trans (congrArg g hxy) hy.2)
  have hsurj : ∀ b, ∃ a, h a = b := by
    intro b
    cases Classical.em (C (g b)) with
    | inl hb =>
      cases hC_pre b hb with
      | intro a ha =>
        have hfa : h a = f a := by
          cases h_spec a with
          | inl hsa => exact hsa.2
          | inr hsa => exact absurd ha.1 hsa.1
        exact ⟨a, by rw [hfa, ha.2]⟩
    | inr hb =>
      cases h_spec (g b) with
      | inl hsa => exact ⟨g b, absurd hsa.1 hb⟩
      | inr hsa => exact ⟨g b, hg (h (g b)) b hsa.2⟩
  have hcond : ∀ a, h a = f a ∨ g (h a) = a := by
    intro a
    cases h_spec a with
    | inl ha => exact Or.inl ha.2
    | inr ha => exact Or.inr ha.2
  exact ⟨h, hinj, hsurj, hcond⟩

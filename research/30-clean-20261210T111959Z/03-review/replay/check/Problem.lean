def OneToOne {A B : Type} (f : A → B) : Prop :=
  ∀ x y, f x = f y → x = y

def Target : Prop :=
  ∀ (A B : Type) (f : A → B) (g : B → A),
    OneToOne f → OneToOne g →
    ∃ h : A → B, OneToOne h ∧ (∀ b, ∃ a, h a = b) ∧
      ∀ a, h a = f a ∨ g (h a) = a

abbrev Region (X : Type) := X → Prop

structure Space (X : Type) where
  IsOpen : Region X → Prop
  whole : IsOpen (fun _ => True)
  meet : ∀ U V, IsOpen U → IsOpen V → IsOpen (fun x => U x ∧ V x)
  union : ∀ F : Region X → Prop, (∀ U, F U → IsOpen U) →
    IsOpen (fun x => ∃ U, F U ∧ U x)

def Apart {X : Type} (A B : Region X) : Prop :=
  ∀ x, A x → B x → False

def CompactPart {X : Type} (s : Space X) (A : Region X) : Prop :=
  ∀ F : Region X → Prop, (∀ U, F U → s.IsOpen U) →
    (∀ x, A x → ∃ U, F U ∧ U x) →
    ∃ L : List (Region X), (∀ U ∈ L, F U) ∧
      ∀ x, A x → ∃ U ∈ L, U x

def Target : Prop :=
  ∀ (X : Type) (s : Space X),
    (∀ x y : X, x ≠ y → ∃ U V, s.IsOpen U ∧ s.IsOpen V ∧
      U x ∧ V y ∧ Apart U V) →
    ∀ A B, CompactPart s A → CompactPart s B → Apart A B →
      ∃ U V, s.IsOpen U ∧ s.IsOpen V ∧
        (∀ x, A x → U x) ∧ (∀ x, B x → V x) ∧ Apart U V

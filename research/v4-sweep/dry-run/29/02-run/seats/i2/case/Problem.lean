inductive Steps {X : Type} (R : X → X → Prop) : X → X → Prop where
  | stay (x : X) : Steps R x x
  | next {x y z : X} : R x y → Steps R y z → Steps R x z

def Join {X : Type} (R : X → X → Prop) (x y : X) : Prop :=
  ∃ z, Steps R x z ∧ Steps R y z

def Target : Prop :=
  ∀ (X : Type) (R : X → X → Prop),
    WellFounded (fun y x => R x y) →
    (∀ x y z, R x y → R x z → Join R y z) →
    ∀ x y z, Steps R x y → Steps R x z → Join R y z

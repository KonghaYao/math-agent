structure Ranking (n : Nat) where
  better : Fin n → Fin n → Prop
  irrefl : ∀ x, ¬ better x x
  trans : ∀ x y z, better x y → better y z → better x z
  total : ∀ x y, x ≠ y → better x y ∨ better y x

structure Pairing (n : Nat) where
  right : Fin n → Fin n
  left : Fin n → Fin n
  undoRight : ∀ a, left (right a) = a
  undoLeft : ∀ b, right (left b) = b

def Stable {n : Nat} (L R : Fin n → Ranking n) (P : Pairing n) : Prop :=
  ∀ a b, (L a).better b (P.right a) → ¬ (R b).better a (P.left b)

def Target : Prop :=
  ∀ (n : Nat) (L R : Fin n → Ranking n),
    ∃ P : Pairing n, Stable L R P ∧
      ∀ Q : Pairing n, Stable L R Q →
        ∀ a, P.right a = Q.right a ∨ (L a).better (P.right a) (Q.right a)

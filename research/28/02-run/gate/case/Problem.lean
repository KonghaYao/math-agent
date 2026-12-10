namespace Case28

structure Point where
  a : Int
  b : Int
  c : Int
  d : Int
deriving DecidableEq, Repr

def weight (x : Point) : Int :=
  x.a * x.a + x.b * x.b + x.c * x.c + x.d * x.d

def link (m : Int) (x y : Point) : Prop :=
  m ∣ (x.a*y.a + x.b*y.b + x.c*y.c + x.d*y.d) ∧
  m ∣ (x.b*y.a - x.a*y.b - x.c*y.d + x.d*y.c) ∧
  m ∣ (x.c*y.a - x.a*y.c - x.d*y.b + x.b*y.d) ∧
  m ∣ (x.d*y.a - x.a*y.d - x.b*y.c + x.c*y.b)

def Domain (m : Int) (x : Point) : Prop :=
  0 < m ∧ m % 2 = 1 ∧ m ∣ weight x

def A (m : Int) (x : Point) : Prop :=
  ∃ y : Point, weight y = m ∧ link m x y ∧
    ∀ z : Point, weight z = m → link m x z → link m y z

def B (m : Int) (x : Point) : Prop :=
  ∀ t : Int, 0 < t → t ∣ m → t ∣ x.a → t ∣ x.b → t ∣ x.c → t ∣ x.d → t = 1

end Case28

namespace Case28

/-- Technical-rerun target derived from the public definitions:
for every odd positive m and every point x with m ∣ weight x, A m x ↔ B m x. -/
def Target : Prop :=
  ∀ (m : Int) (x : Point), Domain m x → (A m x ↔ B m x)

end Case28

namespace Case28

/-- Technical-rerun target derived from the public definitions:
for every odd positive m and every point x with m ∣ weight x, A m x ↔ B m x. -/
def Target : Prop :=
  ∀ (m : Int) (x : Point), Domain m x → (A m x ↔ B m x)

end Case28

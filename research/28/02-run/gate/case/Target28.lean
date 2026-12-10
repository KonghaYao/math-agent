
namespace Case28

/-- Technical-rerun target derived from the public definitions:
for every odd positive m and every point x with m ∣ weight x, A m x ↔ B m x. -/
def Target : Prop :=
  ∀ (m : Int) (x : Point), Domain m x → (A m x ↔ B m x)

end Case28

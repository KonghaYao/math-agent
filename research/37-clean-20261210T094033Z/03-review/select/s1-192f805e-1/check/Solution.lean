import Problem

/-- The vertical edge at a twist vertex x, oriented up. -/
theorem twist_link_true {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x : Fin n)
    (hx : T x = true) : Linked T A B (x, true) (x, false) := by
  refine Or.inr ⟨rfl, ?_, hx⟩
  intro h
  cases h

/-- The vertical edge at a twist vertex x, oriented down. -/
theorem twist_link_false {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x : Fin n)
    (hx : T x = true) : Linked T A B (x, false) (x, true) := by
  refine Or.inr ⟨rfl, ?_, hx⟩
  intro h
  cases h

/-- If T v = true then the true-layer and false-layer reachability of v
from (u,false) are pointwise equivalent, hence the two counts agree. -/
theorem path_twist_true_iff {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (u v : Fin n)
    (hv : T v = true) :
    Path (Linked T A B) (u, false) (v, true) ↔
      Path (Linked T A B) (u, false) (v, false) := by
  constructor
  · intro h
    exact Path.step h (twist_link_true T A B v hv)
  · intro h
    exact Path.step h (twist_link_false T A B v hv)
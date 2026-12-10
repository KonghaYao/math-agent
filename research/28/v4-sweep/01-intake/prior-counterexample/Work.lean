import Problem

namespace Case28

/-- h1's proposed counterexample: m = 9, x = (3,0,0,0). -/
def x0 : Case28.Point := { a := 3, b := 0, c := 0, d := 0 }

theorem dom9 : Domain 9 x0 := by
  simp [Domain, weight, x0]

theorem a9 : A 9 x0 := by
  refine ⟨x0, ?_, ?_, ?_⟩
  · simp [weight, x0]
  · simp [link, x0]
  · intro z _ hz
    exact hz

theorem nb9 : ¬ B 9 x0 := by
  intro h
  have d0 : (3 : Int) ∣ 9 := by decide
  have d1 : (3 : Int) ∣ x0.a := by decide
  have d2 : (3 : Int) ∣ x0.b := by decide
  have d3 : (3 : Int) ∣ x0.c := by decide
  have d4 : (3 : Int) ∣ x0.d := by decide
  have h3 : (3 : Int) = 1 := h 3 (by decide) d0 d1 d2 d3 d4
  exact (by decide : ¬ (3 : Int) = 1) h3

theorem not_target : ¬ Target := by
  intro h
  exact nb9 ((h 9 x0 dom9).1 a9)

end Case28

#print axioms Case28.not_target

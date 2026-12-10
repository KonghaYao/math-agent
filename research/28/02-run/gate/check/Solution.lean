import Problem

namespace Case28

/-- The stated target is false: m = 9, x = (3,0,0,0) is a counterexample. -/
theorem not_target : ¬ Target := by
  intro hT
  have hD : Domain 9 ⟨3, 0, 0, 0⟩ := by
    refine ⟨by decide, by decide, ⟨1, by decide⟩⟩
  have hlink : link 9 ⟨3, 0, 0, 0⟩ ⟨3, 0, 0, 0⟩ := by
    refine ⟨⟨1, by decide⟩, ⟨0, by decide⟩, ⟨0, by decide⟩, ⟨0, by decide⟩⟩
  have hA : A 9 ⟨3, 0, 0, 0⟩ := by
    refine ⟨⟨3, 0, 0, 0⟩, by decide, hlink, ?_⟩
    intro z _ hz
    exact hz
  have hB : B 9 ⟨3, 0, 0, 0⟩ := (hT 9 ⟨3, 0, 0, 0⟩ hD).mp hA
  have h31 : (3 : Int) = 1 :=
    hB 3 (by decide) ⟨3, by decide⟩ ⟨1, by decide⟩ ⟨0, by decide⟩ ⟨0, by decide⟩ ⟨0, by decide⟩
  exact absurd h31 (by decide)

end Case28
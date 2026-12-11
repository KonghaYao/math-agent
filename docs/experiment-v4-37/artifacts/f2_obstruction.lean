import Problem

-- 这是 f2 单射步骤的反证，不是 Claim 的反例。
def sampleEdge : Edge 2 := (0, 1)
def sampleGraph : List (Edge 2) := [sampleEdge]
def sampleT : Fin 2 → Bool := fun _ => true

def sampleSource (B : List (Edge 2)) : Prop :=
  Path (Linked sampleT sampleGraph B) (0, false) (1, true)

theorem sample_path (B : List (Edge 2)) : sampleSource B := by
  apply Path.step (x := (1, false))
  · apply Path.step Path.here
    apply Or.inl
    constructor
    · rfl
    · change Joins sampleGraph 0 1
      exact Or.inl (by decide)
  · exact Or.inr ⟨rfl, by decide, rfl⟩

theorem sample_valid : Valid sampleGraph := by
  constructor
  · decide
  constructor
  · intro e he
    have he' : e = sampleEdge := by simpa [sampleGraph] using he
    subst e
    decide
  · intro x y
    have cases2 : ∀ z : Fin 2, z = 0 ∨ z = 1 := by
      intro z
      exact Fin.cases (Or.inl rfl)
        (fun z => Fin.cases (Or.inr rfl) (fun z => Fin.elim0 z) z) z
    rcases cases2 x with rfl | rfl <;> rcases cases2 y with rfl | rfl
    · exact Path.here
    · exact Path.step Path.here (Or.inl (by decide))
    · exact Path.step Path.here (Or.inr (by decide))
    · exact Path.here

theorem sample_choices :
    sampleGraph ∈ Choices sampleGraph ∧
    ([] : List (Edge 2)) ∈ Choices sampleGraph := by
  decide

theorem sample_distinct :
    (sampleGraph, ([] : List (Edge 2))) ≠ (sampleGraph, sampleGraph) := by
  decide

-- 以全集 E 的顺序 filter，获得规范的集合并；此处并不使用 List.union。
def canonicalUnion (E A B : List (Edge 2)) : List (Edge 2) :=
  E.filter (fun e => decide (e ∈ A ∨ e ∈ B))

def samplePhi (p : List (Edge 2) × List (Edge 2)) :=
  (canonicalUnion sampleGraph p.1 p.2, p.1)

theorem sample_collision :
    samplePhi (sampleGraph, []) = samplePhi (sampleGraph, sampleGraph) := by
  decide

theorem sample_recovery_fails :
    ¬ (∀ e, e ∈ sampleGraph ↔
      e ∈ canonicalUnion sampleGraph sampleGraph sampleGraph ∧ e ∉ sampleGraph) := by
  intro h
  have he := (h sampleEdge).mp (by decide)
  exact he.2 (by decide)

-- 碰撞的两个输入均满足 Choices 和 S1，且 E 满足全部 Valid 条件。
theorem restricted_injectivity_fails :
    ¬ (∀ p q : List (Edge 2) × List (Edge 2),
      p.1 ∈ Choices sampleGraph → p.2 ∈ Choices sampleGraph → sampleSource p.2 →
      q.1 ∈ Choices sampleGraph → q.2 ∈ Choices sampleGraph → sampleSource q.2 →
      samplePhi p = samplePhi q → p = q) := by
  intro h
  exact sample_distinct (h (sampleGraph, []) (sampleGraph, sampleGraph)
    sample_choices.1 sample_choices.2 (sample_path [])
    sample_choices.1 sample_choices.1 (sample_path sampleGraph) sample_collision)

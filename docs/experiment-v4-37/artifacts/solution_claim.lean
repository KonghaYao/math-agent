import Problem

-- f2 的投影步骤成立；并集映射的单射步骤不成立，故此文件不声明 solution。
theorem project_path {n : Nat} (T : Fin n → Bool) (A B C D : List (Edge n))
    (hA : ∀ e, e ∈ A → e ∈ C) (hB : ∀ e, e ∈ B → e ∈ C)
    {s t : Vertex n} (h : Path (Linked T A B) s t) :
    Path (Linked T C D) (s.1, false) (t.1, false) := by
  induction h with
  | here => exact Path.here
  | @step x y h edge ih =>
    rcases edge with ⟨same, horizontal⟩ | ⟨same, vertical⟩
    · apply Path.step ih
      apply Or.inl
      constructor
      · rfl
      · have included : ∀ e, e ∈ (if x.2 then B else A) → e ∈ C := by
          cases x.2 with
          | false => exact hA
          | true => exact hB
        rcases horizontal with forward | backward
        · exact Or.inl (included _ forward)
        · exact Or.inr (included _ backward)
    · simpa only [same] using ih

theorem project_union_path {n : Nat} (T : Fin n → Bool) (A B D : List (Edge n))
    (u v : Fin n) (h : Path (Linked T A B) (u, false) (v, true)) :
    Path (Linked T (A ++ B) D) (u, false) (v, false) := by
  exact project_path T A B (A ++ B) D
    (fun _ he => List.mem_append.mpr (Or.inl he))
    (fun _ he => List.mem_append.mpr (Or.inr he)) h

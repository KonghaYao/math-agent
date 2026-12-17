import V7.Formula

namespace V7

abbrev Node := Fin 3

structure Plan where
  digest : Nat
  shared : Formula
  goal : Node → Formula
  deps : Node → List Node

/-- 两计划在节点 `i` 上的差异：目标或依赖边改变。 -/
def diff (old new : Plan) : Node → Prop := fun i =>
  old.goal i ≠ new.goal i ∨ old.deps i ≠ new.deps i

/-- 共享定义变化按语法公式等式判定。 -/
def sharedChanged (old new : Plan) : Prop := old.shared ≠ new.shared

theorem node_cases (i : Node) : i = 0 ∨ i = 1 ∨ i = 2 := by
  have hlt := i.isLt
  have hv : i.val = 0 ∨ i.val = 1 ∨ i.val = 2 := by omega
  rcases hv with h0 | h1 | h2
  · exact Or.inl (Fin.ext h0)
  · exact Or.inr (Or.inl (Fin.ext h1))
  · exact Or.inr (Or.inr (Fin.ext h2))

inductive Reach (p : Plan) : Node → Node → Prop where
  | refl (i : Node) : Reach p i i
  | step {i j k : Node} : j ∈ p.deps i → Reach p j k → Reach p i k

def reach (p : Plan) (i : Node) : Node → Prop := fun j => Reach p i j

def downstream (p : Plan) (S : Node → Prop) (i : Node) : Prop :=
  ∃ j : Node, S j ∧ Reach p i j

def invalidated (p p' : Plan) (S : Node → Prop)
    (sharedChanged : Prop) (i : Node) : Prop :=
  sharedChanged ∨ downstream p S i ∨ downstream p' S i

theorem invalidated_iff (p p' : Plan) (S : Node → Prop)
    (sc : Prop) (i : Node) :
    invalidated p p' S sc i ↔
      sc ∨ downstream p S i ∨ downstream p' S i :=
  Iff.rfl

theorem old_downstream_invalidated {p p' : Plan} {S : Node → Prop} {sc : Prop}
    {i : Node} (h : downstream p S i) : invalidated p p' S sc i :=
  Or.inr (Or.inl h)

theorem new_downstream_invalidated {p p' : Plan} {S : Node → Prop} {sc : Prop}
    {i : Node} (h : downstream p' S i) : invalidated p p' S sc i :=
  Or.inr (Or.inr h)

theorem downstream_old_closed {p : Plan} {S : Node → Prop} {i j : Node}
    (h : downstream p S j) (hdep : j ∈ p.deps i) : downstream p S i := by
  rcases h with ⟨k, hk, hreach⟩
  exact ⟨k, hk, Reach.step hdep hreach⟩

theorem downstream_new_closed {p' : Plan} {S : Node → Prop} {i j : Node}
    (h : downstream p' S j) (hdep : j ∈ p'.deps i) : downstream p' S i := by
  rcases h with ⟨k, hk, hreach⟩
  exact ⟨k, hk, Reach.step hdep hreach⟩

theorem invalidated_closed_old {p p' : Plan} {S : Node → Prop} {sc : Prop}
    {i j : Node} (h : downstream p S j) (hdep : j ∈ p.deps i) :
    invalidated p p' S sc i :=
  old_downstream_invalidated (downstream_old_closed h hdep)

theorem invalidated_closed_new {p p' : Plan} {S : Node → Prop} {sc : Prop}
    {i j : Node} (h : downstream p' S j) (hdep : j ∈ p'.deps i) :
    invalidated p p' S sc i :=
  new_downstream_invalidated (downstream_new_closed h hdep)

theorem reach_of_deps_nil {p : Plan} {i j : Node}
    (h0 : p.deps i = []) (h : Reach p i j) : j = i := by
  cases h with
  | refl => rfl
  | step hmem _ =>
      rw [h0] at hmem
      cases hmem

theorem invalidated_contains_changed (p p' : Plan) (S : Node → Prop)
    (sc : Prop) (i : Node) (h : S i) : invalidated p p' S sc i :=
  Or.inr (Or.inl ⟨i, h, Reach.refl i⟩)

theorem invalidated_all_of_shared (p p' : Plan) (S : Node → Prop)
    (sc : Prop) (i : Node) (h : sc) : invalidated p p' S sc i :=
  Or.inl h

theorem diff_invalidated (old new : Plan) (i : Node) (h : diff old new i) :
    invalidated old new (diff old new) (sharedChanged old new) i :=
  invalidated_contains_changed old new (diff old new) (sharedChanged old new) i h

theorem shared_changed_invalidates_all (old new : Plan) (S : Node → Prop)
    (i : Node) (h : sharedChanged old new) :
    invalidated old new S (sharedChanged old new) i :=
  Or.inl h

/-- 计划良形：依赖严格向前、无重复、根目标为 `claim`、前驱目标语法上不是
`claim` 且不含 `claim` 构造子、图从节点 2 连通全部节点。
所有约束都是 `Formula` 上的语法条件（不依赖语义真值）。 -/
structure WF (p : Plan) : Prop where
  earlier : ∀ i j : Node, j ∈ p.deps i → j.val < i.val
  nodup : ∀ i : Node, (p.deps i).Nodup
  finalGoal : p.goal 2 = .claim
  goal0_ne : p.goal 0 ≠ .claim
  goal1_ne : p.goal 1 ≠ .claim
  goal0_noClaim : noClaim (p.goal 0) = true
  goal1_noClaim : noClaim (p.goal 1) = true
  connected : ∀ i : Node, i ≠ 2 → Reach p 2 i

theorem wf_reach_all {p : Plan} (hwf : WF p) (i : Node) :
    reach p 2 i := by
  by_cases h : i = 2
  · rw [h]
    exact Reach.refl 2
  · exact hwf.connected i h

theorem reach_or_mem_deps {p : Plan} {a b : Node} (h : Reach p a b) :
    b = a ∨ ∃ k : Node, b ∈ p.deps k := by
  induction h with
  | refl i => exact Or.inl rfl
  | @step i j k hmem htail ih =>
    rcases ih with hkj | ⟨w, hw⟩
    · exact Or.inr ⟨i, by rw [hkj]; exact hmem⟩
    · exact Or.inr ⟨w, hw⟩

theorem list_eq_nil_of_forall_false {α : Type} (l : List α)
    (h : ∀ x, x ∈ l → False) : l = [] := by
  cases l with
  | nil => rfl
  | cons a t => exact False.elim (h a (by simp))

theorem list_lt_zero_nil (l : List Node) (h : ∀ x ∈ l, x.val < 0) : l = [] := by
  apply list_eq_nil_of_forall_false
  intro x hx
  have hxlt := h x hx
  omega

theorem list_lt_one_cases (l : List Node) (h : ∀ x ∈ l, x.val < 1)
    (hn : l.Nodup) : l = [] ∨ l = [0] := by
  cases l with
  | nil => exact Or.inl rfl
  | cons a t =>
    have ha0 : a = 0 := by
      apply Fin.ext
      have hlt : a.val < 1 := h a (by simp)
      omega
    have hnot : a ∉ t := (List.nodup_cons.mp hn).1
    have hte : t = [] := by
      apply list_eq_nil_of_forall_false
      intro x hx
      have hx0 : x = 0 := by
        apply Fin.ext
        have hxlt : x.val < 1 := h x (by simp [hx])
        omega
      apply hnot
      rw [ha0]
      exact hx0 ▸ hx
    exact Or.inr (by rw [ha0, hte])

theorem list_lt_two_cases (l : List Node)
    (h : ∀ x ∈ l, x.val < 2) (hn : l.Nodup) :
    l = [] ∨ l = [0] ∨ l = [1] ∨ l = [0, 1] ∨ l = [1, 0] := by
  induction l with
  | nil => exact Or.inl rfl
  | cons a t ih =>
    have ha : a = 0 ∨ a = 1 := by
      have hlt : a.val < 2 := h a (by simp)
      have hv : a.val = 0 ∨ a.val = 1 := by omega
      rcases hv with h0 | h1
      · exact Or.inl (Fin.ext h0)
      · exact Or.inr (Fin.ext h1)
    have ht_lt : ∀ x ∈ t, x.val < 2 := by
      intro x hx
      exact h x (by simp [hx])
    have hnt : t.Nodup := (List.nodup_cons.mp hn).2
    have hnot : a ∉ t := (List.nodup_cons.mp hn).1
    rcases ih ht_lt hnt with ht | ht | ht | ht | ht
    · rcases ha with ha0 | ha1
      · subst a
        exact Or.inr (Or.inl (by simp [ht]))
      · subst a
        exact Or.inr (Or.inr (Or.inl (by simp [ht])))
    · rcases ha with ha0 | ha1
      · subst a
        exact absurd (by simp [ht]) hnot
      · subst a
        exact Or.inr (Or.inr (Or.inr (Or.inr (by simp [ht]))))
    · rcases ha with ha0 | ha1
      · subst a
        exact Or.inr (Or.inr (Or.inr (Or.inl (by simp [ht]))))
      · subst a
        exact absurd (by simp [ht]) hnot
    · rcases ha with ha0 | ha1
      · subst a
        exact absurd (by simp [ht]) hnot
      · subst a
        exact absurd (by simp [ht]) hnot
    · rcases ha with ha0 | ha1
      · subst a
        exact absurd (by simp [ht]) hnot
      · subst a
        exact absurd (by simp [ht]) hnot

def ThreeShape (p : Plan) : Prop :=
  (p.deps 0 = [] ∧ p.deps 1 = [0] ∧ p.deps 2 = [1]) ∨
  (p.deps 0 = [] ∧ p.deps 1 = [] ∧
    (p.deps 2 = [0, 1] ∨ p.deps 2 = [1, 0])) ∨
  (p.deps 0 = [] ∧ p.deps 1 = [0] ∧
    (p.deps 2 = [0, 1] ∨ p.deps 2 = [1, 0]))

instance decidableThreeShape (p : Plan) : Decidable (ThreeShape p) := by
  unfold ThreeShape
  infer_instance

theorem wf_three_shapes {p : Plan} (hwf : WF p) :
    ThreeShape p := by
  have h0 : p.deps 0 = [] :=
    list_lt_zero_nil (p.deps 0) (hwf.earlier 0)
  have h1 : p.deps 1 = [] ∨ p.deps 1 = [0] :=
    list_lt_one_cases (p.deps 1) (hwf.earlier 1) (hwf.nodup 1)
  have h1mem2 : (1 : Node) ∈ p.deps 2 := by
    have hreach : Reach p 2 1 := hwf.connected 1 (by decide)
    rcases reach_or_mem_deps hreach with h12 | ⟨k, hk⟩
    · have hv : (1 : Node).val = (2 : Node).val := congrArg Fin.val h12
      omega
    · have hklt : (1 : Node).val < k.val := hwf.earlier k 1 hk
      have hk2 : k = 2 := by
        apply Fin.ext
        have hk3 := k.isLt
        omega
      rw [← hk2]
      exact hk
  have h0mem2_of_nil : p.deps 1 = [] → (0 : Node) ∈ p.deps 2 := by
    intro hd1
    have hreach : Reach p 2 0 := hwf.connected 0 (by decide)
    rcases reach_or_mem_deps hreach with h02 | ⟨k, hk⟩
    · have hv : (0 : Node).val = (2 : Node).val := congrArg Fin.val h02
      omega
    · have hklt : (0 : Node).val < k.val := hwf.earlier k 0 hk
      have hkval : k.val = 1 ∨ k.val = 2 := by
        have hk3 := k.isLt
        omega
      rcases hkval with hk1 | hk2
      · have hkeq : k = 1 := Fin.ext hk1
        subst k
        simp [hd1] at hk
      · have hkeq : k = 2 := Fin.ext hk2
        subst k
        exact hk
  have h2 : p.deps 2 = [] ∨ p.deps 2 = [0] ∨ p.deps 2 = [1] ∨
      p.deps 2 = [0, 1] ∨ p.deps 2 = [1, 0] :=
    list_lt_two_cases (p.deps 2) (hwf.earlier 2) (hwf.nodup 2)
  unfold ThreeShape
  rcases h1 with hd1 | hd1
  · have h0mem := h0mem2_of_nil hd1
    rcases h2 with hd2 | hd2 | hd2 | hd2 | hd2
    · exact absurd h1mem2 (by simp [hd2])
    · exact absurd h1mem2 (by simp [hd2])
    · exact absurd h0mem (by simp [hd2])
    · exact Or.inr (Or.inl ⟨h0, hd1, Or.inl hd2⟩)
    · exact Or.inr (Or.inl ⟨h0, hd1, Or.inr hd2⟩)
  · rcases h2 with hd2 | hd2 | hd2 | hd2 | hd2
    · exact absurd h1mem2 (by simp [hd2])
    · exact absurd h1mem2 (by simp [hd2])
    · exact Or.inl ⟨h0, hd1, hd2⟩
    · exact Or.inr (Or.inr ⟨h0, hd1, Or.inl hd2⟩)
    · exact Or.inr (Or.inr ⟨h0, hd1, Or.inr hd2⟩)

end V7

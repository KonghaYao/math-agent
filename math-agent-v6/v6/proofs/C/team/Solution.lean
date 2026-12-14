import Problem

def aa_f {q : Nat} (r : Nat) (w : List (Fin q)) (i : Nat) : Nat :=
  if i < w.length then Deletion.diversity (w.drop (i+1)) r else 0

def aa_cap (n : Nat) (f : Nat → Nat) : Nat :=
  ((List.finRange n).map fun i => f i.val).sum

theorem aa_cap_zero (f : Nat → Nat) : aa_cap 0 f = 0 := by
  simp [aa_cap]

theorem aa_left (n : Nat) (f : Nat → Nat) :
    aa_cap (n+1) f = f 0 + aa_cap n (fun i => f (i+1)) := by
  simp [aa_cap, List.finRange_succ, Function.comp_def]

theorem aa_right (n : Nat) (f : Nat → Nat) :
    aa_cap (n+1) f = aa_cap n f + f n := by
  induction n generalizing f with
  | zero => simp [aa_left, aa_cap_zero]
  | succ n ih =>
    rw [aa_left (n+1) f, aa_left n f, ih (fun i => f (i+1))]
    exact (Nat.add_assoc _ _ _).symm

theorem aa_shift {q : Nat} (r : Nat) (x : Fin q) (w : List (Fin q)) (i : Nat) :
    aa_f r (x :: w) (i+1) = aa_f r w i := by
  simp [aa_f]

theorem aa_head {q : Nat} (r : Nat) (x : Fin q) (w : List (Fin q)) :
    aa_f r (x :: w) 0 = Deletion.diversity w r := by
  simp [aa_f]

theorem aa_cap_step {q : Nat} (r n : Nat) (x : Fin q) (w : List (Fin q)) :
    aa_cap (n+1) (aa_f r (x :: w)) = Deletion.diversity w r + aa_cap n (aa_f r w) := by
  rw [aa_left]
  simp only [aa_head, aa_shift]

theorem aa_count_mono {α : Type} (xs : List α) (p s : α → Bool)
    (h : ∀ a, p a = true → s a = true) : xs.countP p ≤ xs.countP s := by
  induction xs with
  | nil => simp
  | cons a xs ih =>
    rw [List.countP_cons, List.countP_cons]
    have ha := h a
    split <;> split <;> first | omega | simp_all

theorem aa_mono {q : Nat} (r : Nat) (w : List (Fin q)) {i j : Nat}
    (h : i ≤ j) : aa_f r w j ≤ aa_f r w i := by
  unfold aa_f
  by_cases hj : j < w.length
  · rw [if_pos hj, if_pos (Nat.lt_of_le_of_lt h hj)]
    have hs : ((w.drop (i+1)).drop (j-i)).Sublist (w.drop (i+1)) := List.drop_sublist _ _
    rw [List.drop_drop, show i+1+(j-i) = j+1 by omega] at hs
    unfold Deletion.diversity
    apply aa_count_mono
    intro a ha
    exact decide_eq_true ((of_decide_eq_true ha).trans hs)
  · simp [hj]

theorem aa_size {q r : Nat} {u : List (Fin q)}
    (hu : u ∈ Deletion.words q r) : u.length = r := by
  induction r generalizing u with
  | zero =>
    simp [Deletion.words] at hu
    simp [hu]
  | succ r ih =>
    simp only [Deletion.words, List.mem_flatMap, List.mem_map] at hu
    obtain ⟨x, _, v, hv, rfl⟩ := hu
    simp [ih hv]

theorem aa_none {α : Type} (xs : List α) (p : α → Bool)
    (h : ∀ a, a ∈ xs → p a = false) : xs.countP p = 0 := by
  induction xs with
  | nil => simp
  | cons a xs ih =>
    have ha := h a (by simp)
    have ht := ih (fun b hb => h b (by simp [hb]))
    simp [ha, ht]

theorem aa_short {q r : Nat} (w : List (Fin q)) (h : w.length ≤ r) (n : Nat) :
    aa_cap n (aa_f r w) = 0 := by
  have hz : ∀ i, aa_f r w i = 0 := by
    intro i
    unfold aa_f
    split
    · unfold Deletion.diversity
      apply aa_none
      intro a ha
      apply decide_eq_false
      intro hs
      have hm := hs.length_le
      rw [aa_size ha, List.length_drop] at hm
      omega
    · rfl
  induction n with
  | zero => exact aa_cap_zero _
  | succ n ih => rw [aa_right, hz, ih]

def aa_c {q : Nat} (r : Nat) (w : List (Fin q)) (x : Fin q) : Nat :=
  (Deletion.words q r).countP (fun u => decide ((x :: u).Sublist w))

def aa_d {q : Nat} (r : Nat) (w S : List (Fin q)) : Nat :=
  (S.flatMap (fun x => (Deletion.words q r).map (fun u => x :: u))).countP
    (fun v => decide (v.Sublist w))

theorem aa_cons {q : Nat} (r : Nat) (w S : List (Fin q)) (x : Fin q) :
    aa_d r w (x :: S) = aa_c r w x + aa_d r w S := by
  simp [aa_d, aa_c, List.countP_append, List.countP_map, Function.comp_def]

theorem aa_c_same {q : Nat} (r : Nat) (w : List (Fin q)) (x : Fin q) :
    aa_c r (x :: w) x = Deletion.diversity w r := by
  simp [aa_c, Deletion.diversity]

theorem aa_c_diff {q : Nat} (r : Nat) (w : List (Fin q)) (x y : Fin q)
    (hne : x ≠ y) : aa_c r (x :: w) y = aa_c r w y := by
  have hs : ∀ u, (y :: u).Sublist (x :: w) ↔ (y :: u).Sublist w := by
    intro u
    constructor
    · intro hh
      cases hh with
      | cons _ ht => exact ht
      | cons₂ _ ht => exact False.elim (hne rfl)
    · exact fun hh => hh.cons x
  simp only [aa_c, hs]

theorem aa_miss {q : Nat} (r : Nat) (w S : List (Fin q)) (x : Fin q)
    (hx : x ∉ S) : aa_d r (x :: w) S = aa_d r w S := by
  induction S with
  | nil => simp [aa_d]
  | cons y S ih =>
    simp only [List.mem_cons, not_or] at hx
    rw [aa_cons, aa_cons r w, aa_c_diff r w x y hx.1, ih hx.2]

theorem aa_hit {q : Nat} (r : Nat) (w S : List (Fin q)) (x : Fin q)
    (hd : S.Nodup) (hx : x ∈ S) :
    ∃ T : List (Fin q), T.Nodup ∧ S.length = T.length + 1 ∧
      (∀ y, y ∈ T ↔ y ∈ S ∧ y ≠ x) ∧
      aa_d r (x :: w) S = Deletion.diversity w r + aa_d r w T := by
  induction S with
  | nil => simp at hx
  | cons y S ih =>
    rw [List.nodup_cons] at hd
    by_cases he : x = y
    · subst y
      refine ⟨S, hd.2, rfl, ?_, ?_⟩
      · intro z
        simp only [List.mem_cons]
        by_cases hz : z = x
        · subst z
          simp [hd.1]
        · simp [hz]
      · rw [aa_cons, aa_c_same, aa_miss r w S x hd.1]
    · have ht : x ∈ S := by simpa [he] using hx
      obtain ⟨T, hn, hl, hm, heq⟩ := ih hd.2 ht
      refine ⟨y :: T, ?_, ?_, ?_, ?_⟩
      · rw [List.nodup_cons]
        exact ⟨fun hy => hd.1 ((hm y).mp hy).1, hn⟩
      · simp [hl]
      · intro z
        simp only [List.mem_cons, hm]
        by_cases hz : z = y
        · subst z
          simp [Ne.symm he]
        · simp [hz]
      · rw [aa_cons, aa_cons r w, aa_c_diff r w x y he, heq]
        omega

theorem aa_empty {q : Nat} (r : Nat) (S : List (Fin q)) : aa_d r [] S = 0 := by
  induction S with
  | nil => simp [aa_d]
  | cons x S ih =>
    rw [aa_cons, ih, Nat.add_zero]
    unfold aa_c
    apply aa_none
    intro a _
    simp

theorem aa_all {q : Nat} (x : Fin q) : x ∈ List.finRange q := by
  induction q with
  | zero => exact Fin.elim0 x
  | succ q ih =>
    rw [List.finRange_succ]
    refine Fin.cases ?_ (fun i => ?_) x
    · simp
    · exact List.mem_cons_of_mem _ (List.mem_map.mpr ⟨i, ih i, rfl⟩)

theorem aa_map_nd {q : Nat} (S : List (Fin q)) (hd : S.Nodup) :
    (S.map Fin.succ).Nodup := by
  induction S with
  | nil => simp
  | cons x S ih =>
    rw [List.nodup_cons] at hd
    rw [List.map_cons, List.nodup_cons]
    refine ⟨?_, ih hd.2⟩
    intro hx
    obtain ⟨y, hy, he⟩ := List.mem_map.mp hx
    have hev := congrArg Fin.val he
    change y.val + 1 = x.val + 1 at hev
    have he' : y = x := Fin.ext (Nat.succ.inj hev)
    subst y
    exact hd.1 hy

theorem aa_nd (q : Nat) : (List.finRange q).Nodup := by
  induction q with
  | zero => simp
  | succ q ih =>
    rw [List.finRange_succ, List.nodup_cons]
    refine ⟨?_, aa_map_nd _ ih⟩
    intro hx
    obtain ⟨y, _, he⟩ := List.mem_map.mp hx
    have hev := congrArg Fin.val he
    change y.val + 1 = 0 at hev
    omega

theorem aa_diff {q : Nat} (r : Nat) (x : Fin q) (w : List (Fin q)) (n : Nat) :
    aa_cap n (aa_f r w) + aa_f r (x :: w) 0 =
      aa_cap n (aa_f r (x :: w)) + aa_f r (x :: w) n := by
  cases n with
  | zero => rw [aa_cap_zero, aa_cap_zero]
  | succ n =>
    rw [aa_cap_step, aa_right, aa_head, aa_shift]
    omega

theorem aa_le {q : Nat} (r : Nat) (w S : List (Fin q)) (hd : S.Nodup) :
    aa_d r w S ≤ aa_cap S.length (aa_f r w) := by
  induction w generalizing S with
  | nil => rw [aa_empty]; exact Nat.zero_le _
  | cons x w ih =>
    by_cases hx : x ∈ S
    · obtain ⟨T, hn, hl, _, heq⟩ := aa_hit r w S x hd hx
      rw [heq, hl, aa_cap_step]
      exact Nat.add_le_add_left (ih T hn) _
    · rw [aa_miss r w S x hx]
      have h1 := ih S hd
      have h2 := aa_diff r x w S.length
      have h3 := aa_mono r (x :: w) (Nat.zero_le S.length)
      omega

theorem aa_suff {q : Nat} (r : Nat) (w S : List (Fin q)) (hd : S.Nodup)
    (hn : (w.take (min S.length (w.length-r))).Nodup)
    (hm : ∀ y, y ∈ w.take (min S.length (w.length-r)) → y ∈ S) :
    aa_d r w S = aa_cap S.length (aa_f r w) := by
  induction w generalizing S with
  | nil => rw [aa_empty, aa_short [] (by simp)]
  | cons x w ih =>
    by_cases hs : S.length = 0
    · have hi := aa_le r (x :: w) S hd
      rw [hs, aa_cap_zero] at hi ⊢
      omega
    by_cases ht : (x :: w).length ≤ r
    · have hi := aa_le r (x :: w) S hd
      rw [aa_short _ ht] at hi ⊢
      omega
    let t := min (S.length - 1) (w.length-r)
    have he : min S.length ((x :: w).length-r) = t + 1 := by
      dsimp only [t]
      rw [List.length_cons] at ht ⊢
      omega
    rw [he, List.take_succ_cons, List.nodup_cons] at hn
    rw [he, List.take_succ_cons] at hm
    have hx := hm x (by simp)
    obtain ⟨T, hnT, hl, hmem, heq⟩ := aa_hit r w S x hd hx
    have ht' : t = min T.length (w.length-r) := by
      simp [t, hl]
    rw [ht'] at hn hm
    rw [heq, hl, aa_cap_step]
    apply congrArg (Nat.add (Deletion.diversity w r))
    apply ih T hnT hn.2
    intro y hy
    apply (hmem y).mpr
    refine ⟨hm y (List.mem_cons_of_mem _ hy), ?_⟩
    intro hey
    subst y
    exact hn.1 hy

theorem aa_nec {q : Nat} (r : Nat) (w S : List (Fin q)) (t : Nat) (hd : S.Nodup)
    (ht : t ≤ S.length) (hf : aa_f r w t < aa_f r w (t-1))
    (he : aa_d r w S = aa_cap S.length (aa_f r w)) :
    (w.take t).Nodup ∧ (∀ y, y ∈ w.take t → y ∈ S) := by
  induction t generalizing w S with
  | zero => simp
  | succ t ih =>
    cases w with
    | nil => simp
    | cons x w =>
      by_cases hx : x ∈ S
      · obtain ⟨T, hnT, hl, hm, heq⟩ := aa_hit r w S x hd hx
        have hrec : (w.take t).Nodup ∧ (∀ y, y ∈ w.take t → y ∈ T) := by
          cases t with
          | zero => simp
          | succ k =>
            apply ih w T hnT (by omega)
            · change aa_f r (x :: w) ((k+1)+1) < aa_f r (x :: w) (k+1) at hf
              rw [aa_shift, aa_shift] at hf
              exact hf
            · rw [heq, hl, aa_cap_step] at he
              exact Nat.add_left_cancel he
        rw [List.take_succ_cons, List.nodup_cons]
        refine ⟨⟨?_, hrec.1⟩, ?_⟩
        · intro hh
          exact ((hm x).mp (hrec.2 x hh)).2 rfl
        · intro y hy
          rcases List.mem_cons.mp hy with hy | hy
          · exact hy.symm ▸ hx
          · exact ((hm y).mp (hrec.2 y hy)).1
      · rw [aa_miss r w S x hx] at he
        have h1 := aa_le r w S hd
        have h2 := aa_diff r x w S.length
        have h3 := aa_mono r (x :: w) ht
        have h4 := aa_mono r (x :: w) (Nat.zero_le ((t+1)-1))
        omega

theorem v6a : (∀ (q r : Nat) (w : List (Fin q)), 2 ≤ q → r + 1 ≤ w.length →
  let h := min q (w.length - r)
  let f := fun i : Nat => if i < w.length then Deletion.diversity (w.drop (i + 1)) r else 0
  let s := ((List.finRange q).map (fun i => f i.val)).sum
  Deletion.diversity w (r + 1) ≤ s ∧
  ((w.take h).Nodup → Deletion.diversity w (r + 1) = s) ∧
  (f h < f (h - 1) → Deletion.diversity w (r + 1) = s → (w.take h).Nodup)) := by
  intro q r w _ _
  let S := List.finRange q
  have hl : S.length = q := by simp [S]
  have hd : S.Nodup := aa_nd q
  dsimp only
  change aa_d r w S ≤ aa_cap q (aa_f r w) ∧
    ((w.take (min q (w.length-r))).Nodup → aa_d r w S = aa_cap q (aa_f r w)) ∧
    (aa_f r w (min q (w.length-r)) < aa_f r w (min q (w.length-r) - 1) →
      aa_d r w S = aa_cap q (aa_f r w) → (w.take (min q (w.length-r))).Nodup)
  refine ⟨?_, ?_, ?_⟩
  · simpa only [hl] using aa_le r w S hd
  · intro hn
    have hn' : (w.take (min S.length (w.length-r))).Nodup := by rwa [hl]
    simpa only [hl] using aa_suff r w S hd hn' (fun y _ => aa_all y)
  · intro hf he
    have he' : aa_d r w S = aa_cap S.length (aa_f r w) := by rwa [hl]
    exact (aa_nec r w S (min q (w.length-r)) hd (by omega) hf he').1

def bb_cost {q : Nat} (u : List (Fin q)) : Nat :=
  (u.map (fun a => a.val + 1)).sum

theorem bb_words (q r : Nat) (u : List (Fin q)) (hu : u ∈ Deletion.words q r) :
    u.length = r ∧ r ≤ bb_cost u ∧ bb_cost u ≤ r * q := by
  induction r generalizing u with
  | zero =>
    simp [Deletion.words] at hu
    subst u
    simp [bb_cost]
  | succ r ih =>
    rw [Deletion.words] at hu
    obtain ⟨a, _, ha⟩ := List.mem_flatMap.mp hu
    obtain ⟨v, hv, rfl⟩ := List.mem_map.mp ha
    obtain ⟨hl, hr, hq⟩ := ih v hv
    have he : bb_cost (a :: v) = a.val + 1 + bb_cost v := by simp [bb_cost]
    rw [List.length_cons, he, Nat.succ_mul]
    omega

theorem bb_fin {q : Nat} (a : Fin q) : a ∈ List.finRange q := by
  apply List.mem_iff_getElem.mpr
  refine ⟨a.val, by simp, ?_⟩
  apply Fin.ext
  simp

theorem bb_mul (q r : Nat) (hq : 2 ≤ q) : r ≤ r * q := by
  calc
    r = r * 1 := by simp
    _ ≤ r * q := Nat.mul_le_mul_left r (by omega)

theorem bb_exists (q r t : Nat) (hq : 2 ≤ q) (hl : r ≤ t) (hu : t ≤ r * q) :
    ∃ u ∈ Deletion.words q r, bb_cost u = t := by
  induction r generalizing t with
  | zero =>
    simp [Nat.zero_mul] at hu
    exact ⟨[], by simp [Deletion.words], by simp [bb_cost, hu]⟩
  | succ r ih =>
    rw [Nat.succ_mul] at hu
    have hr := bb_mul q r hq
    let d := max 1 (t - r * q)
    have hd : 1 ≤ d ∧ d ≤ q ∧ d ≤ t ∧ r ≤ t - d ∧ t - d ≤ r * q := by
      unfold d
      omega
    let a : Fin q := ⟨d - 1, by omega⟩
    obtain ⟨v, hv, he⟩ := ih (t - d) hd.2.2.2.1 hd.2.2.2.2
    refine ⟨a :: v, ?_, ?_⟩
    · rw [Deletion.words]
      exact List.mem_flatMap.mpr ⟨a, bb_fin a, List.mem_map.mpr ⟨v, hv, rfl⟩⟩
    · have hc : bb_cost (a :: v) = a.val + 1 + bb_cost v := by simp [bb_cost]
      rw [hc, he]
      change d - 1 + 1 + (t - d) = t
      omega

theorem bb_sum {α : Type} (l : List α) (f g : α → Nat) (h : ∀ a ∈ l, f a ≤ g a) :
    (l.map f).sum ≤ (l.map g).sum ∧
    ((l.map f).sum = (l.map g).sum ↔ ∀ a ∈ l, f a = g a) := by
  induction l with
  | nil => simp
  | cons x l ih =>
    have hx := h x (by simp)
    obtain ⟨hl, he⟩ := ih (fun a ha => h a (by simp [ha]))
    rw [List.map_cons, List.map_cons, List.sum_cons, List.sum_cons]
    refine ⟨by omega, ?_, ?_⟩
    · intro hsum a ha
      rcases List.mem_cons.mp ha with rfl | ha
      · omega
      · exact he.mp (by omega) a ha
    · intro ha
      rw [ha x (by simp), he.mpr (fun a h' => ha a (by simp [h']))]

theorem bb_cnt {α : Type} (l : List α) (f : α → Bool) :
    l.countP f = (l.map (fun a => if f a then 1 else 0)).sum := by
  induction l with
  | nil => simp
  | cons a l ih => simp [List.countP_cons, ih, Nat.add_comm]

theorem bb_cmp {α : Type} (l : List α) (f g : α → Bool)
    (h : ∀ a ∈ l, f a = true → g a = true) :
    l.countP f ≤ l.countP g ∧ (l.countP f = l.countP g → ∀ a ∈ l, g a = true → f a = true) := by
  rw [bb_cnt, bb_cnt]
  have hh := bb_sum l (fun a => if f a then 1 else 0) (fun a => if g a then 1 else 0) (by
    intro a ha
    by_cases hf : f a = true
    · simp [hf, h a ha hf]
    · simp [hf])
  refine ⟨hh.1, fun he a ha hg => ?_⟩
  have hn := hh.2.mp he a ha
  cases hne : f a <;> simp_all

def bb_b (q r n i : Nat) : Nat :=
  (Deletion.words q r).countP (fun u => decide (i + 1 + bb_cost u ≤ n))

def bb_f {q : Nat} (r : Nat) (w : List (Fin q)) (i : Nat) : Nat :=
  if i < w.length then Deletion.diversity (w.drop (i + 1)) r else 0

theorem bb_step (q r n : Nat) :
    Deletion.bound q n (r + 1) = ((List.finRange q).map (fun i => bb_b q r n i.val)).sum := by
  unfold Deletion.bound
  rw [Deletion.words]
  generalize List.finRange q = l
  induction l with
  | nil => simp
  | cons a l ih =>
    simp only [List.flatMap_cons, List.countP_append, ih, List.map_cons, List.sum_cons,
      List.countP_map, Function.comp_def, bb_b, bb_cost]

theorem bb_bl (q r n i : Nat) (hi : i < n) :
    bb_b q r n i = Deletion.bound q (n - (i + 1)) r := by
  unfold bb_b Deletion.bound
  congr 1
  funext u
  have hh : i + 1 + bb_cost u ≤ n ↔ bb_cost u ≤ n - (i + 1) := by omega
  simp only [hh]
  rfl

theorem bb_bz (q r n i : Nat) (hi : n ≤ i) : bb_b q r n i = 0 := by
  have hh : ∀ u : List (Fin q), ¬ i + 1 + bb_cost u ≤ n := by intro u; omega
  simp [bb_b, hh]

theorem bb_lt (q r n h : Nat) (hq : 2 ≤ q) (hh : 1 ≤ h) (hl : r + h ≤ n)
    (hu : n - h ≤ r * q) : bb_b q r n h < bb_b q r n (h - 1) := by
  obtain ⟨u, hm, hc⟩ := bb_exists q r (n - h) hq (by omega) hu
  have hp := bb_cmp (Deletion.words q r)
    (fun v => decide (h + 1 + bb_cost v ≤ n))
    (fun v => decide (h - 1 + 1 + bb_cost v ≤ n)) (by
      intro v _ he
      have := of_decide_eq_true he
      exact decide_eq_true (by omega))
  apply Nat.lt_of_le_of_ne hp.1
  intro he
  have hx := of_decide_eq_true (hp.2 he u hm (decide_eq_true (by omega)))
  omega

theorem bb_upper (q r : Nat)
    (ih : ∀ v : List (Fin q), r ≤ v.length → v.length ≤ r * q →
      Deletion.diversity v r ≤ Deletion.bound q v.length r)
    (w : List (Fin q)) : Deletion.diversity w r ≤ Deletion.bound q w.length r := by
  by_cases h : r ≤ w.length ∧ w.length ≤ r * q
  · exact ih w h.1 h.2
  unfold Deletion.diversity Deletion.bound
  refine (bb_cmp _ _ _ ?_).1
  intro u hu he
  have hl := (of_decide_eq_true he).length_le
  have hw := bb_words q r u hu
  apply decide_eq_true
  change bb_cost u ≤ w.length
  omega

theorem bb_range (q r : Nat)
    (ih : ∀ v : List (Fin q), r ≤ v.length → v.length ≤ r * q →
      Deletion.diversity v r ≤ Deletion.bound q v.length r)
    (w : List (Fin q)) :
    let s := ((List.finRange q).map (fun i => bb_f r w i.val)).sum
    s ≤ Deletion.bound q w.length (r + 1) ∧
    (s = Deletion.bound q w.length (r + 1) ↔ ∀ i : Nat, i < q → bb_f r w i = bb_b q r w.length i) ∧
    ∀ i : Nat, bb_f r w i ≤ bb_b q r w.length i := by
  have ha : ∀ i : Nat, bb_f r w i ≤ bb_b q r w.length i := by
    intro i
    unfold bb_f
    split
    · rename_i hi
      rw [bb_bl q r _ _ hi]
      simpa using bb_upper q r ih (w.drop (i + 1))
    · exact Nat.zero_le _
  dsimp only
  rw [bb_step]
  have hs := bb_sum (List.finRange q) (fun i => bb_f r w i.val) (fun i => bb_b q r w.length i.val)
    (fun i _ => ha i.val)
  refine ⟨hs.1, ⟨?_, ?_⟩, ha⟩
  · intro he i hi
    exact hs.2.mp he ⟨i, hi⟩ (bb_fin _)
  · intro hh
    exact hs.2.mpr (fun i _ => hh i.val i.isLt)

theorem bb_mono (q r : Nat) (w : List (Fin q)) (i d : Nat) (hle : i ≤ d) :
    Deletion.diversity (w.drop d) r ≤ Deletion.diversity (w.drop i) r := by
  have hs : (w.drop d).Sublist (w.drop i) := by
    have hh : ((w.drop i).drop (d - i)).Sublist (w.drop i) := List.drop_sublist _ _
    simpa only [List.drop_drop, show i + (d - i) = d by omega, show d - i + i = d by omega] using hh
  unfold Deletion.diversity
  refine (bb_cmp _ _ _ ?_).1
  intro u _ hu
  exact decide_eq_true ((of_decide_eq_true hu).trans hs)

theorem bb_rev (q r : Nat) (w : List (Fin q)) (hmax : w.length ≤ (r + 1) * q)
    (hq : 2 ≤ q) (he : ∀ d : Nat, 1 ≤ d → d ≤ q → r ≤ (w.drop d).length → (w.drop d).length ≤ r * q →
      Deletion.diversity (w.drop d) r = Deletion.bound q (w.drop d).length r)
    (i : Nat) (hi : i < q) : bb_b q r w.length i ≤ bb_f r w i := by
  unfold bb_f
  split
  · rename_i h
    have hlen : (w.drop (i + 1)).length = w.length - (i + 1) := by simp
    rw [bb_bl _ _ _ _ h, ← hlen]
    by_cases ht : (w.drop (i + 1)).length ≤ r * q
    · by_cases hl : r ≤ (w.drop (i + 1)).length
      · rw [he _ (by omega) (by omega) hl ht]; exact Nat.le_refl _
      · unfold Deletion.bound Deletion.diversity
        refine (bb_cmp _ _ _ ?_).1
        intro u hu hh
        have hc : bb_cost u ≤ (w.drop (i + 1)).length := of_decide_eq_true hh
        have hw := (bb_words q r u hu).2.1
        omega
    · rw [Nat.succ_mul] at hmax
      have hr := bb_mul q r hq
      let d := w.length - r * q
      have hd : i + 1 ≤ d ∧ d ≤ q ∧ (w.drop d).length = r * q := by
        simp only [d, List.length_drop]
        omega
      apply Nat.le_trans _ (bb_mono q r w _ d hd.1)
      rw [he d (by omega) hd.2.1 (by omega) (by omega)]
      unfold Deletion.bound
      refine (bb_cmp _ _ _ ?_).1
      intro u hu _
      apply decide_eq_true
      change bb_cost u ≤ (w.drop d).length
      have hw := (bb_words q r u hu).2.2
      omega
  · rename_i h
    rw [bb_bz _ _ _ _ (by omega)]
    exact Nat.zero_le _

theorem v6b (v6a : (∀ (q r : Nat) (w : List (Fin q)), 2 ≤ q → r + 1 ≤ w.length →
  let h := min q (w.length - r)
  let f := fun i : Nat => if i < w.length then Deletion.diversity (w.drop (i + 1)) r else 0
  let s := ((List.finRange q).map (fun i => f i.val)).sum
  Deletion.diversity w (r + 1) ≤ s ∧
  ((w.take h).Nodup → Deletion.diversity w (r + 1) = s) ∧
  (f h < f (h - 1) → Deletion.diversity w (r + 1) = s → (w.take h).Nodup))) : (∀ (q r : Nat) (w : List (Fin q)), 2 ≤ q → r + 1 ≤ w.length → w.length ≤ (r + 1) * q →
  Deletion.diversity w (r + 1) ≤ Deletion.bound q w.length (r + 1) ∧
  (Deletion.diversity w (r + 1) = Deletion.bound q w.length (r + 1) ↔
    (w.take (min q (w.length - r))).Nodup ∧
    ∀ d : Nat, 1 ≤ d → d ≤ q → r ≤ (w.drop d).length → (w.drop d).length ≤ r * q →
      Deletion.diversity (w.drop d) r = Deletion.bound q (w.drop d).length r)) := by
  intro q r w hq hlo hhi
  have hall : ∀ (k : Nat) (v : List (Fin q)), k ≤ v.length → v.length ≤ k * q →
      Deletion.diversity v k ≤ Deletion.bound q v.length k := by
    intro k
    induction k with
    | zero =>
      intro v _ _
      simp [Deletion.diversity, Deletion.bound, Deletion.words]
    | succ k ih =>
      intro v hl _
      exact Nat.le_trans (v6a q k v hq hl).1 (bb_range q k ih v).1
  have ha := v6a q r w hq hlo
  have hb := bb_range q r (hall r) w
  let h := min q (w.length - r)
  let s := ((List.finRange q).map (fun i => bb_f r w i.val)).sum
  have hs : Deletion.diversity w (r + 1) ≤ s := ha.1
  have ht : s ≤ Deletion.bound q w.length (r + 1) := hb.1
  refine ⟨Nat.le_trans hs ht, ?_, ?_⟩
  · intro he
    have he' : s = Deletion.bound q w.length (r + 1) := by omega
    have hi := hb.2.1.mp he'
    constructor
    · have hh : 1 ≤ h ∧ h ≤ q ∧ r + h ≤ w.length ∧ w.length - h ≤ r * q := by
        rw [Nat.succ_mul] at hhi
        have hr := bb_mul q r hq
        unfold h
        omega
      have hl : bb_f r w h < bb_f r w (h - 1) := by
        rw [hi (h - 1) (by omega)]
        exact Nat.lt_of_le_of_lt (hb.2.2 h) (bb_lt q r w.length h hq hh.1 hh.2.2.1 hh.2.2.2)
      exact ha.2.2 hl (show Deletion.diversity w (r + 1) = s by omega)
    · intro d hd hdq hl hu
      by_cases hz : r = 0
      · subst r
        simp [Deletion.diversity, Deletion.bound, Deletion.words]
      have hdw : d ≤ w.length := by
        simp only [List.length_drop] at hl
        omega
      have hx := hi (d - 1) (by omega)
      unfold bb_f at hx
      rw [if_pos (by omega), bb_bl q r _ _ (by omega), show d - 1 + 1 = d by omega] at hx
      simpa using hx
  · rintro ⟨hn, he⟩
    have hp : s = Deletion.bound q w.length (r + 1) :=
      hb.2.1.mpr (fun i hi =>
        Nat.le_antisymm (hb.2.2 i) (bb_rev q r w hhi hq he i hi))
    exact Eq.trans (ha.2.1 hn) hp

theorem cc_tail {q : Nat} (u v : List (Fin q)) (hd : (u ++ v).Nodup) : v.Nodup := by
  induction u with
  | nil => exact hd
  | cons x u ih => exact ih (List.nodup_cons.mp hd).2

theorem cc_take {q : Nat} (a b : List (Fin q)) : (a ++ b).take a.length = a := by
  induction a with
  | nil => rfl
  | cons x a ih =>
    change x :: (a ++ b).take a.length = x :: a
    rw [ih]

theorem cc_drop {q : Nat} (a b : List (Fin q)) (d : Nat) (hd : d ≤ a.length) :
    (a ++ b).drop d = a.drop d ++ b := by
  induction d generalizing a with
  | zero => rfl
  | succ d ih =>
    cases a with
    | nil => simp at hd
    | cons x a =>
      rw [List.length_cons] at hd
      exact ih a (by omega)

theorem cc_forward {q r : Nat} {w : List (Fin q)} (hq : 2 ≤ q)
    (lo : r + 1 ≤ w.length) (hi : w.length ≤ (r + 1) * q)
    (hw : Deletion.windows w (r + 1)) :
    (w.take (min q (w.length - r))).Nodup ∧
    ∀ d : Nat, 1 ≤ d → d ≤ q → r ≤ (w.drop d).length → (w.drop d).length ≤ r * q →
      Deletion.windows (w.drop d) r := by
  rw [Nat.succ_mul] at hi
  have hrq : r ≤ r * q := by simpa using Nat.mul_le_mul_left r (show 1 ≤ q by omega)
  constructor
  · let t := min q (w.length - r)
    apply hw [] (w.take t) (w.drop t) 0 r
    · simp
    · omega
    · simp
    · simp
    · rw [List.length_drop]
      unfold t
      omega
    · rw [List.length_drop]
      unfold t
      omega
    · rw [List.length_take]
      unfold t
      omega
  · intro d hd hdq low high a b c j k hfac hsum hja haj hkc hck hb
    rw [List.length_drop] at low high hb
    let A := w.take d ++ a
    have hA : A.length = d + a.length := by
      simp only [A, List.length_append, List.length_take]
      omega
    have hf : w = A ++ b ++ c := by
      have e : w.take d ++ w.drop d = w := List.take_append_drop _ _
      rw [hfac] at e
      simpa only [A, List.append_assoc] using e.symm
    let t := min q (w.length - (r + 1) + 1)
    have hbmax : b.length ≤ t := by unfold t; omega
    have hbmin : t + 1 ≤ d + b.length := by unfold t; omega
    let x := A.length + b.length - t
    have hx : j + 1 ≤ x := by unfold x; omega
    have hxl : x ≤ A.length := by unfold x; omega
    have hl : (A.take x).length = x := by rw [List.length_take]; omega
    apply cc_tail (A.drop x) b
    apply hw (A.take x) (A.drop x ++ b) c (j + 1) k
    · rw [← List.append_assoc (A.take x) (A.drop x) b, List.take_append_drop]
      exact hf
    · omega
    · rw [hl]
      exact hx
    · rw [hl, Nat.succ_mul]
      omega
    · exact hkc
    · exact hck
    · rw [List.length_append, List.length_drop]
      change A.length - x + b.length = t
      unfold x
      omega

theorem cc_backward {q r : Nat} {w : List (Fin q)} (hq : 2 ≤ q)
    (lo : r + 1 ≤ w.length)
    (pre : (w.take (min q (w.length - r))).Nodup)
    (recw : ∀ d : Nat, 1 ≤ d → d ≤ q → r ≤ (w.drop d).length →
      (w.drop d).length ≤ r * q → Deletion.windows (w.drop d) r) :
    Deletion.windows w (r + 1) := by
  intro a b c j k hw hs hja haj hkc hck hb
  have hlen : w.length = a.length + b.length + c.length := by
    rw [hw, List.length_append, List.length_append]
  cases j with
  | zero =>
    rw [Nat.zero_mul] at haj
    have ha : a = [] := List.eq_nil_of_length_eq_zero (by omega)
    subst a
    rw [List.nil_append] at hw
    have hm : min q (w.length - r) = b.length := by omega
    rw [hm, hw, cc_take] at pre
    exact pre
  | succ j =>
    rw [Nat.succ_mul] at haj
    have hr : r * q = j * q + q + k * q := by
      have he : r = j + 1 + k := by omega
      rw [he, Nat.add_mul, Nat.succ_mul]
    have hj : j ≤ j * q := by
      have h := Nat.mul_le_mul_left j (show 1 ≤ q by omega)
      simpa using h
    let d := max 1 (a.length - j * q)
    have hd1 : 1 ≤ d := by unfold d; omega
    have hd2 : d ≤ q := by unfold d; omega
    have hd3 : d + j ≤ a.length := by unfold d; omega
    have hd4 : a.length ≤ d + j * q := by unfold d; omega
    have hdw : (w.drop d).length = w.length - d := List.length_drop
    have hda : d ≤ a.length := by omega
    apply recw d hd1 hd2 (by omega) (by omega) (a.drop d) b c j k
    · rw [hw, List.append_assoc, cc_drop a (b ++ c) d hda, List.append_assoc]
    · omega
    · rw [List.length_drop]
      omega
    · rw [List.length_drop]
      omega
    · exact hkc
    · exact hck
    · omega

def cc_word (q : Nat) (hq : 2 ≤ q) : Nat → List (Fin q)
  | 0 => []
  | n + 1 => ⟨n % q, Nat.mod_lt _ (by omega)⟩ :: cc_word q hq n

theorem cc_len (q : Nat) (hq : 2 ≤ q) (n : Nat) :
    (cc_word q hq n).length = n := by
  induction n with
  | zero => rfl
  | succ n ih => rw [cc_word, List.length_cons, ih]

theorem cc_index (q : Nat) (hq : 2 ≤ q) (b c : List (Fin q)) (x : Fin q)
    (n : Nat) (he : cc_word q hq n = b ++ c) (hx : x ∈ b) :
    ∃ t : Nat, c.length ≤ t ∧ t < n ∧ x.val = t % q := by
  induction b generalizing n with
  | nil => simp at hx
  | cons y b ih =>
    cases n with
    | zero => simp [cc_word] at he
    | succ n =>
      rw [cc_word, List.cons_append] at he
      obtain ⟨hy, htail⟩ := List.cons.inj he
      rcases List.mem_cons.mp hx with hxy | hxb
      · have hl := cc_len q hq n
        rw [htail, List.length_append] at hl
        refine ⟨n, by omega, by omega, ?_⟩
        rw [hxy, ← hy]
      · obtain ⟨t, ht, ht', ht''⟩ := ih n htail hxb
        exact ⟨t, ht, by omega, ht''⟩

theorem cc_mod (q t n : Nat) (hlt : t < n) (hgap : n < t + q) :
    n % q ≠ t % q := by
  intro he
  have hn := Nat.mod_add_div n q
  have ht := Nat.mod_add_div t q
  have hd : t / q < n / q := by
    by_cases h : n / q ≤ t / q
    · have hm := Nat.mul_le_mul_left q h
      omega
    · omega
  have hm := Nat.mul_le_mul_left q (Nat.succ_le_of_lt hd)
  rw [Nat.mul_succ] at hm
  omega

theorem cc_prefix (q : Nat) (hq : 2 ≤ q) (b c : List (Fin q))
    (n : Nat) (he : cc_word q hq n = b ++ c) (hb : b.length ≤ q) :
    b.Nodup := by
  induction b generalizing n with
  | nil => exact List.nodup_nil
  | cons y b ih =>
    cases n with
    | zero => simp [cc_word] at he
    | succ n =>
      rw [cc_word, List.cons_append] at he
      obtain ⟨hy, htail⟩ := List.cons.inj he
      rw [List.length_cons] at hb
      refine List.nodup_cons.mpr ⟨?_, ih n htail (by omega)⟩
      intro hym
      obtain ⟨t, ht, ht', hval⟩ := cc_index q hq b c y n htail hym
      have hl := cc_len q hq n
      rw [htail, List.length_append] at hl
      apply cc_mod q t n ht' (by omega)
      rw [← hy] at hval
      exact hval

theorem cc_window (q : Nat) (hq : 2 ≤ q) (a b c : List (Fin q))
    (n : Nat) (he : cc_word q hq n = a ++ b ++ c) (hb : b.length ≤ q) :
    b.Nodup := by
  induction a generalizing n with
  | nil => exact cc_prefix q hq b c n he hb
  | cons y a ih =>
    cases n with
    | zero => simp [cc_word] at he
    | succ n =>
      rw [cc_word, List.cons_append, List.cons_append] at he
      exact ih n (List.cons.inj he).2

theorem v6c (v6b : (∀ (q r : Nat) (w : List (Fin q)), 2 ≤ q → r + 1 ≤ w.length → w.length ≤ (r + 1) * q →
  Deletion.diversity w (r + 1) ≤ Deletion.bound q w.length (r + 1) ∧
  (Deletion.diversity w (r + 1) = Deletion.bound q w.length (r + 1) ↔
    (w.take (min q (w.length - r))).Nodup ∧
    ∀ d : Nat, 1 ≤ d → d ≤ q → r ≤ (w.drop d).length → (w.drop d).length ≤ r * q →
      Deletion.diversity (w.drop d) r = Deletion.bound q (w.drop d).length r))) : Claim := by
  intro q n m hq hm hlo hhi
  have hmain : ∀ (r : Nat) (w : List (Fin q)), r ≤ w.length → w.length ≤ r * q →
      Deletion.diversity w r ≤ Deletion.bound q w.length r ∧
      (Deletion.diversity w r = Deletion.bound q w.length r ↔ Deletion.windows w r) := by
    intro r
    induction r with
    | zero =>
      intro w lo hi
      rw [Nat.zero_mul] at hi
      have he : w = [] := List.eq_nil_of_length_eq_zero (by omega)
      subst w
      have hh : Deletion.diversity ([] : List (Fin q)) 0 = Deletion.bound q 0 0 := by rfl
      have hz : Deletion.windows ([] : List (Fin q)) 0 := by
        intro a b c j k _ e
        omega
      exact ⟨Nat.le_of_eq hh, ⟨fun _ => hz, fun _ => hh⟩⟩
    | succ r ih =>
      intro w lo hi
      have hin := v6b q r w hq lo hi
      refine ⟨hin.1, hin.2.trans ?_⟩
      constructor
      · intro hw
        apply cc_backward hq lo hw.1
        intro d hd hdq ld ud
        exact (ih _ ld ud).2.mp (hw.2 d hd hdq ld ud)
      · intro hw
        have hw0 := cc_forward hq lo hi hw
        refine ⟨hw0.1, ?_⟩
        intro d hd hdq ld ud
        exact (ih _ ld ud).2.mpr (hw0.2 d hd hdq ld ud)
  constructor
  · let v := cc_word q hq n
    have hv : v.length = n := cc_len q hq n
    refine ⟨v, hv, ?_⟩
    have hwv : Deletion.windows v m := by
      intro a b c j k hfac _ _ _ _ _ hb
      exact cc_window q hq a b c n hfac (by omega)
    have he := (hmain m v (by omega) (by omega)).2.mpr hwv
    rw [hv] at he
    exact he
  · intro w hw
    have ht := hmain m w (by omega) (by omega)
    rw [hw] at ht
    exact ht

theorem solution : Claim := (@v6c (@v6b (@v6a)))

import Problem

theorem allFin {q : Nat} (a : Fin q) : a ∈ List.finRange q := by
  have h := List.getElem_mem (l := List.finRange q) (n := a.val) (by simp)
  simpa using h

theorem ndmap {α β : Type} {f : α → β} (hf : ∀ x y, f x = f y → x = y)
    {l : List α} (hl : l.Nodup) : (l.map f).Nodup := by
  induction l with
  | nil => simp
  | cons a l ih =>
    rw [List.nodup_cons] at hl
    rw [List.map_cons, List.nodup_cons]
    refine ⟨?_, ih hl.2⟩
    intro h
    obtain ⟨b, hb, e⟩ := List.mem_map.mp h
    exact hl.1 (hf b a e ▸ hb)

theorem ndFin (q : Nat) : (List.finRange q).Nodup := by
  induction q with
  | zero => simp
  | succ q ih =>
    rw [List.finRange_succ, List.nodup_cons]
    refine ⟨?_, ndmap (fun x y h => by apply Fin.ext; have := congrArg Fin.val h; simp at this; omega) ih⟩
    intro h
    obtain ⟨b, _, e⟩ := List.mem_map.mp h
    have := congrArg Fin.val e
    simp at this

theorem cntmono {α : Type} (l : List α) (f g : α → Bool)
    (h : ∀ x, f x = true → g x = true) : l.countP f ≤ l.countP g := by
  induction l with
  | nil => simp
  | cons a l ih =>
    simp only [List.countP_cons]
    have := h a
    split <;> split <;> first | omega | contradiction | grind

theorem dmono {q : Nat} {w v : List (Fin q)} (h : w.Sublist v) (k : Nat) :
    Deletion.diversity w k ≤ Deletion.diversity v k := by
  apply cntmono
  intro x hx
  exact decide_eq_true ((of_decide_eq_true hx).trans h)

def fee (q k : Nat) : Nat → Nat
  | 0 => 0
  | n+1 => Deletion.bound q n k

def cap (q k : Nat) : Nat → Nat → Nat
  | 0, _ => 0
  | l+1, n => fee q k n + cap q k l (n-1)

theorem fee_eq (q k n i : Nat) :
    ((Deletion.words q k).countP (fun u => decide
      (i+1 + (u.map (fun a => a.val + 1)).sum ≤ n))) = fee q k (n-i) := by
  generalize he : n-i = r
  cases r with
  | zero =>
    rw [fee, List.countP_eq_zero]
    intro a ha
    simp
    omega
  | succ r =>
    rw [fee, Deletion.bound]
    apply congrArg (fun f => (Deletion.words q k).countP f)
    funext u
    simp
    omega

theorem cap_map (q k n l : Nat) :
    ((List.finRange l).map fun i => fee q k (n-i.val)).sum = cap q k l n := by
  induction l generalizing n with
  | zero => simp [cap]
  | succ l ih =>
    rw [List.finRange_succ, List.map_cons, List.sum_cons, cap, ← ih, List.map_map]
    simp only [Fin.val_zero, Nat.sub_zero]
    congr 3
    funext a
    simp only [Function.comp_apply, Fin.val_succ]
    congr 1
    omega

theorem bound_eq (q k n : Nat) : Deletion.bound q n (k+1) = cap q k q n := by
  rw [Deletion.bound, Deletion.words, List.countP_flatMap, ← cap_map]
  apply congrArg List.sum
  apply congrArg (fun f => List.map f (List.finRange q))
  funext a
  simp only [Function.comp_apply, List.countP_map]
  exact fee_eq q k n a.val

theorem cap_zero (q k l : Nat) : cap q k l 0 = 0 := by
  induction l with
  | zero => rfl
  | succ l ih => simp [cap, fee, ih]

theorem fee_mono (q k n : Nat) : fee q k n ≤ fee q k (n+1) := by
  cases n with
  | zero => exact Nat.zero_le _
  | succ n =>
    rw [fee, fee]
    apply cntmono
    intro u h
    simp at h ⊢
    omega

theorem cap_mono (q k l n : Nat) : cap q k l n ≤ cap q k l (n+1) := by
  induction l generalizing n with
  | zero => exact Nat.le_refl _
  | succ l ih =>
    rw [cap, cap, Nat.add_sub_cancel]
    apply Nat.add_le_add (fee_mono q k n)
    cases n with
    | zero => exact Nat.le_refl _
    | succ n => exact ih n

theorem cap_str_aux {q k : Nat} (hq0 : 2 ≤ q) (hf : ∀ n, k ≤ n → n ≤ k*q → fee q k n < fee q k (n+1))
    (l n : Nat) (hl : 0 < l) (hn : k ≤ n) (hm : n < k*q + l) :
    cap q k l n < cap q k l (n+1) := by
  induction l generalizing n with
  | zero => omega
  | succ l ih =>
    rw [cap, cap, Nat.add_sub_cancel]
    by_cases h : n ≤ k*q
    · apply Nat.add_lt_add_of_lt_of_le (hf n hn h)
      cases n with
      | zero => exact Nat.le_refl _
      | succ n => exact cap_mono q k l n
    · have hq : q ≥ 1 ∨ k*q = 0 := by cases q <;> simp
      have hk : k ≤ k*q ∨ q = 0 := by
        cases q with
        | zero => simp
        | succ q => simp [Nat.mul_succ]
      cases n with
      | zero => omega
      | succ n =>
        apply Nat.add_lt_add_of_le_of_lt (fee_mono q k _)
        exact ih n (by omega) (by omega) (by omega)

theorem fee_str {q : Nat} (hq : 2 ≤ q) (k n : Nat) (hn : k ≤ n) (hm : n ≤ k*q) :
    fee q k n < fee q k (n+1) := by
  induction k generalizing n with
  | zero =>
    simp at hm
    subst n
    simp [fee, Deletion.bound, Deletion.words]
  | succ k ih =>
    rw [Nat.succ_mul] at hm
    cases n with
    | zero => omega
    | succ n =>
      rw [fee, fee, bound_eq, bound_eq]
      exact cap_str_aux hq ih q n (by omega) (by omega) (by omega)

theorem cap_small {q k : Nat} (hf : ∀ n, n ≤ k → fee q k n = 0)
    (l n : Nat) (hn : n ≤ k) : cap q k l n = 0 := by
  induction l generalizing n with
  | zero => rfl
  | succ l ih => rw [cap, hf n hn, ih _ (by omega), Nat.zero_add]

theorem fee_small (q k n : Nat) (h : n ≤ k) : fee q k n = 0 := by
  induction k generalizing n with
  | zero => rw [show n = 0 by omega, fee]
  | succ k ih =>
    cases n with
    | zero => rfl
    | succ n => rw [fee, bound_eq]; exact cap_small ih q n (by omega)

theorem cap_sat {q k : Nat} (hf : ∀ n, k*q < n → fee q k n = fee q k (n+1))
    (l n : Nat) (h : k*q+l ≤ n) : cap q k l n = cap q k l (n+1) := by
  induction l generalizing n with
  | zero => rfl
  | succ l ih =>
    cases n with
    | zero => omega
    | succ n =>
      rw [cap, cap, hf (n+1) (by omega), Nat.add_sub_cancel, Nat.add_sub_cancel, ih n (by omega)]

theorem fee_sat (q k n : Nat) (h : k*q < n) : fee q k n = fee q k (n+1) := by
  induction k generalizing n with
  | zero =>
    cases n with
    | zero => omega
    | succ n => simp [fee, Deletion.bound, Deletion.words]
  | succ k ih =>
    rw [Nat.succ_mul] at h
    cases n with
    | zero => omega
    | succ n => rw [fee, fee, bound_eq, bound_eq]; exact cap_sat ih q n (by omega)

def gain {q : Nat} (w : List (Fin q)) (k : Nat) (a : Fin q) :=
  (Deletion.words q k).countP (fun u => decide ((a::u).Sublist w))

def scan {q : Nat} (w : List (Fin q)) (k : Nat) (A : List (Fin q)) :=
  (A.map (gain w k)).sum

theorem div_eq {q : Nat} (w : List (Fin q)) (k : Nat) :
    Deletion.diversity w (k+1) = scan w k (List.finRange q) := by
  rw [Deletion.diversity, Deletion.words, List.countP_flatMap, scan]
  congr 2
  funext a
  simp only [Function.comp_apply, List.countP_map]
  rfl

theorem gain_head {q : Nat} (w : List (Fin q)) (k : Nat) (a : Fin q) :
    gain (a::w) k a = Deletion.diversity w k := by
  simp [gain, Deletion.diversity, List.cons_sublist_cons]

theorem gain_tail {q : Nat} (w : List (Fin q)) (k : Nat) {a b : Fin q} (h : a ≠ b) :
    gain (a::w) k b = gain w k b := by
  unfold gain
  apply congrArg (fun f => (Deletion.words q k).countP f)
  funext u
  have e : ((b::u).Sublist (a::w)) ↔ (b::u).Sublist w := by
    rw [List.sublist_cons_iff]
    simp [Ne.symm h]
  simp [e]

theorem scan_miss {q : Nat} (w : List (Fin q)) (k : Nat) {a : Fin q} {A : List (Fin q)}
    (h : a ∉ A) : scan (a::w) k A = scan w k A := by
  unfold scan
  apply congrArg List.sum
  apply List.map_congr_left
  intro b hb
  exact gain_tail w k (fun e => h (e.symm ▸ hb))

theorem sum_remove {α : Type} [DecidableEq α] (f : α → Nat) (a : α) (l : List α)
    (ha : a ∈ l) : (l.map f).sum = f a + ((l.erase a).map f).sum := by
  induction l with
  | nil => simp at ha
  | cons b l ih =>
    by_cases h : b = a
    · subst b
      simp
    · simp only [List.mem_cons, Ne.symm h, false_or] at ha
      rw [List.erase_cons_tail (by simp [h]), List.map_cons, List.sum_cons,
        List.map_cons, List.sum_cons, ih ha, Nat.add_left_comm]

theorem scan_hit {q : Nat} (w : List (Fin q)) (k : Nat) {a : Fin q} {A : List (Fin q)}
    (hn : A.Nodup) (h : a ∈ A) :
    scan (a::w) k A = Deletion.diversity w k + scan w k (A.erase a) := by
  have hm : a ∉ A.erase a := by simp [hn.mem_erase_iff]
  rw [← scan_miss w k hm]
  exact (sum_remove (gain (a::w) k) a A h).trans (by rw [gain_head]; rfl)

theorem scan_nil {q : Nat} (k : Nat) (A : List (Fin q)) : scan [] k A = 0 := by
  induction A with
  | nil => rfl
  | cons a A ih =>
    have h : gain [] k a = 0 := by
      apply List.countP_eq_zero.mpr
      intro b _
      simp
    change gain [] k a + scan [] k A = 0
    rw [h, ih]

def Upper (q k : Nat) := ∀ w : List (Fin q),
  Deletion.diversity w k ≤ Deletion.bound q w.length k

theorem scan_bound {q k : Nat} (h : Upper q k) (w A : List (Fin q)) (ha : A.Nodup) :
    scan w k A ≤ cap q k A.length w.length := by
  induction w generalizing A with
  | nil => rw [scan_nil]; exact Nat.zero_le _
  | cons a w ih =>
    rw [List.length_cons]
    by_cases hx : a ∈ A
    · have e := List.length_erase_of_mem hx
      have hp : A.length > 0 := List.length_pos_of_mem hx
      have ee : A.length = (A.erase a).length + 1 := by omega
      rw [scan_hit w k ha hx, ee, cap, fee, Nat.add_sub_cancel]
      exact Nat.add_le_add (h w) (ih _ (ha.erase _))
    · rw [scan_miss w k hx]
      exact Nat.le_trans (ih A ha) (cap_mono q k _ _)

theorem upper (q k : Nat) : Upper q k := by
  induction k with
  | zero =>
    intro w
    simp [Deletion.diversity, Deletion.bound, Deletion.words]
  | succ k ih =>
    intro w
    rw [div_eq, bound_eq]
    simpa using scan_bound ih w _ (ndFin q)

def Maximal {q : Nat} (w : List (Fin q)) (k : Nat) : Prop :=
  Deletion.diversity w k = Deletion.bound q w.length k

def Good {q : Nat} (w A : List (Fin q)) (k t : Nat) : Prop :=
  (w.take t).Nodup ∧ (∀ a ∈ w.take t, a ∈ A) ∧
  ∀ d, 1 ≤ d → d ≤ t → Maximal (w.drop d) k

theorem good_zero {q : Nat} (w A : List (Fin q)) (k : Nat) : Good w A k 0 := by
  simp [Good]
  intros
  omega

theorem good_succ {q : Nat} (w A : List (Fin q)) (k t : Nat) (a : Fin q) (ha : A.Nodup) :
    Good (a::w) A k (t+1) ↔ a ∈ A ∧ Maximal w k ∧ Good w (A.erase a) k t := by
  simp only [Good, List.take_succ_cons, List.nodup_cons, List.mem_cons, ha.mem_erase_iff]
  constructor
  · rintro ⟨⟨h1,h2⟩, h3, h4⟩
    refine ⟨h3 _ (.inl rfl), ?_, h2, ?_, ?_⟩
    · exact h4 1 (by omega) (by omega)
    · intro b hb
      exact ⟨fun e => h1 (e ▸ hb), h3 _ (.inr hb)⟩
    · intro d hd he
      exact h4 (d+1) (by omega) (by omega)
  · rintro ⟨h1,h2,h3,h4,h5⟩
    refine ⟨⟨fun h => (h4 a h).1 rfl,h3⟩, ?_, ?_⟩
    · rintro b (rfl|hb)
      · exact h1
      · exact (h4 _ hb).2
    · intro d hd he
      cases d with
      | zero => omega
      | succ d =>
        cases d with
        | zero => exact h2
        | succ d => exact h5 (d+1) (by omega) (by omega)

theorem scan_iff {q : Nat} (hq : 2 ≤ q) (w A : List (Fin q)) (k : Nat)
    (ha : A.Nodup) (hm : w.length ≤ k*q+A.length) :
    scan w k A = cap q k A.length w.length ↔ Good w A k (min A.length (w.length-k)) := by
  induction w generalizing A with
  | nil =>
    simp only [scan_nil, List.length_nil, cap_zero, Nat.zero_sub, Nat.min_zero]
    exact iff_of_true True.intro (good_zero _ _ _)
  | cons a w ih =>
    rw [List.length_cons] at hm ⊢
    by_cases h1 : w.length < k
    · have hz := cap_small (fee_small q k) A.length (w.length+1) (by omega)
      have hb := scan_bound (upper q k) (a::w) A ha
      rw [List.length_cons, hz] at hb
      rw [show w.length+1-k = 0 by omega, Nat.min_zero]
      exact iff_of_true (by omega) (good_zero _ _ _)
    by_cases h2 : A.length = 0
    · have hz : A = [] := List.length_eq_zero_iff.mp h2
      subst A
      exact iff_of_true rfl (by simpa using good_zero (a::w) [] k)
    have ht : min A.length (w.length+1-k) = min (A.length-1) (w.length-k) + 1 := by omega
    rw [ht, good_succ w A k _ a ha]
    by_cases hx : a ∈ A
    · have e := List.length_erase_of_mem hx
      have ee : A.length = (A.erase a).length + 1 := by omega
      have hh := ih (A.erase a) (ha.erase a) (by omega)
      rw [scan_hit w k ha hx, ee, cap, fee, Nat.add_sub_cancel, Nat.add_sub_cancel,
        ← hh, and_iff_right hx]
      unfold Maximal
      have hb := scan_bound (upper q k) w (A.erase a) (ha.erase _)
      have hd := upper q k w
      omega
    · rw [scan_miss w k hx]
      have hb := scan_bound (upper q k) w A ha
      have hs := cap_str_aux hq (fee_str hq k) A.length w.length (by omega) (by omega) (by omega)
      exact iff_of_false (by omega) (fun h => hx h.1)

theorem max_iff {q : Nat} (hq : 2 ≤ q) (w : List (Fin q)) (k : Nat)
    (hm : w.length ≤ (k+1)*q) :
    Maximal w (k+1) ↔ (w.take (min q (w.length-k))).Nodup ∧
      ∀ d, 1 ≤ d → d ≤ min q (w.length-k) → Maximal (w.drop d) k := by
  rw [Nat.succ_mul] at hm
  rw [Maximal, div_eq, bound_eq]
  have h := scan_iff hq w _ k (ndFin q) (by simpa using hm)
  simp only [List.length_finRange, Good] at h
  exact h.trans ⟨fun b => ⟨b.1, b.2.2⟩, fun b => ⟨b.1, fun a _ => allFin a, b.2⟩⟩

theorem max_larger {q k : Nat} {w v : List (Fin q)} (hw : Maximal w k)
    (hs : w.Sublist v) (h : k*q ≤ w.length) : Maximal v k := by
  have hb : ∀ r, w.length ≤ r → Deletion.bound q w.length k = Deletion.bound q r k := by
    intro r hr
    induction hr with
    | refl => rfl
    | step hr ih => exact ih.trans (fee_sat q k (_+1) (Nat.lt_succ_of_le (Nat.le_trans h hr)))
  have e := hb v.length hs.length_le
  have hh := dmono hs k
  have hu := upper q k v
  unfold Maximal at hw ⊢
  omega

theorem front {q : Nat} {w : List (Fin q)} {m : Nat}
    (hq : 2 ≤ q) (hl : m+1 ≤ w.length) (hu : w.length ≤ (m+1)*q)
    (hw : Deletion.windows w (m+1)) :
    (w.take (min q (w.length-m))).Nodup := by
  rw [Nat.succ_mul] at hu
  have hm : m ≤ m*q := by
    cases q with
    | zero => omega
    | succ q => simp [Nat.mul_succ]
  let t := min q (w.length-m)
  apply hw [] (w.take t) (w.drop t) 0 m
  · simp
  · omega
  · simp
  · simp
  · rw [List.length_drop]; unfold t; omega
  · rw [List.length_drop]; unfold t; omega
  · rw [List.length_take]; unfold t; omega

theorem win_child {q : Nat} {w : List (Fin q)} {m : Nat}
    (hl : m+1 ≤ w.length) (hw : Deletion.windows w (m+1)) (d : Nat)
    (hd : 1 ≤ d) (ht : d ≤ min q (w.length-m)) : Deletion.windows (w.drop d) m := by
  intro a b c j k e ej hj hja hk hkc hlen
  rw [List.length_drop] at hlen
  let t := min q (w.length-m)
  let r := t - b.length
  have h1 : r < d := by unfold r t; omega
  have h2 : r + b.length = t := by unfold r t; omega
  let p := w.take d
  have hp : p.length = d := by simp only [p, List.length_take]; omega
  let x := p.take (d-r)
  let y := p.drop (d-r)
  have hx : x.length = d-r := by simp only [x, List.length_take, hp]; omega
  have hy : y.length = r := by simp only [y, List.length_drop, hp]; omega
  have hxy : x ++ y = p := List.take_append_drop _ _
  have ew : w = p ++ (a ++ b ++ c) := by rw [← e]; exact (List.take_append_drop _ _).symm
  let u := (y ++ a).take a.length
  let v := (y ++ a).drop a.length
  have hu : u.length = a.length := by simp [u]
  have hv : v.length = r := by simp [v, hy]
  have huv : u ++ v = y ++ a := List.take_append_drop _ _
  have heq' : w = (x ++ u) ++ (v ++ b) ++ c := by
    rw [ew, ← hxy]
    rw [List.append_assoc x u, ← List.append_assoc u v, huv]
    simp [List.append_assoc]
  have hh := hw (x ++ u) (v ++ b) c (j+1) k heq' (by omega)
    (by rw [List.length_append,hx,hu]; omega)
    (by rw [List.length_append,hx,hu,Nat.succ_mul]; omega) hk hkc
    (by rw [List.length_append,hv,h2]; unfold t; omega)
  exact hh.sublist (List.sublist_append_right _ _)

theorem prod_lb {q : Nat} (hq : 2 ≤ q) (m : Nat) : m ≤ m*q := by
  cases q with
  | zero => omega
  | succ q => simp [Nat.mul_succ]

theorem win_parent {q : Nat} {w : List (Fin q)} {m : Nat}
    (hq : 2 ≤ q) (hl : m+1 ≤ w.length)
    (hp : (w.take (min q (w.length-m))).Nodup)
    (hw : ∀ d, 1 ≤ d → d ≤ min q (w.length-m) →
      (w.drop d).length ≤ m*q → Deletion.windows (w.drop d) m) :
    Deletion.windows w (m+1) := by
  intro a b c j k e ej hj hja hk hkc hlen
  have hlength := congrArg List.length e
  simp only [List.length_append] at hlength
  cases j with
  | zero =>
    rw [Nat.zero_mul] at hja
    have ea : a = [] := List.length_eq_zero_iff.mp (by omega)
    subst a
    have eb : min q (w.length-m) = b.length := by omega
    rw [eb, e] at hp
    simpa using hp
  | succ j =>
    rw [Nat.succ_mul] at hja
    have hjq := prod_lb hq j
    let d := min q (a.length-j)
    have hd : 1 ≤ d := by unfold d; omega
    have hda : d ≤ a.length := by unfold d; omega
    have hdb : d ≤ min q (w.length-m) := by unfold d; omega
    have hdc : a.length - d ≤ j*q := by unfold d; omega
    have hde : j ≤ a.length - d := by unfold d; omega
    have hmq : m*q = j*q + q + k*q := by
      rw [show m = j+1+k by omega, Nat.add_mul, Nat.succ_mul]
    have hdd : (w.drop d).length ≤ m*q := by rw [List.length_drop]; omega
    apply hw d hd hdb hdd (a.drop d) b c j k
    · rw [e,List.append_assoc, List.drop_append_of_le_length hda, List.append_assoc]
    · omega
    · simpa using hde
    · simpa using hdc
    · exact hk
    · exact hkc
    · rw [List.length_drop]; omega

theorem equality {q : Nat} (hq : 2 ≤ q) (m : Nat) (w : List (Fin q))
    (hl : m ≤ w.length) (hu : w.length ≤ m*q) : Maximal w m ↔ Deletion.windows w m := by
  induction m generalizing w with
  | zero =>
    constructor
    · intro _ a b c j k _ h
      omega
    · intro _
      simp [Maximal, Deletion.diversity, Deletion.words, Deletion.bound]
  | succ m ih =>
    rw [max_iff hq w m hu]
    constructor
    · rintro ⟨hp,hs⟩
      apply win_parent hq hl hp
      intro d hd ht hu'
      exact (ih _ (by rw [List.length_drop]; omega) hu').mp (hs d hd ht)
    · intro hw
      refine ⟨front hq hl hu hw, ?_⟩
      intro d hd ht
      rw [Nat.succ_mul] at hu
      have hm := prod_lb hq m
      by_cases h : (w.drop d).length ≤ m*q
      · exact (ih _ (by rw [List.length_drop]; omega) h).mpr (win_child hl hw d hd ht)
      · rw [List.length_drop] at h
        let r := w.length-m*q
        have hr : d ≤ r := by unfold r; omega
        have hr' : r ≤ min q (w.length-m) := by unfold r; omega
        have he : (w.drop r).length = m*q := by rw [List.length_drop]; unfold r; omega
        have hs : (w.drop r).Sublist (w.drop d) := by
          have h1 := List.drop_sublist (r-d) (w.drop d)
          rwa [List.drop_drop, show d+(r-d) = r by omega] at h1
        apply max_larger _ hs (by omega)
        exact (ih _ (by omega) (by omega)).mpr (win_child hl hw r (by omega) hr')

theorem sublength {q : Nat} (A B : List (Fin q)) (ha : A.Nodup)
    (h : ∀ x ∈ A, x ∈ B) : A.length ≤ B.length := by
  induction A generalizing B with
  | nil => simp
  | cons a A ih =>
    rw [List.nodup_cons] at ha
    have hb := h a (by simp)
    have he := List.length_erase_of_mem hb
    have hp := List.length_pos_of_mem hb
    have h1 : ∀ x ∈ A, x ∈ B.erase a := by
      intro x hx
      have hxa : x ≠ a := by intro e; subst x; exact ha.1 hx
      exact (List.mem_erase_of_ne hxa).mpr (h x (by simp [hx]))
    have := ih _ ha.2 h1
    rw [List.length_cons]
    omega

theorem exists_letter {q : Nat} (hq : 2 ≤ q) (w : List (Fin q)) :
    ∃ x : Fin q, x ∉ w.take (q-1) := by
  apply Classical.byContradiction
  intro h
  have hh : ∀ x ∈ List.finRange q, x ∈ w.take (q-1) := by
    intro x _
    exact Classical.byContradiction (fun hx => h ⟨x,hx⟩)
  have hs := sublength _ _ (ndFin q) hh
  rw [List.length_finRange,List.length_take] at hs
  omega

theorem exists_word {q : Nat} (hq : 2 ≤ q) (n : Nat) :
    ∃ w : List (Fin q), w.length = n ∧
      ∀ a b c, w = a ++ b ++ c → b.length ≤ q → b.Nodup := by
  induction n with
  | zero =>
    refine ⟨[], rfl, ?_⟩
    intro a b c e _
    have he := congrArg List.length e
    simp only [List.length_nil, List.length_append] at he
    rw [show b = [] from List.length_eq_zero_iff.mp (by omega)]
    simp
  | succ n ih =>
    obtain ⟨w, hw, h⟩ := ih
    obtain ⟨x,hx⟩ := exists_letter hq w
    refine ⟨x::w, by simp [hw], ?_⟩
    intro a b c e hb
    cases a with
    | cons y a =>
      simp only [List.cons_append, List.cons.injEq] at e
      exact h a b c e.2 hb
    | nil =>
      cases b with
      | nil => simp
      | cons y b =>
        simp only [List.nil_append, List.cons_append, List.cons.injEq] at e
        obtain ⟨rfl, rfl⟩ := e
        rw [List.length_cons] at hb
        rw [List.nodup_cons]
        refine ⟨?_, h [] b c (by simp) (by omega)⟩
        intro hmem
        apply hx
        rw [List.take_append]
        rw [List.take_of_length_le (show b.length ≤ q-1 by omega)]
        exact List.mem_append.mpr (.inl hmem)

theorem solution : Claim := by
  intro q n m hq hm hl hu
  constructor
  · obtain ⟨w,hw,h⟩ := exists_word hq n
    subst n
    refine ⟨w,rfl,(equality hq m w hl hu).mpr ?_⟩
    intro a b c j k e _ _ _ _ _ hb
    exact h a b c e (by omega)
  · intro w hw
    subst n
    exact ⟨upper q m w, equality hq m w hl hu⟩

import Problem

theorem tank_cancel {a b n : Nat} (g : Nat.gcd a b = 1) (h : a + b ∣ n*b) :
    a + b ∣ n := by
  have t : a+b ∣ a*n + b*n := by rw [← Nat.add_mul]; exact Nat.dvd_mul_right _ _
  rw [Nat.mul_comm n b] at h
  have k : a+b ∣ a*n := by
    have := Nat.dvd_sub t h
    simpa using this
  have := Nat.dvd_gcd k h
  rwa [Nat.gcd_mul_right, g, Nat.one_mul] at this

theorem tank_mod {d x y : Nat} (h : d ∣ y) : (x + y) % d = x % d := by
  obtain ⟨w, rfl⟩ := h
  exact Nat.add_mul_mod_self_left _ _ _

theorem tank_small {x d : Nat} (p : 0 < x) (q : x < 2*d) (h : d ∣ x) : x = d := by
  have t := Nat.mod_eq_zero_of_dvd h
  have k := Nat.le_of_dvd p h
  rw [Nat.mod_eq_sub_mod k, Nat.mod_eq_of_lt (by omega : x-d < d)] at t
  omega

theorem tank_mirror {a b i : Nat} (g : Nat.gcd a b = 1) (h : 0 < i)
    (k : i < a+b) : i*b % (a+b) + (a+b-i)*b % (a+b) = a+b := by
  have z : 0 < i*b % (a+b) := by
    apply Nat.pos_of_ne_zero
    intro hn
    have := Nat.le_of_dvd h (tank_cancel g (Nat.dvd_of_mod_eq_zero (by omega : i*b % (a+b) = 0)))
    omega
  apply tank_small (by omega)
  · have := Nat.mod_lt (i*b) (by omega : 0 < a+b)
    have := Nat.mod_lt ((a+b-i)*b) (by omega : 0 < a+b)
    omega
  · apply Nat.dvd_of_mod_eq_zero
    rw [← Nat.add_mod, ← Nat.add_mul, Nat.add_sub_of_le (Nat.le_of_lt k)]
    simp

theorem tank_succ (f : Nat → Nat) (n : Nat) :
    BatchTank.occupancy f (n+1) = BatchTank.occupancy f n + f n := rfl

theorem tank_occ_add (f : Nat → Nat) (n m : Nat) :
    BatchTank.occupancy f (n+m) = BatchTank.occupancy f n +
      BatchTank.occupancy (fun i => f (n+i)) m := by
  induction m with
  | zero => simp [BatchTank.occupancy]
  | succ m ih => rw [← Nat.add_assoc, BatchTank.occupancy, ih, tank_succ _ m, Nat.add_assoc]

theorem tank_occ_eq {f g : Nat → Nat} {n : Nat} (h : ∀ i, i < n → f i = g i) :
    BatchTank.occupancy f n = BatchTank.occupancy g n := by
  induction n with
  | zero => rfl
  | succ n ih => rw [BatchTank.occupancy, tank_succ g, ih (fun i hi => h i (by omega)), h n (by omega)]

theorem tank_occ_le {f g : Nat → Nat} {n : Nat} (h : ∀ i, i < n → f i ≤ g i) :
    BatchTank.occupancy f n ≤ BatchTank.occupancy g n := by
  induction n with
  | zero => exact Nat.le_refl _
  | succ n ih =>
    rw [BatchTank.occupancy, tank_succ g]
    exact Nat.add_le_add (ih (fun i hi => h i (by omega))) (h n (by omega))

theorem tank_occ_linear {f g : Nat → Nat} {n c : Nat} (h : ∀ i, i < n → f i + g i = c) :
    BatchTank.occupancy f n + BatchTank.occupancy g n = n*c := by
  induction n with
  | zero => simp [BatchTank.occupancy]
  | succ n ih =>
    specialize ih (fun i hi => h i (by omega))
    specialize h n (by omega)
    rw [BatchTank.occupancy, tank_succ g, Nat.succ_mul]
    omega

theorem tank_rev (f : Nat → Nat) (n : Nat) :
    BatchTank.occupancy (fun i => f (n-1-i)) n = BatchTank.occupancy f n := by
  induction n with
  | zero => rfl
  | succ n ih =>
    rw [Nat.add_comm n 1, tank_occ_add _ 1 n, Nat.add_comm 1 n, tank_succ f]
    have h : BatchTank.occupancy (fun i => f (n+1-1-(1+i))) n =
        BatchTank.occupancy (fun i => f (n-1-i)) n :=
      tank_occ_eq (fun i _ => congrArg f (by omega))
    rw [h, ih]
    simp [BatchTank.occupancy, Nat.add_comm]

theorem tank_orbit {a b : Nat} (g : Nat.gcd a b = 1) (d : Nat) (e : d=a+b) (p : 0 < d) (m : Nat) :
    2 * BatchTank.occupancy (fun i => i*b%d) (m*d) = m*d*(d-1) := by
  let f := fun i => i*b%d
  have base : 2 * BatchTank.occupancy f d = d*(d-1) := by
    let v := fun i => f (1+i)
    have hv : BatchTank.occupancy f d = BatchTank.occupancy v (d-1) := by
      have H := tank_occ_add f 1 (d-1)
      rw [show 1+(d-1)=d by omega] at H
      simpa [f, v, BatchTank.occupancy] using H
    have T : BatchTank.occupancy v (d-1) +
        BatchTank.occupancy (fun i => v (d-1-1-i)) (d-1) = (d-1)*d := by
      apply tank_occ_linear
      intro i hi
      dsimp [v, f]
      rw [show 1+(d-1-1-i)=d-(1+i) by omega]
      subst d
      exact tank_mirror g (by omega) (by omega)
    rw [tank_rev, Nat.mul_comm (d-1) d] at T
    rw [hv, Nat.two_mul]
    exact T
  change 2 * BatchTank.occupancy f (m*d) = _
  induction m with
  | zero => simp [BatchTank.occupancy]
  | succ m ih =>
    have H : BatchTank.occupancy (fun i => f (m*d+i)) d = BatchTank.occupancy f d := by
      apply tank_occ_eq
      intro i _
      dsimp [f]
      rw [Nat.add_mul, Nat.add_comm]
      exact tank_mod (Nat.dvd_mul_right_of_dvd (Nat.dvd_mul_left _ _) _)
    rw [Nat.succ_mul m d, tank_occ_add, H, Nat.mul_add, ih, base, Nat.add_mul]


theorem tank_cong {a b C N : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f) (i : Nat)
    (hi : i ≤ N) : a+b ∣ f i + i*b := by
  induction i with
  | zero => simp [h.2.1]
  | succ i ih =>
    specialize ih (by omega)
    rw [Nat.succ_mul]
    rcases h.2.2.2.2 i hi with e|e
    · rw [show f (i+1) + (i*b+b) = (f i+i*b)+(a+b) by omega]
      exact Nat.dvd_add ih (Nat.dvd_refl _)
    · rwa [show f (i+1) + (i*b+b) = f i+i*b by omega]

theorem tank_len {a b C N : Nat} {f : Nat → Nat} (g : Nat.gcd a b = 1)
    (h : BatchTank.Cycle a b C N f) : ∃ m, 0 < m ∧ N = m*(a+b) := by
  have H := tank_cong h N (Nat.le_refl _)
  rw [h.2.2.1, Nat.zero_add] at H
  obtain ⟨m, hm⟩ := tank_cancel g H
  have hn := h.1
  refine ⟨m, ?_, by rw [Nat.mul_comm, hm]⟩
  apply Nat.pos_of_ne_zero
  intro he
  simp [he] at hm
  omega

def tankLow (d m : Nat) := m*d*(d-1) + 2*(m-1)*d

theorem tank_low_area {a b C N m d : Nat} {f : Nat → Nat} (g : Nat.gcd a b = 1)
    (e : d=a+b) (p : 0 < d) (hm : 0 < m) (eq : N=m*d)
    (h : BatchTank.Cycle a b C N f) (l : ∀ i, i < N → f i ≤ d) :
    2 * BatchTank.occupancy f N = tankLow d m := by
  let v := fun i => i*b%d
  let w := fun i => if i = 0 then d else f i
  have hw : BatchTank.occupancy w N = BatchTank.occupancy f N + d := by
    have hn := h.1
    have en : N = 1+(N-1) := by omega
    have k := tank_occ_add w 1 (N-1)
    have j := tank_occ_add f 1 (N-1)
    rw [← en] at k j
    have t : BatchTank.occupancy (fun i => w (1+i)) (N-1) =
        BatchTank.occupancy (fun i => f (1+i)) (N-1) :=
      tank_occ_eq (fun i hi => by simp [w])
    rw [k, j, t]
    simp [BatchTank.occupancy, w, h.2.1, Nat.add_comm]
  have H : BatchTank.occupancy w N + BatchTank.occupancy v N = N*d := by
    apply tank_occ_linear
    intro i hi
    by_cases hz : i=0
    · simp [w, v, hz]
    dsimp [w, v]
    rw [if_neg hz]
    have ha := (h.2.2.2.1 i (by omega) hi).1
    have hb := l i hi
    have hc := Nat.mod_lt (i*b) p
    apply tank_small (by omega) (by omega)
    apply Nat.dvd_of_mod_eq_zero
    have t := tank_cong h i (by omega)
    rw [← e] at t
    rw [Nat.add_mod, Nat.mod_mod, ← Nat.add_mod]
    exact Nat.mod_eq_zero_of_dvd t
  rw [hw] at H
  have R : 2 * BatchTank.occupancy v N = N*(d-1) := by rw [eq]; exact tank_orbit g d e p m
  have R1 : N*(d-1)+N=N*d := by rw [← Nat.mul_succ, show (d-1).succ = d by omega]
  have R2 : (m-1)*d+d=N := by rw [← Nat.succ_mul, show (m-1).succ = m by omega, eq]
  unfold tankLow
  rw [Nat.mul_assoc 2 (m-1) d, ← eq]
  omega

theorem tank_peak {a b C N d : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (ha : 0<a) (hb : 0<b) (s : Nat) (hs : s < N) (u : f (s+1) = f s + a) (p : d < f (s+1)) :
    ∃ i, i+1 < N ∧ f (i+1) = f i + a ∧ f (i+1) = f (i+2) + b ∧ d < f (i+1) := by
  have hn := h.2.2.1
  have e : s+1 < N := by
    have : s+1 ≠ N := by intro ht; rw [ht, hn] at p; omega
    omega
  rcases h.2.2.2.2 (s+1) e with k|k
  · exact tank_peak h ha hb (s+1) e k (by omega)
  · exact ⟨s, e, u, k, p⟩
termination_by N-s

theorem tank_high_peak {a b C N d : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (ha : 0<a) (hb : 0<b) (s : Nat) (hs : s < N) (p : d < f s) :
    ∃ i, i+1 < N ∧ f (i+1) = f i + a ∧ f (i+1) = f (i+2) + b ∧ d < f (i+1) := by
  induction s with
  | zero => rw [h.2.1] at p; omega
  | succ s ih =>
    rcases h.2.2.2.2 s (by omega) with k|k
    · exact tank_peak h ha hb s (by omega) k p
    · exact ih (by omega) (by omega)

theorem tank_lower {a b C N d : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (ha : 0<a) (hb : 0<b) (e : d=a+b) (l : ¬ ∀ i, i < N → f i ≤ d) :
    ∃ v, BatchTank.Cycle a b C N v ∧ BatchTank.occupancy f N = BatchTank.occupancy v N + d := by
  obtain ⟨s, hs⟩ := Classical.not_forall.mp l
  have k : s < N := by
    exact Nat.lt_of_not_ge (fun t => hs (fun hi => False.elim (by omega)))
  have p : d < f s := Nat.lt_of_not_ge (fun t => hs (fun _ => t))
  obtain ⟨i, hi, hu, hd, hp⟩ := tank_high_peak h ha hb s k p
  let v := fun j => if j = i+1 then f j - d else f j
  refine ⟨v, ⟨h.1, ?_, ?_, ?_, ?_⟩, ?_⟩
  · simp [v, h.2.1]
  · simp [v, show N ≠ i+1 by omega, h.2.2.1]
  · intro j hj hjn
    have := h.2.2.2.1 j hj hjn
    dsimp [v]
    split
    · subst j; omega
    · exact this
  · intro j hj
    by_cases H : j=i
    · subst j
      right
      simp [v]
      omega
    by_cases T : j=i+1
    · subst j
      left
      simp [v]
      change f (i+2) = _
      omega
    simpa [v, T, H] using h.2.2.2.2 j hj
  · have n : N = (i+2)+(N-(i+2)) := by omega
    have H := tank_occ_add f (i+2) (N-(i+2))
    have K := tank_occ_add v (i+2) (N-(i+2))
    rw [← n] at H K
    have e1 : BatchTank.occupancy v (i+1) = BatchTank.occupancy f (i+1) :=
      tank_occ_eq (fun j hj => by simp [v, show j ≠ i+1 by omega])
    have e2 : BatchTank.occupancy (fun j => v (i+2+j)) (N-(i+2)) =
        BatchTank.occupancy (fun j => f (i+2+j)) (N-(i+2)) :=
      tank_occ_eq (fun j _ => by simp [v, show i+2+j ≠ i+1 by omega])
    rw [H, K, e2, tank_succ f (i+1), tank_succ v (i+1), e1]
    have e3 : v (i+1) = f (i+1)-d := by simp [v]
    omega

theorem tank_down {a b C N m d : Nat} {f : Nat → Nat} (ha : 0<a) (hb : 0<b)
    (g : Nat.gcd a b = 1) (e : d=a+b) (hm : 0 < m) (eq : N=m*d)
    (h : BatchTank.Cycle a b C N f) :
    ∃ j, 2 * BatchTank.occupancy f N = tankLow d m + 2*d*j ∧
      ∀ w, w ≤ j → ∃ v, BatchTank.Cycle a b C N v ∧ 2 * BatchTank.occupancy v N = tankLow d m + 2*d*w := by
  by_cases l : ∀ i, i < N → f i ≤ d
  · have H := tank_low_area g e (by omega) hm eq h l
    refine ⟨0, by simpa using H, ?_⟩
    intro w hw
    exact ⟨f, h, by simpa [show w=0 by omega] using H⟩
  obtain ⟨v, hv, he⟩ := tank_lower h ha hb e l
  obtain ⟨j, hj, t⟩ := tank_down ha hb g e hm eq hv
  have z : 2 * BatchTank.occupancy f N = tankLow d m + 2*d*(j+1) := by
    rw [Nat.mul_succ]
    omega
  refine ⟨j+1, z, ?_⟩
  intro w hw
  by_cases q : w ≤ j
  · exact t w q
  · exact ⟨f, h, by rw [show w=j+1 by omega]; exact z⟩
termination_by BatchTank.occupancy f N
decreasing_by omega


def tankPath (a b d p q N x i : Nat) : Nat :=
  if i < p then i*a else if i ≤ p+q then x-((i-p)*b % d) else (N-i)*b

theorem tank_rise {a b d p q N x i : Nat} (e : x=p*a) (hi : i ≤ p) :
    tankPath a b d p q N x i = i*a := by
  unfold tankPath
  split
  · rfl
  · have : i=p := by omega
    subst i
    simp [e]

theorem tank_mid {a b d p q N x i : Nat} (h : p ≤ i) (k : i ≤ p+q) :
    tankPath a b d p q N x i = x-((i-p)*b%d) := by
  simp [tankPath, Nat.not_lt.mpr h, k]

theorem tank_fall {a b d p q N x i : Nat} (e : x=(N-(p+q))*b) (hq : d ∣ q) (hi : p+q ≤ i) :
    tankPath a b d p q N x i = (N-i)*b := by
  unfold tankPath
  rw [if_neg (by omega : ¬ i < p)]
  split
  · have t : i=p+q := by omega
    subst i
    have z : q*b%d=0 := Nat.mod_eq_zero_of_dvd (Nat.dvd_mul_right_of_dvd hq _)
    simp [e, z]
  · rfl

theorem tank_turn {a b d x : Nat} (hd : d=a+b) (ha : 0<a) (hb : 0<b) (hx : d ≤ x)
    (i : Nat) :
    x-((i+1)*b%d) = x-(i*b%d)+a ∨ x-(i*b%d)=x-((i+1)*b%d)+b := by
  have he : (i+1)*b%d = ((i*b%d)+b)%d := by
    rw [Nat.succ_mul, Nat.add_mod (i*b) b, Nat.mod_eq_of_lt (by omega : b<d)]
  have h := Nat.mod_lt (i*b) (by omega : 0<d)
  rw [he]
  by_cases l : i*b%d+b < d
  · rw [Nat.mod_eq_of_lt l]
    omega
  · rw [Nat.mod_eq_sub_mod (Nat.le_of_not_gt l), Nat.mod_eq_of_lt (by omega : i*b%d+b-d < d)]
    omega

theorem tank_path_cycle {a b d p q N x C : Nat} (ha : 0<a) (hb : 0<b) (hd : d=a+b)
    (hp : 0<p) (hs : p+q < N) (e1 : x=p*a) (e2 : x=(N-(p+q))*b)
    (hq : d ∣ q) (hc : x ≤ C) (ht : 0<q → d ≤ x) :
    BatchTank.Cycle a b C N (tankPath a b d p q N x) := by
  refine ⟨by omega, ?_, ?_, ?_, ?_⟩
  · rw [tank_rise e1 (by omega), Nat.zero_mul]
  · rw [tank_fall e2 hq (by omega), Nat.sub_self, Nat.zero_mul]
  · intro i hi hin
    by_cases r : i ≤ p
    · rw [tank_rise e1 r]
      exact ⟨Nat.mul_pos hi ha, Nat.le_trans (Nat.mul_le_mul_right _ r) (by omega)⟩
    by_cases t : i ≤ p+q
    · rw [tank_mid (by omega) t]
      have := ht (by omega)
      have := Nat.mod_lt ((i-p)*b) (by omega : 0<d)
      omega
    rw [tank_fall e2 hq (by omega)]
    have h : N-i ≤ N-(p+q) := by omega
    exact ⟨Nat.mul_pos (by omega) hb, Nat.le_trans (Nat.mul_le_mul_right _ h) (by omega)⟩
  · intro i hi
    by_cases r : i < p
    · left
      rw [tank_rise e1 (by omega), tank_rise e1 (by omega), Nat.succ_mul]
    by_cases t : i < p+q
    · rw [tank_mid (by omega) (by omega), tank_mid (by omega) (by omega)]
      rw [show i+1-p = i-p+1 by omega]
      exact tank_turn hd ha hb (ht (by omega)) _
    right
    rw [tank_fall e2 hq (by omega), tank_fall e2 hq (by omega)]
    rw [show N-i = (N-(i+1))+1 by omega, Nat.succ_mul]

theorem tank_edge_up {a b C N : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (i : Nat) (hi : i ≤ N) : f i ≤ i*a := by
  induction i with
  | zero => simp [h.2.1]
  | succ i ih =>
    specialize ih (by omega)
    have := h.2.2.2.2 i hi
    rw [Nat.succ_mul]
    omega

theorem tank_edge_dn {a b C N : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (i : Nat) (hi : i ≤ N) : f i ≤ (N-i)*b := by
  by_cases e : i=N
  · simp [e, h.2.2.1]
  have k := tank_edge_dn h (i+1) (by omega)
  have := h.2.2.2.2 i (by omega)
  rw [show N-i = (N-(i+1))+1 by omega, Nat.succ_mul]
  omega
termination_by N-i
decreasing_by omega

theorem tank_middle_bound {a b C N p d : Nat} {f : Nat → Nat} (h : BatchTank.Cycle a b C N f)
    (e : d=a+b) (t : C=p*a) (i : Nat) (hi : i < N) (hp : p < i) :
    f i ≤ C-((i-p)*b%d) := by
  have k := (h.2.2.2.1 i (by omega) hi).2
  have l := tank_cong h i (by omega)
  rw [← e] at l
  have z : (C-f i) + (f i + i*b) = (i-p)*b + d*p := by
    rw [← Nat.add_assoc, Nat.sub_add_cancel k, t, e]
    have u : i*b = (i-p)*b+p*b := by rw [← Nat.add_mul, Nat.sub_add_cancel (by omega : p ≤ i)]
    rw [u]
    grind
  have K := congrArg (fun n => n%d) z
  dsimp at K
  rw [tank_mod l, Nat.add_mul_mod_self_left] at K
  have := Nat.mod_le (C-f i) d
  omega

theorem tank_path_max {a b d p q N x C : Nat} {f : Nat → Nat}
    (h : BatchTank.Cycle a b C N f) (hd : d=a+b)
    (e1 : x=p*a) (e2 : x=(N-(p+q))*b) (hq : d ∣ q) (ht : 0<q → x=C) :
    BatchTank.occupancy f N ≤ BatchTank.occupancy (tankPath a b d p q N x) N := by
  apply tank_occ_le
  intro i hi
  by_cases r : i ≤ p
  · rw [tank_rise e1 r]
    exact tank_edge_up h _ (by omega)
  by_cases t : i ≤ p+q
  · rw [tank_mid (by omega) t]
    have E := ht (by omega)
    rw [E]
    exact tank_middle_bound h hd (by omega) _ hi (by omega)
  rw [tank_fall e2 hq (by omega)]
  exact tank_edge_dn h _ (by omega)

theorem tank_arith (a p : Nat) :
    2 * BatchTank.occupancy (fun i => i*a) p + p*a = p*(p*a) := by
  induction p with
  | zero => simp [BatchTank.occupancy]
  | succ p ih =>
    rw [tank_succ]
    grind

theorem tank_decr (b s : Nat) :
    2 * BatchTank.occupancy (fun i => (s-i)*b) s = s*(s*b) + s*b := by
  have H : BatchTank.occupancy (fun i => (s-i)*b) s +
        BatchTank.occupancy (fun i => i*b) s = s*(s*b) := by
    apply tank_occ_linear
    intro i hi
    rw [← Nat.add_mul, Nat.sub_add_cancel (by omega : i ≤ s)]
  have := tank_arith b s
  omega

theorem tank_path_sum {a b d p q N x s : Nat} (g : Nat.gcd a b = 1)
    (hd : d=a+b) (pd : 0<d) (hn : N=p+q+s)
    (e1 : x=p*a) (e2 : x=s*b) (hq : d ∣ q) (ht : 0 < q → d ≤ x) :
    2 * BatchTank.occupancy (tankPath a b d p q N x) N =
    (p+s)*x + q*(2*x+1-d) := by
  let f := tankPath a b d p q N x
  have f1 : BatchTank.occupancy f p = BatchTank.occupancy (fun i => i*a) p :=
    tank_occ_eq (fun i hi => tank_rise e1 (by omega))
  have f2 : BatchTank.occupancy (fun i => f (p+q+i)) s = BatchTank.occupancy (fun i => (s-i)*b) s := by
    apply tank_occ_eq
    intro i _
    dsimp [f]
    have h : x=(N-(p+q))*b := by rw [show N-(p+q)=s by omega, e2]
    rw [tank_fall h hq (by omega), show N-(p+q+i) = s-i by omega]
  have f3 : 2 * BatchTank.occupancy (fun i => f (p+i)) q = q*(2*x+1-d) := by
    by_cases z : q=0
    · simp [z, BatchTank.occupancy]
    have hx := ht (by omega)
    have h : BatchTank.occupancy (fun i => f (p+i)) q +
          BatchTank.occupancy (fun i => i*b%d) q = q*x := by
      apply tank_occ_linear
      intro i hi
      dsimp [f]
      rw [tank_mid (by omega) (by omega), Nat.add_sub_cancel_left]
      have := Nat.mod_lt (i*b) pd
      omega
    have H : 2 * BatchTank.occupancy (fun i => i*b%d) q = q*(d-1) := by
      obtain ⟨m, hm⟩ := hq
      rw [hm, Nat.mul_comm d m]
      exact tank_orbit g d hd pd m
    have T : q*(2*x+1-d)+q*(d-1)=2*(q*x) := by
      rw [← Nat.mul_add, show 2*x+1-d+(d-1)=2*x by omega]
      grind
    omega
  have h1 := tank_arith a p
  have h2 := tank_decr b s
  rw [← e1] at h1
  rw [← e2] at h2
  have k := tank_occ_add f (p+q) s
  rw [← hn, tank_occ_add f p q, f1, f2] at k
  change 2 * BatchTank.occupancy f N = _
  rw [k, Nat.add_mul]
  omega


def tankUpper (a b r m : Nat) :=
  let d := a+b
  let u := min m r
  u*u*a*b*d + (m-u)*d*(2*(r*a*b)+1-d)

theorem tank_top {a b r m : Nat} (ha : 0<a) (hb : 0<b) (g : Nat.gcd a b = 1)
    (hr : 0<r) (hc : a+b ≤ r*a*b) (hm : 0<m) :
    ∃ f, BatchTank.Cycle a b (r*a*b) (m*(a+b)) f ∧
      2 * BatchTank.occupancy f (m*(a+b)) = tankUpper a b r m ∧
      ∀ v, BatchTank.Cycle a b (r*a*b) (m*(a+b)) v →
         2 * BatchTank.occupancy v (m*(a+b)) ≤ tankUpper a b r m := by
  let d := a+b
  let u := min m r
  let p := u*b
  let s := u*a
  let q := (m-u)*d
  let N := m*d
  let x := u*a*b
  have pd : 0<d := by dsimp [d]; omega
  have pu : 0<u := by dsimp [u]; omega
  have um : u ≤ m := by dsimp [u]; omega
  have ur : u ≤ r := by dsimp [u]; omega
  have hp : 0<p := Nat.mul_pos pu hb
  have hs : 0<s := Nat.mul_pos pu ha
  have hn : N=p+q+s := by
    have H : (m-u)*d+u*d=m*d := by rw [← Nat.add_mul, Nat.sub_add_cancel um]
    have K : p+s=u*d := by dsimp [p,s,d]; grind
    change m*d=_
    dsimp [q]
    omega
  have e1 : x=p*a := by dsimp [x,p]; grind
  have e2 : x=s*b := rfl
  have e3 : x=(N-(p+q))*b := by rw [show N-(p+q)=s by omega]
  have hq : d ∣ q := Nat.dvd_mul_left _ _
  have h1 : x ≤ r*a*b := Nat.mul_le_mul_right _ (Nat.mul_le_mul_right _ ur)
  have h2 : 0 < q → x=r*a*b := by
    intro h
    have hh : u=r := by
      by_cases l : m≤r
      · have : q=0 := by simp [q, u, Nat.min_eq_left l]
        omega
      · exact Nat.min_eq_right (by omega)
    dsimp [x]
    rw [hh]
  have h3 : 0<q → d≤x := fun h => Nat.le_trans hc (Nat.le_of_eq (h2 h).symm)
  have h4 : 2 * BatchTank.occupancy (tankPath a b d p q N x) N = tankUpper a b r m := by
    rw [tank_path_sum g rfl pd hn e1 e2 hq h3]
    have H : (p+s)*x=u*u*a*b*d := by dsimp [p,s,x,d]; grind
    rw [H]
    change _ + q * _ = _ + q * (2*(r*a*b)+1-d)
    by_cases l : q=0
    · simp [l, u, d]
    rw [h2 (by omega)]
  refine ⟨tankPath a b d p q N x, tank_path_cycle ha hb rfl hp (show p+q < N by omega) e1 e3 hq h1 h3,
      h4, ?_⟩
  intro v hv
  rw [← h4]
  exact Nat.mul_le_mul_left _ (tank_path_max hv rfl e1 e3 hq h2)

theorem tank_ab {a b : Nat} (ha : 0<a) (hb : 0<b) : a+b ≤ a*b+1 := by
  have h : a*b+1 = (a-1)*(b-1)+a+b := by
    have e : a-1+1=a := by omega
    have f : b-1+1=b := by omega
    calc
      a*b+1 = (a-1+1)*(b-1+1)+1 := by rw [e,f]
      _ = (a-1)*(b-1)+a+b := by
        rw [Nat.add_mul, Nat.mul_add, Nat.one_mul, Nat.mul_one]
        omega
  omega

def tankJump (a b r m : Nat) :=
  min ((2*m+1)*a*b) (2*(r*a*b)+1-(a+b)) * (a+b)

theorem tank_jump {a b : Nat} (ha : 0<a) (hb : 0<b) (r m : Nat) :
    tankUpper a b r (m+1) = tankUpper a b r m + tankJump a b r m := by
  unfold tankUpper tankJump
  dsimp
  by_cases h : m<r
  · have t : (2*m+1)*a*b ≤ 2*(r*a*b)+1-(a+b) := by
      have k := Nat.mul_le_mul_right b (Nat.mul_le_mul_right a h)
      have u : (m+1)*a*b=m*a*b+a*b := by grind
      have v : (2*m+1)*a*b=2*(m*a*b)+a*b := by grind
      have w := tank_ab ha hb
      change (m+1)*a*b ≤ r*a*b at k
      omega
    rw [Nat.min_eq_left (show m+1 ≤ r by omega), Nat.min_eq_left (show m ≤ r by omega),
      Nat.min_eq_left t, Nat.sub_self, Nat.sub_self]
    grind
  · have t : 2*(r*a*b)+1-(a+b) ≤ (2*m+1)*a*b := by
      have k := Nat.mul_le_mul_right b (Nat.mul_le_mul_right a (show r ≤ m by omega))
      have v : (2*m+1)*a*b=2*(m*a*b)+a*b := by grind
      omega
    rw [Nat.min_eq_right (show r ≤ m+1 by omega), Nat.min_eq_right (show r ≤ m by omega),
      Nat.min_eq_right t, show m+1-r=m-r+1 by omega]
    grind

theorem tank_jump_le {a b r m n : Nat} (h : m≤n) :
    tankJump a b r m ≤ tankJump a b r n := by
  unfold tankJump
  apply Nat.mul_le_mul_right
  have := Nat.mul_le_mul_right b (Nat.mul_le_mul_right a (show 2*m+1 ≤ 2*n+1 by omega))
  omega

theorem tank_one {a b r : Nat} (hr : 0<r) : tankUpper a b r 1 = a*b*(a+b) := by
  simp [tankUpper, Nat.min_eq_left hr]

theorem tank_convex {a b r : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r) (m n : Nat) (hm : 0<m) :
    tankUpper a b r m + tankUpper a b r (n+1) ≤ a*b*(a+b) + tankUpper a b r (m+n) := by
  induction n with
  | zero => rw [tank_one hr, Nat.add_zero, Nat.add_comm]; exact Nat.le_refl _
  | succ n ih =>
    rw [tank_jump ha hb r (n+1), ← Nat.add_assoc m n 1, tank_jump ha hb r (m+n)]
    have := tank_jump_le (a:=a) (b:=b) (r:=r) (show n+1 ≤ m+n by omega)
    omega


def tankScore (d k t j : Nat) := (k+t)*d*(d-1)+2*(t-1)*d+2*d*j

def tankLimit (a b r k t : Nat) := k*a*b*(a+b)+tankUpper a b r t

theorem tank_score_add {d k m t i j : Nat} (hm : 0<m) (ht : 0<t) :
    tankLow d m + 2*d*i + tankScore d k t j = tankScore d (k+1) (m+(t-1)) (i+j) := by
  unfold tankLow tankScore
  rw [show k+1+(m+(t-1)) = m+(k+t) by omega,
      show m+(t-1)-1=(m-1)+(t-1) by omega]
  grind

theorem tank_limit_add {a b r k m t : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r) (hm : 0<m) (ht : 0<t) :
    tankUpper a b r m + tankLimit a b r k t ≤ tankLimit a b r (k+1) (m+(t-1)) := by
  have H := tank_convex ha hb hr m (t-1) hm
  rw [show t-1+1=t by omega] at H
  unfold tankLimit
  have E : (k+1)*a*b*(a+b) = k*a*b*(a+b)+a*b*(a+b) := by grind
  rw [E]
  omega

theorem tank_necessary {a b r k steps total : Nat} (ha : 0<a) (hb : 0<b) (g : Nat.gcd a b = 1)
    (hr : 0<r) (hc : a+b ≤ r*a*b) (h : BatchTank.Schedule a b (r*a*b) k steps total) :
    (k=0 ∧ steps=0 ∧ total=0) ∨
    ∃ K t j, k=K+1 ∧ 0<t ∧ steps=(K+t)*(a+b) ∧
      2*total=tankScore (a+b) K t j ∧ 2*total ≤ tankLimit a b r K t := by
  induction h with
  | empty => exact Or.inl ⟨rfl, rfl, rfl⟩
  | @cons len k steps total f h hrest ih =>
    right
    obtain ⟨m, hm, e⟩ := tank_len g h
    subst len
    obtain ⟨i, hi, _⟩ := tank_down ha hb g rfl hm rfl h
    obtain ⟨_, _, _, H⟩ := tank_top ha hb g hr hc hm
    have A := H f h
    rcases ih with ⟨rfl,rfl,rfl⟩ | ⟨K,t,j,rfl,ht,rfl,hj,B⟩
    · refine ⟨0, m, i, rfl, hm, ?_, ?_, ?_⟩
      · simp
      · simpa [tankScore, tankLow] using hi
      · simpa [tankLimit] using A
    · refine ⟨K+1, m+(t-1), i+j, rfl, by omega, ?_, ?_, ?_⟩
      · rw [← Nat.add_mul, show K+1+(m+(t-1))=m+(K+t) by omega]
      · rw [Nat.mul_add, hi, hj]
        exact tank_score_add hm ht
      · rw [Nat.mul_add]
        exact Nat.le_trans (Nat.add_le_add A B) (tank_limit_add ha hb hr hm ht)

theorem tank_sufficient {a b r : Nat} (ha : 0<a) (hb : 0<b) (g : Nat.gcd a b = 1)
    (hr : 0<r) (hc : a+b ≤ r*a*b) (K t : Nat) (ht : 0<t) :
    ∃ J, tankScore (a+b) K t J = tankLimit a b r K t ∧
      ∀ j, j≤J → ∃ A, BatchTank.Schedule a b (r*a*b) (K+1) ((K+t)*(a+b)) A ∧
        2*A=tankScore (a+b) K t j := by
  induction K with
  | zero =>
    obtain ⟨f, hf, H, _⟩ := tank_top ha hb g hr hc ht
    obtain ⟨J, hJ, W⟩ := tank_down ha hb g rfl ht rfl hf
    refine ⟨J, ?_, ?_⟩
    · simpa [tankScore, tankLimit, tankLow] using hJ.symm.trans H
    intro j hj
    obtain ⟨v, hv, e⟩ := W j hj
    refine ⟨BatchTank.occupancy v (t*(a+b)), ?_, ?_⟩
    · simpa using BatchTank.Schedule.cons hv BatchTank.Schedule.empty
    · simpa [tankScore, tankLow] using e
  | succ K ih =>
    obtain ⟨f, hf, H, _⟩ := tank_top ha hb g hr hc (show 0<1 by omega)
    obtain ⟨I, hI, V⟩ := tank_down ha hb g rfl (show 0<1 by omega) rfl hf
    obtain ⟨J, hJ, W⟩ := ih
    have S : ∀ i j, tankLow (a+b) 1 + 2*(a+b)*i + tankScore (a+b) K t j =
        tankScore (a+b) (K+1) t (i+j) := by
      intro i j
      have H := tank_score_add (d:=a+b) (k:=K) (i:=i) (j:=j) (show 0<1 by omega) ht
      rw [show 1+(t-1)=t by omega] at H
      exact H
    refine ⟨I+J, ?_, ?_⟩
    · rw [← S, ← hI, H, hJ, tank_one hr]
      unfold tankLimit
      grind
    intro j hj
    let i := min j I
    have h1 : i ≤ I := by dsimp [i]; omega
    have h2 : i ≤ j := by dsimp [i]; omega
    have h3 : j-i ≤ J := by dsimp [i]; omega
    obtain ⟨v, hv, ev⟩ := V i h1
    obtain ⟨A, hA, eA⟩ := W (j-i) h3
    refine ⟨BatchTank.occupancy v (1*(a+b))+A, ?_, ?_⟩
    · rw [show K+1+t = 1+(K+t) by omega, Nat.add_mul]
      exact BatchTank.Schedule.cons hv hA
    · rw [Nat.mul_add, ev, eA, S, Nat.add_sub_of_le h2]

theorem solution : Claim := by
  intro a b r n k A ha hb g hr hc hk hkn
  dsimp only
  constructor
  · intro h
    obtain ⟨h0, _⟩ | ⟨K, t, j, ek, ht, e, H, T⟩ := tank_necessary ha hb g hr hc h
    · omega
    have hnt : n=K+t := Nat.eq_of_mul_eq_mul_right (by omega : 0<a+b) e
    have ht1 : t-1=n-k := by omega
    have ht2 : n+1-k=t := by omega
    have hk1 : k-1=K := by omega
    constructor
    · refine ⟨j, ?_⟩
      unfold tankScore at H
      rw [← hnt, ht1] at H
      exact H
    · rw [ht2, hk1, Nat.add_assoc]
      exact T
  · rintro ⟨⟨j, hj⟩, H⟩
    let K := k-1
    let t := n+1-k
    have hk1 : K+1=k := by dsimp [K]; omega
    have ht : 0<t := by dsimp [t]; omega
    have he : K+t=n := by dsimp [t]; omega
    have he' : t-1=n-k := by dsimp [t]; omega
    obtain ⟨J, hJ, W⟩ := tank_sufficient ha hb g hr hc K t ht
    have E : 2*A = tankScore (a+b) K t j := by unfold tankScore; rw [he, he']; exact hj
    rw [Nat.add_assoc] at H
    change 2*A ≤ tankLimit a b r K t at H
    rw [E, ← hJ] at H
    have hle : j≤J := by
      unfold tankScore at H
      have q := Nat.le_of_add_le_add_left H
      exact Nat.le_of_mul_le_mul_left q (by omega)
    obtain ⟨B, hB, eB⟩ := W j hle
    rw [hk1, he, show B=A by omega] at hB
    exact hB


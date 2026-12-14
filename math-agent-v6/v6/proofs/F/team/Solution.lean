import Problem

theorem aa_cancel {d a i : Nat} (hc : Nat.gcd d a = 1)
    (h : (i * a) % d = 0) : d ∣ i := by
  have hd : d ∣ Nat.gcd (i * d) (i * a) :=
    Nat.dvd_gcd (Nat.dvd_mul_left d i) (Nat.dvd_of_mod_eq_zero h)
  rw [Nat.gcd_mul_left, hc, Nat.mul_one] at hd
  exact hd

theorem aa_nonzero {d a i : Nat} (hc : Nat.gcd d a = 1)
    (hi : 0 < i) (hil : i < d) : (i * a) % d ≠ 0 := by
  intro he
  have hz := Nat.mod_eq_zero_of_dvd (aa_cancel hc he)
  rw [Nat.mod_eq_of_lt hil] at hz
  omega

theorem aa_range_eq {x d : Nat} (_hd : 0 < d)
    (hl : 0 < x) (hu : x < d + d) (he : x % d = 0) : x = d := by
  by_cases hx : x < d
  · rw [Nat.mod_eq_of_lt hx] at he
    omega
  · rw [Nat.mod_eq_sub_mod (by omega : x ≥ d),
        Nat.mod_eq_of_lt (by omega : x - d < d)] at he
    omega

theorem aa_opposite {d a i j x y : Nat}
    (hc : Nat.gcd d a = 1) (hi : 0 < i) (hj : 0 < j) (hs : i + j = d)
    (hx : x ≤ d) (hy : y ≤ d)
    (ex : x % d = i * a % d) (ey : y % d = j * a % d) : x + y = d := by
  have hn : x % d ≠ 0 := ex.symm ▸ aa_nonzero hc hi (by omega)
  have hx0 : x ≠ 0 := by
    intro he
    rw [he, Nat.zero_mod] at hn
    contradiction
  have hxd : x ≠ d := by
    intro he
    rw [he, Nat.mod_self] at hn
    contradiction
  apply aa_range_eq (by omega) (by omega) (by omega)
  rw [Nat.add_mod, ex, ey, ← Nat.add_mod, ← Nat.add_mul, hs, Nat.mul_mod_right]

theorem aa_pair (h : Nat → Nat) (x n d : Nat)
    (hp : ∀ i, i < n → h (x + i) + h (x + (n - 1 - i)) = d) :
    2 * BatchTank.occupancy h (x + n) =
      2 * BatchTank.occupancy h x + n * d := by
  have hr : ∀ y, y ≤ n →
      BatchTank.occupancy h (x + y) + BatchTank.occupancy h (x + n) =
      BatchTank.occupancy h x + BatchTank.occupancy h (x + (n - y)) + y * d := by
    intro y
    induction y with
    | zero => intro hy; simp
    | succ y ih =>
      intro hy
      have h1 := hp y hy
      have h2 := ih (by omega)
      rw [show x + (n - y) = (x + (n - 1 - y)) + 1 by omega,
        BatchTank.occupancy] at h2
      rw [show x + (y + 1) = x + y + 1 by omega, BatchTank.occupancy,
          show x + (n - (y + 1)) = x + (n - 1 - y) by omega, Nat.succ_mul]
      omega
  have h3 := hr n (Nat.le_refl n)
  rw [Nat.sub_self, Nat.add_zero] at h3
  omega

theorem aa_offset (d a q i : Nat) :
    (q * d + i) * a % d = i * a % d := by
  rw [Nat.add_mul, Nat.mul_assoc, Nat.mul_comm d a,
      ← Nat.mul_assoc, Nat.add_comm, Nat.add_mul_mod_self_right]

theorem aa_block {d a : Nat} (hd : 0 < d) (hc : Nat.gcd d a = 1)
    (h : Nat → Nat) (q : Nat)
    (hb : ∀ i, i < q * d + d → h i ≤ d)
    (he : ∀ i, i < q * d + d → h i % d = i * a % d) :
    2 * BatchTank.occupancy h (q * d + d) =
      2 * BatchTank.occupancy h (q * d) + 2 * h (q * d) + d * (d - 1) := by
  have hp : ∀ i, i < d - 1 →
      h (q * d + 1 + i) + h (q * d + 1 + (d - 1 - 1 - i)) = d := by
    intro i hi
    rw [Nat.add_assoc, Nat.add_assoc (q * d)]
    apply aa_opposite (i := 1 + i) (j := 1 + (d - 1 - 1 - i)) hc
      (by omega) (by omega) (by omega) (hb _ (by omega)) (hb _ (by omega))
    · rw [he _ (by omega), aa_offset]
    · rw [he _ (by omega), aa_offset]
  have ht := aa_pair h (q * d + 1) (d - 1) d hp
  rw [show q * d + 1 + (d - 1) = q * d + d by omega,
    BatchTank.occupancy, Nat.mul_comm (d - 1) d] at ht
  omega

theorem aa_low {d a : Nat} (hd : 0 < d) (hc : Nat.gcd d a = 1)
    (h : Nat → Nat) (hz : h 0 = 0) (c m : Nat)
    (hb : ∀ i, i < m * d → h i ≤ d)
    (he : ∀ i, i < m * d → h i % d = i * a % d)
    (hh : ∀ q, 0 < q → q < m → h (q * d) = c) :
    2 * BatchTank.occupancy h (m * d) =
      m * d * (d - 1) + 2 * (m - 1) * c := by
  induction m with
  | zero => simp [BatchTank.occupancy]
  | succ m ih =>
    rw [Nat.succ_mul m d] at hb he ⊢
    have hi := ih (fun i hlo => hb i (by omega)) (fun i hlo => he i (by omega))
      (fun q hq hqm => hh q hq (by omega))
    rw [aa_block hd hc h m hb he, hi, Nat.add_mul]
    cases m with
    | zero => simp [hz]
    | succ m =>
      rw [hh (m + 1) (by omega) (by omega), Nat.succ_sub_one, Nat.succ_sub_one,
          Nat.mul_succ 2 m, Nat.add_mul (2 * m) 2 c]
      omega

theorem aa_congr {a b C n : Nat} {h : Nat → Nat} (hc : BatchTank.Cycle a b C n h)
    (i : Nat) (hi : i ≤ n) : h i % (a + b) = i * a % (a + b) := by
  induction i with
  | zero => rw [hc.2.1, Nat.zero_mul]
  | succ i ih =>
    have hx := ih (by omega)
    rw [Nat.succ_mul, ← Nat.mod_add_mod (i * a), ← hx, Nat.mod_add_mod]
    rcases hc.2.2.2.2 i hi with up | down
    · rw [up]
    · rw [down, Nat.add_assoc, Nat.add_comm b a,
          Nat.add_mod_right]

theorem aa_max (h : Nat → Nat) (n : Nat) :
    ∃ p, p ≤ n ∧ ∀ i, i ≤ n → h i ≤ h p := by
  induction n with
  | zero =>
    refine ⟨0, Nat.le_refl 0, ?_⟩
    intro i hi
    rw [show i = 0 by omega]
    exact Nat.le_refl _
  | succ n ih =>
    obtain ⟨p, hp, hi⟩ := ih
    by_cases hl : h p ≤ h (n + 1)
    · refine ⟨n + 1, Nat.le_refl _, ?_⟩
      intro i hil
      by_cases he : i = n + 1
      · exact he ▸ Nat.le_refl _
      · exact Nat.le_trans (hi i (by omega)) hl
    · refine ⟨p, by omega, ?_⟩
      intro i hil
      by_cases he : i = n + 1
      · rw [he]
        omega
      · exact hi i (by omega)

theorem aa_swap_sum (h g : Nat → Nat) (d p : Nat)
    (he : h p = g p + d) (ha : ∀ i, i ≠ p → h i = g i) (n : Nat) :
    BatchTank.occupancy h n = BatchTank.occupancy g n + if p < n then d else 0 := by
  induction n with
  | zero => simp [BatchTank.occupancy]
  | succ n ih =>
    rw [BatchTank.occupancy, BatchTank.occupancy, ih]
    by_cases heq : n = p
    · subst n
      simp [he, Nat.add_assoc]
    · rw [ha n heq]
      split <;> split <;> omega

theorem aa_swap {a b C n : Nat} {h : Nat → Nat}
    (ha : 0 < a) (hb : 0 < b) (hc : BatchTank.Cycle a b C n h)
    (p : Nat) (hp : p ≤ n) (hmax : ∀ i, i ≤ n → h i ≤ h p)
    (high : a + b < h p) :
    ∃ g, BatchTank.Cycle a b C n g ∧
      BatchTank.occupancy h n = BatchTank.occupancy g n + (a + b) := by
  obtain ⟨hn, hz, he, hbnd, hs⟩ := hc
  have hp0 : p ≠ 0 := by intro hv; rw [hv, hz] at high; omega
  have hpn : p ≠ n := by intro hv; rw [hv, he] at high; omega
  let g := fun i => if i = p then h p - (a + b) else h i
  have hout (i : Nat) (hi : i ≠ p) : g i = h i := if_neg hi
  have hin : g p = h p - (a + b) := if_pos rfl
  have hd : h p = g p + (a + b) := by omega
  refine ⟨g, ⟨hn, (hout 0 (Ne.symm hp0)).trans hz, (hout n (Ne.symm hpn)).trans he,
    ?_, ?_⟩, ?_⟩
  · intro i hi hi'
    by_cases hip : i = p
    · subst i
      have ht := hbnd p hi hi'
      omega
    · rw [hout i hip]
      exact hbnd i hi hi'
  · intro i hi
    have hstep := hs i hi
    by_cases hip : i = p
    · subst i
      have ht := hmax (p + 1) hi
      left
      rw [hout _ (by omega)]
      omega
    · rw [hout i hip]
      by_cases hip' : i + 1 = p
      · have ht := hmax i (by omega)
        rw [hip'] at hstep ⊢
        right
        omega
      · rw [hout _ hip']
        exact hstep
  · rw [aa_swap_sum h g (a + b) p hd (fun i hi => (hout i hi).symm) n,
      if_pos (by omega : p < n)]

theorem aa_low_cycle {a b C m : Nat} (hd : 0 < a + b) (hc : Nat.gcd (a + b) a = 1)
    (h : Nat → Nat) (cy : BatchTank.Cycle a b C (m * (a + b)) h)
    (hl : ∀ i, i < m * (a + b) → h i ≤ a + b) :
    2 * BatchTank.occupancy h (m * (a + b)) =
      m * (a + b) * (a + b - 1) + 2 * (m - 1) * (a + b) := by
  apply aa_low hd hc h cy.2.1 (a + b) m hl
    (fun i hi => aa_congr cy i (by omega))
  intro q hq hqm
  have hi := Nat.mul_lt_mul_of_pos_right hqm hd
  have hp := Nat.mul_pos hq hd
  have hpos := (cy.2.2.2.1 _ hp hi).1
  have hle := hl _ hi
  apply aa_range_eq hd hpos (by omega)
  rw [aa_congr cy _ (by omega), Nat.mul_assoc, Nat.mul_comm (a + b) a,
    ← Nat.mul_assoc, Nat.mul_mod_left]

theorem aa_down {a b C n d base : Nat} (hd : 0 < d)
    (step : ∀ h, BatchTank.Cycle a b C n h →
      2 * BatchTank.occupancy h n = base ∨
      ∃ g, BatchTank.Cycle a b C n g ∧
        BatchTank.occupancy h n = BatchTank.occupancy g n + d)
    (q : Nat) (h : Nat → Nat) (cy : BatchTank.Cycle a b C n h)
    (hq : BatchTank.occupancy h n < q) :
    ∃ j, 2 * BatchTank.occupancy h n = base + 2 * d * j ∧
    ∀ i, i ≤ j → ∃ g, BatchTank.Cycle a b C n g ∧
      2 * BatchTank.occupancy g n = base + 2 * d * i := by
  induction q generalizing h with
  | zero => omega
  | succ q ih =>
    rcases step h cy with he | ⟨g, cg, he⟩
    · refine ⟨0, by simpa using he, ?_⟩
      intro i hi
      rw [show i = 0 by omega]
      exact ⟨h, cy, by simpa using he⟩
    · obtain ⟨j, hj, hr⟩ := ih g cg (by omega)
      have hnew : 2 * BatchTank.occupancy h n = base + 2 * d * (j + 1) := by
        rw [Nat.mul_succ (2 * d) j]
        omega
      refine ⟨j + 1, hnew, ?_⟩
      intro i hi
      by_cases hiv : i = j + 1
      · rw [hiv]
        exact ⟨h, cy, hnew⟩
      · exact hr i (by omega)

theorem v6a : (∀ a b : Nat, 0 < a → 0 < b → Nat.gcd a b = 1 →
  let d := a + b
  (∀ q : Nat, 2 * BatchTank.occupancy (fun i => (i * b) % d) (q * d) =
    q * d * (d - 1)) ∧
  (∀ (C len : Nat) (h : Nat → Nat), BatchTank.Cycle a b C len h →
    ∃ m j : Nat, 0 < m ∧ len = m * d ∧
      2 * BatchTank.occupancy h len =
        m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * j ∧
      ∀ i : Nat, i ≤ j →
        ∃ g : Nat → Nat, BatchTank.Cycle a b C len g ∧
          2 * BatchTank.occupancy g len =
            m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * i)) := by
  intro a b ha hb hab
  let d := a + b
  have hd : 0 < d := Nat.add_pos_left ha b
  have hca : Nat.gcd d a = 1 := by
    unfold d
    rw [Nat.add_comm, Nat.gcd_add_self_left, Nat.gcd_comm, hab]
  have hcb : Nat.gcd d b = 1 := by
    unfold d
    rw [Nat.gcd_add_self_left, hab]
  constructor
  · intro q
    have hr := aa_low hd hcb (fun i => i * b % d) (by simp) 0 q
      (fun i _ => Nat.le_of_lt (Nat.mod_lt _ hd))
      (fun i _ => Nat.mod_mod _ _)
      (fun i _ _ => by
        change (i * d) * b % d = 0
        rw [Nat.mul_assoc, Nat.mul_comm d b, ← Nat.mul_assoc, Nat.mul_mod_left])
    simpa [d] using hr
  · intro C len h cy
    have hv : d ∣ len := by
      apply aa_cancel hca
      have he := aa_congr cy len (Nat.le_refl len)
      rw [cy.2.2.1, Nat.zero_mod] at he
      exact he.symm
    obtain ⟨m, hlen⟩ := hv
    rw [Nat.mul_comm d m] at hlen
    subst len
    have hm : 0 < m := by
      have hn := cy.1
      by_cases hz : m = 0
      · rw [hz, Nat.zero_mul] at hn
        omega
      · omega
    let base := m * d * (d - 1) + 2 * (m - 1) * d
    have step : ∀ f, BatchTank.Cycle a b C (m * d) f →
        2 * BatchTank.occupancy f (m * d) = base ∨
        ∃ g, BatchTank.Cycle a b C (m * d) g ∧
          BatchTank.occupancy f (m * d) = BatchTank.occupancy g (m * d) + d := by
      intro f cf
      obtain ⟨p, hp, hm'⟩ := aa_max f (m * d)
      by_cases high : d < f p
      · exact Or.inr (aa_swap ha hb cf p hp hm' high)
      · left
        apply aa_low_cycle hd hca f cf
        intro i hi
        exact Nat.le_trans (hm' i (Nat.le_of_lt hi)) (Nat.le_of_not_gt high)
    obtain ⟨j, hj, hall⟩ := aa_down hd step (BatchTank.occupancy h (m * d) + 1) h cy
      (Nat.lt_succ_self _)
    exact ⟨m, j, hm, rfl, hj, hall⟩

def bb_top (a b L M R i : Nat) : Nat :=
  if i ≤ L then i * a
  else if i ≤ L + M then L * a - ((i - L) * b) % (a + b)
  else (L + M + R - i) * b

theorem bb_left (a b L M R i : Nat) (hi : i ≤ L) :
    bb_top a b L M R i = i * a := by
  unfold bb_top
  exact if_pos hi

theorem bb_mid (a b L M R i : Nat) (hi : i ≤ M) :
    bb_top a b L M R (L + i) = L * a - (i * b) % (a + b) := by
  unfold bb_top
  split
  · have : i = 0 := by omega
    subst i
    simp
  · rw [if_pos (by omega), Nat.add_sub_cancel_left]

theorem bb_right (a b L M R : Nat) (bal : L * a = R * b)
    (he : (M * b) % (a + b) = 0) (i : Nat) :
    bb_top a b L M R (L + M + i) = (R - i) * b := by
  by_cases hiz : i = 0
  · subst i
    rw [Nat.add_zero, bb_mid a b L M R M (Nat.le_refl _), he, Nat.sub_zero, Nat.sub_zero, bal]
  · unfold bb_top
    rw [if_neg (by omega), if_neg (by omega)]
    congr 1
    omega

theorem bb_middle_step (a b H i : Nat) (ha : 0 < a) (hb : 0 < b) (hh : a + b ≤ H) :
    H - ((i + 1) * b) % (a + b) = H - (i * b) % (a + b) + a ∨
    H - (i * b) % (a + b) = H - ((i + 1) * b) % (a + b) + b := by
  have h := Nat.mod_lt (i * b) (show 0 < a + b by omega)
  rw [Nat.succ_mul, Nat.add_mod, Nat.mod_eq_of_lt (show b < a + b by omega)]
  by_cases hx : (i * b) % (a + b) + b < a + b
  · rw [Nat.mod_eq_of_lt hx]
    omega
  · rw [Nat.mod_eq_sub_mod (Nat.le_of_not_lt hx),
        Nat.mod_eq_of_lt (show (i * b) % (a + b) + b - (a + b) < a + b by omega)]
    omega

theorem bb_cycle (a b L M R C : Nat) (ha : 0 < a) (hb : 0 < b)
    (hL : 0 < L) (bal : L * a = R * b) (he : (M * b) % (a + b) = 0)
    (hC : L * a ≤ C) (hm : 0 < M → a + b ≤ L * a) :
    BatchTank.Cycle a b C (L + M + R) (bb_top a b L M R) := by
  refine ⟨by omega, ?_, ?_, ?_, ?_⟩
  · rw [bb_left a b L M R 0 (by omega), Nat.zero_mul]
  · rw [bb_right a b L M R bal he R, Nat.sub_self, Nat.zero_mul]
  · intro i hi hn
    by_cases hx : i ≤ L
    · rw [bb_left a b L M R i hx]
      exact ⟨Nat.mul_pos hi ha, Nat.le_trans (Nat.mul_le_mul_right a hx) hC⟩
    by_cases hy : i ≤ L + M
    · rw [show i = L + (i - L) by omega, bb_mid a b L M R (i - L) (by omega)]
      have := Nat.mod_lt ((i - L) * b) (show 0 < a + b by omega)
      have := hm (by omega)
      omega
    · rw [show i = L + M + (i - (L + M)) by omega, bb_right a b L M R bal he]
      refine ⟨Nat.mul_pos (by omega) hb, ?_⟩
      exact Nat.le_trans (Nat.mul_le_mul_right b (Nat.sub_le _ _)) (by omega)
  · intro i hi
    by_cases hx : i < L
    · left
      rw [bb_left a b L M R (i + 1) (by omega), bb_left a b L M R i (by omega), Nat.succ_mul]
    by_cases hy : i < L + M
    · rw [show i = L + (i - L) by omega, Nat.add_assoc L (i - L) 1,
          bb_mid a b L M R (i - L + 1) (by omega), bb_mid a b L M R (i - L) (by omega)]
      exact bb_middle_step a b (L * a) (i - L) ha hb (hm (by omega))
    · right
      rw [show i = L + M + (i - (L + M)) by omega, Nat.add_assoc (L + M) (i - (L + M)) 1,
          bb_right a b L M R bal he (i - (L + M)), bb_right a b L M R bal he (i - (L + M) + 1)]
      rw [show R - (i - (L + M)) = (R - (i - (L + M) + 1)) + 1 by omega, Nat.succ_mul]

theorem bb_up (a b C n : Nat) (h : Nat → Nat) (hc : BatchTank.Cycle a b C n h)
    (i : Nat) (hi : i ≤ n) : h i ≤ i * a ∧ ∃ s, h i + i * b = s * (a + b) := by
  induction i with
  | zero =>
    rw [hc.2.1]
    exact ⟨Nat.zero_le _, 0, by simp⟩
  | succ i ih =>
    obtain ⟨hu, s, hs⟩ := ih (by omega)
    rw [Nat.succ_mul, Nat.succ_mul]
    rcases hc.2.2.2.2 i hi with ht | ht
    · refine ⟨by omega, s + 1, ?_⟩
      rw [Nat.succ_mul]
      omega
    · exact ⟨by omega, s, by omega⟩

theorem bb_down (a b C n : Nat) (h : Nat → Nat) (hc : BatchTank.Cycle a b C n h)
    (i : Nat) (hi : i ≤ n) : h (n - i) ≤ i * b := by
  induction i with
  | zero => simp [hc.2.2.1]
  | succ i ih =>
    have hh := ih (by omega)
    have hs := hc.2.2.2.2 (n - (i + 1)) (by omega)
    rw [show n - (i + 1) + 1 = n - i by omega] at hs
    rw [Nat.succ_mul]
    omega

theorem bb_congr (a b L i x s : Nat) (hx : x ≤ L * a) (hs : x + (L + i) * b = s * (a + b)) :
    x ≤ L * a - (i * b) % (a + b) := by
  have h : L * a - x + s * (a + b) = i * b + L * (a + b) := by
    rw [← hs, Nat.add_mul, Nat.mul_add]
    omega
  have hh := congrArg (fun t : Nat => t % (a + b)) h
  simp only [Nat.add_mul_mod_self_right] at hh
  have := Nat.mod_le (L * a - x) (a + b)
  omega

theorem bb_dom (a b L M R C : Nat) (h : Nat → Nat)
    (hc : BatchTank.Cycle a b C (L + M + R) h) (hm : 0 < M → L * a = C)
    (i : Nat) (hi : i < L + M + R) : h i ≤ bb_top a b L M R i := by
  obtain ⟨hu, s, hs⟩ := bb_up a b C _ h hc i (by omega)
  unfold bb_top
  split
  · exact hu
  · split
    · apply bb_congr a b L (i - L) (h i) s
      · rw [hm (by omega)]
        exact (hc.2.2.2.1 i (by omega) hi).2
      · rw [show L + (i - L) = i by omega]
        exact hs
    · have hd := bb_down a b C _ h hc (L + M + R - i) (by omega)
      rw [show L + M + R - (L + M + R - i) = i by omega] at hd
      exact hd

theorem bb_mono (h g : Nat → Nat) (n : Nat) (hle : ∀ i, i < n → h i ≤ g i) :
    BatchTank.occupancy h n ≤ BatchTank.occupancy g n := by
  induction n with
  | zero => exact Nat.le_refl _
  | succ n ih =>
    rw [BatchTank.occupancy, BatchTank.occupancy]
    exact Nat.add_le_add (ih fun i hi => hle i (by omega)) (hle n (by omega))

theorem bb_rise (f : Nat → Nat) (L a : Nat) (hf : ∀ i, i < L → f i = i * a) :
    2 * BatchTank.occupancy f L + L * a = L * (L * a) := by
  induction L with
  | zero => simp [BatchTank.occupancy]
  | succ L ih =>
    have h := ih (fun i hi => hf i (by omega))
    rw [BatchTank.occupancy, hf L (by omega), Nat.succ_mul L a,
        Nat.succ_mul L (L * a + a), Nat.mul_add L (L * a) a]
    omega

theorem bb_flat (f g : Nat → Nat) (L M H : Nat)
    (hf : ∀ i, i < M → f (L + i) + g i = H) :
    BatchTank.occupancy f (L + M) + BatchTank.occupancy g M =
      BatchTank.occupancy f L + M * H := by
  induction M with
  | zero => simp [BatchTank.occupancy]
  | succ M ih =>
    have h := ih (fun i hi => hf i (by omega))
    have hM := hf M (by omega)
    rw [Nat.add_succ, BatchTank.occupancy, BatchTank.occupancy, Nat.succ_mul M H]
    omega

theorem bb_fall (f : Nat → Nat) (N R b : Nat) (hf : ∀ i, f (N + i) = (R - i) * b)
    (i : Nat) (hi : i ≤ R) :
    2 * BatchTank.occupancy f (N + R - i) + i * (i * b) + i * b =
      2 * BatchTank.occupancy f (N + R) := by
  induction i with
  | zero => simp
  | succ i ih =>
    have h := ih (by omega)
    have he := hf (R - (i + 1))
    rw [show R - (R - (i + 1)) = i + 1 by omega,
        show N + (R - (i + 1)) = N + R - (i + 1) by omega] at he
    rw [show N + R - i = (N + R - (i + 1)) + 1 by omega,
        BatchTank.occupancy, he, Nat.succ_mul i b] at h
    rw [Nat.succ_mul i b, Nat.succ_mul i (i * b + b), Nat.mul_add i (i * b) b]
    omega

theorem bb_area (a b L M R : Nat) (ha : 0 < a)
    (bal : L * a = R * b) (he : (M * b) % (a + b) = 0)
    (hm : 0 < M → a + b ≤ L * a) :
    2 * BatchTank.occupancy (bb_top a b L M R) (L + M + R) +
    2 * BatchTank.occupancy (fun i => (i * b) % (a + b)) M =
    (L + R) * (L * a) + 2 * (M * (L * a)) := by
  have h₁ := bb_rise (bb_top a b L M R) L a (fun i hi => bb_left a b L M R i (by omega))
  have hf : ∀ i, i < M → bb_top a b L M R (L + i) + (i * b) % (a + b) = L * a := by
    intro i hi
    rw [bb_mid a b L M R i (by omega)]
    apply Nat.sub_add_cancel
    have := Nat.mod_lt (i * b) (show 0 < a + b by omega)
    have := hm (by omega)
    omega
  have h₂ := bb_flat (bb_top a b L M R) (fun i => (i * b) % (a + b)) L M (L * a) hf
  have h₃ := bb_fall (bb_top a b L M R) (L + M) R b (bb_right a b L M R bal he) R (Nat.le_refl _)
  rw [show L + M + R - R = L + M by omega, ← bal] at h₃
  rw [Nat.add_mul L R (L * a)]
  omega

theorem bb_rectangle (M H d C : Nat) (hd : 0 < d) (hC : d ≤ C) (hm : 0 < M → H = C) :
    2 * (M * H) = M * (2 * C + 1 - d) + M * (d - 1) := by
  by_cases hz : M = 0
  · simp [hz]
  rw [hm (by omega), ← Nat.mul_add, show 2 * C + 1 - d + (d - 1) = 2 * C by omega]
  ac_rfl

theorem bb_peak (a b r m : Nat) (ha : 0 < a) (hb : 0 < b) (hr : 0 < r)
    (hc : a + b ≤ r * a * b) (hm : 0 < m)
    (hp : ∀ q : Nat, 2 * BatchTank.occupancy (fun i => (i * b) % (a + b)) (q * (a + b)) =
      q * (a + b) * (a + b - 1)) :
    let d := a + b
    let C := r * a * b
    let u := min m r
    ∃ g : Nat → Nat, BatchTank.Cycle a b C (m * d) g ∧
      2 * BatchTank.occupancy g (m * d) = u * u * a * b * d + (m - u) * d * (2 * C + 1 - d) ∧
      ∀ h, BatchTank.Cycle a b C (m * d) h →
        BatchTank.occupancy h (m * d) ≤ BatchTank.occupancy g (m * d) := by
  intro d C u
  let L := u * b
  let M := (m - u) * d
  let R := u * a
  have hd : 0 < d := by omega
  have hu : 0 < u := by omega
  have hL : 0 < L := Nat.mul_pos hu hb
  have bal : L * a = R * b := Nat.mul_right_comm u b a
  have hC : L * a ≤ C := by
    rw [bal]
    exact Nat.mul_le_mul_right b (Nat.mul_le_mul_right a (show u ≤ r by omega))
  have eq : 0 < M → L * a = C := by
    intro hx
    have hur : u = r := by
      by_cases h : u = m
      · have hmz : M = 0 := by simp [M, h]
        omega
      omega
    rw [bal]
    unfold R
    rw [hur]
  have hM : 0 < M → a + b ≤ L * a := fun hx => (eq hx).symm ▸ hc
  have he : M * b % (a + b) = 0 := by
    unfold M d
    rw [Nat.mul_right_comm (m - u) (a + b) b]
    simp
  have hn : L + M + R = m * d := by
    have hlr : L + R = u * d := by
      unfold L R d
      rw [Nat.mul_add, Nat.add_comm]
    rw [Nat.add_right_comm, hlr]
    unfold M
    rw [← Nat.add_mul, show u + (m - u) = m by omega]
  have harea := bb_area a b L M R ha bal he hM
  have ht : (L + R) * (L * a) = u * u * a * b * d := by
    unfold L R d
    rw [Nat.add_comm (u * b) (u * a), ← Nat.mul_add]
    ac_rfl
  have hs : 2 * BatchTank.occupancy (fun i => (i * b) % (a + b)) M = M * (d - 1) :=
    hp (m - u)
  rw [ht, hs, bb_rectangle M (L * a) d C hd hc eq] at harea
  rw [← hn]
  refine ⟨bb_top a b L M R, bb_cycle a b L M R C ha hb hL bal he hC hM, ?_, ?_⟩
  · change 2 * BatchTank.occupancy (bb_top a b L M R) (L + M + R) =
      u * u * a * b * d + M * (2 * C + 1 - d)
    omega
  · intro h hh
    exact bb_mono h (bb_top a b L M R) _ (bb_dom a b L M R C h hh eq)

theorem v6b (v6a : (∀ a b : Nat, 0 < a → 0 < b → Nat.gcd a b = 1 →
  let d := a + b
  (∀ q : Nat, 2 * BatchTank.occupancy (fun i => (i * b) % d) (q * d) =
    q * d * (d - 1)) ∧
  (∀ (C len : Nat) (h : Nat → Nat), BatchTank.Cycle a b C len h →
    ∃ m j : Nat, 0 < m ∧ len = m * d ∧
      2 * BatchTank.occupancy h len =
        m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * j ∧
      ∀ i : Nat, i ≤ j →
        ∃ g : Nat → Nat, BatchTank.Cycle a b C len g ∧
          2 * BatchTank.occupancy g len =
            m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * i))) : (∀ a b r m A : Nat,
  0 < a → 0 < b → Nat.gcd a b = 1 → 0 < r →
  a + b ≤ r * a * b → 0 < m →
  let d := a + b
  let C := r * a * b
  let u := min m r
  (∃ h : Nat → Nat, BatchTank.Cycle a b C (m * d) h ∧
    BatchTank.occupancy h (m * d) = A) ↔
    (∃ j : Nat, 2 * A = m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * j) ∧
    2 * A ≤ u * u * a * b * d + (m - u) * d * (2 * C + 1 - d)) := by
  intro a b r m A ha hb hab hr hc hm d C u
  obtain ⟨hp, hs⟩ := v6a a b ha hb hab
  obtain ⟨g, hg, hmax, hle⟩ := bb_peak a b r m ha hb hr hc hm hp
  have hd : 0 < d := by omega
  constructor
  · rintro ⟨h, hh, rfl⟩
    obtain ⟨p, j, _, he, ha₁, _⟩ := hs C (m * d) h hh
    have hmp : m = p := Nat.eq_of_mul_eq_mul_right hd he
    subst p
    refine ⟨⟨j, ha₁⟩, ?_⟩
    rw [← hmax]
    exact Nat.mul_le_mul_left 2 (hle h hh)
  · rintro ⟨⟨j, hj⟩, hupper⟩
    obtain ⟨p, z, _, he, ha₁, ha₂⟩ := hs C (m * d) g hg
    have hmp : m = p := Nat.eq_of_mul_eq_mul_right hd he
    subst p
    have hz : 2 * d * j ≤ 2 * d * z := by
      rw [← hmax, ha₁, hj] at hupper
      exact Nat.le_of_add_le_add_left hupper
    have hjz : j ≤ z := Nat.le_of_mul_le_mul_left hz (by omega)
    obtain ⟨h, hh, hhA⟩ := ha₂ j hjz
    exact ⟨h, hh, Nat.eq_of_mul_eq_mul_left (show 0 < 2 by omega) (hhA.trans hj.symm)⟩

def cc_base (d n k j : Nat) := (n * (d - 1) + 2 * (n - k) + 2 * j) * d

def cc_max (B r T m : Nat) := min m r * min m r * B + (m - min m r) * T

def cc_bound (B r T d n k : Nat) :=
  ((k - 1) * B + cc_max B r T (n + 1 - k)) * d

def cc_slope (B r T x : Nat) := if x < r then (2 * x + 1) * B else T

theorem cc_base_form (d n k j : Nat) :
    cc_base d n k j = n * d * (d - 1) + 2 * (n - k) * d + 2 * d * j := by
  unfold cc_base
  rw [Nat.add_mul, Nat.add_mul]
  ac_rfl

theorem cc_max_form (a b r T d m : Nat) :
    cc_max (a * b) r T m * d =
      min m r * min m r * a * b * d + (m - min m r) * d * T := by
  unfold cc_max
  rw [Nat.add_mul]
  ac_rfl

theorem cc_bound_form (a b r T d n k : Nat) :
    cc_bound (a * b) r T d n k =
      (k - 1) * a * b * d +
        min (n + 1 - k) r * min (n + 1 - k) r * a * b * d +
        (n + 1 - k - min (n + 1 - k) r) * d * T := by
  unfold cc_bound
  rw [Nat.add_mul, cc_max_form]
  ac_rfl

theorem cc_odd {a b : Nat} (ha : a % 2 = 1) (hb : 0 < b) :
    ∃ j : Nat, a * b = a + b - 1 + 2 * j := by
  refine ⟨(a / 2) * (b - 1), ?_⟩
  have h₁ : a * b = b + 2 * ((a / 2) * b) := by
    calc
      _ = (1 + 2 * (a / 2)) * b := congrArg (· * b) (by omega)
      _ = _ := by rw [Nat.add_mul, Nat.one_mul, Nat.mul_assoc]
  have h₂ := congrArg (fun x => (a / 2) * x) (show b = 1 + (b - 1) by omega)
  simp only [Nat.mul_add, Nat.mul_one] at h₂
  omega

theorem cc_parity {a b : Nat} (ha : 0 < a) (hb : 0 < b) (hg : Nat.gcd a b = 1) :
    ∃ j : Nat, a * b = a + b - 1 + 2 * j := by
  by_cases ho : a % 2 = 1
  · exact cc_odd ho hb
  by_cases hp : b % 2 = 1
  · rw [Nat.mul_comm a b, Nat.add_comm a b]
    exact cc_odd hp ha
  have hdiv : 2 ∣ Nat.gcd a b := Nat.dvd_gcd ⟨a / 2, by omega⟩ ⟨b / 2, by omega⟩
  rw [hg] at hdiv
  omega

theorem cc_one {B r T : Nat} (hr : 0 < r) : cc_max B r T 1 = B := by
  unfold cc_max
  rw [Nat.min_eq_left (show 1 ≤ r by omega)]
  simp

theorem cc_inc (B r T q : Nat) :
    cc_max B r T (q + 1) = cc_max B r T q + cc_slope B r T q := by
  unfold cc_max cc_slope
  by_cases h : q < r
  · rw [Nat.min_eq_left (show q + 1 ≤ r by omega),
        Nat.min_eq_left (show q ≤ r by omega), if_pos h]
    have hid : (q + 1) * (q + 1) = q * q + (2 * q + 1) := by
      rw [Nat.add_mul, Nat.one_mul, Nat.mul_add, Nat.mul_one]
      omega
    rw [hid, Nat.add_mul (q * q)]
    simp
  · rw [Nat.min_eq_right (show r ≤ q + 1 by omega),
        Nat.min_eq_right (show r ≤ q by omega), if_neg h,
        show q + 1 - r = q - r + 1 by omega, Nat.succ_mul]
    omega

theorem cc_mono {B r T d : Nat} (hB : d - 1 ≤ B) (hT : T + d = 2 * (r * B) + 1)
    {x y : Nat} (hle : x ≤ y) : cc_slope B r T x ≤ cc_slope B r T y := by
  unfold cc_slope
  by_cases hx : x < r
  · rw [if_pos hx]
    by_cases hy : y < r
    · rw [if_pos hy]
      exact Nat.mul_le_mul_right B (by omega)
    · rw [if_neg hy]
      have h := Nat.mul_le_mul_right B (show (2 * x + 1) + 1 ≤ 2 * r by omega)
      rw [Nat.add_mul, Nat.one_mul, Nat.mul_assoc 2 r B] at h
      omega
  · rw [if_neg hx, if_neg (show ¬ y < r by omega)]
    exact Nat.le_refl _

theorem cc_gain {B r T d : Nat} (hr : 0 < r) (hB : d - 1 ≤ B)
    (hT : T + d = 2 * (r * B) + 1) (x y : Nat) (hy : 0 < y) :
    cc_max B r T (x + 1) + cc_max B r T y ≤ B + cc_max B r T (x + y) := by
  induction x with
  | zero =>
    rw [Nat.zero_add, Nat.zero_add, cc_one hr]
    exact Nat.le_refl _
  | succ x ih =>
    rw [show x + 1 + y = x + y + 1 by omega, cc_inc B r T (x + 1), cc_inc B r T (x + y)]
    have hs := cc_mono hB hT (show x + 1 ≤ x + y by omega)
    omega

theorem cc_low {B r T d : Nat} (hr : 0 < r) (hd : 2 ≤ d)
    (hB : d - 1 ≤ B) (hT : T + d = 2 * (r * B) + 1) (hC : d ≤ r * B) (x : Nat) :
    (x + 1) * (d - 1) + 2 * x ≤ cc_max B r T (x + 1) := by
  induction x with
  | zero =>
    rw [Nat.zero_add, Nat.one_mul, Nat.mul_zero, Nat.add_zero, cc_one hr]
    exact hB
  | succ x ih =>
    have hbase : d + 1 ≤ cc_slope B r T 1 := by
      unfold cc_slope
      split
      · change d + 1 ≤ 3 * B
        omega
      · omega
    have hs := cc_mono hB hT (show 1 ≤ x + 1 by omega)
    rw [cc_inc B r T (x + 1), Nat.succ_mul (x + 1)]
    omega

theorem cc_floor {B r T d : Nat} (hr : 0 < r) (hd : 2 ≤ d)
    (hB : d - 1 ≤ B) (hT : T + d = 2 * (r * B) + 1) (hC : d ≤ r * B)
    {k n : Nat} (hkn : k + 1 ≤ n) :
    cc_base d n (k + 1) 0 ≤ cc_bound B r T d n (k + 1) := by
  have hl := cc_low hr hd hB hT hC (n - (k + 1))
  have hk := Nat.mul_le_mul_left k hB
  have hn := congrArg (fun z => z * (d - 1))
    (show n = k + (n - (k + 1) + 1) by omega)
  simp only [Nat.add_mul, Nat.one_mul] at hn
  rw [Nat.succ_mul] at hl
  unfold cc_base cc_bound
  apply Nat.mul_le_mul_right
  rw [show k + 1 - 1 = k by omega, show n + 1 - (k + 1) = n - (k + 1) + 1 by omega]
  omega

theorem cc_base_join (d x y k i j : Nat) (hx : 0 < x) (hky : k ≤ y) :
    cc_base d (x + y) (k + 1) (i + j) = cc_base d x 1 i + cc_base d y k j := by
  unfold cc_base
  rw [← Nat.add_mul, Nat.add_mul x y, Nat.mul_add 2 i j]
  congr 1
  omega

theorem cc_bound_one (B r T d n : Nat) :
    cc_bound B r T d n 1 = cc_max B r T n * d := by
  simp [cc_bound]

theorem cc_bound_join {B r T d : Nat} (hr : 0 < r) (hB : d - 1 ≤ B)
    (hT : T + d = 2 * (r * B) + 1) {x y k : Nat}
    (hx : 0 < x) (hk : 0 < k) (hky : k ≤ y) :
    cc_max B r T x * d + cc_bound B r T d y k ≤ cc_bound B r T d (x + y) (k + 1) := by
  have hg := cc_gain hr hB hT (x - 1) (y + 1 - k) (by omega)
  rw [show x - 1 + 1 = x by omega, show x - 1 + (y + 1 - k) = x + y + 1 - (k + 1) by omega] at hg
  unfold cc_bound
  rw [← Nat.add_mul, show k + 1 - 1 = k by omega]
  apply Nat.mul_le_mul_right
  have hb : k * B = (k - 1) * B + B := by
    calc
      _ = (k - 1 + 1) * B := congrArg (· * B) (by omega)
      _ = _ := Nat.succ_mul _ _
  omega

theorem cc_bound_peel (B r T d n k : Nat) (hn : 0 < n) :
    cc_bound B r T d n (k + 2) = B * d + cc_bound B r T d (n - 1) (k + 1) := by
  unfold cc_bound
  rw [← Nat.add_mul, show k + 2 - 1 = k + 1 by omega, show k + 1 - 1 = k by omega,
      show n + 1 - (k + 2) = n - 1 + 1 - (k + 1) by omega, Nat.succ_mul k]
  ac_rfl

theorem cc_forward {a b C d B r T : Nat} (hr : 0 < r) (hB : d - 1 ≤ B)
    (hT : T + d = 2 * (r * B) + 1)
    (single : ∀ (len : Nat) (h : Nat → Nat), BatchTank.Cycle a b C len h →
      ∃ m j : Nat, 0 < m ∧ len = m * d ∧
        2 * BatchTank.occupancy h len = cc_base d m 1 j ∧
        2 * BatchTank.occupancy h len ≤ cc_max B r T m * d)
    {k steps A : Nat} (hs : BatchTank.Schedule a b C k steps A) :
    ∃ n j : Nat, k ≤ n ∧ steps = n * d ∧ 2 * A = cc_base d n k j ∧
      2 * A ≤ cc_bound B r T d n k ∧ (k = 0 → n = 0 ∧ A = 0) := by
  induction hs with
  | empty =>
    refine ⟨0, 0, ?_⟩
    simp [cc_base]
  | @cons len k steps total h cyc tail ih =>
    obtain ⟨y, j, hky, hsteps, htotal, hbound, hempty⟩ := ih
    obtain ⟨x, i, hx, hlen, hocc, hmax⟩ := single len h cyc
    refine ⟨x + y, i + j, by omega, ?_, ?_, ?_, by omega⟩
    · rw [hlen, hsteps, Nat.add_mul]
    · rw [Nat.mul_add, hocc, htotal, cc_base_join d x y k i j hx hky]
    · rw [Nat.mul_add]
      by_cases hk : k = 0
      · obtain ⟨hy, ht⟩ := hempty hk
        rw [hy, ht, hk]
        simpa [cc_bound] using hmax
      · exact Nat.le_trans (Nat.add_le_add hmax hbound) (cc_bound_join hr hB hT hx (by omega) hky)

theorem cc_backward {a b C d B r T L J : Nat} (hr : 0 < r) (hd : 2 ≤ d)
    (hJ : B = d - 1 + 2 * J) (hL : 2 * L = d * (d - 1))
    (hT : T + d = 2 * (r * B) + 1) (hC : d ≤ r * B)
    (single : ∀ m i A : Nat, 0 < m → 2 * A = cc_base d m 1 i →
      2 * A ≤ cc_max B r T m * d →
      ∃ h : Nat → Nat, BatchTank.Cycle a b C (m * d) h ∧
        BatchTank.occupancy h (m * d) = A)
    (k n j A : Nat) (hkn : k + 1 ≤ n) (heq : 2 * A = cc_base d n (k + 1) j)
    (hub : 2 * A ≤ cc_bound B r T d n (k + 1)) :
    BatchTank.Schedule a b C (k + 1) (n * d) A := by
  induction k generalizing n j A with
  | zero =>
    rw [cc_bound_one] at hub
    obtain ⟨h, cyc, hocc⟩ := single n j A hkn heq hub
    have hs := BatchTank.Schedule.cons cyc BatchTank.Schedule.empty
    rw [Nat.add_zero, Nat.add_zero, hocc] at hs
    exact hs
  | succ k ih =>
    let i := min j J
    let x := L + d * i
    have hij : i ≤ j := Nat.min_le_left _ _
    have hiJ : i ≤ J := Nat.min_le_right _ _
    have hxeq : 2 * x = cc_base d 1 1 i := by
      rw [cc_base_form, Nat.one_mul, Nat.sub_self, Nat.mul_zero, Nat.zero_mul, Nat.add_zero]
      unfold x
      rw [Nat.mul_add, hL, Nat.mul_assoc]
    have hxb : 2 * x ≤ cc_max B r T 1 * d := by
      rw [hxeq, cc_one hr]
      unfold cc_base
      apply Nat.mul_le_mul_right
      rw [Nat.one_mul]
      omega
    obtain ⟨h, cyc, hocc⟩ := single 1 i x (by omega) hxeq hxb
    have hsplit := cc_base_join d 1 (n - 1) (k + 1) i (j - i) (by omega) (by omega)
    rw [show 1 + (n - 1) = n by omega, show i + (j - i) = j by omega,
        ← hxeq, ← heq] at hsplit
    have hy : 2 * (A - x) = cc_base d (n - 1) (k + 1) (j - i) := by omega
    have hu : 2 * (A - x) ≤ cc_bound B r T d (n - 1) (k + 1) := by
      by_cases hj : j ≤ J
      · rw [hy, show j - i = 0 by unfold i; rw [Nat.min_eq_left hj, Nat.sub_self]]
        exact cc_floor hr hd (by omega) hT hC (by omega)
      · have hsat : 2 * x = B * d := by
          rw [hxeq]
          unfold cc_base
          rw [show i = J from Nat.min_eq_right (by omega), Nat.one_mul, Nat.sub_self, Nat.mul_zero,
              Nat.add_zero, hJ]
        rw [cc_bound_peel B r T d n k (by omega)] at hub
        omega
    have tail := ih (n - 1) (j - i) (A - x) (by omega) hy hu
    have hs := BatchTank.Schedule.cons cyc tail
    rw [← Nat.add_mul, show 1 + (n - 1) = n by omega, hocc, show x + (A - x) = A by omega] at hs
    exact hs

theorem v6c (v6a : (∀ a b : Nat, 0 < a → 0 < b → Nat.gcd a b = 1 →
  let d := a + b
  (∀ q : Nat, 2 * BatchTank.occupancy (fun i => (i * b) % d) (q * d) =
    q * d * (d - 1)) ∧
  (∀ (C len : Nat) (h : Nat → Nat), BatchTank.Cycle a b C len h →
    ∃ m j : Nat, 0 < m ∧ len = m * d ∧
      2 * BatchTank.occupancy h len =
        m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * j ∧
      ∀ i : Nat, i ≤ j →
        ∃ g : Nat → Nat, BatchTank.Cycle a b C len g ∧
          2 * BatchTank.occupancy g len =
            m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * i))) (v6b : (∀ a b r m A : Nat,
  0 < a → 0 < b → Nat.gcd a b = 1 → 0 < r →
  a + b ≤ r * a * b → 0 < m →
  let d := a + b
  let C := r * a * b
  let u := min m r
  (∃ h : Nat → Nat, BatchTank.Cycle a b C (m * d) h ∧
    BatchTank.occupancy h (m * d) = A) ↔
    (∃ j : Nat, 2 * A = m * d * (d - 1) + 2 * (m - 1) * d + 2 * d * j) ∧
    2 * A ≤ u * u * a * b * d + (m - u) * d * (2 * C + 1 - d))) : Claim := by
  intro a b r n k A ha hb hg hr hcap hk hkn
  let d := a + b
  let B := a * b
  let C := r * a * b
  let T := 2 * C + 1 - d
  have hd : 2 ≤ d := by unfold d; omega
  have hC : d ≤ r * B := by
    unfold d B
    rw [← Nat.mul_assoc]
    exact hcap
  have hT : T + d = 2 * (r * B) + 1 := by
    unfold T C B d
    rw [← Nat.mul_assoc r a b]
    omega
  obtain ⟨J, hJ⟩ := cc_parity ha hb hg
  change B = d - 1 + 2 * J at hJ
  have hB : d - 1 ≤ B := by omega
  obtain ⟨hres, hlen⟩ := v6a a b ha hb hg
  have hs (m x : Nat) (hm : 0 < m) :
      (∃ h : Nat → Nat, BatchTank.Cycle a b C (m * d) h ∧
        BatchTank.occupancy h (m * d) = x) ↔
      (∃ j : Nat, 2 * x = cc_base d m 1 j) ∧ 2 * x ≤ cc_max B r T m * d := by
    unfold B
    simp only [cc_base_form, cc_max_form]
    exact v6b a b r m x ha hb hg hr hcap hm
  suffices (BatchTank.Schedule a b C k (n * d) A ↔
      (∃ j : Nat, 2 * A = cc_base d n k j) ∧ 2 * A ≤ cc_bound B r T d n k) by
    unfold B at this
    simp only [cc_base_form, cc_bound_form] at this
    exact this
  constructor
  · intro sched
    have single (len : Nat) (h : Nat → Nat) (cyc : BatchTank.Cycle a b C len h) :
        ∃ m j : Nat, 0 < m ∧ len = m * d ∧
          2 * BatchTank.occupancy h len = cc_base d m 1 j ∧
          2 * BatchTank.occupancy h len ≤ cc_max B r T m * d := by
      obtain ⟨m, i, hm, hl, _, _⟩ := hlen C len h cyc
      change len = m * d at hl
      subst len
      obtain ⟨⟨j, heq⟩, hub⟩ := (hs m (BatchTank.occupancy h (m * d)) hm).mp ⟨h, cyc, rfl⟩
      exact ⟨m, j, hm, rfl, heq, hub⟩
    obtain ⟨m, j, _, hnd, heq, hub, _⟩ := cc_forward hr hB hT single sched
    have hnm : n = m := Nat.eq_of_mul_eq_mul_right (by omega : 0 < d) hnd
    subst m
    exact ⟨⟨j, heq⟩, hub⟩
  · rintro ⟨⟨j, heq⟩, hub⟩
    have hL := hres 1
    rw [Nat.one_mul] at hL
    cases k with
    | zero => omega
    | succ k =>
      exact cc_backward hr hd hJ hL hT hC (fun m i x hm he hu =>
        (hs m x hm).mpr ⟨⟨i, he⟩, hu⟩) k n j A hkn heq hub

theorem solution : Claim := (@v6c (@v6a) (@v6b (@v6a)))

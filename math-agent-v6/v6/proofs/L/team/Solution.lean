import Problem

def v6WindowSum (n : Nat) (w : Nat → Nat) : Nat :=
  RingRoutes.total n fun k =>
    RingRoutes.total n fun i =>
      2 ^ (RingRoutes.total k fun j => w (i + j))

theorem aa_s (n : Nat) (f : Nat → Nat) :
    RingRoutes.total (n+1) f = RingRoutes.total n f + f n := by
  simp [RingRoutes.total, List.range_succ]

theorem aa_z (n : Nat) : RingRoutes.total n (fun _ => 0) = 0 := by
  induction n with
  | zero => rfl
  | succ n ih => rw [aa_s, ih, Nat.add_zero]

theorem aa_add (n : Nat) (f g : Nat → Nat) :
    RingRoutes.total n (fun i => f i + g i) = RingRoutes.total n f + RingRoutes.total n g := by
  induction n with
  | zero => rfl
  | succ n ih => rw [aa_s, aa_s n f, aa_s n g, ih]; omega

theorem aa_mul (n a : Nat) (f : Nat → Nat) :
    RingRoutes.total n (fun i => a * f i) = a * RingRoutes.total n f := by
  induction n with
  | zero => simp [RingRoutes.total]
  | succ n ih => rw [aa_s, aa_s n f, ih, Nat.mul_add]

theorem aa_sh (n : Nat) (f : Nat → Nat) :
    RingRoutes.total n (fun i => f (i+1)) + f 0 = RingRoutes.total n f + f n := by
  induction n with
  | zero => rfl
  | succ n ih => rw [aa_s, aa_s n f]; omega

theorem aa_swap (n k : Nat) (f : Nat → Nat → Nat) :
    RingRoutes.total n (fun i => RingRoutes.total k (f i)) =
    RingRoutes.total k (fun j => RingRoutes.total n (fun i => f i j)) := by
  induction k with
  | zero => exact aa_z n
  | succ k ih => simp only [aa_s, aa_add, ih]

theorem aa_rot (n : Nat) (f : Nat → Nat) (h : f n = f 0) :
    RingRoutes.total n (fun i => f (i+1)) = RingRoutes.total n f := by
  have := aa_sh n f
  omega

theorem aa_const (n a : Nat) : RingRoutes.total n (fun _ => a) = n * a := by
  induction n with
  | zero => simp [RingRoutes.total]
  | succ n ih => rw [aa_s, ih, Nat.succ_mul]

def aa_C (w : Nat → Nat) (k i : Nat) : Nat :=
  RingRoutes.total k fun j => w (i+j)

def aa_F (w : Nat → Nat) (k i : Nat) : Nat := 2 ^ aa_C w k i

def aa_W (n : Nat) (w : Nat → Nat) (k : Nat) : Nat :=
  RingRoutes.total n (aa_F w k)

def aa_D (w : Nat → Nat) (k i : Nat) : Nat :=
  if w i = w (i + k + 1) then 0 else 2 ^ RingRoutes.between w i k

theorem aa_left (w : Nat → Nat) (k i : Nat) :
    aa_C w (k+1) i = aa_C w k (i+1) + w i := by
  have h := aa_sh k (fun j => w (i+j))
  simp only [Nat.add_zero, ← Nat.add_assoc] at h
  unfold aa_C
  rw [aa_s]
  simp only [Nat.add_right_comm i 1]
  exact h.symm

theorem aa_right (w : Nat → Nat) (k i : Nat) :
    aa_C w (k+1) i = aa_C w k i + w (i+k) := by
  exact aa_s k (fun j => w (i+j))

theorem aa_local (w : Nat → Nat) (hw : ∀ i, w i ≤ 1) (k i : Nat) :
    aa_D w k i + 2 * aa_F w (k+2) i + 4 * aa_F w k (i+1) =
      3 * aa_F w (k+1) i + 3 * aa_F w (k+1) (i+1) := by
  have h1 : w i = 0 ∨ w i = 1 := by have := hw i; omega
  have h2 : w (i+k+1) = 0 ∨ w (i+k+1) = 1 := by have := hw (i+k+1); omega
  unfold aa_D aa_F
  rw [aa_right w (k+1) i, aa_left w k i, aa_right w k (i+1)]
  rw [show i + (k+1) = i+k+1 by omega, show i+1+k = i+k+1 by omega]
  change (if w i = w (i+k+1) then 0 else 2 ^ aa_C w k (i+1)) + _ + _ = _
  rcases h1 with h1 | h1 <;> rcases h2 with h2 | h2 <;>
    simp [h1, h2, Nat.pow_succ] <;> omega

theorem aa_period (n : Nat) (w : Nat → Nat) (hw : ∀ i, w (i+n) = w i) (k : Nat) :
    aa_F w k n = aa_F w k 0 := by
  unfold aa_F aa_C
  simp only [Nat.zero_add, Nat.add_comm n, hw]

theorem aa_row (n m : Nat) (w : Nat → Nat) (hw : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total n (aa_D w k) + 2 * aa_W n w (k+2) + 4 * aa_W n w k =
    6 * aa_W n w (k+1) := by
  have h := congrArg (RingRoutes.total n) (funext (aa_local w hw.1 k))
  simp only [aa_add, aa_mul, aa_rot n _ (aa_period n w hw.2.1 k),
    aa_rot n _ (aa_period n w hw.2.1 (k+1))] at h
  unfold aa_W
  omega

theorem aa_telescope (D W : Nat → Nat)
    (h : ∀ k, D k + 2 * W (k+2) + 4 * W k = 6 * W (k+1)) (p : Nat) :
    RingRoutes.total p (fun k => (k+1) * D k) +
      2 * (RingRoutes.total p W + W 0) + 2 * p * W (p+1) =
      (4 * p + 2) * W p := by
  induction p with
  | zero => simp [RingRoutes.total]
  | succ p ih =>
    rw [aa_s, aa_s p W]
    have step := congrArg (fun t => (p+1) * t) (h p)
    grind

theorem aa_full (n m : Nat) (w : Nat → Nat) (hw : RingRoutes.Ring n m w) (i : Nat) :
    aa_C w n i = m := by
  induction i with
  | zero => simpa only [aa_C, Nat.zero_add] using hw.2.2
  | succ i ih =>
    have h := aa_left w n i
    rw [aa_right, hw.2.1 i, ih] at h
    omega

theorem aa_end (n m : Nat) (w : Nat → Nat) (hw : RingRoutes.Ring n m w) :
    aa_W n w n = n * 2 ^ m := by
  change RingRoutes.total n (fun i => 2 ^ aa_C w n i) = n * 2 ^ m
  simp only [aa_full n m w hw, aa_const]

theorem aa_after (n m : Nat) (w : Nat → Nat) (hw : RingRoutes.Ring n m w) :
    aa_W n w (n+1) = 2 ^ m * (n + m) := by
  have e : aa_F w (n+1) = (fun i => 2 ^ m * (1 + w i)) := by
    funext i
    unfold aa_F
    rw [aa_left, aa_full n m w hw, Nat.pow_add]
    have hb : w i = 0 ∨ w i = 1 := by have := hw.1 i; omega
    rcases hb with h | h <;> simp [h]
  unfold aa_W
  rw [e, aa_mul, aa_add n (fun _ => 1) w, aa_const, hw.2.2, Nat.mul_one]

theorem aa_score (n : Nat) (w : Nat → Nat) :
    RingRoutes.score n w =
      RingRoutes.total n (fun k => (k+1) * RingRoutes.total n (aa_D w k)) := by
  have h (i d : Nat) : (if w i = w (i+d+1) then 0 else
      (d+1) * 2 ^ RingRoutes.between w i d) = (d+1) * aa_D w d i := by
    unfold aa_D
    split <;> simp
  unfold RingRoutes.score
  simp only [h]
  rw [aa_swap n n (fun i d => (d+1) * aa_D w d i)]
  simp only [aa_mul]

theorem aa_finish (n m q A : Nat) (hm : m ≤ n)
    (h : A + 2 * n * (q * (n + m)) = (4 * n + 2) * (n * q)) :
    A = 2 * n * (n + 1 - m) * q := by
  have e : n + 1 - m + m = n + 1 := by omega
  have hx := congrArg (fun t => 2 * n * t * q) e
  grind

theorem v6a : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.score n w + 2 * (v6WindowSum n w + n) =
    2 * n * (n + 1 - m) * 2 ^ m) := by
  intro n m w hn hm hw
  have h := aa_telescope (fun k => RingRoutes.total n (aa_D w k)) (aa_W n w)
    (aa_row n m w hw) n
  have hz : aa_W n w 0 = n := by
    change RingRoutes.total n (fun _ => 1) = n
    rw [aa_const, Nat.mul_one]
  rw [hz, aa_end n m w hw, aa_after n m w hw] at h
  rw [aa_score]
  exact aa_finish n m (2^m) _ hm h

theorem bb_s (n : Nat) (f : Nat → Nat) :
    RingRoutes.total (n+1) f = RingRoutes.total n f + f n := by
  simp [RingRoutes.total, List.range_succ]

theorem bb_rel (n : Nat) (f g : Nat → Nat) (P : Nat → Prop)
    (h : ∀ i, i < n → f i ≤ g i ∧ (g i = f i ↔ P i)) :
    RingRoutes.total n f ≤ RingRoutes.total n g ∧
    (RingRoutes.total n g = RingRoutes.total n f ↔ ∀ i, i < n → P i) := by
  induction n with
  | zero => simp [RingRoutes.total]
  | succ n ih =>
    have a := ih (fun i hi => h i (by omega))
    have b := h n (by omega)
    rw [bb_s, bb_s n g]
    refine ⟨by omega, ?_, ?_⟩
    · intro he i hi
      by_cases e : i = n
      · subst i
        exact b.2.mp (by omega)
      · exact a.2.mp (by omega) i (by omega)
    · intro hp
      rw [a.2.mpr (fun i hi => hp i (by omega)), b.2.mpr (hp n (by omega))]

theorem bb_add (n : Nat) (f g : Nat → Nat) :
    RingRoutes.total n (fun i => f i + g i) = RingRoutes.total n f + RingRoutes.total n g := by
  induction n with
  | zero => rfl
  | succ n ih => rw [bb_s, bb_s n f, bb_s n g, ih]; omega

theorem bb_mul (n : Nat) (f : Nat → Nat) (a : Nat) :
    RingRoutes.total n (fun i => f i * a) = RingRoutes.total n f * a := by
  induction n with
  | zero => simp [RingRoutes.total]
  | succ n ih => rw [bb_s, bb_s n f, ih, Nat.add_mul]

theorem bb_const (n a : Nat) :
    RingRoutes.total n (fun _ => a) = n * a := by
  induction n with
  | zero => simp [RingRoutes.total]
  | succ n ih => rw [bb_s, ih, Nat.succ_mul]

theorem bb_rot (n : Nat) (f : Nat → Nat) :
    RingRoutes.total n (fun i => f (i+1)) + f 0 = RingRoutes.total n f + f n := by
  induction n with
  | zero => rfl
  | succ n ih => rw [bb_s, bb_s n f]; omega

theorem bb_window (n m : Nat) (w : Nat → Nat) (hr : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total n (fun i => RingRoutes.total k (fun j => w (i+j))) = k*m := by
  have rot (j : Nat) : RingRoutes.total n (fun i => w (i+j)) = m := by
    induction j with
    | zero => exact hr.2.2
    | succ j ih =>
      have h := bb_rot n (fun i => w (i+j))
      simp only [Nat.zero_add, Nat.add_comm n j, hr.2.1, ih] at h
      have e : (fun i => w (i+j.succ)) = (fun i => w (i+1+j)) := by
        funext i
        congr 1
        omega
      rw [e]
      omega
  induction k with
  | zero => change RingRoutes.total n (fun _ => 0) = 0*m; rw [bb_const, Nat.mul_zero, Nat.zero_mul]
  | succ k ih =>
    simp only [bb_s]
    rw [bb_add, ih, rot, Nat.succ_mul]

theorem bb_aff (q x : Nat) :
    (x+1)*2^q ≤ 2^x + q*2^q ∧
    (2^x + q*2^q = (x+1)*2^q ↔ q ≤ x ∧ x ≤ q+1) := by
  induction q generalizing x with
  | zero =>
    simp only [Nat.pow_zero, Nat.mul_one, Nat.add_zero]
    induction x with
    | zero => decide
    | succ x ih =>
      rw [Nat.pow_succ]
      by_cases h : x = 0
      · subst x; decide
      · omega
  | succ q ih =>
    cases x with
    | zero =>
      have h := Nat.two_pow_pos q
      rw [Nat.succ_mul q]
      simp only [Nat.pow_zero]
      omega
    | succ x =>
      have h := ih x
      rw [Nat.succ_mul (q), Nat.succ_mul (x+1), Nat.pow_succ, Nat.pow_succ,
        ← Nat.mul_assoc, ← Nat.mul_assoc]
      simp only [Nat.succ_mul] at *
      omega

theorem bb_average (n t : Nat) (f : Nat → Nat) (hs : RingRoutes.total n f = t) :
    (n + t%n)*2^(t/n) ≤ RingRoutes.total n (fun i => 2^(f i)) ∧
    (RingRoutes.total n (fun i => 2^(f i)) = (n + t%n)*2^(t/n) ↔
      ∀ i, i < n → t/n ≤ f i ∧ f i ≤ t/n+1) := by
  let q := t/n
  have h := bb_rel n (fun i => (f i+1)*2^q) (fun i => 2^(f i)+q*2^q)
    (fun i => q ≤ f i ∧ f i ≤ q+1) (fun i _ => bb_aff q (f i))
  rw [bb_mul, bb_add, bb_const, hs, Nat.mul_one, bb_add, bb_const] at h
  have e : (t+n)*2^q = (n+t%n)*2^q + n*(q*2^q) := by
    rw [← Nat.mul_assoc n q, ← Nat.add_mul]
    have a : t%n + n*q = t := Nat.mod_add_div t n
    congr 1
    omega
  rw [e] at h
  change (n + t%n)*2^q ≤ RingRoutes.total n (fun i => 2^(f i)) ∧
    (RingRoutes.total n (fun i => 2^(f i)) = (n + t%n)*2^q ↔
      ∀ i, i < n → q ≤ f i ∧ f i ≤ q+1)
  exact ⟨Nat.le_of_add_le_add_right h.1,
    ⟨fun eq => h.2.mp (by rw [eq]), fun hp => Nat.add_right_cancel (h.2.mpr hp)⟩⟩

theorem bb_bounds (n t : Nat) (f : Nat → Nat) (hn : 0 < n) (hs : RingRoutes.total n f = t) :
    (∀ i, i < n → t/n ≤ f i ∧ f i ≤ t/n+1) ↔
    (∀ i, i < n → f i*n < t+n ∧ t < f i*n+n) := by
  let q := t/n
  have a : t%n + q*n = t := by rw [Nat.mul_comm q n]; exact Nat.mod_add_div t n
  have b := Nat.mod_lt t hn
  change (∀ i, i < n → q ≤ f i ∧ f i ≤ q+1) ↔ _
  constructor
  · intro h i hi
    have lo := Nat.mul_le_mul_right n (h i hi).1
    have up := Nat.mul_le_mul_right n (h i hi).2
    rw [Nat.succ_mul] at up
    by_cases hz : t%n = 0
    · have eq : RingRoutes.total n f = RingRoutes.total n (fun _ => q) := by
        rw [hs, bb_const, Nat.mul_comm n q]
        omega
      have hq := (bb_rel n (fun _ => q) f (fun j => f j = q)
        (fun j hj => ⟨(h j hj).1, Iff.rfl⟩)).2.mp eq i hi
      rw [hq]
      omega
    · omega
  · intro h i hi
    have c := h i hi
    constructor
    · apply Classical.byContradiction
      intro he
      have h' := Nat.mul_le_mul_right n (show f i+1 ≤ q by omega)
      rw [Nat.succ_mul] at h'
      omega
    · apply Classical.byContradiction
      intro he
      have h' := Nat.mul_le_mul_right n (show q+1+1 ≤ f i by omega)
      rw [Nat.succ_mul, Nat.succ_mul] at h'
      omega

theorem v6b : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.benchmark n m ≤ v6WindowSum n w ∧
    (v6WindowSum n w = RingRoutes.benchmark n m ↔
      ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n)) := by
  intro n m w hn _ hr
  unfold RingRoutes.benchmark v6WindowSum
  let f := fun k i => RingRoutes.total k (fun j => w (i+j))
  have h := bb_rel n (fun k => (n + (k*m)%n)*2^((k*m)/n))
    (fun k => RingRoutes.total n (fun i => 2^(f k i)))
    (fun k => ∀ i, i < n → f k i*n < k*m+n ∧ k*m < f k i*n+n)
    (by
      intro k _
      have hs := bb_window n m w hr k
      have h1 := bb_average n (k*m) (f k) hs
      exact ⟨h1.1, h1.2.trans (bb_bounds n (k*m) (f k) hn hs)⟩)
  exact ⟨h.1, h.2.trans ⟨fun e i k hi hk => e k hk i hi, fun e k hk i hi => e i k hi hk⟩⟩

theorem cc_succ (w : Nat → Nat) (i : Nat) :
    RingRoutes.total (i+1) w = RingRoutes.total i w + w i := by
  simp [RingRoutes.total, List.range_succ]

theorem cc_add (w : Nat → Nat) (i k : Nat) :
    RingRoutes.total (i+k) w = RingRoutes.total i w +
      RingRoutes.total k (fun j => w (i+j)) := by
  induction k with
  | zero => simp [RingRoutes.total]
  | succ k ih =>
    rw [← Nat.add_assoc, cc_succ, ih, cc_succ, Nat.add_assoc]

theorem cc_max (f : Nat → Nat) (n : Nat) (h : 0 < n) :
    ∃ t, t < n ∧ ∀ i, i < n → f i ≤ f t := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases hn : n = 0
    · subst n
      exact ⟨0, by omega, fun i hi => by have : i = 0 := by omega
                                         simp [this]⟩
    obtain ⟨t, ht, hs⟩ := ih (by omega)
    by_cases hf : f t ≤ f n
    · refine ⟨n, by omega, ?_⟩
      intro i hi
      by_cases he : i = n
      · simp [he]
      · exact Nat.le_trans (hs i (by omega)) hf
    · refine ⟨t, by omega, ?_⟩
      intro i hi
      by_cases he : i = n
      · rw [he]
        omega
      · exact hs i (by omega)

theorem cc_floor (n m b i p : Nat) (hn : 0 < n)
    (h1 : p*n ≤ i*m+b) (h2 : i*m+b < p*n+n) :
    (i*m+b)/n = p := by
  have ha := Nat.mod_add_div (i*m+b) n
  have hb := Nat.mod_lt (i*m+b) hn
  rw [Nat.mul_comm n] at ha
  by_cases h : (i*m+b)/n < p
  · have hh := Nat.mul_le_mul_right n (Nat.succ_le_of_lt h)
    rw [Nat.succ_mul] at hh
    omega
  by_cases hh : p < (i*m+b)/n
  · have hg := Nat.mul_le_mul_right n (Nat.succ_le_of_lt hh)
    rw [Nat.succ_mul] at hg
    omega
  omega

theorem cc_compare (n m : Nat) (w : Nat → Nat)
    (h : ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n)
    (i j : Nat) (hi : i < n) (hj : j < n) :
    RingRoutes.total i w * n + j * m < RingRoutes.total j w * n + i * m + n := by
  rcases Nat.le_total i j with hij | hji
  · obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le hij
    have hk := (h i k hi (by omega)).2
    rw [cc_add w, Nat.add_mul, Nat.add_mul]
    omega
  · obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le hji
    have hk := (h j k hj (by omega)).1
    rw [cc_add w, Nat.add_mul, Nat.add_mul]
    omega

theorem cc_extend (n m b : Nat) (w : Nat → Nat)
    (hn : 0 < n) (hr : RingRoutes.Ring n m w)
    (base : ∀ i, i < n → RingRoutes.total i w * n ≤ i*m+b ∧
      i*m+b < RingRoutes.total i w * n + n) :
    ∀ i, RingRoutes.total i w * n ≤ i*m+b ∧
      i*m+b < RingRoutes.total i w * n + n := by
  have hp : ∀ k, RingRoutes.total (n+k) w = m + RingRoutes.total k w := by
    intro k
    have he : (fun j => w (n+j)) = w := by
      funext j
      rw [Nat.add_comm, hr.2.1]
    rw [cc_add, he, hr.2.2]
  intro i
  induction i using Nat.strongRecOn with
  | ind i ih =>
    by_cases hi : i < n
    · exact base i hi
    obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le (Nat.le_of_not_gt hi)
    have hk := ih k (by omega)
    rw [hp, Nat.add_mul, Nat.add_mul, Nat.mul_comm m n]
    omega

theorem cc_forward (n m : Nat) (w : Nat → Nat)
    (hn : 0 < n) (hr : RingRoutes.Ring n m w)
    (h : ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n) :
    ∃ b : Nat, b < n ∧ ∀ i : Nat,
        w i = ((i + 1) * m + b) / n - (i * m + b) / n := by
  obtain ⟨t, ht, hmax⟩ := cc_max (fun i => RingRoutes.total i w * n - i * m) n hn
  let b := RingRoutes.total t w * n - t * m
  have hb : b < n := by
    have ht0 := cc_compare n m w h t 0 ht hn
    have hz : RingRoutes.total 0 w = 0 := by simp [RingRoutes.total]
    rw [hz, Nat.zero_mul, Nat.zero_mul] at ht0
    unfold b
    omega
  have base : ∀ i, i < n → RingRoutes.total i w * n ≤ i*m+b ∧
      i*m+b < RingRoutes.total i w * n + n := by
    intro i hi
    have hti := cc_compare n m w h t i ht hi
    have hi0 := cc_compare n m w h 0 i hn hi
    rw [Nat.zero_mul] at hi0
    have hm : RingRoutes.total i w * n - i * m ≤ b := hmax i hi
    unfold b at *
    omega
  have hall : ∀ i, (i*m+b)/n = RingRoutes.total i w := by
    intro i
    obtain ⟨hl, hu⟩ := cc_extend n m b w hn hr base i
    exact cc_floor n m b i _ hn hl hu
  refine ⟨b, hb, ?_⟩
  intro i
  rw [hall, hall, cc_succ]
  omega

theorem cc_backward (n m : Nat) (w : Nat → Nat)
    (hn : 0 < n) (b : Nat)
    (hw : ∀ i : Nat, w i = ((i + 1) * m + b) / n - (i * m + b) / n) :
    ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n := by
  intro i k hi hk
  clear hi hk
  have hs : (i*m+b)/n + RingRoutes.total k (fun j => w (i + j)) =
      ((i+k)*m+b)/n := by
    induction k with
    | zero => simp [RingRoutes.total]
    | succ k ih =>
      rw [cc_succ, ← Nat.add_assoc, ih, hw, ← Nat.add_assoc]
      have hle : ((i+k)*m+b)/n ≤ ((i+k+1)*m+b)/n := by
        apply Nat.div_le_div_right
        rw [Nat.succ_mul]
        omega
      omega
  have hs' := congrArg (fun a => a * n) hs
  dsimp only at hs'
  rw [Nat.add_mul] at hs'
  have h1 := Nat.mod_add_div (i*m+b) n
  have h2 := Nat.mod_add_div ((i+k)*m+b) n
  rw [Nat.mul_comm n] at h1 h2
  have h3 := Nat.mod_lt (i*m+b) hn
  have h4 := Nat.mod_lt ((i+k)*m+b) hn
  rw [Nat.add_mul i k m] at hs' h2 h4
  omega

theorem v6c (v6a : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.score n w + 2 * (v6WindowSum n w + n) =
    2 * n * (n + 1 - m) * 2 ^ m)) (v6b : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.benchmark n m ≤ v6WindowSum n w ∧
    (v6WindowSum n w = RingRoutes.benchmark n m ↔
      ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n))) : Claim := by
  intro n m w hn hm hr
  dsimp only
  have hid := v6a n m w hn hm hr
  obtain ⟨hle, heq⟩ := v6b n m w hn hm hr
  refine ⟨by omega, ?_⟩
  constructor
  · intro h
    exact cc_forward n m w hn hr (heq.mp (by omega))
  · rintro ⟨b, _, hw⟩
    have := heq.mpr (cc_backward n m w hn b hw)
    omega

theorem solution : Claim := (@v6c (@v6a) (@v6b))

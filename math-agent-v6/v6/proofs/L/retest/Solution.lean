import Problem

def v6WindowSum (n : Nat) (w : Nat → Nat) : Nat :=
  RingRoutes.total n fun k =>
    RingRoutes.total n fun i =>
      2 ^ (RingRoutes.total k fun j => w (i + j))

theorem ts (k : Nat) (f : Nat → Nat) :
    RingRoutes.total (k+1) f = RingRoutes.total k f + f k := by
  simp [RingRoutes.total, List.range_succ]

theorem tz (f : Nat → Nat) : RingRoutes.total 0 f = 0 := by rfl

theorem ta (k : Nat) (f g : Nat → Nat) :
    RingRoutes.total k (fun i => f i + g i) = RingRoutes.total k f + RingRoutes.total k g := by
  induction k with
  | zero => rfl
  | succ k ih => simp only [ts, ih]; omega

theorem tm (k a : Nat) (f : Nat → Nat) :
    RingRoutes.total k (fun i => a * f i) = a * RingRoutes.total k f := by
  induction k with
  | zero => simp [tz]
  | succ k ih => simp only [ts, ih, Nat.mul_add]

theorem tc (k a : Nat) : RingRoutes.total k (fun _ => a) = k * a := by
  induction k with
  | zero => simp [tz]
  | succ k ih => simp only [ts, ih, Nat.succ_mul]

theorem tf (k : Nat) (f : Nat → Nat) :
    RingRoutes.total (k+1) f = f 0 + RingRoutes.total k (fun i => f (i+1)) := by
  induction k with
  | zero => simp [ts, tz]
  | succ k ih =>
    rw [ts, ih, ts k]
    omega

theorem rot {n : Nat} (f : Nat → Nat) (h : ∀ i, f (i+n) = f i) (k : Nat) :
    RingRoutes.total n (fun i => f (k+i)) = RingRoutes.total n f := by
  induction k with
  | zero => simp
  | succ k ih =>
    have e := tf n (fun i => f (k+i))
    rw [ts, ih, h, Nat.add_zero] at e
    simp only [Nat.succ_add, Nat.add_succ] at e ⊢
    omega

theorem swap (n k : Nat) (f : Nat → Nat → Nat) :
    RingRoutes.total k (fun j => RingRoutes.total n (fun i => f i j)) =
      RingRoutes.total n (fun i => RingRoutes.total k (f i)) := by
  induction k with
  | zero => simp [tz,tc]
  | succ k ih => simp only [ts k,ih,ta]

def W (w : Nat → Nat) (i k : Nat) := RingRoutes.total k fun j => w (i+j)
def F (n : Nat) (w : Nat → Nat) (k : Nat) := RingRoutes.total n fun i => 2 ^ W w i k
def R (w : Nat → Nat) (i k : Nat) :=
  if w i = w (i+k+1) then 0 else (k+1)*2^RingRoutes.between w i k
def S (n : Nat) (w : Nat → Nat) (k : Nat) := RingRoutes.total n fun i => R w i k

theorem wf (w : Nat → Nat) (i k : Nat) : W w i (k+1) = w i + W w (i+1) k := by
  unfold W
  rw [tf]
  simp only [Nat.add_zero,Nat.succ_add,Nat.add_succ]

theorem ws (w : Nat → Nat) (i k : Nat) : W w i (k+1) = W w i k + w (i+k) := ts k _

theorem wr {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total n (fun i => 2^W w (i+1) k) = F n w k := by
  simp only [Nat.add_comm _ 1]
  apply rot (fun i => 2 ^ W w i k)
  intro i
  simp only [W, Nat.add_right_comm i n, hw.2.1]

theorem localR {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (i k : Nat) :
    R w i k + (k+1)*(2*2^W w i (k+2) + 4*2^W w (i+1) k) =
    (k+1)*(3*2^W w i (k+1) + 3*2^W w (i+1) (k+1)) := by
  unfold R
  change (if w i = w (i+k+1) then 0 else (k+1)*2^W w (i+1) k) + _ = _
  rw [ws w i (k+1),wf w i k,ws w (i+1) k,Nat.succ_add i k,Nat.add_succ i k]
  have a := hw.1 i
  have b := hw.1 (i+k+1)
  rcases show w i = 0 ∨ w i = 1 by omega with x|x <;>
    rcases show w (i+k+1) = 0 ∨ w (i+k+1) = 1 by omega with y|y <;>
    simp [x,y,Nat.pow_add,Nat.mul_add,Nat.mul_assoc] <;> grind

theorem stepR {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (k : Nat) :
    S n w k + (k+1)*(2*F n w (k+2) + 4*F n w k) =
    (k+1)*(3*F n w (k+1) + 3*F n w (k+1)) := by
  have e := congrArg (RingRoutes.total n) (funext (fun i => localR hw i k))
  simp only [ta,tm,wr hw] at e
  exact e

theorem telescope {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total k (S n w) + 2*(RingRoutes.total k (F n w) + F n w 0) +
    2*k*F n w (k+1) = (4*k+2)*F n w k := by
  induction k with
  | zero => simp [tz]
  | succ k ih =>
    rw [ts,ts k]
    have e := stepR hw k
    simp only [Nat.add_mul,Nat.mul_add,Nat.mul_left_comm k 2,Nat.mul_left_comm k 3,
      Nat.mul_left_comm k 4,Nat.mul_assoc, Nat.one_mul,Nat.mul_one] at e ih ⊢
    rw [show k+1+1 = k+2 from rfl]
    omega

theorem wn {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (i : Nat) :
    W w i n = m := (rot w hw.2.1 i).trans hw.2.2

theorem v6a (n m : Nat) (w : Nat → Nat) (hn : 0<n) (hm : m≤n) (hw : RingRoutes.Ring n m w) :
  RingRoutes.score n w + 2 * (v6WindowSum n w + n) =
    2 * n * (n + 1 - m) * 2 ^ m := by
  have f0 : F n w 0 = n := by simp [F,W,tz,tc]
  have fn : F n w n = n*2^m := by simp [F,wn hw,tc]
  have f1 : F n w (n+1) = (n+m)*2^m := by
    have e : ∀ i, 2^W w i (n+1) = 2^m*(1+w i) := by
      intro i
      rw [ws,wn hw,hw.2.1,Nat.pow_add]
      have a := hw.1 i
      rcases show w i = 0 ∨ w i = 1 by omega with h|h <;> simp [h]
    simp [F,e,tm,ta,tc,hw.2.2]
    exact Nat.mul_comm _ _
  have h := telescope hw n
  rw [f0,fn,f1] at h
  have s : RingRoutes.score n w = RingRoutes.total n (S n w) := (swap n n (R w)).symm
  rw [s]
  change RingRoutes.total n (S n w) + 2*(RingRoutes.total n (F n w)+n) = _
  have e : n+1-m+m = n+1 := by omega
  generalize n+1-m = t at e ⊢
  grind

theorem totalLe (f g : Nat → Nat) (h : ∀ i, f i ≤ g i) (n : Nat) :
  RingRoutes.total n f ≤ RingRoutes.total n g ∧
  (RingRoutes.total n f = RingRoutes.total n g ↔ ∀ i, i<n → f i = g i) := by
  induction n with
  | zero => simp [tz]
  | succ n ih =>
    rw [ts,ts]
    have hn := h n
    refine ⟨by omega, ?_⟩
    constructor
    · intro e i hi
      by_cases he : i=n
      · subst i; omega
      exact ih.2.mp (by omega) i (by omega)
    · intro hh
      rw [hh n (by omega),ih.2.mpr (fun i hi => hh i (by omega))]

theorem pbound (d : Nat) : d+1 ≤ 2^d ∧ (d+1 = 2^d ↔ d ≤ 1) := by
  induction d with
  | zero => simp
  | succ d ih => rw [Nat.pow_succ]; omega

theorem tangent (q x : Nat) :
  2^q*(x+1) ≤ 2^x+2^q*q ∧
  (2^q*(x+1) = 2^x+2^q*q ↔ q ≤ x ∧ x ≤ q+1) := by
  have p : 0 < 2^x := Nat.pow_pos (by decide)
  have r : 0 < 2^q := Nat.pow_pos (by decide)
  by_cases h : x<q
  · have a := Nat.mul_le_mul_left (2^q) (show x+1≤q by omega)
    omega
  obtain ⟨d,rfl⟩ := Nat.exists_eq_add_of_le (show q ≤ x by omega)
  rw [Nat.pow_add, Nat.add_assoc, Nat.mul_add]
  have a := Nat.mul_le_mul_left (2^q) (pbound d).1
  have b : 2^q*(d+1) = 2^q*2^d ↔ d+1=2^d := by
    exact ⟨Nat.eq_of_mul_eq_mul_left r, congrArg _⟩
  have c := (pbound d).2
  omega

theorem wtotal {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total n (fun i => W w i k) = k*m := by
  unfold W
  rw [← swap n k (fun i j => w (i+j))]
  have e : ∀ j, RingRoutes.total n (fun i => w (i+j)) = m := by
    intro j
    simp only [Nat.add_comm _ j]
    exact wn hw j
  simp only [e,tc]

def B (n m k : Nat) := (n + (k * m) % n) * 2 ^ ((k * m) / n)

theorem bstep {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (k : Nat) :
    B n m k ≤ F n w k ∧ (B n m k = F n w k ↔
      ∀ i, i<n → k*m/n ≤ W w i k ∧ W w i k ≤ k*m/n+1) := by
  let q := k*m/n
  have h := totalLe (fun i => 2^q*(W w i k+1)) (fun i => 2^W w i k+2^q*q)
    (fun i => (tangent q (W w i k)).1) n
  have t (x : Nat) := (tangent q x).2
  simp only [tm,ta,tc,wtotal hw,Nat.mul_one,t] at h
  have e : 2^q*(k*m+n) = B n m k + n*(2^q*q) := by
    have a : n*q+k*m%n=k*m := Nat.div_add_mod (k*m) n
    change _ = (n+k*m%n)*2^q + _
    grind
  rw [e,Nat.mul_left_comm n (2^q) q] at h
  change B n m k + _ ≤ F n w k + _ ∧ (B n m k + _ = F n w k + _ ↔ _) at h
  exact ⟨Nat.le_of_add_le_add_right h.1, ⟨fun a => h.2.mp (congrArg (· + _) a),
      fun a => Nat.add_right_cancel (h.2.mpr a)⟩⟩

def Balanced (n m : Nat) (w : Nat → Nat) :=
   ∀ k, k<n → ∀ i, i<n → k*m/n ≤ W w i k ∧ W w i k ≤ k*m/n+1

theorem v6b {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) :
    RingRoutes.benchmark n m ≤ v6WindowSum n w ∧
    (RingRoutes.benchmark n m = v6WindowSum n w ↔ Balanced n m w) := by
  have e := totalLe (B n m) (F n w) (fun k => (bstep hw k).1) n
  exact ⟨e.1, ⟨fun h k hk => (bstep hw k).2.mp (e.2.mp h k hk),
     fun h => e.2.mpr (fun k hk => (bstep hw k).2.mpr (h k hk))⟩⟩

theorem psplit (w : Nat → Nat) (i k : Nat) :
    RingRoutes.total (i+k) w = RingRoutes.total i w + W w i k := by
  induction k with
  | zero => simp [W,tz]
  | succ k ih =>
    rw [Nat.add_succ,ts,ih,ws,Nat.add_assoc]

theorem pcycle {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w) (i : Nat) :
    RingRoutes.total (i+n) w = RingRoutes.total i w + m := by
  rw [psplit,wn hw]

theorem directed {n m : Nat} {w : Nat → Nat} (hn : 0<n)
    (bal : Balanced n m w) (i k : Nat) (hi : i<n) (hk : k<n) :
    RingRoutes.total i w*n + (i+k)*m <
    RingRoutes.total (i+k) w*n + i*m + n := by
  have a := (bal k hk i hi).1
  have b : k*m < (W w i k + 1)*n :=
     (Nat.div_lt_iff_lt_mul hn).mp (by omega)
  rw [psplit,Nat.add_mul,Nat.add_mul]
  rw [Nat.add_mul,Nat.one_mul] at b
  omega

theorem pairs {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w)
    (hn : 0<n) (bal : Balanced n m w) (i j : Nat) (hi : i<n) (hj : j<n) :
    RingRoutes.total i w*n + j*m <
    RingRoutes.total j w*n + i*m + n := by
  by_cases a : i ≤ j
  · obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le a
    exact directed hn bal i k hi (by omega)
  have h := directed hn bal i (j+n-i) hi (by omega)
  rw [show i+(j+n-i)=j+n by omega,pcycle hw,Nat.add_mul,Nat.add_mul,Nat.mul_comm m n] at h
  omega

theorem maxP (w : Nat → Nat) (n m t : Nat) :
   ∃ i, i ≤ t ∧ ∀ j, j ≤ t →
    RingRoutes.total j w*n + i*m ≤ RingRoutes.total i w*n + j*m := by
  induction t with
  | zero =>
    refine ⟨0,by omega,?_⟩
    intro j hj
    rw [show j=0 by omega]; omega
  | succ t ih =>
    obtain ⟨i,hi,h⟩ := ih
    by_cases a : RingRoutes.total (t+1) w*n + i*m ≤ RingRoutes.total i w*n + (t+1)*m
    · refine ⟨i,by omega,?_⟩
      intro j hj
      by_cases b : j=t+1
      · subst j; exact a
      exact h j (by omega)
    · refine ⟨t+1,by omega,?_⟩
      intro j hj
      by_cases b : j=t+1
      · subst j; omega
      have e := h j (by omega)
      omega

theorem divP {n : Nat} (hn : 0<n) (x y : Nat) :
    x/n = y ↔ y*n ≤ x ∧ x < y*n+n := by
  have l : y ≤ x/n ↔ y*n ≤ x := Nat.le_div_iff_mul_le hn
  have r : x/n < y+1 ↔ x < (y+1)*n := Nat.div_lt_iff_lt_mul hn
  rw [Nat.add_mul,Nat.one_mul] at r
  omega

theorem extendP {n m b : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w)
    (hn : 0<n) (hb : ∀ i, i<n → (i*m+b)/n = RingRoutes.total i w) (i : Nat) :
    (i*m+b)/n = RingRoutes.total i w := by
  induction i using Nat.strongRecOn with
  | ind i ih =>
    by_cases h : i<n
    · exact hb i h
    have hh : n ≤ i := by omega
    obtain ⟨k, rfl⟩ := Nat.exists_eq_add_of_le hh
    have e := (divP hn _ _).mp (ih k (by omega))
    rw [Nat.add_comm n k, pcycle hw,divP hn,Nat.add_mul,Nat.add_mul,Nat.mul_comm m n]
    omega

theorem mechanical {n m : Nat} {w : Nat → Nat} (hw : RingRoutes.Ring n m w)
    (hn : 0<n) (bal : Balanced n m w) :
    ∃ b : Nat, b < n ∧ ∀ i : Nat,
        w i = ((i + 1) * m + b) / n - (i * m + b) / n := by
  obtain ⟨i,hi,h⟩ := maxP w n m (n-1)
  have h0 := h 0 (by omega)
  have e0 := pairs hw hn bal i 0 (by omega) hn
  simp only [tz,Nat.zero_mul,Nat.zero_add,Nat.add_zero] at h0 e0
  let b := RingRoutes.total i w*n - i*m
  have hb : ∀ j, j<n → (j*m+b)/n = RingRoutes.total j w := by
    intro j hj
    have l := h j (by omega)
    have u := pairs hw hn bal i j (by omega) hj
    apply (divP hn _ _).mpr
    unfold b
    omega
  refine ⟨b,by unfold b; omega,?_⟩
  intro j
  rw [extendP hw hn hb, extendP hw hn hb,ts]
  omega

theorem formulaWindow {n m b : Nat} {w : Nat → Nat} (hn : 0<n)
    (hf : ∀ i : Nat, w i = ((i+1)*m+b)/n - (i*m+b)/n) (i k : Nat) :
    ((i+k)*m+b)/n = (i*m+b)/n + W w i k := by
  induction k with
  | zero => simp [W,tz]
  | succ k ih =>
    have a : ((i+k)*m+b)/n ≤ ((i+k+1)*m+b)/n := by
      apply Nat.div_le_div_right
      rw [Nat.add_mul (i+k)]
      omega
    rw [show i+k.succ = i+k+1 from rfl,ws,hf]
    omega

theorem balancedOfFormula {n m b : Nat} {w : Nat → Nat} (hn : 0<n)
    (hf : ∀ i : Nat, w i = ((i+1)*m+b)/n - (i*m+b)/n) :
    Balanced n m w := by
  intro k hk i hi
  have l := (divP hn (i*m+b) ((i*m+b)/n)).mp rfl
  have u := (divP hn _ _).mp (formulaWindow hn hf i k)
  rw [Nat.add_mul,Nat.add_mul] at u
  have a : k*m < (W w i k+1)*n := by
    rw [Nat.add_mul,Nat.one_mul]
    omega
  have q := (Nat.div_lt_iff_lt_mul hn).mpr a
  have z := (divP hn (k*m) (k*m/n)).mp rfl
  have r : W w i k < k*m/n+2 := by
    apply Nat.lt_of_mul_lt_mul_right (a := n)
    rw [Nat.add_mul,Nat.two_mul]
    omega
  omega

theorem solution : Claim := by
  intro n m w hn hm hw
  dsimp only
  have a := v6a n m w hn hm hw
  obtain ⟨l, e⟩ := v6b hw
  refine ⟨by omega,?_⟩
  constructor
  · intro h
    exact mechanical hw hn (e.mp (by omega))
  · rintro ⟨b,hb,hf⟩
    have u := e.mpr (balancedOfFormula hn hf)
    omega

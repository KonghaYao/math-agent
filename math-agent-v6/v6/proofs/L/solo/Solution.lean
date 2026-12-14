import Problem

def v6WindowSum (n : Nat) (w : Nat → Nat) : Nat :=
  RingRoutes.total n fun k =>
    RingRoutes.total n fun i =>
      2 ^ (RingRoutes.total k fun j => w (i + j))

theorem rs (n : Nat) (f : Nat → Nat) : RingRoutes.total (n+1) f = RingRoutes.total n f + f n := by
  simp [RingRoutes.total,List.range_succ]
theorem rz (f : Nat → Nat) : RingRoutes.total 0 f = 0 := rfl
theorem ra (n : Nat) (f g : Nat → Nat) :
    RingRoutes.total n (fun i => f i + g i) = RingRoutes.total n f + RingRoutes.total n g := by
  induction n with
  | zero => rfl
  | succ n ih => rw [rs,ih,rs,rs]; omega
theorem rm (n a : Nat) (f : Nat → Nat) :
    RingRoutes.total n (fun i => a * f i) = a * RingRoutes.total n f := by
  induction n with
  | zero => simp [rz]
  | succ n ih => rw [rs,ih,rs,Nat.mul_add]
theorem rc (n a : Nat) : RingRoutes.total n (fun _ => a) = n*a := by
  induction n with
  | zero => simp [rz]
  | succ n ih => rw [rs,ih,Nat.succ_mul]
theorem rx (n k : Nat) (f : Nat → Nat → Nat) :
    RingRoutes.total n (fun i => RingRoutes.total k (f i)) =
    RingRoutes.total k (fun j => RingRoutes.total n (fun i => f i j)) := by
  induction k with
  | zero => simp [rz,rc]
  | succ k ih => simp only [rs,ra,ih]
theorem catT (n k : Nat) (f : Nat → Nat) :
    RingRoutes.total (n+k) f = RingRoutes.total n f + RingRoutes.total k (fun j => f (n+j)) := by
  induction k with
  | zero => simp [rz]
  | succ k ih => rw [← Nat.add_assoc,rs,ih,rs,Nat.add_assoc]
theorem rot (n : Nat) (f : Nat → Nat) (p : ∀ i, f (i+n)=f i) (k : Nat) :
    RingRoutes.total n (fun i => f (k+i)) = RingRoutes.total n f := by
  have h := catT k n f
  rw [Nat.add_comm k n,catT] at h
  simp only [Nat.add_comm n,p] at h
  change RingRoutes.total n f + RingRoutes.total k f = RingRoutes.total k f + _ at h
  exact (Nat.add_left_cancel ((Nat.add_comm (RingRoutes.total k f) _).trans h)).symm
def win (w : Nat → Nat) (i k : Nat) := RingRoutes.total k (fun j => w (i+j))
theorem wc (w : Nat → Nat) (i k : Nat) : RingRoutes.total (i+k) w = RingRoutes.total i w + win w i k := catT i k w
theorem wr (w : Nat → Nat) (i k : Nat) : win w i (k+1) = win w i k + w (i+k) := rs k _
theorem wl (w : Nat → Nat) (i k : Nat) : win w i (k+1) = w i + win w (i+1) k := by
  have h := wc w i (k+1)
  rw [show i+(k+1)=i+1+k by omega,wc w (i+1),rs] at h
  omega
def W (w : Nat → Nat) (i k : Nat) : Nat := 2 ^ win w i k
def F (n : Nat) (w : Nat → Nat) (k : Nat) := RingRoutes.total n (fun i => W w i k)
def R (w : Nat → Nat) (i d : Nat) : Nat :=
  if w i = w (i+d+1) then 0 else (d+1)*2^RingRoutes.between w i d
theorem pointR (w : Nat → Nat) (p : ∀ i, w i ≤ 1) (i d : Nat) :
    R w i d + (d+1)*(2*W w i (d+1+1)+4*W w (i+1) d) =
    (d+1)*(3*W w i (d+1)+3*W w (i+1) (d+1)) := by
  unfold R W
  rw [wl w i (d+1), wl w i d, wr w (i+1) d,show i+1+d=i+d+1 by omega]
  change (if w i = w (i+d+1) then 0 else (d+1)*2^win w (i+1) d) + _ = _
  have a := p i
  have b := p (i+d+1)
  rcases (show w i = 0 ∨ w i = 1 by omega) with e|e <;>
    rcases (show w (i+d+1)=0 ∨ w (i+d+1)=1 by omega) with g|g <;>
    simp [e,g,Nat.pow_add] <;> grind
theorem stepR (n m : Nat) (w : Nat → Nat) (h : RingRoutes.Ring n m w) (d : Nat) :
    RingRoutes.total n (fun i => R w i d) + (d+1)*(2*F n w (d+1+1)+4*F n w d) =
    (d+1)*(6*F n w (d+1)) := by
  have t := congrArg (RingRoutes.total n) (funext (fun i => pointR w h.1 i d))
  have sh (k : Nat) : RingRoutes.total n (fun i => W w (i+1) k) = F n w k := by
    have u := rot n (fun i => W w i k) (by
      intro i
      unfold W win
      simp only [show ∀ j, i+n+j=i+j+n from fun j => by omega,h.2.1]) 1
    simp only [Nat.add_comm 1] at u
    exact u
  simp only [ra,rm,sh] at t
  unfold F at *
  grind
theorem teles (G A : Nat → Nat) (e : ∀ d, A d + (d+1)*(2*G (d+1+1)+4*G d) =
    (d+1)*(6*G (d+1))) (n : Nat) :
    RingRoutes.total n A + 2*(RingRoutes.total n G + G 0) + 2*n*G (n+1) =
    (4*n+2)*G n := by
  induction n with
  | zero => simp [rz]
  | succ n ih =>
    rw [rs,rs]
    have hh := e n
    grind
theorem v6a : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.score n w + 2 * (v6WindowSum n w + n) =
    2 * n * (n + 1 - m) * 2 ^ m) := by
  intro n m w hn hm h
  have rotW (i : Nat) : win w i n = m := (rot n w h.2.1 i).trans h.2.2
  have f0 : F n w 0 = n := by
    simp [F,W,win,rz,rc]
  have fn : F n w n = n*2^m := by
    simp only [F,W,rotW,rc]
  have fn1 : F n w (n+1) = 2^m*(n+m) := by
    have l (i : Nat) : W w i (n+1) = 2^m*(1+w i) := by
      unfold W
      rw [wr,rotW,h.2.1,Nat.pow_add]
      have hi := h.1 i
      rcases (show w i = 0 ∨ w i = 1 by omega) with e|e <;> simp [e]
    simp [F,l,rm,ra,rc,h.2.2]
  have t := teles (F n w) (fun d => RingRoutes.total n (fun i => R w i d)) (stepR n m w h) n
  rw [f0,fn,fn1] at t
  have exc : RingRoutes.score n w =
      RingRoutes.total n (fun d => RingRoutes.total n (fun i => R w i d)) := rx n n (R w)
  rw [exc]
  change _ + 2*(RingRoutes.total n (F n w) + n) = _
  have z := Nat.sub_add_cancel (show m ≤ n+1 by omega)
  have u := congrArg (fun x => 2*n*x*2^m) z
  dsimp at u
  grind
theorem sumLe (n : Nat) (f g : Nat → Nat) (l : ∀ i, i < n → f i ≤ g i) :
    RingRoutes.total n f ≤ RingRoutes.total n g ∧
    (RingRoutes.total n f = RingRoutes.total n g ↔ ∀ i, i < n → f i = g i) := by
  induction n with
  | zero => simp [rz]
  | succ n ih =>
    obtain ⟨a,b⟩ := ih (fun i hi => l i (by omega))
    have c := l n (by omega)
    rw [rs,rs]
    refine ⟨by omega, ?_, ?_⟩
    · intro eq i hi
      by_cases ii : i = n
      · subst i; omega
      · exact b.mp (by omega) i (by omega)
    · intro eq
      rw [b.mpr (fun i hi => eq i (by omega)),eq n (by omega)]
theorem powLine (t : Nat) :
    1+t ≤ 2^t ∧ (1+t = 2^t ↔ t ≤ 1) := by
  induction t with
  | zero => decide
  | succ t ih =>
    rw [Nat.pow_succ]
    omega
theorem tangent (q x : Nat) :
    2^q*(1+x) ≤ 2^x + 2^q*q ∧
    (2^q*(1+x) = 2^x + 2^q*q ↔ q ≤ x ∧ x ≤ q+1) := by
  by_cases h : x < q
  · have a := Nat.mul_le_mul_left (2^q) (show 1+x ≤ q by omega)
    have b : 0 < 2^x := Nat.pow_pos (by decide)
    omega
  · obtain ⟨t,rfl⟩ := Nat.exists_eq_add_of_le (show q ≤ x by omega)
    have a := powLine t
    have b : 0 < 2^q := Nat.pow_pos (by decide)
    rw [Nat.pow_add,show 1+(q+t)=1+t+q by omega,Nat.mul_add (2^q) (1+t) q]
    have c := Nat.mul_le_mul_left (2^q) a.1
    constructor
    · omega
    · constructor
      · intro h
        have d := Nat.eq_of_mul_eq_mul_left b (show 2^q*(1+t)=2^q*2^t by omega)
        omega
      · intro h
        rw [a.2.mpr (by omega)]
theorem winMass (n m : Nat) (w : Nat → Nat) (h : RingRoutes.Ring n m w) (k : Nat) :
    RingRoutes.total n (fun i => win w i k) = k*m := by
  have sh (j : Nat) : RingRoutes.total n (fun i => w (i+j)) = m := by
    simp only [Nat.add_comm _ j]
    exact (rot n w h.2.1 j).trans h.2.2
  unfold win
  rw [rx n k (fun i j => w (i+j))]
  simp only [sh,rc]
theorem band (n q r x : Nat) (hn : 0 < n) (hr : r < n) :
    (x*n < n*q+r+n ∧ n*q+r < x*n+n) ↔
    (q ≤ x ∧ x ≤ q+1) ∧ (r = 0 → x = q) := by
  rw [Nat.mul_comm x n]
  have a : n*q ≤ n*x ↔ q ≤ x := Nat.mul_le_mul_left_iff hn
  have b : n*x ≤ n*(q+1) ↔ x ≤ q+1 := Nat.mul_le_mul_left_iff hn
  have c : n*(x+1) ≤ n*q ↔ x+1 ≤ q := Nat.mul_le_mul_left_iff hn
  have d : n*(q+2) ≤ n*x ↔ q+2 ≤ x := Nat.mul_le_mul_left_iff hn
  have e : n*(q+1) ≤ n*x ↔ q+1 ≤ x := Nat.mul_le_mul_left_iff hn
  have f : n*x ≤ n*q ↔ x ≤ q := Nat.mul_le_mul_left_iff hn
  simp only [Nat.mul_succ] at b c d e
  omega
theorem fixedK (n m : Nat) (w : Nat → Nat) (hn : 0 < n) (h : RingRoutes.Ring n m w) (k : Nat) :
    (n + (k*m)%n) * 2^((k*m)/n) ≤ F n w k ∧
    ((n + (k*m)%n) * 2^((k*m)/n) = F n w k ↔
      ∀ i, i < n → win w i k*n < k*m+n ∧ k*m < win w i k*n+n) := by
  let q := k*m/n
  let r := k*m%n
  have hr : r < n := Nat.mod_lt _ hn
  have eq : n*q+r = k*m := Nat.div_add_mod _ _
  have t := sumLe n (fun i => 2^q*(1+win w i k)) (fun i => 2^win w i k + 2^q*q)
    (fun i _ => (tangent q (win w i k)).1)
  simp only [rm,ra,rc,winMass n m w h,Nat.mul_one] at t
  change (2^q*(n+k*m) ≤ F n w k + 2^q*(n*q)) ∧
    (2^q*(n+k*m) = F n w k + 2^q*(n*q) ↔ _) at t
  have al : 2^q*(n+k*m) = (n+r)*2^q + 2^q*(n*q) := by
    rw [← eq]
    grind
  rw [al] at t
  change (n+r)*2^q ≤ F n w k ∧ ((n+r)*2^q = F n w k ↔ _)
  refine ⟨by omega, ?_, ?_⟩
  · intro he
    have all := t.2.mp (by omega)
    have box (i : Nat) (hi : i < n) := (tangent q (win w i k)).2.mp (all i hi)
    intro i hi
    rw [← eq,band n q r _ hn hr]
    refine ⟨box i hi, fun hz => ?_⟩
    have u := sumLe n (fun _ => q) (fun i => win w i k) (fun i hi => (box i hi).1)
    rw [rc,winMass n m w h] at u
    exact (u.2.mp (by omega) i hi).symm
  · intro hh
    have a := t.2.mpr (by
      intro i hi
      apply (tangent q (win w i k)).2.mpr
      have b := hh i hi
      rw [← eq,band n q r _ hn hr] at b
      exact b.1)
    omega
theorem v6b : (∀ (n m : Nat) (w : Nat → Nat), 0 < n → m ≤ n → RingRoutes.Ring n m w →
  RingRoutes.benchmark n m ≤ v6WindowSum n w ∧
    (v6WindowSum n w = RingRoutes.benchmark n m ↔
      ∀ (i k : Nat), i < n → k < n →
        (RingRoutes.total k (fun j => w (i + j))) * n < k * m + n ∧
        k * m < (RingRoutes.total k (fun j => w (i + j))) * n + n)) := by
  intro n m w hn hm h
  have u := sumLe n (fun k => (n + (k*m)%n) * 2^((k*m)/n)) (F n w)
    (fun k _ => (fixedK n m w hn h k).1)
  refine ⟨u.1, ?_, ?_⟩
  · intro e i k hi hk
    exact (fixedK n m w hn h k).2.mp (u.2.mp e.symm k hk) i hi
  · intro e
    exact (u.2.mpr fun k hk => (fixedK n m w hn h k).2.mpr fun i hi => e i k hi hk).symm
theorem maxBound (n : Nat) (f : Nat → Nat) (hn : 0 < n) :
    ∃ i, i < n ∧ ∀ j, j < n → f j ≤ f i := by
  induction n with
  | zero => omega
  | succ n ih =>
    by_cases h : n = 0
    · subst n
      refine ⟨0,by omega,?_⟩
      intro j hj
      have : j = 0 := by omega
      subst j
      omega
    obtain ⟨i,hi,l⟩ := ih (by omega)
    by_cases g : f n ≤ f i
    · refine ⟨i,by omega,?_⟩
      intro j hj
      by_cases k : j = n
      · subst j; exact g
      · exact l j (by omega)
    · refine ⟨n,by omega,?_⟩
      intro j hj
      by_cases k : j = n
      · subst j; omega
      · have := l j (by omega)
        omega
def boundsW (n m : Nat) (w : Nat → Nat) := ∀ i k, i < n → k < n →
    win w i k*n < k*m+n ∧ k*m < win w i k*n+n
theorem prefB (n m : Nat) (w : Nat → Nat) (h : boundsW n m w)
    (i j : Nat) (hi : i < n) (hj : j < n) :
    RingRoutes.total i w*n+j*m < i*m+RingRoutes.total j w*n+n := by
  rcases Nat.le_total i j with a|a
  · obtain ⟨k,rfl⟩ := Nat.exists_eq_add_of_le a
    have z := (h i k hi (by omega)).2
    rw [wc,Nat.add_mul,Nat.add_mul]
    omega
  · obtain ⟨k,rfl⟩ := Nat.exists_eq_add_of_le a
    have z := (h j k hj (by omega)).1
    rw [wc,Nat.add_mul,Nat.add_mul]
    omega
theorem divTest (n t x : Nat) (hn : 0 < n) :
    x = t/n ↔ x*n ≤ t ∧ t < x*n+n := by
  have a := Nat.mod_lt t hn
  have b := Nat.div_add_mod t n
  rw [Nat.mul_comm n] at b
  constructor
  · intro e
    rw [e]
    omega
  · intro h
    by_cases e : x = t/n
    · exact e
    rcases Nat.lt_or_gt_of_ne e with h'|h'
    · have := Nat.mul_le_mul_right n (show x+1 ≤ t/n by omega)
      rw [Nat.succ_mul] at this
      omega
    · have := Nat.mul_le_mul_right n (show t/n+1 ≤ x by omega)
      rw [Nat.succ_mul] at this
      omega
theorem offset (n m : Nat) (w : Nat → Nat) (hn : 0 < n) (ring : RingRoutes.Ring n m w)
    (h : boundsW n m w) :
    ∃ b, b < n ∧ ∀ i, RingRoutes.total i w = (i*m+b)/n := by
  obtain ⟨p,hp,z⟩ := maxBound n (fun i => RingRoutes.total i w*n-i*m) hn
  let b := RingRoutes.total p w*n-p*m
  have lt : b < n := by
    have u := prefB n m w h p 0 hp hn
    simp only [rz,Nat.zero_mul,Nat.add_zero] at u
    unfold b
    omega
  refine ⟨b,lt,?_⟩
  intro i
  rw [divTest n _ _ hn]
  induction i using Nat.strongRecOn with
  | ind i ih =>
    by_cases hi : i < n
    · have g := z i hi
      have t := prefB n m w h p i hp hi
      have u := prefB n m w h 0 i hn hi
      simp only [rz,Nat.zero_mul,Nat.zero_add] at u
      unfold b
      omega
    · obtain ⟨k,rfl⟩ := Nat.exists_eq_add_of_le (show n ≤ i by omega)
      have a := ih k (by omega)
      have t : win w n k = RingRoutes.total k w := by
        unfold win
        simp only [Nat.add_comm n,ring.2.1]
      rw [wc,ring.2.2,t,Nat.add_mul,Nat.add_mul,Nat.mul_comm m n]
      omega
theorem offsetRev (n m b : Nat) (w : Nat → Nat) (hn : 0 < n) (hb : b < n)
    (hw : ∀ i, w i = ((i+1)*m+b)/n - (i*m+b)/n) :
    boundsW n m w := by
  have pref (i : Nat) : RingRoutes.total i w = (i*m+b)/n := by
    induction i with
    | zero => simp [rz,Nat.div_eq_of_lt hb]
    | succ i ih =>
      rw [rs,ih,hw]
      have l : (i*m+b)/n ≤ ((i+1)*m+b)/n := Nat.div_le_div_right (by rw [Nat.succ_mul]; omega)
      omega
  intro i k hi hk
  have u := (divTest n _ _ hn).mp (pref i)
  have v := (divTest n _ _ hn).mp (pref (i+k))
  rw [wc,Nat.add_mul,Nat.add_mul] at v
  omega
theorem solution : Claim := by
  intro n m w hn hm h
  dsimp only
  have a := v6a n m w hn hm h
  obtain ⟨l,e⟩ := v6b n m w hn hm h
  refine ⟨by omega, ?_, ?_⟩
  · intro eq
    obtain ⟨b,hb,p⟩ := offset n m w hn h (e.mp (by omega))
    refine ⟨b,hb,?_⟩
    intro i
    rw [← p,← p,rs]
    omega
  · rintro ⟨b,hb,p⟩
    have := e.mpr (offsetRev n m b w hn hb p)
    omega

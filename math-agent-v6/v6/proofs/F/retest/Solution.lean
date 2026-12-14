import Problem

theorem ocExt {f g : Nat → Nat} {n : Nat} (h : ∀ i, i < n → f i = g i) :
    BatchTank.occupancy f n = BatchTank.occupancy g n := by
  induction n with
  | zero => rfl
  | succ n ih =>
    rw [BatchTank.occupancy,BatchTank.occupancy,ih (by intros; apply h; omega), h n (by omega)]

theorem ocPlus (f g : Nat → Nat) (n : Nat) :
    BatchTank.occupancy (fun i => f i + g i) n =
    BatchTank.occupancy f n + BatchTank.occupancy g n := by
  induction n with
  | zero => rfl
  | succ n ih => simp only [BatchTank.occupancy, ih]; omega

theorem ocConst (x n : Nat) : BatchTank.occupancy (fun _ => x) n = n*x := by
  induction n with
  | zero => simp [BatchTank.occupancy]
  | succ n ih => rw [BatchTank.occupancy,ih,Nat.succ_mul]

theorem ocSplit (f : Nat → Nat) (n k : Nat) : BatchTank.occupancy f (n+k) =
    BatchTank.occupancy f n + BatchTank.occupancy (fun i => f (n+i)) k := by
  induction k with
  | zero => simp [BatchTank.occupancy]
  | succ k ih =>
    rw [Nat.add_succ,BatchTank.occupancy,ih]
    simp only [BatchTank.occupancy]
    omega

theorem ocHead (f : Nat → Nat) (n : Nat) :
    BatchTank.occupancy f (n+1) = f 0 + BatchTank.occupancy (fun i => f (i+1)) n := by
  rw [Nat.add_comm,ocSplit]
  simp [BatchTank.occupancy,Nat.add_comm]

theorem ocRev (f : Nat → Nat) (n : Nat) :
    BatchTank.occupancy f n = BatchTank.occupancy (fun i => f (n-1-i)) n := by
  induction n with
  | zero => rfl
  | succ n ih =>
    rw [BatchTank.occupancy, ocHead (fun i => f (n+1-1-i)), ih, Nat.add_comm]
    congr 1
    apply ocExt
    intro i hi
    congr 1
    omega

theorem ocRepeat (f : Nat → Nat) (d m : Nat) (h : ∀ i, f (d+i) = f i) :
    BatchTank.occupancy f (m*d) = m*BatchTank.occupancy f d := by
  induction m with
  | zero => simp [BatchTank.occupancy]
  | succ m ih =>
    rw [Nat.succ_mul,Nat.add_comm,ocSplit,show (fun i => f (d+i)) = f from funext h,
      ih, Nat.succ_mul,Nat.add_comm]

theorem gcAdd {a b : Nat} (g : a.gcd b = 1) : a.gcd (a+b) = 1 := by
  rw [Nat.add_comm,Nat.gcd_add_self_right,g]

theorem divCancel {a d m : Nat} (g : Nat.gcd a d = 1) (h : d ∣ a*m) : d ∣ m := by
  have H := Nat.dvd_gcd h (Nat.dvd_mul_right d m)
  rw [Nat.gcd_mul_right,g,Nat.one_mul] at H
  exact H

def resT (a d i : Nat) : Nat := (a*i)%d

theorem resPer (a d i : Nat) : resT a d (d+i) = resT a d i := by
  simp [resT,Nat.mul_add,Nat.add_comm (a*d)]

theorem resNz {a d i : Nat} (g : a.gcd d = 1) (hi : 0<i) (ht : i<d) :
    resT a d i ≠ 0 := by
  intro e
  have hd := divCancel g (Nat.dvd_of_mod_eq_zero e)
  have := Nat.le_of_dvd hi hd
  omega

theorem resPair {a d i j : Nat} (g : a.gcd d = 1) (hi : 0<i) (hj : 0<j)
    (e : i+j=d) : resT a d i + resT a d j = d := by
  have h1 := resNz g hi (by omega)
  have h2 := Nat.mod_lt (a*i) (show d>0 by omega)
  have h3 := Nat.mod_lt (a*j) (show d>0 by omega)
  have he : (resT a d i + resT a d j) % d = 0 := by
    unfold resT
    rw [← Nat.add_mod,← Nat.mul_add,e]
    simp
  unfold resT at *
  by_cases hl : (a*i)%d+(a*j)%d < d
  · rw [Nat.mod_eq_of_lt hl] at he
    omega
  rw [Nat.mod_eq_sub_mod (by omega), Nat.mod_eq_of_lt (by omega)] at he
  omega

theorem resSum {a d : Nat} (g : a.gcd d = 1) (hd : d>0) (m : Nat) :
    2 * BatchTank.occupancy (resT a d) (m*d) = m*d*(d-1) := by
  have hs : 2 * BatchTank.occupancy (resT a d) d = d*(d-1) := by
    have ht : BatchTank.occupancy (resT a d) d =
        BatchTank.occupancy (fun i => resT a d (i+1)) (d-1) := by
      have hh := ocHead (resT a d) (d-1)
      rw [show d-1+1=d by omega] at hh
      simpa [resT] using hh
    rw [ht,Nat.two_mul]
    let f := fun i => resT a d (i+1)
    have h := ocRev f (d-1)
    calc
      _ = BatchTank.occupancy f (d-1) +
          BatchTank.occupancy (fun i => f (d-1-1-i)) (d-1) := congrArg (_ + ·) h
      _ = BatchTank.occupancy (fun _ => d) (d-1) := by
        rw [← ocPlus]
        apply ocExt
        intro i hi
        exact resPair g (by omega) (by omega) (by omega)
      _ = _ := by rw [ocConst,Nat.mul_comm]
  rw [ocRepeat _ _ _ (resPer a d),Nat.mul_left_comm,hs, Nat.mul_assoc m d]

def botT (a d i : Nat) := if resT a d i = 0 then d else resT a d i

theorem botSum {a d : Nat} (g : a.gcd d = 1) (hd : d>0) (m : Nat) :
    2 * BatchTank.occupancy (botT a d) (m*d) = m*d*(d-1)+2*m*d := by
  have he : BatchTank.occupancy (botT a d) d = d + BatchTank.occupancy (resT a d) d := by
    have hb := ocHead (botT a d) (d-1)
    have hr := ocHead (resT a d) (d-1)
    rw [show d-1+1=d by omega] at hb hr
    rw [hb,hr,show botT a d 0 = d by simp [botT,resT],show resT a d 0 = 0 by simp [resT],Nat.zero_add]
    congr 1
    apply ocExt
    intro i hi
    exact if_neg (resNz g (by omega) (by omega))
  have hs := resSum g hd m
  rw [ocRepeat _ _ _ (resPer a d)] at hs
  rw [ocRepeat _ _ _ (show ∀ i, botT a d (d+i) = botT a d i by simp [botT,resPer]), he, ← hs]
  grind

theorem cycMod {a b c l : Nat} {h : Nat → Nat} (H : BatchTank.Cycle a b c l h)
    (i : Nat) (hi : i ≤ l) : h i % (a+b) = resT a (a+b) i := by
  induction i with
  | zero => simp [H.2.1,resT]
  | succ i ih =>
    have hi' := ih (by omega)
    have e : (h i + a) % (a+b) = resT a (a+b) (i+1) := by
      unfold resT at *
      rw [Nat.mul_succ,Nat.add_mod,hi',← Nat.add_mod]
    rcases H.2.2.2.2 i hi with he | he
    · rw [he,e]
    · rw [he,show h (i+1)+b+a=h (i+1)+(a+b) by omega] at e
      simpa using e

theorem cycLen {a b c l : Nat} {h : Nat → Nat} (H : BatchTank.Cycle a b c l h)
    (g : a.gcd b = 1) : ∃ m, 0<m ∧ l=m*(a+b) := by
  have he := cycMod H l (Nat.le_refl _)
  rw [H.2.2.1,Nat.zero_mod] at he
  obtain ⟨m,hm⟩ := divCancel (gcAdd g) (Nat.dvd_of_mod_eq_zero he.symm)
  refine ⟨m, ?_, by rw [Nat.mul_comm,hm]⟩
  have := H.1
  apply Nat.pos_of_ne_zero
  intro e
  rw [show m=0 by omega, Nat.mul_zero] at hm
  omega


theorem posDecomp {x a d i : Nat} (hx : x>0) (he : x%d=resT a d i) :
    ∃ q, x = botT a d i + d*q := by
  have hv := Nat.mod_add_div x d
  rw [he] at hv
  unfold botT
  split
  next h =>
    rw [h,Nat.zero_add] at hv
    cases hh : x/d with
    | zero => rw [hh,Nat.mul_zero] at hv; omega
    | succ q =>
      rw [hh,Nat.mul_succ] at hv
      exact ⟨q, by omega⟩
  next => exact ⟨x/d,hv.symm⟩

theorem ocDecomp {a d l : Nat} {h : Nat → Nat} (hd : d>0)
    (H : ∀ i, i < l → h i > 0 ∧ h i % d = resT a d i) :
    ∃ j, BatchTank.occupancy h l = BatchTank.occupancy (botT a d) l + d*j ∧
      (j=0 ∨ ∃ i, i<l ∧ d<h i) := by
  induction l with
  | zero => exact ⟨0,by simp [BatchTank.occupancy],Or.inl rfl⟩
  | succ l ih =>
    obtain ⟨j,hj,hk⟩ := ih (fun i hi => H i (by omega))
    obtain ⟨q,hq⟩ := posDecomp (H l (by omega)).1 (H l (by omega)).2
    refine ⟨j+q,?_,?_⟩
    · rw [BatchTank.occupancy, BatchTank.occupancy,hj,hq,Nat.mul_add]
      omega
    rcases hk with rfl | ⟨i,hi,hi'⟩
    · by_cases e : q=0
      · left; omega
      right
      refine ⟨l,by omega,?_⟩
      have h1 : d ≤ d*q := by simpa using Nat.mul_le_mul_left d (show 1 ≤ q by omega)
      have h2 : 0 < botT a d l := by unfold botT; split <;> omega
      omega
    · exact Or.inr ⟨i, by omega, hi'⟩

theorem maxAt (h : Nat → Nat) (l : Nat) : ∃ i, i ≤ l ∧ ∀ j, j ≤ l → h j ≤ h i := by
  induction l with
  | zero => exact ⟨0,by omega,fun j hj => by rw [show j=0 by omega]; omega⟩
  | succ l ih =>
    obtain ⟨i,hi,hh⟩ := ih
    by_cases e : h i ≤ h (l+1)
    · refine ⟨l+1, by omega,?_⟩
      intro j hj
      by_cases ee : j=l+1
      · rw [ee]; omega
      exact Nat.le_trans (hh j (by omega)) e
    · refine ⟨i, by omega,?_⟩
      intro j hj
      by_cases ee : j=l+1
      · rw [ee]; omega
      exact hh j (by omega)

theorem ocLower {l i d : Nat} {f g : Nat → Nat} (hi : i < l) (h : f i = g i + d)
    (he : ∀ j, j ≠ i → f j = g j) :
    BatchTank.occupancy g l + d = BatchTank.occupancy f l := by
  induction l with
  | zero => omega
  | succ l ih =>
    rw [BatchTank.occupancy,BatchTank.occupancy]
    by_cases e : l=i
    · subst l
      rw [ocExt (f:=f) (g:=g) (n:=i) (by intro j hj; exact he j (by omega)),h]
      omega
    rw [he l e]
    have := ih (by omega)
    omega

theorem cycleDown {a b c l : Nat} {h : Nat → Nat} (ha : 0<a) (hb : 0<b)
    (H : BatchTank.Cycle a b c l h) (e : ∃ i, i<l ∧ a+b<h i) :
    ∃ g, BatchTank.Cycle a b c l g ∧
      BatchTank.occupancy g l + (a+b) = BatchTank.occupancy h l := by
  obtain ⟨i,hi,hm⟩ := maxAt h l
  obtain ⟨j,hj,hj'⟩ := e
  have hm' := hm j (by omega)
  have h0 := H.2.1
  have hl := H.2.2.1
  have hip : 0<i := by
    by_cases ei : i=0
    · rw [ei] at hm'; omega
    omega
  have hil : i<l := by
    by_cases ei : i=l
    · rw [ei] at hm'; omega
    omega
  let g := fun p => if p=i then h i - (a+b) else h p
  have ge : ∀ p, p ≠ i → g p = h p := fun p hp => if_neg hp
  have gi : g i = h i - (a+b) := if_pos rfl
  refine ⟨g, ⟨H.1,by rw [ge 0 (by omega),h0],by rw [ge l (by omega),hl],?_,?_⟩,
    ocLower hil (by omega) (fun p hp => (ge p hp).symm)⟩
  · intro p hp hp'
    have := H.2.2.2.1 p hp hp'
    by_cases ep : p=i
    · subst p; omega
    rw [ge p ep]
    exact this
  intro p hp
  have hstep := H.2.2.2.2 p hp
  by_cases ep : p=i
  · subst p
    rw [ge (i+1) (by omega)]
    have := hm (i+1) (by omega)
    omega
  rw [ge p ep]
  by_cases ep' : p+1=i
  · subst i
    have := hm p (by omega)
    omega
  rw [ge (p+1) ep']
  exact hstep

theorem cycleLow {a b c m : Nat} {h : Nat → Nat} (ha : 0<a) (hb : 0<b)
    (g : a.gcd b = 1) (H : BatchTank.Cycle a b c (m*(a+b)) h) :
    let d := a+b
    ∃ j, 2 * BatchTank.occupancy h (m*d) + 2*d = m*d*(d-1)+2*m*d+2*d*j ∧
      (j=0 ∨ ∃ f, BatchTank.Cycle a b c (m*d) f ∧
        BatchTank.occupancy f (m*d) + d = BatchTank.occupancy h (m*d)) := by
  let d := a+b
  let l := m*d
  have hl : l>0 := H.1
  have hd : d>0 := by unfold d; omega
  let f := fun i => if i=0 then d else h i
  have hf : ∀ i, i<l → f i > 0 ∧ f i % d = resT a d i := by
    intro i hi
    unfold f
    split
    next e => subst i; simp [hd,resT]
    next ne => exact ⟨(H.2.2.2.1 i (by omega) hi).1, cycMod H i (Nat.le_of_lt hi)⟩
  obtain ⟨j,hj,hj'⟩ := ocDecomp hd hf
  have he : BatchTank.occupancy h l + d = BatchTank.occupancy f l :=
    ocLower (i:=0) hl (by simp [f,H.2.1]) (fun p hp => (if_neg hp))
  refine ⟨j, ?_,?_⟩
  · change 2*BatchTank.occupancy h l + 2*d = m*d*(d-1)+2*m*d+2*d*j
    rw [← Nat.mul_add,he,hj,Nat.mul_add,botSum (gcAdd g) hd m, Nat.mul_assoc 2 d]
  rcases hj' with e | ⟨i,hi,hei⟩
  · exact Or.inl e
  right
  apply cycleDown ha hb H
  refine ⟨i,hi,?_⟩
  unfold f at hei
  split at hei
  · omega
  exact hei


theorem resStep (a b i : Nat) (ha : a>0) :
    resT b (a+b) (i+1) = resT b (a+b) i + b ∨
    resT b (a+b) i = resT b (a+b) (i+1) + a := by
  unfold resT
  rw [Nat.mul_succ,Nat.add_mod,Nat.mod_eq_of_lt (show b<a+b by omega)]
  have hi := Nat.mod_lt (b*i) (show 0<a+b by omega)
  by_cases e : (b*i)%(a+b)+b<a+b
  · left; rw [Nat.mod_eq_of_lt e]
  right
  rw [Nat.mod_eq_sub_mod (show a+b ≤ (b*i)%(a+b)+b by omega),
      Nat.mod_eq_of_lt (show (b*i)%(a+b)+b-(a+b)<a+b by omega)]
  omega

def highT (a b p w q i : Nat) : Nat :=
  if i<p then i*a else if i<p+w then p*a - resT b (a+b) (i-p) else (p+w+q-i)*b

theorem highR (a b p w q i : Nat) (h : p+w ≤ i) :
    highT a b p w q i = (p+w+q-i)*b := by
  rw [highT,if_neg (by omega),if_neg (by omega)]

theorem highM {a b p w q : Nat} (e : p*a = q*b) (hw : (a+b) ∣ w)
    (i : Nat) (hi : p ≤ i) (hj : i ≤ p+w) :
    highT a b p w q i = p*a - resT b (a+b) (i-p) := by
  rw [highT,if_neg (by omega)]
  split
  · rfl
  next =>
    have hm : resT b (a+b) w = 0 := Nat.mod_eq_zero_of_dvd (Nat.dvd_mul_left_of_dvd hw b)
    rw [show i-p=w by omega,hm,show p+w+q-i=q by omega,e,Nat.sub_zero]

theorem highL {a b p w q : Nat} (e : p*a = q*b) (hw : (a+b) ∣ w)
    (i : Nat) (hi : i ≤ p) : highT a b p w q i = i*a := by
  by_cases he : i=p
  · subst i
    rw [highM e hw p (by omega) (by omega)]
    simp [resT]
  rw [highT,if_pos (by omega)]

theorem highCycle {a b c p w q : Nat} (ha : 0<a) (hb : 0<b) (hp : 0<p) (hq : 0<q)
    (he : p*a = q*b) (hw : (a+b) ∣ w) (hc : p*a ≤ c) (hm : 0<w → p*a=c)
    (hd : a+b ≤ c) : BatchTank.Cycle a b c (p+w+q) (highT a b p w q) := by
  refine ⟨by omega,?_,?_,?_,?_⟩
  · rw [highL he hw 0 (by omega),Nat.zero_mul]
  · rw [highR _ _ _ _ _ _ (by omega),Nat.sub_self,Nat.zero_mul]
  · intro i hi hj
    by_cases h1 : i<p
    · rw [highL he hw i (by omega)]
      exact ⟨Nat.mul_pos hi ha,Nat.le_trans (Nat.mul_le_mul_right _ (by omega)) hc⟩
    by_cases h2 : i<p+w
    · rw [highM he hw i (by omega) (by omega)]
      have h3 := hm (by omega)
      have h4 : resT b (a+b) (i-p) < a+b := Nat.mod_lt _ (by omega)
      omega
    rw [highR _ _ _ _ _ i (by omega)]
    exact ⟨Nat.mul_pos (by omega) hb,
      Nat.le_trans (Nat.mul_le_mul_right b (show p+w+q-i ≤ q by omega)) (by omega)⟩
  intro i hi
  by_cases h1 : i<p
  · left
    rw [highL he hw i (by omega),highL he hw (i+1) (by omega),Nat.succ_mul]
  by_cases h2 : i<p+w
  · rw [highM he hw i (by omega) (by omega),highM he hw (i+1) (by omega) (by omega),
        show i+1-p=i-p+1 by omega]
    have h3 := hm (by omega)
    have h4 : resT b (a+b) (i-p) < a+b := Nat.mod_lt _ (by omega)
    have h5 : resT b (a+b) (i-p+1) < a+b := Nat.mod_lt _ (by omega)
    have := resStep a b (i-p) ha
    omega
  right
  rw [highR _ _ _ _ _ i (by omega),highR _ _ _ _ _ (i+1) (by omega),
      show p+w+q-i=p+w+q-(i+1)+1 by omega,Nat.succ_mul]

theorem cycL {a b c l : Nat} {h : Nat → Nat} (H : BatchTank.Cycle a b c l h)
    (i : Nat) (hi : i ≤ l) : h i ≤ i*a := by
  induction i with
  | zero => simp [H.2.1]
  | succ i ih =>
    have h1 := ih (by omega)
    have h2 := H.2.2.2.2 i hi
    rw [Nat.succ_mul]
    omega

theorem cycR {a b c l : Nat} {h : Nat → Nat} (H : BatchTank.Cycle a b c l h)
    (i : Nat) (hi : i ≤ l) : h i ≤ (l-i)*b := by
  suffices hs : ∀ j, j ≤ l → h (l-j) ≤ j*b by
    simpa [Nat.sub_sub_self hi] using hs (l-i) (by omega)
  intro j hj
  induction j with
  | zero => simp [H.2.2.1]
  | succ j ih =>
    have h1 := ih (by omega)
    have h2 := H.2.2.2.2 (l-(j+1)) (by omega)
    rw [show l-(j+1)+1=l-j by omega] at h2
    rw [Nat.succ_mul]
    omega

theorem modTop {x y d : Nat} (he : x%d = y%d) (ht : x < y+d) : x ≤ y := by
  have hx := Nat.mod_add_div x d
  have hy := Nat.mod_add_div y d
  by_cases e : x/d ≤ y/d
  · have := Nat.mul_le_mul_left d e; omega
  have hh := Nat.mul_le_mul_left d (show y/d+1 ≤ x/d by omega)
  rw [Nat.mul_succ] at hh
  omega

theorem ocLe {f g : Nat → Nat} {l : Nat} (he : ∀ i, i<l → f i ≤ g i) :
    BatchTank.occupancy f l ≤ BatchTank.occupancy g l := by
  induction l with
  | zero => exact Nat.le_refl _
  | succ l ih =>
    rw [BatchTank.occupancy,BatchTank.occupancy]
    exact Nat.add_le_add (ih (by intro i hi; apply he; omega)) (he _ (by omega))

theorem highMax {a b c p w q : Nat} (ha : 0<a) (hp : 0<p)
    (e : p*a=q*b) (hw : (a+b) ∣ w) (hm : 0<w → p*a=c)
    (hd : a+b ≤ c) (H : BatchTank.Cycle a b c (p+w+q) (highT a b p w q))
    {h : Nat → Nat} (G : BatchTank.Cycle a b c (p+w+q) h) :
    BatchTank.occupancy h (p+w+q) ≤ BatchTank.occupancy (highT a b p w q) (p+w+q) := by
  apply ocLe
  intro i hi
  by_cases h1 : i<p
  · rw [highL e hw i (by omega)]
    exact cycL G _ (by omega)
  by_cases h2 : i<p+w
  · apply modTop ((cycMod G i (by omega)).trans (cycMod H i (by omega)).symm)
    rw [highM e hw i (by omega) (by omega),hm (by omega)]
    have h3 := (G.2.2.2.1 i (by omega) hi).2
    have h4 : resT b (a+b) (i-p)<a+b := Nat.mod_lt _ (by omega)
    omega
  rw [highR _ _ _ _ _ i (by omega)]
  exact cycR G i (by omega)


theorem ocRamp (p a : Nat) :
    2*BatchTank.occupancy (fun i => i*a) p + p*a = p*(p*a) := by
  induction p with
  | zero => simp [BatchTank.occupancy]
  | succ p ih =>
    rw [BatchTank.occupancy]
    calc
      _ = (2*BatchTank.occupancy (fun i => i*a) p + p*a) + 2*p*a + a := by grind
      _ = _ := by rw [ih]; grind

theorem ocFall (q b : Nat) :
    2*BatchTank.occupancy (fun i => (q-i)*b) q = q*(q*b)+q*b := by
  have hz : BatchTank.occupancy (fun i => (q-i)*b) q +
      BatchTank.occupancy (fun i => i*b) q = q*(q*b) := by
    rw [← ocPlus,← ocConst (q*b) q]
    apply ocExt
    intro i hi
    rw [← Nat.add_mul,Nat.sub_add_cancel (by omega)]
  have := ocRamp q b
  omega

theorem ocMid {b d v w c z : Nat} (g : b.gcd d = 1) (hd : d>0)
    (hc : d ≤ c) (hw : w = v*d) (hz : w>0 → z=c) :
    2*BatchTank.occupancy (fun i => z-resT b d i) w = w*(2*c+1-d) := by
  by_cases e : w=0
  · simp [e,BatchTank.occupancy]
  rw [hz (by omega)]
  have hh : BatchTank.occupancy (fun i => c-resT b d i) w +
      BatchTank.occupancy (resT b d) w = w*c := by
    rw [← ocPlus,← ocConst c w]
    apply ocExt
    intro i hi
    have hi' : resT b d i < d := Nat.mod_lt _ hd
    omega
  have hr := resSum g hd v
  rw [← hw] at hr
  have h1 : w*(2*c+1-d) + w*(d-1) = 2*(w*c) := by
    rw [← Nat.mul_add,show 2*c+1-d+(d-1)=2*c by omega,Nat.mul_left_comm]
  omega

theorem highArea {a b c p w q v : Nat} (ha : 0<a) (g : a.gcd b = 1)
    (he : p*a=q*b) (hw : w=v*(a+b)) (hm : w>0 → p*a=c) (hd : a+b ≤ c) :
    2*BatchTank.occupancy (highT a b p w q) (p+w+q) =
      (p+q)*(p*a) + w*(2*c+1-(a+b)) := by
  have hw' : a+b ∣ w := ⟨v,by rw [hw,Nat.mul_comm]⟩
  have g' : b.gcd (a+b)=1 := by rw [Nat.gcd_add_self_right,Nat.gcd_comm,g]
  rw [ocSplit _ (p+w) q,ocSplit _ p w]
  have hL : BatchTank.occupancy (highT a b p w q) p =
      BatchTank.occupancy (fun i => i*a) p :=
    ocExt (by intro i hi; exact highL he hw' i (by omega))
  have hM : BatchTank.occupancy (fun i => highT a b p w q (p+i)) w =
      BatchTank.occupancy (fun i => p*a-resT b (a+b) i) w := by
    apply ocExt
    intro i hi
    rw [highM he hw' _ (by omega) (by omega),Nat.add_sub_cancel_left]
  have hR : BatchTank.occupancy (fun i => highT a b p w q (p+w+i)) q =
      BatchTank.occupancy (fun i => (q-i)*b) q := by
    apply ocExt
    intro i hi
    rw [highR _ _ _ _ _ _ (by omega),show p+w+q-(p+w+i)=q-i by omega]
  rw [hL,hM,hR,Nat.add_mul p q]
  have h1 := ocRamp p a
  have h2 := ocFall q b
  have h3 := ocMid g' (by omega) hd hw hm
  rw [← he] at h2
  omega

def ceilingT (r P D m : Nat) := min m r * min m r * P + (m-min m r)*D

theorem singleMax {a b r m : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (g : a.gcd b = 1) (hd : a+b ≤ r*a*b) (hm : 0<m) :
    let d := a+b
    let c := r*a*b
    ∃ f, BatchTank.Cycle a b c (m*d) f ∧
      2 * BatchTank.occupancy f (m*d) = ceilingT r (a*b*d) (d*(2*c+1-d)) m ∧
      ∀ h, BatchTank.Cycle a b c (m*d) h →
        BatchTank.occupancy h (m*d) ≤ BatchTank.occupancy f (m*d) := by
  let u := min m r
  let p := u*b
  let q := u*a
  let w := (m-u)*(a+b)
  have hu : 0<u := by unfold u; omega
  have hp : 0<p := Nat.mul_pos hu hb
  have hq : 0<q := Nat.mul_pos hu ha
  have he : p*a=q*b := by unfold p q; grind
  have hw : a+b ∣ w := Nat.dvd_mul_left _ _
  have hc : p*a ≤ r*a*b := by
    rw [he]
    exact Nat.mul_le_mul_right b (Nat.mul_le_mul_right a (Nat.min_le_right m r))
  have hz : w>0 → p*a=r*a*b := by
    intro h
    rw [he]
    have hh : m-u>0 := by
      by_cases e : m-u=0
      · unfold w at h; rw [e,Nat.zero_mul] at h; omega
      omega
    have e : u=r := by unfold u at *; omega
    unfold q
    rw [e]
  have hl : m*(a+b)=p+w+q := by
    have h0 : p+q=u*(a+b) := by unfold p q; grind
    have h1 : u*(a+b)+w=m*(a+b) := by
      unfold w
      rw [← Nat.add_mul,show u+(m-u)=m by unfold u; omega]
    omega
  have H := highCycle ha hb hp hq he hw hc hz hd
  refine ⟨highT a b p w q, ?_, ?_, ?_⟩
  · rw [hl]; exact H
  · rw [hl, highArea ha g he (v:=m-u) rfl hz hd]
    change (p+q)*(p*a)+w*(2*(r*a*b)+1-(a+b)) =
      u*u*(a*b*(a+b))+(m-u)*((a+b)*(2*(r*a*b)+1-(a+b)))
    rw [show (p+q)*(p*a)=u*u*(a*b*(a+b)) by unfold p q; grind]
    unfold w
    rw [Nat.mul_assoc (m-u)]
  · rw [hl]
    exact fun _ G => highMax ha hp he hw hz hd H G


def incrementT (r P D m : Nat) := if m < r then (2*m+1)*P else D

theorem ceilingSucc (r P D m : Nat) :
    ceilingT r P D (m+1) = ceilingT r P D m + incrementT r P D m := by
  unfold ceilingT incrementT
  split
  next h =>
    rw [Nat.min_eq_left (show m+1 ≤ r by omega),Nat.min_eq_left (show m≤r by omega),
      Nat.sub_self,Nat.sub_self]
    grind
  next h =>
    rw [Nat.min_eq_right (show r≤m+1 by omega),Nat.min_eq_right (show r≤m by omega),
      show m+1-r=m-r+1 by omega,Nat.succ_mul]
    omega

theorem ceilingOne {r : Nat} (hr : 0<r) (P D : Nat) : ceilingT r P D 1 = P := by
  simp [ceilingT,Nat.min_eq_left (show 1 ≤ r by omega)]

theorem incrementLe {r P D i j : Nat} (hD : (2*r-1)*P ≤ D) (hij : i ≤ j) :
    incrementT r P D i ≤ incrementT r P D j := by
  unfold incrementT
  split
  next hi =>
    split
    next => exact Nat.mul_le_mul_right _ (by omega)
    next => exact Nat.le_trans (Nat.mul_le_mul_right _ (by omega)) hD
  next hi =>
    rw [if_neg (by omega)]
    omega

theorem ceilingCombine {r P D m n : Nat} (hr : 0<r) (hD : (2*r-1)*P ≤ D)
    (hm : 0<m) (hn : 0<n) :
    ceilingT r P D m + ceilingT r P D n ≤ P + ceilingT r P D (m+n-1) := by
  cases m with
  | zero => omega
  | succ m =>
    induction m with
    | zero =>
      rw [ceilingOne hr, show 1+n-1=n by omega]
      omega
    | succ m ih =>
      have ih' := ih (by omega)
      have hi := incrementLe (i:=m+1) (j:=m+1+n-1) hD (by omega)
      rw [show m+1+1+n-1=m+1+n-1+1 by omega,ceilingSucc,ceilingSucc r P D (m+1+n-1)]
      omega

theorem productLe {a b : Nat} (ha : 0<a) (hb : 0<b) : a+b ≤ a*b+1 := by
  cases a with
  | zero => omega
  | succ a =>
    cases b with
    | zero => omega
    | succ b =>
      rw [Nat.succ_mul,Nat.mul_succ]
      omega

theorem slopeLe {a b r : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r) :
    (2*r-1)*(a*b*(a+b)) ≤ (a+b)*(2*(r*a*b)+1-(a+b)) := by
  rw [← Nat.mul_assoc,Nat.mul_comm _ (a+b)]
  apply Nat.mul_le_mul_left
  have h1 := productLe ha hb
  have h2 : (2*r-1)*(a*b) + a*b = 2*(r*a*b) := by
    rw [← Nat.succ_mul,show (2*r-1).succ=2*r by omega]
    grind
  omega

def bestT (r P D n k : Nat) := (k-1)*P + ceilingT r P D (n+1-k)

theorem bestCombine {r P D m n k : Nat} (hr : 0<r) (hD : (2*r-1)*P ≤ D)
    (hm : 0<m) (hk : 0<k) (hn : k≤n) :
    ceilingT r P D m + bestT r P D n k ≤ bestT r P D (m+n) (k+1) := by
  have hh := ceilingCombine (m:=m) (n:=n+1-k) hr hD hm (by omega)
  unfold bestT
  rw [show k+1-1=k by omega,show m+n+1-(k+1)=m+(n+1-k)-1 by omega]
  have he : (k-1)*P+P=k*P := by rw [← Nat.succ_mul, show (k-1).succ=k by omega]
  omega

theorem bestStep {r n k : Nat} (hr : 0<r) (hk : 0<k) (P D : Nat) :
    bestT r P D (n+1) (k+1) = ceilingT r P D 1 + bestT r P D n k := by
  unfold bestT
  rw [ceilingOne hr,show k+1-1=k by omega,show n+1+1-(k+1)=n+1-k by omega]
  have he : (k-1)*P+P=k*P := by rw [← Nat.succ_mul, show (k-1).succ=k by omega]
  omega

theorem bestOne (r P D n : Nat) : bestT r P D n 1 = ceilingT r P D n := by
  simp [bestT]

theorem schedTop {a b r n k : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (g : a.gcd b = 1) (hd : a+b ≤ r*a*b) (hk : 0<k) (hn : k≤n) :
    let d := a+b
    let c := r*a*b
    ∃ A, BatchTank.Schedule a b c k (n*d) A ∧ 2*A = bestT r (a*b*d) (d*(2*c+1-d)) n k := by
  induction k generalizing n with
  | zero => omega
  | succ k ih =>
    by_cases e : k=0
    · subst k
      obtain ⟨f,H,hf,_⟩ := singleMax (m:=n) ha hb hr g hd (by omega)
      refine ⟨BatchTank.occupancy f (n*(a+b)),?_,?_⟩
      · exact BatchTank.Schedule.cons H BatchTank.Schedule.empty
      rw [bestOne]
      exact hf
    cases n with
    | zero => omega
    | succ n =>
      obtain ⟨A,H,hA⟩ := ih (n:=n) (by omega) (by omega)
      obtain ⟨f,F,hf,_⟩ := singleMax (m:=1) ha hb hr g hd (by omega)
      refine ⟨BatchTank.occupancy f (1*(a+b))+A,?_,?_⟩
      · rw [show (n+1)*(a+b)=1*(a+b)+n*(a+b) by grind]
        exact BatchTank.Schedule.cons F H
      · rw [Nat.mul_add,hf,hA,bestStep hr (by omega)]


def gridT (d n k A j : Nat) : Prop :=
  2*A + 2*k*d = n*d*(d-1)+2*n*d+2*d*j

theorem gridConvert {d n k A j : Nat} (hkn : k ≤ n) :
    gridT d n k A j ↔ 2*A = n*d*(d-1) + 2*(n-k)*d + 2*d*j := by
  have hh : 2*(n-k)*d + 2*k*d=2*n*d := by
    rw [← Nat.add_mul, ← Nat.mul_add,Nat.sub_add_cancel hkn]
  unfold gridT
  omega

theorem gridJoin {d m n k x y i j : Nat}
    (h1 : 2*x+2*d=m*d*(d-1)+2*m*d+2*d*i)
    (h2 : gridT d n k y j) : gridT d (m+n) (k+1) (x+y) (i+j) := by
  unfold gridT at *
  rw [Nat.mul_add 2 x,Nat.mul_add 2 k,Nat.mul_one,Nat.add_mul (2*k) 2,
    Nat.add_mul m n,Nat.add_mul (m*d) (n*d), Nat.mul_add 2 m, Nat.add_mul (2*m) (2*n),
    Nat.mul_add (2*d)]
  omega

def lowerT (a b c k s A j : Nat) : Prop :=
    j=0 ∨ ∃ B, BatchTank.Schedule a b c k s B ∧ B+(a+b)=A

theorem lowerJoin {a b c m k s A i j : Nat} {h : Nat → Nat}
    (H : BatchTank.Cycle a b c m h) (G : BatchTank.Schedule a b c k s A)
    (h1 : i=0 ∨ ∃ f, BatchTank.Cycle a b c m f ∧
        BatchTank.occupancy f m + (a+b) = BatchTank.occupancy h m)
    (h2 : lowerT a b c k s A j) :
    lowerT a b c (k+1) (m+s) (BatchTank.occupancy h m + A) (i+j) := by
  rcases h1 with e | ⟨f,F,hf⟩
  · rcases h2 with ej | ⟨B,U,hu⟩
    · exact Or.inl (by omega)
    · exact Or.inr ⟨_,BatchTank.Schedule.cons H U,by omega⟩
  exact Or.inr ⟨_,BatchTank.Schedule.cons F G,by omega⟩

theorem upperJoin {a b r k m n A X : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (hm : 0<m) (hn : k≤n) (he : k=0 → n=0 ∧ A=0)
    (h1 : 2*X ≤ ceilingT r (a*b*(a+b)) ((a+b)*(2*(r*a*b)+1-(a+b))) m)
    (h2 : 0<k → 2*A ≤ bestT r (a*b*(a+b)) ((a+b)*(2*(r*a*b)+1-(a+b))) n k) :
    2*(X+A) ≤ bestT r (a*b*(a+b)) ((a+b)*(2*(r*a*b)+1-(a+b))) (m+n) (k+1) := by
  by_cases e : k=0
  · obtain ⟨en,eA⟩ := he e
    rw [e,en,eA,Nat.add_zero,Nat.add_zero,bestOne]
    exact h1
  rw [Nat.mul_add]
  exact Nat.le_trans (Nat.add_le_add h1 (h2 (by omega)))
    (bestCombine hr (slopeLe ha hb hr) hm (by omega) hn)

theorem scheduleFacts {a b r k s A : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (g : a.gcd b = 1) (hd : a+b ≤ r*a*b)
    (H : BatchTank.Schedule a b (r*a*b) k s A) :
    ∃ n j, s=n*(a+b) ∧ k≤n ∧ (k=0 → n=0 ∧ A=0) ∧
      gridT (a+b) n k A j ∧ lowerT a b (r*a*b) k s A j ∧
      (0<k → 2*A ≤ bestT r (a*b*(a+b)) ((a+b)*(2*(r*a*b)+1-(a+b))) n k) := by
  induction H with
  | empty =>
    refine ⟨0,0,by simp,by omega,by simp,?_,Or.inl rfl,by omega⟩
    simp [gridT]
  | @cons l k s A h H G ih =>
    obtain ⟨n,j,hs,hn,h0,hg,hl,hu⟩ := ih
    obtain ⟨m,hm,he⟩ := cycLen H g
    subst l
    obtain ⟨i,h1,h2⟩ := cycleLow ha hb g H
    refine ⟨m+n,i+j,by rw [hs,Nat.add_mul],by omega,by omega, gridJoin h1 hg,
      lowerJoin H G h2 hl,?_⟩
    intro _
    obtain ⟨f,F,hf,hf'⟩ := singleMax ha hb hr g hd hm
    apply upperJoin ha hb hr hm hn h0 _ hu
    rw [← hf]
    exact Nat.mul_le_mul_left 2 (hf' h H)

theorem necessaryT {a b r k n A : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (g : a.gcd b = 1) (hd : a+b ≤ r*a*b) (hk : 0<k)
    (H : BatchTank.Schedule a b (r*a*b) k (n*(a+b)) A) :
    ∃ j, gridT (a+b) n k A j ∧ lowerT a b (r*a*b) k (n*(a+b)) A j ∧
      2*A ≤ bestT r (a*b*(a+b)) ((a+b)*(2*(r*a*b)+1-(a+b))) n k := by
  obtain ⟨m,j,hs,hn,h0,hg,hl,hu⟩ := scheduleFacts ha hb hr g hd H
  have e : n=m := Nat.eq_of_mul_eq_mul_right (by omega) hs
  subst m
  exact ⟨j,hg,hl,hu hk⟩


theorem gridGap {d n k A B i j : Nat} (hA : gridT d n k A i) (hB : gridT d n k B j)
    (he : A<B) : 0<j ∧ A+d ≤ B := by
  unfold gridT at *
  have hij : i<j := by
    by_cases e : j≤i
    · have := Nat.mul_le_mul_left (2*d) e
      omega
    omega
  have hh := Nat.mul_le_mul_left (2*d) (show i+1≤j by omega)
  rw [Nat.mul_succ] at hh
  omega

theorem descendT {a b r k n A i B : Nat} (ha : 0<a) (hb : 0<b) (hr : 0<r)
    (g : a.gcd b = 1) (hd : a+b ≤ r*a*b) (hk : 0<k)
    (hA : gridT (a+b) n k A i) (H : BatchTank.Schedule a b (r*a*b) k (n*(a+b)) B)
    (hle : A≤B) : BatchTank.Schedule a b (r*a*b) k (n*(a+b)) A := by
  induction B using Nat.strongRecOn with
  | ind B ih =>
    by_cases e : A=B
    · rw [e]; exact H
    obtain ⟨j,hB,hl,_⟩ := necessaryT ha hb hr g hd hk H
    have hh := gridGap hA hB (by omega)
    rcases hl with ej | ⟨C,G,hC⟩
    · omega
    exact ih C (by omega) G (by omega)

theorem bestExpand (a b r c d n k : Nat) :
    bestT r (a*b*d) (d*(2*c+1-d)) n k =
    (k-1)*a*b*d + min (n+1-k) r * min (n+1-k) r * a * b * d +
    (n+1-k - min (n+1-k) r)*d*(2*c+1-d) := by
  simp only [bestT,ceilingT,Nat.mul_assoc,Nat.add_assoc]

theorem solution : Claim := by
  intro a b r n k A ha hb g hr hd hk hn
  dsimp only
  rw [← bestExpand]
  constructor
  · intro H
    obtain ⟨j,hj,_,hu⟩ := necessaryT ha hb hr g hd hk H
    exact ⟨⟨j,(gridConvert hn).mp hj⟩,hu⟩
  · rintro ⟨⟨i,hA⟩,hB⟩
    obtain ⟨B,G,hG⟩ := schedTop ha hb hr g hd hk hn
    rw [← hG] at hB
    exact descendT ha hb hr g hd hk ((gridConvert hn).mpr hA) G (by omega)


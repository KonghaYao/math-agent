import Problem

theorem norm_adm (x y : Nat) : Admissible (x*x+21*y*y) := by
  unfold Admissible
  constructor
  · have t : ∀ r s : Fin 3, ((r.val*r.val)%3+((21%3*s.val)%3*s.val)%3)%3 ≠ 2 := by decide
    rw [Nat.add_mod, Nat.mul_mod, Nat.mul_mod (21*y), Nat.mul_mod 21]
    exact t ⟨x%3, by omega⟩ ⟨y%3, by omega⟩
  · have t : ∀ r s : Fin 4, ((r.val*r.val)%4+((21%4*s.val)%4*s.val)%4)%4 ≠ 3 := by decide
    rw [Nat.add_mod, Nat.mul_mod, Nat.mul_mod (21*y), Nat.mul_mod 21]
    exact t ⟨x%4, by omega⟩ ⟨y%4, by omega⟩

theorem reduce_adm (a b c d : Nat) (h : a*c=b*b+21) (g : d+2*b=c+a)
    (ha : Admissible a) (hc : Admissible c) : Admissible d := by
  constructor
  · have t : ∀ x y z : Fin 3, x.val ≠ 2 → z.val ≠ 2 →
      (x.val*z.val)%3=((y.val*y.val)%3+21%3)%3 →
      (2+(2%3*y.val)%3)%3 ≠ (z.val+x.val)%3 := by decide
    intro hd
    have u := congrArg (· % 3) h
    have v := congrArg (· % 3) g
    dsimp at u v
    rw [Nat.mul_mod, Nat.add_mod, Nat.mul_mod b] at u
    rw [Nat.add_mod, Nat.mul_mod, Nat.add_mod c, hd] at v
    exact t ⟨a%3, by omega⟩ ⟨b%3, by omega⟩ ⟨c%3, by omega⟩ ha.1 hc.1 u v
  · have t : ∀ x y z : Fin 4, x.val ≠ 3 → z.val ≠ 3 →
      (x.val*z.val)%4=((y.val*y.val)%4+21%4)%4 →
      (3+(2%4*y.val)%4)%4 ≠ (z.val+x.val)%4 := by decide
    intro hd
    have u := congrArg (· % 4) h
    have v := congrArg (· % 4) g
    dsimp at u v
    rw [Nat.mul_mod, Nat.add_mod, Nat.mul_mod b] at u
    rw [Nat.add_mod, Nat.mul_mod, Nat.add_mod c, hd] at v
    exact t ⟨a%4, by omega⟩ ⟨b%4, by omega⟩ ⟨c%4, by omega⟩ ha.2 hc.2 u v

theorem small_case (a b c : Nat) (h : a*c=b*b+21) (k : b < a) (l : a ≤ c)
    (ha : Admissible a) (hc : Admissible c) : a = 1 := by
  have h1 := Nat.mul_le_mul_left a l
  have h2 : (b+1)*(b+1) ≤ a*a := Nat.mul_le_mul k k
  have h3 : b ≤ 10 := by grind
  have h4 : a ≤ 11 := by
    have u := Nat.mul_le_mul h3 h3
    apply Nat.le_of_not_gt
    intro bad
    have v : 12 ≤ a := by omega
    have w := Nat.mul_le_mul v v
    omega
  have t : ∀ x : Fin 12, ∀ y : Fin 11, y.val < x.val → Admissible x.val →
      (y.val*y.val+21)%x.val=0 → Admissible ((y.val*y.val+21)/x.val) → x.val=1 := by
    unfold Admissible
    decide
  apply t ⟨a,by omega⟩ ⟨b,by omega⟩ k ha
  · change (b*b+21)%a=0
    rw [← h, Nat.mul_mod_right]
  · change Admissible ((b*b+21)/a)
    rw [← h,Nat.mul_div_cancel_left _ (show 0 < a by omega)]
    exact hc

theorem unit_bound (u v : Nat)
    (h : 21*u*u+21*v*v=42*u*v+21) : u ≤ v + 1 := by
  apply Nat.le_of_not_gt
  intro bad
  let d := u-v
  have e : u = v+d := by omega
  have hd : d*d = 1 := by
    rw [e] at h
    grind
  have g : 2 ≤ d := by omega
  have f := Nat.mul_le_mul g g
  omega

theorem coord_le (x y z w p q : Nat)
    (hp : 0 < p) (hq : 0 < q)
    (h : p*x*x+q*y*y ≤ p*x*z+q*y*w)
    (hd : x*w ≤ z*y+1) : x ≤ z := by
  apply Nat.le_of_not_gt
  intro hx
  have hpx : 0 < p*x := Nat.mul_pos hp (by omega)
  have hu := Nat.mul_lt_mul_of_pos_left hx hpx
  have hv : q*y*y < q*y*w := by omega
  have hy : 0 < y := by
    cases y with
    | zero => simp at hv
    | succ y => omega
  have hw : y < w := by
    apply Nat.lt_of_not_ge
    intro hle
    have hc := Nat.mul_le_mul_left (q*y) hle
    omega
  have hh : (z+1)*(y+1) ≤ x*w := Nat.mul_le_mul hx hw
  grind

theorem coord_pair (a b c x y z w : Nat) (hh : a*c = b*b+21) (hle : a ≤ b)
    (h : Represents a b c ⟨x,y,z,w⟩) : x ≤ z ∧ y ≤ w := by
  change a = x*x+21*y*y ∧ b = x*z+21*y*w ∧ c = z*z+21*w*w at h
  obtain ⟨rfl,rfl,rfl⟩ := h
  have e : 21*(x*w)*(x*w)+21*(z*y)*(z*y)=42*(x*w)*(z*y)+21 := by grind
  constructor
  · apply coord_le x y z w 1 21 (by decide) (by decide) _ (unit_bound _ _ e)
    simpa using hle
  · have he : 21*(y*z)*(y*z)+21*(w*x)*(w*x)=42*(y*z)*(w*x)+21 := by grind
    apply coord_le y x w z 21 1 (by decide) (by decide) _ (unit_bound _ _ he)
    simpa [Nat.add_comm] using hle

def UniqueRep (a b c : Nat) : Prop :=
  ∃ r : Frame, Represents a b c r ∧ ∀ s : Frame, Represents a b c s → s = r

def reversePair (r : Frame) : Frame := ⟨r.z,r.w,r.x,r.y⟩

theorem reverse_rep (a b c : Nat) (r : Frame) (h : Represents a b c r) :
    Represents c b a (reversePair r) := by
  refine ⟨h.2.2, ?_, h.1⟩
  change b=r.z*r.x+21*r.w*r.y
  have g := h.2.1
  grind

theorem reverse_unique (a b c : Nat) (h : UniqueRep a b c) : UniqueRep c b a := by
  obtain ⟨r,hr,hu⟩ := h
  refine ⟨reversePair r, reverse_rep a b c r hr, ?_⟩
  intro s hs
  exact congrArg reversePair (hu _ (reverse_rep c b a s hs))

theorem square_one (x : Nat) (h : x*x=1) : x=1 := by
  have t := Nat.le_mul_self x
  cases x with
  | zero => simp at h
  | succ => omega

theorem first_unique : UniqueRep 1 0 21 := by
  refine ⟨⟨1,0,0,1⟩, ⟨rfl,rfl,rfl⟩, ?_⟩
  rintro ⟨x,y,z,w⟩ h
  change 1=x*x+21*y*y ∧ 0=x*z+21*y*w ∧ 21=z*z+21*w*w at h
  obtain ⟨ha,hb,hc⟩ := h
  have ty := Nat.le_mul_self y
  rw [Nat.mul_assoc 21] at ha
  have hy : y=0 := by omega
  subst y
  simp at ha hb
  have hx := square_one x ha.symm
  subst x
  simp at hb
  have hz : z=0 := by omega
  subst z
  rw [Nat.mul_assoc 21] at hc
  have hw := square_one w (by omega)
  subst w
  rfl

def extendPair (r : Frame) : Frame := ⟨r.x,r.y,r.z+r.x,r.w+r.y⟩

def shortenPair (r : Frame) : Frame := ⟨r.x,r.y,r.z-r.x,r.w-r.y⟩

theorem extend_rep (a b c d : Nat) (k : a ≤ b) (g : d+2*b=c+a)
    (r : Frame) (h : Represents a (b-a) d r) : Represents a b c (extendPair r) := by
  have u : b=b-a+a := by omega
  unfold Represents extendPair at *
  dsimp at *
  grind

theorem shorten_rep (a b c d : Nat) (hh : a*c=b*b+21) (k : a ≤ b) (g : d+2*b=c+a)
    (s : Frame) (h : Represents a b c s) :
    Represents a (b-a) d (shortenPair s) ∧ extendPair (shortenPair s)=s := by
  obtain ⟨x,y,z,w⟩ := s
  have ⟨hz,hw⟩ := coord_pair a b c x y z w hh k h
  have u : z=z-x+x := by omega
  have v : w=w-y+y := by omega
  constructor
  · unfold Represents shortenPair at *
    dsimp at *
    rw [u,v] at h
    have ub : b = b-a+a := by omega
    clear hh u v
    grind
  · unfold extendPair shortenPair
    dsimp
    rw [Nat.sub_add_cancel hz,Nat.sub_add_cancel hw]

theorem extend_unique (a b c d : Nat) (hh : a*c=b*b+21) (k : a ≤ b) (g : d+2*b=c+a)
    (hu : UniqueRep a (b-a) d) : UniqueRep a b c := by
  obtain ⟨r,hr,ht⟩ := hu
  refine ⟨extendPair r, extend_rep a b c d k g r hr, ?_⟩
  intro s hs
  obtain ⟨u,v⟩ := shorten_rep a b c d hh k g s hs
  exact v.symm.trans (congrArg extendPair (ht _ u))

theorem determinant_pos (a b c : Nat) (h : a*c=b*b+21) : 0 < a := by
  cases a with
  | zero => simp at h
  | succ => omega

theorem can_reduce (a b c : Nat) (h : a*c=b*b+21) (k : a ≤ b) :
    2*b ≤ c+a := by
  have ub : b=b-a+a := by omega
  have he : a*(c+a) = a*(2*b)+(b-a)*(b-a)+21 := by grind
  apply Nat.le_of_not_gt
  intro bad
  have g := Nat.mul_lt_mul_of_pos_left bad (determinant_pos a b c h)
  omega

theorem reduce_det (a b c d : Nat) (h : a*c=b*b+21) (g : d+2*b=c+a) (k : a ≤ b) :
    a*d=(b-a)*(b-a)+21 := by
  have u : b = b-a+a := by omega
  grind

theorem ascend_sorted (n : Nat)
    (ih : ∀ a b c : Nat, a+c ≤ n → a*c=b*b+21 → Admissible a → Admissible c → UniqueRep a b c)
    (a b c : Nat) (hb : a+c ≤ n+1) (h : a*c=b*b+21)
    (ha : Admissible a) (hc : Admissible c) (hs : a ≤ c) : UniqueRep a b c := by
  by_cases k : a ≤ b
  · let d := c+a-2*b
    have hg : d+2*b=c+a := Nat.sub_add_cancel (can_reduce a b c h k)
    have hp := determinant_pos a b c h
    have hl : a+d ≤ n := by omega
    exact extend_unique a b c d h k hg
      (ih a (b-a) d hl (reduce_det a b c d h hg k) ha (reduce_adm a b c d h hg ha hc))
  · have he := small_case a b c h (by omega) hs ha hc
    have he' : b=0 := by omega
    subst a b
    simp at h
    subst c
    exact first_unique

theorem ascend (n : Nat) :
    ∀ a b c : Nat, a+c ≤ n → a*c=b*b+21 → Admissible a → Admissible c → UniqueRep a b c := by
  induction n with
  | zero =>
    intro a b c hn h
    have hp := determinant_pos a b c h
    omega
  | succ n ih =>
    intro a b c hn h ha hc
    by_cases hs : a ≤ c
    · exact ascend_sorted n ih a b c hn h ha hc hs
    · have he : c*a=b*b+21 := by rw [Nat.mul_comm c a,h]
      exact reverse_unique c b a (ascend_sorted n ih c b a (by omega) he hc ha (by omega))

theorem represented_adm (a b c : Nat) (r : Frame) (h : Represents a b c r) :
    Admissible a ∧ Admissible c := by
  rw [h.1,h.2.2]
  exact ⟨norm_adm _ _, norm_adm _ _⟩

theorem solution : Claim := by
  intro a b c h
  constructor
  · constructor
    · rintro ⟨ha,hc⟩
      obtain ⟨r,hr,_⟩ := ascend (a+c) a b c (by omega) h ha hc
      exact ⟨r,hr⟩
    · rintro ⟨r,hr⟩
      exact represented_adm a b c r hr
  · intro r s hr hs
    obtain ⟨ha,hc⟩ := represented_adm a b c r hr
    obtain ⟨t,_,hu⟩ := ascend (a+c) a b c (by omega) h ha hc
    exact (hu r hr).trans (hu s hs).symm

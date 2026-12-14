import Problem

theorem aa_small (a b c : Nat) (h : a * c = b * b + 21)
    (ha : Admissible a) (hc : Admissible c) (hac : a ≤ c) (hb : b < a) :
    a = 1 ∧ b = 0 ∧ c = 21 := by
  have hs : a * a ≤ b * b + 21 := by
    rw [← h]
    exact Nat.mul_le_mul_left a hac
  have bound (k : Nat) (hk : b + k ≤ a) : a * k + b * k ≤ 21 := by
    have p := Nat.mul_le_mul_left a hk
    have q := Nat.mul_le_mul_left b hk
    rw [Nat.mul_add, Nat.mul_comm a b] at p
    rw [Nat.mul_add] at q
    omega
  have h1 := bound 1 hb
  have ht : a ≤ 11 := by
    apply Classical.byContradiction
    intro hbig
    have h2 := bound 2 (by omega)
    omega
  unfold Admissible at ha hc
  have hal : a = 1 ∨ a = 4 ∨ a = 6 ∨ a = 9 ∨ a = 10 := by omega
  have hbl : b = 0 ∨ b = 1 ∨ b = 2 ∨ b = 3 ∨ b = 4 ∨
      b = 5 ∨ b = 6 ∨ b = 7 ∨ b = 8 ∨ b = 9 := by omega
  rcases hal with rfl | rfl | rfl | rfl | rfl <;>
    rcases hbl with rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl | rfl <;>
    omega

theorem aa_pres (a d e : Nat) (he : a * e = d * d + 21)
    (ha : Admissible a) (hc : Admissible (a + d + d + e)) : Admissible e := by
  unfold Admissible at *
  constructor
  · intro h
    have hm : (a * e) % 3 = (d * d + 21) % 3 := congrArg (fun n => n % 3) he
    rw [Nat.mul_mod a e, Nat.add_mod, Nat.mul_mod d d, h] at hm
    have ca : a % 3 = 0 ∨ a % 3 = 1 := by omega
    have cd : d % 3 = 0 ∨ d % 3 = 1 ∨ d % 3 = 2 := by omega
    rcases ca with p | p <;> rcases cd with q | q | q <;>
      rw [p, q] at hm <;> omega
  · intro h
    have hm : (a * e) % 4 = (d * d + 21) % 4 := congrArg (fun n => n % 4) he
    rw [Nat.mul_mod a e, Nat.add_mod, Nat.mul_mod d d, h] at hm
    have ca : a % 4 = 0 ∨ a % 4 = 1 ∨ a % 4 = 2 := by omega
    have cd : d % 4 = 0 ∨ d % 4 = 1 ∨ d % 4 = 2 ∨ d % 4 = 3 := by omega
    rcases ca with p | p | p <;> rcases cd with q | q | q | q <;>
      rw [p, q] at hm <;> omega

theorem v6a : (∀ a b c : Nat, a * c = b * b + 21 → Admissible a → Admissible c → a ≤ c → (a = 1 ∧ b = 0 ∧ c = 21) ∨ ∃ d e : Nat, b = a + d ∧ c = a + d + d + e ∧ d < b ∧ a * e = d * d + 21 ∧ Admissible e) := by
  intro a b c h ha hc hac
  by_cases hb : b < a
  · exact Or.inl (aa_small a b c h ha hc hac hb)
  right
  have hap : 0 < a := by
    apply Classical.byContradiction
    intro hn
    have haz : a = 0 := by omega
    rw [haz, Nat.zero_mul] at h
    omega
  obtain ⟨d, rfl⟩ := Nat.exists_eq_add_of_le (show a ≤ b by omega)
  have hid : a * c = a * (a + d + d) + (d * d + 21) := by
    rw [h, Nat.add_mul a d (a + d), Nat.mul_add a a d, Nat.mul_add d a d,
      Nat.mul_comm d a, Nat.mul_add a (a + d) d, Nat.mul_add a a d]
    omega
  have hle : a + d + d ≤ c :=
    Nat.le_of_mul_le_mul_left (show a * (a + d + d) ≤ a * c by omega) hap
  obtain ⟨e, rfl⟩ := Nat.exists_eq_add_of_le hle
  rw [Nat.mul_add a (a + d + d) e] at hid
  have he : a * e = d * d + 21 := by omega
  exact ⟨d, e, rfl, rfl, by omega, he, aa_pres a d e he ha hc⟩

theorem bb_diff (u v : Nat) (h : u*u + v*v = 1 + 2*u*v) : u ≤ v+1 := by
  apply Classical.byContradiction
  intro hn
  obtain ⟨k,hk⟩ := Nat.exists_eq_add_of_le (show v+2 ≤ u by omega)
  subst u
  have h' : (v+2+k)*(v+2+k)+v*v=(k*k+4*k+4)+2*(v+2+k)*v := by
    clear h hn
    grind
  omega

theorem bb_mono (x y z w K L : Nat) (hK : 0 < K)
    (hd : K*x*x + L*y*y ≤ K*x*z + L*y*w)
    (hu : x*w ≤ y*z + 1) : x ≤ z := by
  apply Classical.byContradiction
  intro h
  have hz : z+1 ≤ x := by omega
  have hx : 0 < x := by omega
  have hlt := Nat.mul_lt_mul_of_pos_left (show z < x from hz) (Nat.mul_pos hK hx)
  have hy : y<w := by
    by_cases h' : y<w
    · exact h'
    have hw := Nat.mul_le_mul_left (L*y) (show w≤y by omega)
    omega
  have hw := Nat.mul_le_mul_left x (show y+1 ≤ w from hy)
  have hz' := Nat.mul_le_mul_left y hz
  rw [Nat.mul_add, Nat.mul_one] at hw hz'
  rw [Nat.mul_comm y x] at hz'
  have hzro : y=0 := by omega
  subst y
  simp at hd
  omega

theorem bb_det (x y z w a d e : Nat)
    (ha : a = x*x+21*y*y) (hb : a+d = x*z+21*y*w) (hc : a+d+d+e = z*z+21*w*w)
    (h : a*e=d*d+21) :
    x*w*(x*w)+y*z*(y*z) = 1+2*(x*w)*(y*z) := by
  have H : (x*x+21*y*y)*(z*z+21*w*w)+21*(2*(x*w)*(y*z)) =
      (x*z+21*y*w)*(x*z+21*y*w) + 21*(x*w*(x*w)+y*z*(y*z)) := by
    clear ha hb hc h
    grind
  rw [← ha, ← hb, ← hc] at H
  have H₁ : a*(a+d+d+e) = (a*a+(a*d+a*d))+a*e := by
    clear ha hb hc h H
    grind
  have H₂ : (a+d)*(a+d) = (a*a+(a*d+a*d))+d*d := by
    clear ha hb hc h H H₁
    grind
  rw [H₁,H₂] at H
  omega

theorem v6b : (∀ a d e : Nat, a * e = d * d + 21 → ∀ r : Frame, Represents a (a + d) (a + d + d + e) r → ∃ s : Frame, Represents a d e s ∧ r = ⟨s.x, s.y, s.x + s.z, s.y + s.w⟩) := by
  intro a d e h r hR
  rcases r with ⟨x,y,z,w⟩
  change a = x*x+21*y*y ∧ a+d = x*z+21*y*w ∧ a+d+d+e = z*z+21*w*w at hR
  obtain ⟨ha,hb,hc⟩ := hR
  have hdet := bb_det x y z w a d e ha hb hc h
  have hxz : x ≤ z := by
    apply bb_mono x y z w 1 21 (by decide)
    · simp only [Nat.one_mul]
      omega
    · exact bb_diff _ _ hdet
  have hyw : y ≤ w := by
    apply bb_mono y x w z 21 1 (by decide)
    · simp only [Nat.one_mul]
      omega
    · apply bb_diff
      rw [Nat.add_comm (y*z*(y*z)) (x*w*(x*w)), hdet, Nat.mul_right_comm 2 (x*w) (y*z)]
  obtain ⟨u,hu⟩ := Nat.exists_eq_add_of_le hxz
  obtain ⟨v,hv⟩ := Nat.exists_eq_add_of_le hyw
  subst z
  subst w
  have db : d = x*u+21*y*v := by
    have H : x*(x+u)+21*y*(y+v) = (x*x+21*y*y)+(x*u+21*y*v) := by
      clear ha hb hc h hdet hxz hyw
      grind
    omega
  have dc : e = u*u+21*v*v := by
    have H : (x+u)*(x+u)+21*(y+v)*(y+v) =
        (x*x+21*y*y)+(x*u+21*y*v)+(x*u+21*y*v)+(u*u+21*v*v) := by
      clear ha hb hc h hdet hxz hyw db
      grind
    omega
  exact ⟨⟨x,y,u,v⟩, ⟨ha,db,dc⟩,rfl⟩

theorem cc_admissible (x y : Nat) : Admissible (x * x + 21 * y * y) := by
  constructor
  · have hx : x % 3 = 0 ∨ x % 3 = 1 ∨ x % 3 = 2 := by omega
    have hy : y % 3 = 0 ∨ y % 3 = 1 ∨ y % 3 = 2 := by omega
    rw [Nat.add_mod, Nat.mul_mod x x, Nat.mul_mod (21 * y) y, Nat.mul_mod 21 y]
    rcases hx with h | h | h <;> rcases hy with k | k | k <;> rw [h, k] <;> decide
  · have hx : x % 4 = 0 ∨ x % 4 = 1 ∨ x % 4 = 2 ∨ x % 4 = 3 := by omega
    have hy : y % 4 = 0 ∨ y % 4 = 1 ∨ y % 4 = 2 ∨ y % 4 = 3 := by omega
    rw [Nat.add_mod, Nat.mul_mod x x, Nat.mul_mod (21 * y) y, Nat.mul_mod 21 y]
    rcases hx with h | h | h | h <;> rcases hy with k | k | k | k <;> rw [h, k] <;> decide

theorem cc_necessary {a b c : Nat} {r : Frame} (h : Represents a b c r) :
    Admissible a ∧ Admissible c := by
  rw [h.1, h.2.2]
  exact ⟨cc_admissible _ _, cc_admissible _ _⟩

def cc_unique (a b c : Nat) : Prop :=
  ∃ r : Frame, Represents a b c r ∧ ∀ s : Frame, Represents a b c s → s = r

def cc_flip (r : Frame) : Frame := ⟨r.z, r.w, r.x, r.y⟩

theorem cc_flip_rep {a b c : Nat} {r : Frame} (h : Represents a b c r) :
    Represents c b a (cc_flip r) := by
  refine ⟨h.2.2, ?_, h.1⟩
  change b = r.z * r.x + 21 * r.w * r.y
  rw [h.2.1]
  simp only [Nat.mul_left_comm, Nat.mul_comm]

theorem cc_swap {a b c : Nat} (h : cc_unique a b c) : cc_unique c b a := by
  obtain ⟨r, hr, hu⟩ := h
  refine ⟨cc_flip r, cc_flip_rep hr, ?_⟩
  intro s hs
  exact congrArg cc_flip (hu (cc_flip s) (cc_flip_rep hs))

theorem cc_sq_one {n : Nat} (h : n * n = 1) : n = 1 := by
  cases n with
  | zero => simp at h
  | succ n =>
    rw [Nat.succ_mul] at h
    omega

theorem cc_terminal : cc_unique 1 0 21 := by
  refine ⟨⟨1, 0, 0, 1⟩, ⟨rfl, rfl, rfl⟩, ?_⟩
  rintro ⟨x, y, z, w⟩ ⟨h₁, h₂, h₃⟩
  change 1 = x * x + 21 * y * y at h₁
  change 0 = x * z + 21 * y * w at h₂
  change 21 = z * z + 21 * w * w at h₃
  have hy : y = 0 := by
    rw [Nat.mul_assoc] at h₁
    cases y with
    | zero => rfl
    | succ y =>
      rw [Nat.succ_mul y] at h₁
      omega
  subst y
  simp only [Nat.mul_zero, Nat.zero_mul, Nat.add_zero] at h₁ h₂
  have hx := cc_sq_one h₁.symm
  subst x
  rw [Nat.one_mul] at h₂
  subst z
  rw [Nat.zero_mul, Nat.zero_add, Nat.mul_assoc] at h₃
  have hw : w = 1 := cc_sq_one (by omega)
  subst w
  rfl

theorem cc_forward {a d e : Nat} {r : Frame} (h : Represents a d e r) :
    Represents a (a + d) (a + d + d + e) ⟨r.x, r.y, r.x + r.z, r.y + r.w⟩ := by
  refine ⟨h.1, ?_, ?_⟩
  · change a + d = r.x * (r.x + r.z) + 21 * r.y * (r.y + r.w)
    rw [h.1, h.2.1]
    simp only [Nat.mul_add, Nat.add_mul, Nat.mul_left_comm, Nat.mul_comm,
      Nat.add_assoc, Nat.add_left_comm]
  · change a + d + d + e = (r.x + r.z) * (r.x + r.z) + 21 * (r.y + r.w) * (r.y + r.w)
    rw [h.1, h.2.1, h.2.2]
    simp only [Nat.mul_add, Nat.add_mul, Nat.mul_left_comm, Nat.mul_comm,
      Nat.add_assoc, Nat.add_left_comm, Nat.add_comm]

theorem v6c (v6a : (∀ a b c : Nat, a * c = b * b + 21 → Admissible a → Admissible c → a ≤ c → (a = 1 ∧ b = 0 ∧ c = 21) ∨ ∃ d e : Nat, b = a + d ∧ c = a + d + d + e ∧ d < b ∧ a * e = d * d + 21 ∧ Admissible e)) (v6b : (∀ a d e : Nat, a * e = d * d + 21 → ∀ r : Frame, Represents a (a + d) (a + d + d + e) r → ∃ s : Frame, Represents a d e s ∧ r = ⟨s.x, s.y, s.x + s.z, s.y + s.w⟩)) : Claim := by
  have solveAll : ∀ b a c : Nat, a * c = b * b + 21 → Admissible a → Admissible c →
      cc_unique a b c := by
    intro b
    induction b using Nat.strongRecOn with
    | ind b ih =>
      have ordered : ∀ a c : Nat, a * c = b * b + 21 → Admissible a → Admissible c →
          a ≤ c → cc_unique a b c := by
        intro a c h ha hc hac
        rcases v6a a b c h ha hc hac with ⟨rfl, rfl, rfl⟩ | ⟨d, e, rfl, rfl, hd, he, hae⟩
        · exact cc_terminal
        · obtain ⟨r, hr, hu⟩ := ih d hd a e he ha hae
          refine ⟨⟨r.x, r.y, r.x + r.z, r.y + r.w⟩, cc_forward hr, ?_⟩
          intro s hs
          obtain ⟨t, ht, hst⟩ := v6b a d e he s hs
          rw [hst, hu t ht]
      intro a c h ha hc
      rcases Nat.le_total a c with hac | hca
      · exact ordered a c h ha hc hac
      · exact cc_swap (ordered c a ((Nat.mul_comm c a).trans h) hc ha hca)
  intro a b c h
  constructor
  · constructor
    · rintro ⟨ha, hc⟩
      obtain ⟨r, hr, _⟩ := solveAll b a c h ha hc
      exact ⟨r, hr⟩
    · rintro ⟨r, hr⟩
      exact cc_necessary hr
  · intro r s hr hs
    obtain ⟨ha, hc⟩ := cc_necessary hr
    obtain ⟨t, _, hu⟩ := solveAll b a c h ha hc
    exact (hu r hr).trans (hu s hs).symm

theorem solution : Claim := (@v6c (@v6a) (@v6b))

import Problem

def V6Color {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x : Vertex n) (r p : Fin n) (s i j k : Bool) : Prop :=
  (Path (Linked T A B) x (r,false) → s = i) ∧
  (Path (Linked T A B) x (r,true) → s = j) ∧
  (Path (Linked T A B) x (p,false) → s = k) ∧
  (Path (Linked T A B) (r,false) (r,true) → i = j) ∧
  (Path (Linked T A B) (r,false) (p,false) → i = k) ∧
  (Path (Linked T A B) (r,true) (p,false) → j = k)

noncomputable def V6ind (P : Prop) : Int :=
  @ite Int P (Classical.propDecidable P) 1 0

theorem aa_trans {V : Type} {R : V → V → Prop} {x y z : V}
    (h : Path R x y) (k : Path R y z) : Path R x z := by
  induction k with
  | here => exact h
  | step _ e ih => exact .step ih e

theorem aa_sym {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)}
    {x y : Vertex n} (h : Path (Linked T A B) x y) : Path (Linked T A B) y x := by
  induction h with
  | here => exact .here
  | step _ e ih =>
    refine aa_trans (.step .here ?_) ih
    rcases e with ⟨h₁,h₂⟩ | ⟨h₁,h₂,h₃⟩
    · refine .inl ⟨h₁.symm, ?_⟩
      rw [← h₁]
      exact Or.elim h₂ Or.inr Or.inl
    · exact .inr ⟨h₁.symm, Ne.symm h₂, h₁ ▸ h₃⟩

theorem aa_iff {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)}
    {x y z : Vertex n} (h : Path (Linked T A B) x y) :
    Path (Linked T A B) x z ↔ Path (Linked T A B) y z :=
  ⟨aa_trans (aa_sym h), aa_trans h⟩

theorem aa_along {V : Type} {R : V → V → Prop} {f : V → Bool}
    (g : ∀ {a b : V}, R a b → f a = f b)
    {x y : V} (h : Path R x y) : f x = f y := by
  induction h with
  | here => rfl
  | step _ e ih => exact ih.trans (g e)

theorem aa_mono {n : Nat} {T : Fin n → Bool} {A B A' B' : List (Edge n)}
    (inclA : ∀ e, e ∈ A → e ∈ A') (inclB : ∀ e, e ∈ B → e ∈ B')
    {x y : Vertex n} (h : Linked T A B x y) : Linked T A' B' x y := by
  rcases h with ⟨hl,hj⟩ | hv
  · have inc : ∀ e, e ∈ (if x.2 then B else A) → e ∈ (if x.2 then B' else A') := by
      cases x.2
      · exact inclA
      · exact inclB
    exact .inl ⟨hl, Or.imp (inc _) (inc _) hj⟩
  · exact .inr hv

theorem aa_color {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)}
    {x : Vertex n} {r p : Fin n} {s : Bool} (f : Vertex n → Bool)
    (h : f x = s) (g : ∀ {y z}, Linked T A B y z → f y = f z) :
    V6Color T A B x r p s (f (r,false)) (f (r,true)) (f (p,false)) := by
  subst s
  have along : ∀ {a b}, Path (Linked T A B) a b → f a = f b :=
    fun h' => aa_along (R := Linked T A B) (f := f) @g h'
  exact ⟨along, along, along, along, along, along⟩

theorem aa_local {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)}
    {x : Vertex n} {r p : Fin n} {s i j k : Bool}
    (h : V6Color T A B x r p s i j k) :
    ∃ f : Vertex n → Bool, f x = s ∧ f (r,false) = i ∧ f (r,true) = j ∧
      f (p,false) = k ∧ ∀ {y z}, Linked T A B y z → f y = f z := by
  classical
  let f (z : Vertex n) : Bool :=
    if Path (Linked T A B) z (p,false) then k else
    if Path (Linked T A B) z (r,true) then j else
    if Path (Linked T A B) z (r,false) then i else s
  rcases h with ⟨hxi,hxj,hxk,hij,hik,hjk⟩
  refine ⟨f, ?_, ?_, ?_, ?_, ?_⟩
  · dsimp [f]
    split
    · exact (hxk ‹_›).symm
    split
    · exact (hxj ‹_›).symm
    split
    · exact (hxi ‹_›).symm
    · rfl
  · dsimp [f]
    split
    · exact (hik ‹_›).symm
    split
    · exact (hij ‹_›).symm
    · exact if_pos Path.here
  · dsimp [f]
    split
    · exact (hjk ‹_›).symm
    · exact if_pos Path.here
  · exact if_pos Path.here
  · intro y z e
    have hyz : Path (Linked T A B) y z := .step .here e
    simp only [f, aa_iff hyz]

theorem aa_ends {n : Nat} {side : Fin n → Bool} {r p : Fin n} {b l : Bool}
    {A B : List (Edge n)} {x y : Fin n} (h : OnSide side r p b (A ++ B))
    (e : Joins (if l then B else A) x y) :
    Fits side r p b x ∧ Fits side r p b y := by
  have incl : ∀ a, a ∈ (if l then B else A) → a ∈ A ++ B := by
    intro a
    cases l
    · exact fun m => List.mem_append.mpr (.inl m)
    · exact fun m => List.mem_append.mpr (.inr m)
  rcases e with h₁ | h₂
  · exact h (x,y) (incl _ h₁)
  · exact And.symm (h (y,x) (incl _ h₂))

theorem aa_split {n : Nat} {A B C D : List (Edge n)} {x y : Fin n} {l : Bool}
    (e : Joins (if l then B ++ D else A ++ C) x y) :
    Joins (if l then B else A) x y ∨ Joins (if l then D else C) x y := by
  have e' : Joins ((if l then B else A) ++ (if l then D else C)) x y := by
    cases l <;> exact e
  simp only [Joins, List.mem_append] at e'
  rcases e' with (m | m) | (m | m)
  · exact .inl (.inl m)
  · exact .inr (.inl m)
  · exact .inl (.inr m)
  · exact .inr (.inr m)

theorem v6a : (∀ (n : Nat) (A B C D : List (Edge n)) (T side : Fin n → Bool) (u v r p : Fin n),
  r ≠ p → T p = true →
  OnSide side r p false (A ++ B) → OnSide side r p true (C ++ D) →
  Fits side r p false u → Fits side r p true v →
  ∀ b : Bool,
    (¬ Path (Linked T (A ++ C) (B ++ D)) (u,false) (v,b)) ↔
    ∃ i j k : Bool,
      V6Color T A B (u,false) r p false i j k ∧
      V6Color T C D (v,b) r p true i j k) := by
  classical
  intro n A B C D T side u v r p _ hp hL hR hu hv b
  constructor
  · intro h
    let f (z : Vertex n) : Bool :=
      if Path (Linked T (A ++ C) (B ++ D)) z (v,b) then true else false
    have hf : ∀ {y z}, Linked T (A ++ C) (B ++ D) y z → f y = f z := by
      intro y z e
      have hyz : Path (Linked T (A ++ C) (B ++ D)) y z := .step .here e
      simp only [f, aa_iff hyz]
    refine ⟨f (r,false), f (r,true), f (p,false), ?_, ?_⟩
    · apply aa_color f (if_neg h)
      intro y z e
      exact hf (aa_mono (fun _ m => List.mem_append.mpr (.inl m))
        (fun _ m => List.mem_append.mpr (.inl m)) e)
    · apply aa_color f (if_pos Path.here)
      intro y z e
      exact hf (aa_mono (fun _ m => List.mem_append.mpr (.inr m))
        (fun _ m => List.mem_append.mpr (.inr m)) e)
  · rintro ⟨i,j,k,h₁,h₂⟩ path
    obtain ⟨f,fu,fi,fj,fk,hf⟩ := aa_local h₁
    obtain ⟨g,gv,gi,gj,gk,hg⟩ := aa_local h₂
    have agree (z : Vertex n) (a : Fits side r p false z.1)
        (c : Fits side r p true z.1) : f z = g z := by
      rcases z with ⟨w,t⟩
      have hw : w = r ∨ w = p := by
        rcases a with d | d | d
        · exact .inl d
        · exact .inr d
        rcases c with e | e | e
        · exact .inl e
        · exact .inr e
        · exact Bool.false_ne_true (d.symm.trans e) |>.elim
      rcases hw with hw | hw
      · subst w
        cases t
        · exact fi.trans gi.symm
        · exact fj.trans gj.symm
      · subst w
        cases t
        · exact fk.trans gk.symm
        · have ef : f (p,true) = f (p,false) := hf (.inr ⟨rfl, by simp, hp⟩)
          have eg : g (p,true) = g (p,false) := hg (.inr ⟨rfl, by simp, hp⟩)
          exact (ef.trans fk).trans (eg.trans gk).symm
    let F (z : Vertex n) : Bool := if Fits side r p false z.1 then f z else g z
    have left {z : Vertex n} (a : Fits side r p false z.1) : F z = f z := if_pos a
    have right {z : Vertex n} (c : Fits side r p true z.1) : F z = g z := by
      dsimp [F]
      split
      · exact agree z ‹_› c
      · rfl
    have same : ∀ {y z}, Linked T (A ++ C) (B ++ D) y z → F y = F z := by
      intro y z e
      rcases e with ⟨hl,hj⟩ | ⟨he,hn,ht⟩
      · rcases aa_split hj with ha | hc
        · obtain ⟨a,a'⟩ := aa_ends hL ha
          exact (left a).trans ((hf (.inl ⟨hl,ha⟩)).trans (left a').symm)
        · obtain ⟨c,c'⟩ := aa_ends hR hc
          exact (right c).trans ((hg (.inl ⟨hl,hc⟩)).trans (right c').symm)
      · dsimp [F]
        rw [← he]
        split
        · exact hf (.inr ⟨he,hn,ht⟩)
        · exact hg (.inr ⟨he,hn,ht⟩)
    have bad := aa_along (R := Linked T (A ++ C) (B ++ D)) (f := F) @same path
    rw [left (z := (u,false)) hu, right (z := (v,b)) hv, fu, gv] at bad
    contradiction

def bb_imp (a b c : Bool) : Bool :=
  if a then b == c else true

def bb_tri (a b c : Bool) : Bool :=
  bb_imp a b c && bb_imp b a c

def bb_good (a b c d e f : Bool) : Bool :=
  bb_tri a b d && bb_tri a c e && bb_tri b c f && bb_tri d e f

def bb_col (a b c d e f s i j k : Bool) : Bool :=
  bb_imp a s i && bb_imp b s j && bb_imp c s k &&
  bb_imp d i j && bb_imp e i k && bb_imp f j k

def bb_any (f : Bool → Bool) : Bool :=
  f false || f true

def bb_sep (a b c d e f g h i j k l : Bool) (rev : Bool) : Bool :=
  bb_any fun x => bb_any fun y => bb_any fun z =>
    bb_col a b c d e f false x y z &&
    bb_col g h i j k l true (if rev then y else x) (if rev then x else y) z

def bb_num (b : Bool) : Int :=
  if b then 1 else 0

def bb_mark (c e f t : Bool) : Bool :=
  (e || f) && c == t

def bb_rule (a b c d e f g h i j k l : Bool) : Prop :=
  bb_good a b c d e f = true →
  bb_good g h i j k l = true →
  let left := bb_num a - bb_num b
  let right := bb_num g - bb_num h
  bb_num (!(bb_sep a b c d e f g h i j k l false)) -
  bb_num (!(bb_sep a b c d e f g h i j k l true)) =
    left * right -
    (bb_num (bb_mark c e f false) * left) * (bb_num (bb_mark i k l false) * right) -
    (bb_num (bb_mark c e f true) * left) * (bb_num (bb_mark i k l true) * right)

theorem bb_finite : ∀ (a b c d e f g h i j k l : Bool), bb_rule a b c d e f g h i j k l := by
  unfold bb_rule
  decide

theorem bb_cat {V : Type} {R : V → V → Prop} {x y z : V}
    (h : Path R x y) (g : Path R y z) : Path R x z := by
  induction g with
  | here => exact h
  | step _ e ih => exact .step ih e

theorem bb_link_rev {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Vertex n}
    (h : Linked T A B x y) : Linked T A B y x := by
  rcases h with ⟨a, b⟩ | ⟨a, b, c⟩
  · left
    refine ⟨a.symm, ?_⟩
    rw [← a]
    exact Or.symm b
  · right
    exact ⟨a.symm, Ne.symm b, a ▸ c⟩

theorem bb_rev {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Vertex n}
    (h : Path (Linked T A B) x y) : Path (Linked T A B) y x := by
  induction h with
  | here => exact .here
  | step _ e ih => exact bb_cat (.step .here (bb_link_rev e)) ih

def bb_flip {n : Nat} (x : Vertex n) : Vertex n := (x.1, !x.2)

theorem bb_link_flip {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Vertex n}
    (h : Linked T A B x y) : Linked T B A (bb_flip x) (bb_flip y) := by
  rcases x with ⟨x, a⟩
  rcases y with ⟨y, b⟩
  cases a <;> cases b <;> simpa [bb_flip, Linked] using h

theorem bb_path_flip {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)} {x y : Vertex n}
    (h : Path (Linked T A B) x y) : Path (Linked T B A) (bb_flip x) (bb_flip y) := by
  induction h with
  | here => exact .here
  | step _ e ih => exact .step ih (bb_link_flip e)

theorem bb_flip_iff {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x y : Fin n)
    (a b : Bool) :
    Path (Linked T A B) (x,a) (y,b) ↔ Path (Linked T B A) (x,!a) (y,!b) := by
  constructor
  · intro h
    exact bb_path_flip h
  · intro h
    simpa [bb_flip] using bb_path_flip h

theorem bb_flip_p {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x p : Fin n)
    (hp : T p = true) (a : Bool) :
    Path (Linked T A B) (x,a) (p,false) ↔ Path (Linked T B A) (x,!a) (p,false) := by
  rw [bb_flip_iff]
  have h : Path (Linked T B A) (p,true) (p,false) :=
    .step .here (Or.inr ⟨rfl, (show true ≠ false from by decide), hp⟩)
  exact ⟨fun g => bb_cat g h, fun g => bb_cat g (bb_rev h)⟩

theorem bb_switch {n : Nat} (T : Fin n → Bool) (C D : List (Edge n)) (v r p : Fin n)
    (hp : T p = true) (i j k : Bool) :
    V6Color T D C (v,true) r p true i j k ↔
    V6Color T C D (v,false) r p true j i k := by
  unfold V6Color
  rw [bb_flip_iff T D C v r true false, bb_flip_iff T D C v r true true,
      bb_flip_p T D C v p hp true, bb_flip_iff T D C r r false true,
      bb_flip_p T D C r p hp false, bb_flip_p T D C r p hp true]
  constructor
  · rintro ⟨a,b,c,d,e,f⟩
    exact ⟨b,a,c,fun h => (d (bb_rev h)).symm,f,e⟩
  · rintro ⟨a,b,c,d,e,f⟩
    exact ⟨b,a,c,fun h => (d (bb_rev h)).symm,f,e⟩

theorem bb_imp_ok (a b c : Bool) : bb_imp a b c = true ↔ (a = true → b = c) := by
  cases a <;> simp [bb_imp]

theorem bb_any_ok (q : Bool → Bool) : bb_any q = true ↔ ∃ b, q b = true := by
  rw [bb_any, Bool.or_eq_true]
  constructor
  · rintro (h | h)
    · exact ⟨false, h⟩
    · exact ⟨true, h⟩
  · rintro ⟨b, h⟩
    cases b
    · exact .inl h
    · exact .inr h

theorem bb_equal (a b : Bool) : a = b ↔ (a = true ↔ b = true) := by
  cases a <;> cases b <;> decide

noncomputable def bb_conn {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x y : Vertex n) : Bool := by
  classical
  exact decide (Path (Linked T A B) x y)

theorem bb_conn_ok {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x y : Vertex n) : bb_conn T A B x y = true ↔ Path (Linked T A B) x y := by
  classical
  simp [bb_conn]

theorem bb_tri_ok {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x y z : Vertex n) :
    bb_tri (bb_conn T A B x y) (bb_conn T A B x z) (bb_conn T A B y z) = true := by
  rw [bb_tri, Bool.and_eq_true, bb_imp_ok, bb_imp_ok,
      bb_equal (bb_conn T A B x z) (bb_conn T A B y z),
      bb_equal (bb_conn T A B x y) (bb_conn T A B y z)]
  simp only [bb_conn_ok]
  constructor
  · intro h
    exact ⟨fun g => bb_cat (bb_rev h) g, fun g => bb_cat h g⟩
  · intro h
    exact ⟨fun g => bb_cat (bb_rev g) h, fun g => bb_cat h (bb_rev g)⟩

theorem bb_good_ok {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (x y z w : Vertex n) :
    bb_good (bb_conn T A B x y) (bb_conn T A B x z) (bb_conn T A B x w)
      (bb_conn T A B y z) (bb_conn T A B y w) (bb_conn T A B z w) = true := by
  simp only [bb_good, Bool.and_eq_true, bb_tri_ok, and_self]

theorem bb_col_ok {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (u r p : Fin n) (s i j k : Bool) :
    bb_col (bb_conn T A B (u,false) (r,false)) (bb_conn T A B (u,false) (r,true))
      (bb_conn T A B (u,false) (p,false)) (bb_conn T A B (r,false) (r,true))
      (bb_conn T A B (r,false) (p,false)) (bb_conn T A B (r,true) (p,false)) s i j k = true ↔
    V6Color T A B (u,false) r p s i j k := by
  simp only [bb_col, Bool.and_eq_true, bb_imp_ok, bb_conn_ok, V6Color, and_assoc]

theorem bb_sep_ok {n : Nat} (T : Fin n → Bool) (A B C D : List (Edge n))
    (u v r p : Fin n) (rev : Bool) :
    bb_sep (bb_conn T A B (u,false) (r,false)) (bb_conn T A B (u,false) (r,true))
      (bb_conn T A B (u,false) (p,false)) (bb_conn T A B (r,false) (r,true))
      (bb_conn T A B (r,false) (p,false)) (bb_conn T A B (r,true) (p,false))
      (bb_conn T C D (v,false) (r,false)) (bb_conn T C D (v,false) (r,true))
      (bb_conn T C D (v,false) (p,false)) (bb_conn T C D (r,false) (r,true))
      (bb_conn T C D (r,false) (p,false)) (bb_conn T C D (r,true) (p,false)) rev = true ↔
    ∃ i j k : Bool, V6Color T A B (u,false) r p false i j k ∧
      V6Color T C D (v,false) r p true (if rev then j else i) (if rev then i else j) k := by
  simp only [bb_sep, bb_any_ok, Bool.and_eq_true, bb_col_ok]

theorem bb_num_ok {b : Bool} {P : Prop} (h : b = true ↔ P) : bb_num b = V6ind P := by
  classical
  simp only [bb_num, V6ind, h]

theorem bb_num_neg {b : Bool} {P : Prop} (h : b = true ↔ ¬ P) :
    bb_num (!b) = V6ind P := by
  classical
  apply bb_num_ok
  have hk : (!b) = true ↔ ¬ b = true := by cases b <;> decide
  rw [hk, h]
  exact ⟨fun g => Classical.byContradiction g, fun g f => f g⟩

theorem bb_num_conn {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) (x y : Vertex n) :
    bb_num (bb_conn T A B x y) = V6ind (Path (Linked T A B) x y) :=
  bb_num_ok (bb_conn_ok T A B x y)

theorem bb_num_mark {n : Nat} (T : Fin n → Bool) (A B : List (Edge n))
    (u r p : Fin n) (hit : Bool) :
    bb_num (bb_mark (bb_conn T A B (u,false) (p,false))
      (bb_conn T A B (r,false) (p,false)) (bb_conn T A B (r,true) (p,false)) hit) =
    V6ind (Marked T A B u r p hit) := by
  apply bb_num_ok
  rw [bb_mark, Bool.and_eq_true, Bool.or_eq_true, beq_iff_eq,
      bb_equal (bb_conn T A B (u,false) (p,false)) hit]
  simp only [bb_conn_ok, Marked]
  constructor
  · rintro ⟨a,h⟩
    refine ⟨?_, h⟩
    rcases a with a | a
    · exact ⟨false, a⟩
    · exact ⟨true, a⟩
  · rintro ⟨⟨b,a⟩, h⟩
    refine ⟨?_, h⟩
    cases b
    · exact .inl a
    · exact .inr a

theorem v6b (v6a : (∀ (n : Nat) (A B C D : List (Edge n)) (T side : Fin n → Bool) (u v r p : Fin n),
  r ≠ p → T p = true →
  OnSide side r p false (A ++ B) → OnSide side r p true (C ++ D) →
  Fits side r p false u → Fits side r p true v →
  ∀ b : Bool,
    (¬ Path (Linked T (A ++ C) (B ++ D)) (u,false) (v,b)) ↔
    ∃ i j k : Bool,
      V6Color T A B (u,false) r p false i j k ∧
      V6Color T C D (v,b) r p true i j k)) : (∀ (n : Nat) (A B C D : List (Edge n)) (T side : Fin n → Bool) (u v r p : Fin n),
  r ≠ p → T p = true →
  OnSide side r p false (A ++ B) → OnSide side r p true (C ++ D) →
  Fits side r p false u → Fits side r p true v →
  let dL := V6ind (Path (Linked T A B) (u,false) (r,false)) -
            V6ind (Path (Linked T A B) (u,false) (r,true))
  let dR := V6ind (Path (Linked T C D) (v,false) (r,false)) -
            V6ind (Path (Linked T C D) (v,false) (r,true))
  V6ind (Path (Linked T (A ++ C) (B ++ D)) (u,false) (v,false)) -
    V6ind (Path (Linked T (A ++ D) (B ++ C)) (u,false) (v,true)) =
    dL * dR -
    (V6ind (Marked T A B u r p false) * dL) * (V6ind (Marked T C D v r p false) * dR) -
    (V6ind (Marked T A B u r p true) * dL) * (V6ind (Marked T C D v r p true) * dR)) := by
  intro n A B C D T side u v r p hr hp hL hR hu hv
  have hR' : OnSide side r p true (D ++ C) := by
    intro e he
    apply hR e
    rw [List.mem_append] at he ⊢
    exact Or.symm he
  have h0 := v6a n A B C D T side u v r p hr hp hL hR hu hv false
  have h1 := v6a n A B D C T side u v r p hr hp hL hR' hu hv true
  simp only [bb_switch T C D v r p hp] at h1
  have n0 := bb_num_neg ((bb_sep_ok T A B C D u v r p false).trans h0.symm)
  have n1 := bb_num_neg ((bb_sep_ok T A B C D u v r p true).trans h1.symm)
  have rule := bb_finite _ _ _ _ _ _ _ _ _ _ _ _
    (bb_good_ok T A B (u,false) (r,false) (r,true) (p,false))
    (bb_good_ok T C D (v,false) (r,false) (r,true) (p,false))
  simpa only [n0, n1, bb_num_mark, bb_num_conn] using rule

def cc_sum {α : Type} (l : List α) (f : α → Int) : Int :=
  (l.map f).sum

theorem cc_nil {α : Type} (f : α → Int) :
    cc_sum [] f = 0 := by
  simp [cc_sum]

theorem cc_cons {α : Type} (a : α) (l : List α) (f : α → Int) :
    cc_sum (a :: l) f = f a + cc_sum l f := by
  simp [cc_sum]

theorem cc_append {α : Type} (l t : List α) (f : α → Int) :
    cc_sum (l ++ t) f = cc_sum l f + cc_sum t f := by
  induction l with
  | nil => simp [cc_nil]
  | cons a l ih => rw [List.cons_append, cc_cons, cc_cons, ih, Int.add_assoc]

theorem cc_map {α β : Type} (l : List α) (g : α → β) (f : β → Int) :
    cc_sum (l.map g) f = cc_sum l (fun a => f (g a)) := by
  induction l with
  | nil => rw [List.map_nil, cc_nil, cc_nil]
  | cons a l ih => rw [List.map_cons, cc_cons, cc_cons, ih]

theorem cc_congr {α : Type} {l : List α} {f g : α → Int}
    (h : ∀ a ∈ l, f a = g a) : cc_sum l f = cc_sum l g := by
  induction l with
  | nil => rw [cc_nil, cc_nil]
  | cons a l ih =>
    rw [cc_cons, cc_cons, h a (by simp), ih (fun b hb => h b (by simp [hb]))]

theorem cc_cast {α : Type} (l : List α) (f : α → Nat) :
    ((l.map f).sum : Int) = cc_sum l (fun a => (f a : Int)) := by
  induction l with
  | nil => simp [cc_nil]
  | cons a l ih => rw [List.map_cons, List.sum_cons, Int.natCast_add, ih, cc_cons]

theorem cc_zero {α : Type} (l : List α) : cc_sum l (fun _ => 0) = 0 := by
  induction l with
  | nil => exact cc_nil _
  | cons a l ih => rw [cc_cons, ih, Int.add_zero]

theorem cc_add {α : Type} (l : List α) (f g : α → Int) :
    cc_sum l (fun a => f a + g a) = cc_sum l f + cc_sum l g := by
  induction l with
  | nil => simp only [cc_nil, Int.add_zero]
  | cons a l ih =>
    simp only [cc_cons, ih]
    omega

theorem cc_sub {α : Type} (l : List α) (f g : α → Int) :
    cc_sum l (fun a => f a - g a) = cc_sum l f - cc_sum l g := by
  induction l with
  | nil => simp [cc_nil]
  | cons a l ih =>
    simp only [cc_cons, ih]
    omega

theorem cc_mul {α : Type} (l : List α) (f : α → Int) (z : Int) :
    cc_sum l (fun a => f a * z) = cc_sum l f * z := by
  induction l with
  | nil => simp [cc_nil]
  | cons a l ih => rw [cc_cons, cc_cons, ih, Int.add_mul]

theorem cc_lmul {α : Type} (l : List α) (z : Int) (f : α → Int) :
    cc_sum l (fun a => z * f a) = z * cc_sum l f := by
  induction l with
  | nil => simp [cc_nil]
  | cons a l ih => rw [cc_cons, cc_cons, ih, Int.mul_add]

theorem cc_swap {α β : Type} (l : List α) (t : List β) (f : α → β → Int) :
    cc_sum l (fun a => cc_sum t (f a)) =
      cc_sum t (fun b => cc_sum l (fun a => f a b)) := by
  induction l with
  | nil => simp only [cc_nil, cc_zero]
  | cons a l ih =>
    simp only [cc_cons, ih, cc_add]

theorem cc_choice_cons {α : Type} (x : α) (l : List α) (f : List α → Int) :
    cc_sum (Choices (x :: l)) f =
      cc_sum (Choices l) f + cc_sum (Choices l) (fun a => f (x :: a)) := by
  rw [Choices, cc_append, cc_map]

theorem cc_choice_app {α : Type} (l t : List α) (f : List α → Int) :
    cc_sum (Choices (l ++ t)) f =
      cc_sum (Choices l) (fun a => cc_sum (Choices t) (fun b => f (a ++ b))) := by
  induction l generalizing f with
  | nil => simp only [List.nil_append, Choices, cc_cons, cc_nil, Int.add_zero]
  | cons a l ih =>
    rw [List.cons_append, cc_choice_cons, cc_choice_cons, ih, ih]
    rfl

theorem cc_choice_perm {α : Type} {l t : List α} (e : List.Perm l t)
    (f : List α → Int) (hf : ∀ a b, List.Perm a b → f a = f b) :
    cc_sum (Choices l) f = cc_sum (Choices t) f := by
  induction e generalizing f with
  | nil => rfl
  | cons x e ih =>
    rw [cc_choice_cons, cc_choice_cons, ih f hf,
        ih (fun a => f (x :: a)) (fun _ _ h => hf _ _ (.cons x h))]
  | swap x y l =>
    have hs : cc_sum (Choices l) (fun a => f (y :: x :: a)) =
        cc_sum (Choices l) (fun a => f (x :: y :: a)) := by
      apply cc_congr
      intro a _
      exact hf _ _ (.swap _ _ _)
    simp only [cc_choice_cons, hs]
    omega
  | trans _ _ h₁ h₂ => exact (h₁ f hf).trans (h₂ f hf)

def cc_both {α : Type} (l : List α) (f : List α → List α → Int) : Int :=
  cc_sum (Choices l) (fun a => cc_sum (Choices l) (f a))

theorem cc_both_congr {α : Type} {l : List α} {f g : List α → List α → Int}
    (h : ∀ a b, a ∈ Choices l → b ∈ Choices l → f a b = g a b) :
    cc_both l f = cc_both l g := by
  exact cc_congr (fun a ha => cc_congr (fun b hb => h a b ha hb))

theorem cc_both_sub {α : Type} (l : List α) (f g : List α → List α → Int) :
    cc_both l (fun a b => f a b - g a b) = cc_both l f - cc_both l g := by
  simp only [cc_both, cc_sub]

theorem cc_both_mul {α : Type} (l : List α) (f : List α → List α → Int) (z : Int) :
    cc_both l (fun a b => f a b * z) = cc_both l f * z := by
  simp only [cc_both, cc_mul]

theorem cc_both_lmul {α : Type} (l : List α) (z : Int) (f : List α → List α → Int) :
    cc_both l (fun a b => z * f a b) = z * cc_both l f := by
  simp only [cc_both, cc_lmul]

theorem cc_both_swap {α : Type} (l : List α) (f : List α → List α → Int) :
    cc_both l f = cc_both l (fun a b => f b a) := by
  exact cc_swap _ _ f

theorem cc_both_app {α : Type} (l t : List α) (f : List α → List α → Int) :
    cc_both (l ++ t) f =
      cc_both l (fun a b => cc_both t (fun c d => f (a ++ c) (b ++ d))) := by
  simp only [cc_both, cc_choice_app]
  apply cc_congr
  intro a _
  exact cc_swap (Choices t) (Choices l)
    (fun c b => cc_sum (Choices t) (fun d => f (a ++ c) (b ++ d)))

theorem cc_both_perm {α : Type} {l t : List α} (e : List.Perm l t)
    (f : List α → List α → Int)
    (hf : ∀ a b c d, List.Perm a c → List.Perm b d → f a b = f c d) :
    cc_both l f = cc_both t f := by
  unfold cc_both
  refine Eq.trans (cc_choice_perm e _ ?_) ?_
  · intro a c hac
    exact cc_congr (fun b _ => hf a b c b hac (.refl b))
  · apply cc_congr
    intro a _
    exact cc_choice_perm e (f a) (fun b d h => hf a b a d (.refl a) h)

theorem cc_mem {α : Type} {l a : List α} (h : a ∈ Choices l) :
    ∀ x ∈ a, x ∈ l := by
  induction l generalizing a with
  | nil =>
    simp [Choices] at h
    subst a
    simp
  | cons y l ih =>
    rw [Choices, List.mem_append, List.mem_map] at h
    rcases h with ha | ⟨a, ha, rfl⟩
    · intro x hx
      exact List.mem_cons_of_mem _ (ih ha x hx)
    · intro x hx
      rcases List.mem_cons.mp hx with hxy | hx
      · exact List.mem_cons.mpr (.inl hxy)
      · exact List.mem_cons_of_mem _ (ih ha x hx)

theorem cc_side {n : Nat} {side : Fin n → Bool} {r p : Fin n} {s : Bool}
    {l a b : List (Edge n)} (hs : OnSide side r p s l)
    (ha : a ∈ Choices l) (hb : b ∈ Choices l) : OnSide side r p s (a ++ b) := by
  intro x hx
  apply hs
  rcases List.mem_append.mp hx with h | h
  · exact cc_mem ha x h
  · exact cc_mem hb x h

noncomputable def cc_hit {n : Nat} (T : Fin n → Bool) (u v : Fin n) (s : Bool)
    (a b : List (Edge n)) : Int :=
  V6ind (Path (Linked T a b) (u,false) (v,s))

noncomputable def cc_diff {n : Nat} (T : Fin n → Bool) (u r : Fin n)
    (a b : List (Edge n)) : Int :=
  cc_hit T u r false a b - cc_hit T u r true a b

noncomputable def cc_mark {n : Nat} (T : Fin n → Bool) (u r p : Fin n) (s : Bool)
    (a b : List (Edge n)) : Int :=
  V6ind (Marked T a b u r p s) * cc_diff T u r a b

theorem cc_hit_perm {n : Nat} {l t : List (Edge n)} (e : List.Perm l t)
    (T : Fin n → Bool) (u v : Fin n) (s : Bool) :
    cc_both l (cc_hit T u v s) = cc_both t (cc_hit T u v s) := by
  apply cc_both_perm e
  intro a b c d hac hbd
  have hl : Linked T a b = Linked T c d := by
    funext x y
    have hp : List.Perm (if x.2 then b else a) (if x.2 then d else c) := by
      split
      · exact hbd
      · exact hac
    unfold Linked Joins
    rw [hp.mem_iff, hp.mem_iff]
  unfold cc_hit
  rw [hl]

theorem cc_count {n : Nat} (l : List (Edge n)) (T : Fin n → Bool) (u v : Fin n) (s : Bool) :
    (Count l T u v s : Int) = cc_both l (cc_hit T u v s) := by
  classical
  unfold Count cc_both
  rw [cc_cast]
  apply cc_congr
  intro a _
  rw [cc_cast]
  apply cc_congr
  intro b _
  unfold cc_hit V6ind
  by_cases h : Path (Linked T a b) (u,false) (v,s) <;> simp [h]

theorem cc_gap {n : Nat} (l : List (Edge n)) (T : Fin n → Bool) (u v : Fin n) :
    Gap l T u v = cc_both l (cc_diff T u v) := by
  unfold Gap
  rw [cc_count, cc_count]
  exact (cc_both_sub l (cc_hit T u v false) (cc_hit T u v true)).symm

theorem cc_marked {n : Nat} (l : List (Edge n)) (T : Fin n → Bool) (u r p : Fin n) (s : Bool) :
    MarkedGap l T u r p s = cc_both l (cc_mark T u r p s) := by
  classical
  change cc_both l (fun a b => if Marked T a b u r p s then cc_diff T u r a b else 0) = _
  apply cc_both_congr
  intro a b _ _
  unfold cc_mark V6ind
  by_cases h : Marked T a b u r p s <;> simp [h]

theorem v6c (v6b : (∀ (n : Nat) (A B C D : List (Edge n)) (T side : Fin n → Bool) (u v r p : Fin n),
  r ≠ p → T p = true →
  OnSide side r p false (A ++ B) → OnSide side r p true (C ++ D) →
  Fits side r p false u → Fits side r p true v →
  let dL := V6ind (Path (Linked T A B) (u,false) (r,false)) -
            V6ind (Path (Linked T A B) (u,false) (r,true))
  let dR := V6ind (Path (Linked T C D) (v,false) (r,false)) -
            V6ind (Path (Linked T C D) (v,false) (r,true))
  V6ind (Path (Linked T (A ++ C) (B ++ D)) (u,false) (v,false)) -
    V6ind (Path (Linked T (A ++ D) (B ++ C)) (u,false) (v,true)) =
    dL * dR -
    (V6ind (Marked T A B u r p false) * dL) * (V6ind (Marked T C D v r p false) * dR) -
    (V6ind (Marked T A B u r p true) * dL) * (V6ind (Marked T C D v r p true) * dR))) : Claim := by
  intro n E L R T side u v r p _ perm hr hp hl hR hu hv
  calc
    Gap E T u v = cc_both (L ++ R) (cc_hit T u v false) -
        cc_both (L ++ R) (cc_hit T u v true) := by
      unfold Gap
      rw [cc_count, cc_count, cc_hit_perm perm, cc_hit_perm perm]
    _ = cc_both L (fun A B => cc_both R (fun C D =>
          cc_hit T u v false (A ++ C) (B ++ D) -
          cc_hit T u v true (A ++ D) (B ++ C))) := by
      rw [cc_both_app, cc_both_app, ← cc_both_sub]
      apply cc_both_congr
      intro A B _ _
      rw [cc_both_sub, cc_both_swap R (fun C D => cc_hit T u v true (A ++ D) (B ++ C))]
    _ = cc_both L (fun A B => cc_both R (fun C D =>
          cc_diff T u r A B * cc_diff T v r C D -
          cc_mark T u r p false A B * cc_mark T v r p false C D -
          cc_mark T u r p true A B * cc_mark T v r p true C D)) := by
      apply cc_both_congr
      intro A B ha hb
      apply cc_both_congr
      intro C D hc hd
      exact v6b n A B C D T side u v r p hr hp (cc_side hl ha hb) (cc_side hR hc hd) hu hv
    _ = _ := by
      simp only [cc_gap, cc_marked, cc_both_sub, cc_both_lmul, cc_both_mul]

theorem solution : Claim := (@v6c (@v6b (@v6a)))

import Problem

noncomputable def one (q : Prop) : Int := by
  classical
  exact if q then 1 else 0

def trip (a b c : Prop) := (a → (b ↔ c)) ∧ (b → c → a)

def spans (a b c : Prop) := (a ∧ (b ∨ c)) ∨ (b ∧ c)

def meet (x y z a b c X Y Z A B C : Prop) :=
  (x ∧ X) ∨ (y ∧ Y) ∨ (z ∧ Z) ∨
  ((x ∨ y ∨ z) ∧ (X ∨ Y ∨ Z) ∧ spans (a ∨ A) (b ∨ B) (c ∨ C))

noncomputable def mark (x y z b c : Prop) (q : Bool) : Int := by
  classical
  exact if (b ∨ c) ∧ (z ↔ q = true) then one x - one y else 0


def erase (z b c Z B C : Prop) := (b ∨ c) ∧ (B ∨ C) ∧ (z ↔ Z)

theorem balProp (x y z a b c X Y Z A B C : Prop)
    (h1 : trip a x y) (h2 : trip b x z) (h3 : trip c y z) (h4 : trip a b c)
    (h5 : trip A X Y) (h6 : trip B X Z) (h7 : trip C Y Z) (h8 : trip A B C) :
    (let _ : ∀ p : Prop, Decidable p := Classical.propDecidable; if (x ↔ y) ∨ (X ↔ Y) ∨ erase z b c Z B C then
      (meet x y z a b c X Y Z A B C ↔ meet x y z a b c Y X Z A C B)
    else
      (meet x y z a b c X Y Z A B C ↔ (x ↔ X)) ∧ (meet x y z a b c Y X Z A C B ↔ (y ↔ X))) := by
  unfold trip at *
  unfold erase meet spans
  by_cases hx : x <;> by_cases hy : y <;> by_cases hX : X <;> by_cases hY : Y <;>
    simp [hx,hy,hX,hY] at h1 h2 h3 h5 h6 h7 ⊢ <;> (try split) <;> grind (splits := 15)

theorem balMark (x y z b c X Y Z B C : Prop) :
    (one x - one y) * (one X - one Y) -
    mark x y z b c false * mark X Y Z B C false -
    mark x y z b c true * mark X Y Z B C true =
    (let _ : ∀ p : Prop, Decidable p := Classical.propDecidable; if erase z b c Z B C then 0 else (one x - one y) * (one X - one Y)) := by
  classical
  unfold mark erase
  by_cases hz : z <;> by_cases hZ : Z <;> by_cases h : b ∨ c <;> by_cases H : B ∨ C <;>
    simp [hz,hZ,h,H]
theorem balance (x y z a b c X Y Z A B C : Prop)
    (h1 : trip a x y) (h2 : trip b x z) (h3 : trip c y z) (h4 : trip a b c)
    (h5 : trip A X Y) (h6 : trip B X Z) (h7 : trip C Y Z) (h8 : trip A B C) :
    one (meet x y z a b c X Y Z A B C) - one (meet x y z a b c Y X Z A C B) =
    (one x - one y) * (one X - one Y) -
    mark x y z b c false * mark X Y Z B C false -
    mark x y z b c true * mark X Y Z B C true := by
  classical
  have t := balProp x y z a b c X Y Z A B C h1 h2 h3 h4 h5 h6 h7 h8
  rw [balMark]
  dsimp only at t ⊢
  split at t
  · rename_i h
    rw [propext t, Int.sub_self]
    rcases h with h|h|h
    · simp [propext h]
    · simp [propext h]
    · simp [h]
  · rename_i h
    rw [propext t.1, propext t.2, if_neg (show ¬ erase z b c Z B C by grind)]
    unfold one
    by_cases hx : x <;> by_cases hy : y <;> by_cases hX : X <;> by_cases hY : Y <;>
      simp [hx,hy,hX,hY] at h ⊢
    all_goals decide




theorem Sat {V : Type} {P Q : V → V → Prop}
    (p : Equivalence P) (q : Equivalence Q)
    {a b c i j k : V} (hi : i = a ∨ i = b ∨ i = c)
    (hj : j = a ∨ j = b ∨ j = c) (hk : k = a ∨ k = b ∨ k = c)
    (h : Q i j) (h' : P j k) :
    i = j ∨ j = k ∨ i = k ∨ spans (P a b ∨ Q a b) (P a c ∨ Q a c) (P b c ∨ Q b c) := by
  have h₁ := q.symm h
  have h₂ := p.symm h'
  unfold spans
  rcases hi with rfl|rfl|rfl <;> rcases hj with rfl|rfl|rfl <;>
    rcases hk with rfl|rfl|rfl <;> first | exact Or.inl rfl | exact Or.inr (Or.inl rfl) | exact Or.inr (Or.inr (Or.inl rfl)) | grind


theorem classify {V : Type} {P Q G : V → V → Prop}
    (p : Equivalence P) (q : Equivalence Q) (g : Equivalence G)
    (pg : ∀ {i j}, P i j → G i j) (qg : ∀ {i j}, Q i j → G i j)
    (a b c x y : V)
    (cut : ∀ L R : V → Prop, L x → (∀ {i j}, L i → P i j → L j) →
      (∀ {i j}, R i → Q i j → R j) → (L a ↔ R a) → (L b ↔ R b) → (L c ↔ R c) →
      G x y → R y) :
    G x y ↔ meet (P x a) (P x b) (P x c) (P a b) (P a c) (P b c)
      (Q y a) (Q y b) (Q y c) (Q a b) (Q a c) (Q b c) := by
  let D := fun z => z = a ∨ z = b ∨ z = c
  let F := spans (P a b ∨ Q a b) (P a c ∨ Q a c) (P b c ∨ Q b c)
  constructor
  · let R := fun z => ∃ i j, D i ∧ D j ∧ P x i ∧ Q j z ∧ (i = j ∨ F)
    let L := fun z => P x z ∨ ∃ k, D k ∧ R k ∧ P k z
    have cross (z) (hz : D z) : L z ↔ R z := by
      constructor
      · rintro (h|⟨k,hk,⟨i,j,di,dj,px,qj,h⟩,pk⟩)
        · exact ⟨z,z,hz,hz,h,q.refl _,.inl rfl⟩
        rcases h with rfl|f
        · rcases Sat p q di hk hz qj pk with w|w|w|w
          · subst k
            exact ⟨z,z,hz,hz,p.trans px pk,q.refl _,.inl rfl⟩
          · subst k
            exact ⟨i,i,di,di,px,qj,.inl rfl⟩
          · subst z
            exact ⟨i,i,di,di,px,q.refl _,.inl rfl⟩
          · exact ⟨i,z,di,hz,px,q.refl _,.inr w⟩
        · exact ⟨i,z,di,hz,px,q.refl _,.inr f⟩
      · exact fun h => .inr ⟨z,hz,h,p.refl _⟩
    have lp : ∀ {i j}, L i → P i j → L j := by
      rintro i j (h|⟨k,d,r,t⟩) w
      · exact .inl (p.trans h w)
      · exact .inr ⟨k,d,r,p.trans t w⟩
    have rq : ∀ {i j}, R i → Q i j → R j := by
      rintro i j ⟨m,n,d,e,r,t,h⟩ w
      exact ⟨m,n,d,e,r,q.trans t w,h⟩
    intro h
    obtain ⟨i,j,di,dj,px,qy,w⟩ := cut L R (.inl (p.refl _)) lp rq
      (cross a (.inl rfl)) (cross b (.inr (.inl rfl))) (cross c (.inr (.inr rfl))) h
    have yj := q.symm qy
    rcases w with rfl|w
    · rcases di with rfl|rfl|rfl
      · exact .inl ⟨px,yj⟩
      · exact .inr (.inl ⟨px,yj⟩)
      · exact .inr (.inr (.inl ⟨px,yj⟩))
    · refine .inr (.inr (.inr ⟨?_,?_,w⟩))
      · unfold D at di
        grind
      · unfold D at dj
        grind
  · rintro (⟨h,e⟩|⟨h,e⟩|⟨h,e⟩|⟨l,r,f⟩)
    · exact g.trans (pg h) (g.symm (qg e))
    · exact g.trans (pg h) (g.symm (qg e))
    · exact g.trans (pg h) (g.symm (qg e))
    have both {i j} (w : P i j ∨ Q i j) : G i j := w.elim pg qg
    have pair : G a b ∧ G a c := by
      rcases f with ⟨h,h'|h'⟩|⟨h,h'⟩
      · exact ⟨both h,both h'⟩
      · exact ⟨both h,g.trans (both h) (both h')⟩
      · exact ⟨g.trans (both h) (g.symm (both h')),both h⟩
    have hx : G x a := by
      rcases l with h|h|h
      · exact pg h
      · exact g.trans (pg h) (g.symm pair.1)
      · exact g.trans (pg h) (g.symm pair.2)
    have hy : G y a := by
      rcases r with h|h|h
      · exact qg h
      · exact g.trans (qg h) (g.symm pair.1)
      · exact g.trans (qg h) (g.symm pair.2)
    exact g.trans hx (g.symm hy)

def reach {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) :=
  Path (Linked T A B)

theorem rcTrans {V : Type} {a : V → V → Prop} {x y z : V}
    (h : Path a x y) (k : Path a y z) : Path a x z := by
  induction k with
  | here => exact h
  | step _ e ih => exact .step ih e

theorem rcEq {n : Nat} (T : Fin n → Bool) (A B : List (Edge n)) :
    Equivalence (reach T A B) := by
  refine ⟨fun _ => .here,?_,fun h k => rcTrans h k⟩
  intro x y h
  induction h with
  | here => exact .here
  | @step i j _ e ih =>
    have he : Linked T A B j i := by
      rcases e with ⟨w,e⟩|⟨w,t,e⟩
      · left
        refine ⟨w.symm,?_⟩
        rw [← w]
        exact e.symm
      · exact .inr ⟨w.symm,Ne.symm t,w ▸ e⟩
    exact rcTrans (.step .here he) ih

theorem rcMap {n : Nat} {T : Fin n → Bool} {A B C D : List (Edge n)}
    (h : A ⊆ C) (k : B ⊆ D) {x y : Vertex n} (t : reach T A B x y) :
    reach T C D x y := by
  induction t with
  | here => exact .here
  | @step i j _ e ih =>
    apply Path.step ih
    rcases e with ⟨w,e⟩|e
    · have sub : (if i.2 then B else A) ⊆ (if i.2 then D else C) := by
        cases i.2
        · exact h
        · exact k
      exact .inl ⟨w,Or.imp (fun m => sub m) (fun m => sub m) e⟩
    · exact .inr e

theorem post {n : Nat} {T : Fin n → Bool} {A B : List (Edge n)}
    {p : Fin n} (h : T p = true) (i : Bool) :
    reach T A B (p,i) (p,false) := by
  cases i
  · exact .here
  · exact .step .here (.inr ⟨rfl,by simp,h⟩)


theorem bridge {n : Nat} {T side : Fin n → Bool} {A B C D : List (Edge n)}
    {r p u v : Fin n} (hp : T p = true)
    (ha : OnSide side r p false A) (hb : OnSide side r p false B)
    (hc : OnSide side r p true C) (hd : OnSide side r p true D)
    (hu : Fits side r p false u) (hv : Fits side r p true v)
    (l : Bool) :
    let P := reach T A B
    let Q := reach T C D
    let a := (r,false)
    let b := (r,true)
    let c := (p,false)
    reach T (A ++ C) (B ++ D) (u,false) (v,l) ↔
      meet (P (u,false) a) (P (u,false) b) (P (u,false) c) (P a b) (P a c) (P b c)
        (Q (v,l) a) (Q (v,l) b) (Q (v,l) c) (Q a b) (Q a c) (Q b c) := by
  dsimp only
  refine classify (rcEq T A B) (rcEq T C D) (rcEq T _ _)
    (fun t => rcMap (fun _ w => List.mem_append_left _ w) (fun _ w => List.mem_append_left _ w) t)
    (fun t => rcMap (fun _ w => List.mem_append_right _ w) (fun _ w => List.mem_append_right _ w) t)
    _ _ _ _ _ ?_
  intro L R lx lp rq ab bb cb path
  have cross (z : Vertex n) (f : Fits side r p false z.1) (g : Fits side r p true z.1) :
      L z ↔ R z := by
    rcases z with ⟨w,i⟩
    change Fits side r p false w at f
    change Fits side r p true w at g
    have h : w = r ∨ w = p := by unfold Fits at *; grind
    rcases h with rfl|rfl
    · cases i
      · exact ab
      · exact bb
    · exact ⟨fun t => rq (cb.mp (lp t (post hp i))) ((rcEq T C D).symm (post hp i)),
        fun t => lp (cb.mpr (rq t (post hp i))) ((rcEq T A B).symm (post hp i))⟩
  let good := fun z : Vertex n =>
    (Fits side r p false z.1 → L z) ∧ (Fits side r p true z.1 → R z)
  have goodl (z : Vertex n) (f : Fits side r p false z.1) (h : L z) : good z :=
    ⟨fun _ => h, fun g => (cross z f g).mp h⟩
  have goodr (z : Vertex n) (g : Fits side r p true z.1) (h : R z) : good z :=
    ⟨fun f => (cross z f g).mpr h, fun _ => h⟩
  have step {i j : Vertex n} (ih : good i) (e : Linked T (A ++ C) (B ++ D) i j) :
      good j := by
    rcases e with ⟨w,e⟩|⟨w,t,h⟩
    · have f : OnSide side r p false (if i.2 then B else A) := by
        cases i.2
        · exact ha
        · exact hb
      have g : OnSide side r p true (if i.2 then D else C) := by
        cases i.2
        · exact hc
        · exact hd
      have hj : Joins (if i.2 then B else A) i.1 j.1 ∨ Joins (if i.2 then D else C) i.1 j.1 := by
        unfold Joins at *
        cases hi : i.2 <;> simp [hi] at e ⊢ <;> grind
      rcases hj with m|m
      · have h : Fits side r p false i.1 ∧ Fits side r p false j.1 := by
          rcases m with m|m
          · exact f _ m
          · exact (f _ m).symm
        exact goodl j h.2 (lp (ih.1 h.1) (.step .here (.inl ⟨w,m⟩)))
      · have h : Fits side r p true i.1 ∧ Fits side r p true j.1 := by
          rcases m with m|m
          · exact g _ m
          · exact (g _ m).symm
        exact goodr j h.2 (rq (ih.2 h.1) (.step .here (.inl ⟨w,m⟩)))
    · exact ⟨fun f => lp (ih.1 (w.symm ▸ f)) (.step .here (.inr ⟨w,t,h⟩)),
        fun g => rq (ih.2 (w.symm ▸ g)) (.step .here (.inr ⟨w,t,h⟩))⟩
  have all (z) (h : reach T (A ++ C) (B ++ D) (u,false) z) : good z := by
    induction h with
    | here => exact goodl _ hu lx
    | step _ e ih => exact step ih e
  exact (all _ path).2 hv

theorem flipPath {n : Nat} {T : Fin n → Bool} {C D : List (Edge n)}
    {x y : Vertex n} (h : reach T C D x y) :
    reach T D C (x.1,!x.2) (y.1,!y.2) := by
  induction h with
  | here => exact .here
  | @step i j _ e ih =>
    apply Path.step ih
    rcases e with ⟨w,e⟩|⟨w,t,h⟩
    · left
      refine ⟨congrArg Bool.not w,?_⟩
      cases hi : i.2 <;> simp [hi] at e ⊢ <;> exact e
    · exact .inr ⟨w,fun h' => t (by simpa using h'),h⟩

theorem flipEq {n : Nat} (T : Fin n → Bool) (C D : List (Edge n))
    (x y : Fin n) (i j : Bool) :
    reach T D C (x,i) (y,j) = reach T C D (x,!i) (y,!j) := by
  exact propext ⟨fun h => flipPath h,fun h => by simpa using flipPath h⟩

theorem tripEq {V : Type} {P : V → V → Prop} (e : Equivalence P) (x a b : V) :
    trip (P a b) (P x a) (P x b) :=
  ⟨fun h => ⟨fun w => e.trans w h,fun w => e.trans w (e.symm h)⟩,
    fun h k => e.trans (e.symm h) k⟩


theorem tripThree {V : Type} {P : V → V → Prop} (e : Equivalence P) (a b c : V) :
    trip (P a b) (P a c) (P b c) :=
  ⟨fun h => ⟨fun w => e.trans (e.symm h) w,fun w => e.trans h w⟩,
    fun h k => e.trans h (e.symm k)⟩

noncomputable def pt {n : Nat} (T : Fin n → Bool) (u v : Fin n) (l : Bool)
    (A B : List (Edge n)) : Int := one (reach T A B (u,false) (v,l))

noncomputable def diff {n : Nat} (T : Fin n → Bool) (u v : Fin n)
    (A B : List (Edge n)) : Int := pt T u v false A B - pt T u v true A B

noncomputable def filt {n : Nat} (T : Fin n → Bool) (u r p : Fin n) (hit : Bool)
    (A B : List (Edge n)) : Int :=
  mark (reach T A B (u,false) (r,false)) (reach T A B (u,false) (r,true))
    (reach T A B (u,false) (p,false)) (reach T A B (r,false) (p,false))
    (reach T A B (r,true) (p,false)) hit

theorem pointwise {n : Nat} {T side : Fin n → Bool} {A B C D : List (Edge n)}
    {r p u v : Fin n} (hp : T p = true)
    (ha : OnSide side r p false A) (hb : OnSide side r p false B)
    (hc : OnSide side r p true C) (hd : OnSide side r p true D)
    (hu : Fits side r p false u) (hv : Fits side r p true v) :
    pt T u v false (A ++ C) (B ++ D) - pt T u v true (A ++ D) (B ++ C) =
      diff T u r A B * diff T v r C D -
      filt T u r p false A B * filt T v r p false C D -
      filt T u r p true A B * filt T v r p true C D := by
  have ep := rcEq T A B
  have eq := rcEq T C D
  have xp (x : Vertex n) : reach T C D x (p,true) = reach T C D x (p,false) :=
    propext ⟨fun w => eq.trans w (post hp true), fun w => eq.trans w (eq.symm (post hp true))⟩
  have z : reach T C D (r,true) (r,false) = reach T C D (r,false) (r,true) :=
    propext ⟨fun w => eq.symm w,fun w => eq.symm w⟩
  have s := bridge hp ha hb hc hd hu hv false
  have t := bridge hp ha hb hd hc hu hv true
  dsimp only at s t
  simp only [flipEq T C D,Bool.not_true,Bool.not_false,xp,z] at t
  unfold pt
  rw [propext s, propext t]
  exact balance _ _ _ _ _ _ _ _ _ _ _ _
    (tripEq ep _ _ _) (tripEq ep _ _ _) (tripEq ep _ _ _) (tripThree ep _ _ _)
    (tripEq eq _ _ _) (tripEq eq _ _ _) (tripEq eq _ _ _) (tripThree eq _ _ _)

def total {α : Type} (l : List α) (f : α → Int) : Int := (l.map f).sum

theorem tcongr {α : Type} {l : List α} {f g : α → Int}
    (h : ∀ x ∈ l, f x = g x) : total l f = total l g := by
  unfold total
  rw [List.map_congr_left h]

theorem tcast {α : Type} (l : List α) (f : α → Nat) :
    ((l.map f).sum : Int) = total l (fun x => (f x : Int)) := by
  induction l with
  | nil => rfl
  | cons x l ih => simp [total] at ih ⊢; exact ih

theorem tadd {α : Type} (l : List α) (f g : α → Int) :
    total l (fun x => f x + g x) = total l f + total l g := by
  induction l with
  | nil => rfl
  | cons x l ih => simp only [total,List.map_cons,List.sum_cons] at ih ⊢; omega

theorem tsub {α : Type} (l : List α) (f g : α → Int) :
    total l (fun x => f x - g x) = total l f - total l g := by
  induction l with
  | nil => rfl
  | cons x l ih => simp only [total,List.map_cons,List.sum_cons] at ih ⊢; omega

theorem tmul {α : Type} (l : List α) (f : α → Int) (a : Int) :
    total l f * a = total l (fun x => f x * a) := by
  induction l with
  | nil => simp [total]
  | cons x l ih => simp only [total,List.map_cons,List.sum_cons,Int.add_mul] at ih ⊢; rw [ih]

theorem tleft {α : Type} (l : List α) (a : Int) (f : α → Int) :
    a * total l f = total l (fun x => a * f x) := by
  rw [Int.mul_comm,tmul]
  exact tcongr (fun _ _ => Int.mul_comm _ _)

theorem tswap {α β : Type} (l : List α) (r : List β) (f : α → β → Int) :
    total l (fun x => total r (f x)) = total r (fun y => total l (fun x => f x y)) := by
  induction l with
  | nil =>
    induction r with
    | nil => rfl
    | cons x r ih => simp [total] at ih ⊢; omega
  | cons x l ih =>
    have h {α : Type} (x : α) (l : List α) (f : α → Int) : total (x::l) f = f x + total l f := by
      simp [total]
    simp only [h,tadd,ih]


theorem intAppend (l r : List Int) : (l ++ r).sum = l.sum + r.sum := by
  induction l with
  | nil => simp
  | cons a l ih => simp [ih, Int.add_assoc]

theorem ccons {α : Type} (e : α) (l : List α) (f : List α → Int) :
    total (Choices (e::l)) f =
      total (Choices l) f + total (Choices l) (fun x => f (e::x)) := by
  simp [Choices,total,intAppend,Function.comp_def]

theorem capp {α : Type} (l r : List α) (f : List α → Int) :
    total (Choices (l ++ r)) f =
    total (Choices l) (fun x => total (Choices r) (fun y => f (x ++ y))) := by
  induction l generalizing f with
  | nil => simp [total,Choices]
  | cons a l ih =>
    rw [List.cons_append,ccons,ccons,ih,ih]
    rfl

theorem cperm {α : Type} {l r : List α} (h : l.Perm r) (f : List α → Int)
    (inv : ∀ {a b}, List.Perm a b → f a = f b) :
    total (Choices l) f = total (Choices r) f := by
  induction h generalizing f with
  | nil => rfl
  | cons a h ih =>
    rw [ccons,ccons,ih f inv,ih (fun x => f (a::x)) (fun w => inv (List.Perm.cons a w))]
  | swap x y l =>
    simp only [ccons]
    have w : total (Choices l) (fun t => f (y::x::t)) = total (Choices l) (fun t => f (x::y::t)) :=
      tcongr fun t _ => inv (List.Perm.swap x y t)
    omega
  | trans _ _ i j => exact (i f inv).trans (j f inv)

theorem csub {α : Type} {l m : List α} (h : m ∈ Choices l) : m ⊆ l := by
  induction l generalizing m with
  | nil =>
    simp [Choices] at h
    subst m
    exact List.Subset.refl _
  | cons x l ih =>
    rw [Choices,List.mem_append,List.mem_map] at h
    rcases h with h|⟨a,ha,rfl⟩
    · exact fun _ t => List.mem_cons_of_mem _ (ih h t)
    · intro e he
      rcases List.mem_cons.mp he with he|he
      · exact List.mem_cons.mpr (.inl he)
      · exact List.mem_cons_of_mem _ (ih ha he)

def both {α : Type} (l : List α) (f : List α → List α → Int) :=
  total (Choices l) (fun a => total (Choices l) (fun b => f a b))

theorem bcongr {α : Type} {l : List α} {f g : List α → List α → Int}
    (h : ∀ a ∈ Choices l, ∀ b ∈ Choices l, f a b = g a b) : both l f = both l g :=
  tcongr (fun a ha => tcongr (fun b hb => h a ha b hb))

theorem bsub {α : Type} (l : List α) (f g : List α → List α → Int) :
    both l f - both l g = both l (fun a b => f a b - g a b) := by
  simp only [both,tsub]

theorem bmul {α : Type} (l r : List α) (f g : List α → List α → Int) :
    both l f * both r g = both l (fun a b => both r (fun c d => f a b * g c d)) := by
  unfold both
  rw [tmul]
  apply tcongr
  intro a _
  rw [tmul]
  apply tcongr
  intro b _
  rw [tleft]
  apply tcongr
  intro c _
  rw [tleft]

theorem bappend {α : Type} (l r : List α) (f : List α → List α → Int) :
    both (l ++ r) f = both l (fun a b => both r (fun c d => f (a ++ c) (b ++ d))) := by
  unfold both
  simp only [capp]
  apply tcongr
  intro a _
  rw [tswap (Choices r) (Choices l)]

theorem bswap {α : Type} (l : List α) (f : List α → List α → Int) :
    both l f = both l (fun a b => f b a) := tswap _ _ f

theorem bperm {α : Type} {l r : List α} (h : l.Perm r) (f : List α → List α → Int)
    (inv : ∀ {a b c d}, List.Perm a b → List.Perm c d → f a c = f b d) :
    both l f = both r f := by
  unfold both
  rw [cperm h (fun a => total (Choices l) (fun b => f a b)) (fun w => tcongr (fun c _ => inv w (List.Perm.refl c)))]
  exact tcongr (fun a _ => cperm h (f a) (fun w => inv (List.Perm.refl a) w))

theorem countEq {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (x y : Fin n) (l : Bool) : (Count E T x y l : Int) = both E (pt T x y l) := by
  classical
  unfold Count both
  rw [tcast]
  apply tcongr
  intro a _
  rw [tcast]
  apply tcongr
  intro b _
  unfold pt one reach
  split <;> rfl

theorem gapEq {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (x y : Fin n) : Gap E T x y = both E (diff T x y) := by
  unfold Gap
  rw [countEq,countEq,bsub]
  rfl

theorem markedEq {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (x r p : Fin n) (q : Bool) : MarkedGap E T x r p q = both E (filt T x r p q) := by
  classical
  unfold MarkedGap both total filt mark one Marked reach
  simp only [Bool.exists_bool]

theorem permGap {n : Nat} {E F : List (Edge n)} (T : Fin n → Bool)
    (x y : Fin n) (h : E.Perm F) : Gap E T x y = Gap F T x y := by
  rw [gapEq,gapEq]
  apply bperm h
  intro a b c d ha hc
  have eq (i : Bool) : reach T a c (x,false) (y,i) = reach T b d (x,false) (y,i) :=
    propext ⟨fun t => rcMap ha.subset hc.subset t,fun t => rcMap ha.symm.subset hc.symm.subset t⟩
  unfold diff pt
  rw [eq,eq]

theorem solution : Claim := by
  intro n E L R T side u v r p _valid h _rp hp hl hr hu hv
  rw [permGap T u v h]
  unfold Gap
  simp only [countEq,markedEq,bappend,bmul,bsub]
  apply bcongr
  intro a ha b hb
  rw [← bsub R (fun c d => pt T u v false (a ++ c) (b ++ d))
    (fun c d => pt T u v true (a ++ c) (b ++ d))]
  rw [bswap R (fun c d => pt T u v true (a ++ c) (b ++ d)),bsub]
  apply bcongr
  intro c hc d hd
  exact pointwise hp (fun e w => hl e (csub ha w)) (fun e w => hl e (csub hb w))
    (fun e w => hr e (csub hc w)) (fun e w => hr e (csub hd w)) hu hv



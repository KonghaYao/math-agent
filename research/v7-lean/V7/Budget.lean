import Init

namespace V7

abbrev Key := Nat

structure Ledger where
  cap : Nat
  used : Nat
  entries : List (Key × Nat)
  deadline : Nat
  rounds : Nat
  deriving DecidableEq, Repr

def Ledger.keys (l : Ledger) : List Key := l.entries.map Prod.fst

/-- 键唯一不变量：entries 中出现的键没有重复。 -/
def Ledger.NodupKeys (l : Ledger) : Prop := l.keys.Nodup

/-- 账本良形：额度上限与键唯一。 -/
def Ledger.WellFormed (l : Ledger) : Prop := l.used ≤ l.cap ∧ l.NodupKeys

def findAmount : List (Key × Nat) → Key → Option Nat
  | [], _ => none
  | (k', u') :: t, k => if k' = k then some u' else findAmount t k

theorem findAmount_append_none (l : List (Key × Nat)) (k : Key) (u : Nat)
    (h : findAmount l k = none) :
    findAmount (l ++ [(k, u)]) k = some u := by
  induction l with
  | nil => simp [findAmount]
  | cons p t ih =>
      rcases p with ⟨k', u'⟩
      by_cases hk : k' = k
      · simp [findAmount, hk] at h
      · have ht : findAmount t k = none := by
          simpa [findAmount, hk] using h
        simp [findAmount, hk, ih ht]

theorem findAmount_append_some (l : List (Key × Nat)) (k : Key) (u : Nat)
    (u' : Nat) (h : findAmount l k = some u') :
    findAmount (l ++ [(k, u)]) k = some u' := by
  induction l with
  | nil => simp [findAmount] at h
  | cons p t ih =>
      rcases p with ⟨k', u''⟩
      by_cases hk : k' = k
      · have hval : u'' = u' := by
          simpa [findAmount, hk] using h
        simp [findAmount, hk, hval]
      · have ht : findAmount t k = some u' := by
          simpa [findAmount, hk] using h
        simp [findAmount, hk, ih ht]

theorem findAmount_some_mem (l : List (Key × Nat)) (k u : Nat)
    (h : findAmount l k = some u) : k ∈ l.map Prod.fst := by
  induction l with
  | nil => simp [findAmount] at h
  | cons p t ih =>
      rcases p with ⟨k', u'⟩
      by_cases hk : k' = k
      · have hk' : k = k' := hk.symm
        simp [hk']
      · have ht : findAmount t k = some u := by
          simpa [findAmount, hk] using h
        simp [ih ht]

/-- 若键出现在 entries 中，则查表必为 `some`。 -/
theorem findAmount_isSome_of_mem (l : List (Key × Nat)) (k : Key)
    (hmem : k ∈ l.map Prod.fst) : ∃ u, findAmount l k = some u := by
  induction l with
  | nil => simp at hmem
  | cons p t ih =>
      rcases p with ⟨k', u'⟩
      simp only [List.map_cons, List.mem_cons] at hmem
      rcases hmem with hk | hmem
      · subst k
        exact ⟨u', by simp [findAmount]⟩
      · have hin := ih hmem
        by_cases h : k' = k
        · exact ⟨u', by simp [findAmount, h]⟩
        · rcases hin with ⟨u, hu⟩
          exact ⟨u, by simp [findAmount, h, hu]⟩

theorem findAmount_none_not_mem (l : List (Key × Nat)) (k : Key)
    (h : findAmount l k = none) : k ∉ l.map Prod.fst := by
  intro hmem
  rcases findAmount_isSome_of_mem l k hmem with ⟨u, hu⟩
  rw [h] at hu
  cases hu

def reserve (l : Ledger) (k : Key) (u : Nat) : Option Ledger :=
  match findAmount l.entries k with
  | some u' => if u' = u then some l else none
  | none =>
      if l.used + u ≤ l.cap then
        some { l with entries := l.entries ++ [(k, u)], used := l.used + u }
      else
        none

theorem reserve_same_key_same_amount (l : Ledger) (k u : Nat)
    (h : findAmount l.entries k = some u) : reserve l k u = some l := by
  simp [reserve, h]

theorem reserve_conflict_rejected (l : Ledger) (k u u' : Nat)
    (h : findAmount l.entries k = some u') (hne : u ≠ u') :
    reserve l k u = none := by
  simp [reserve, h]
  have hne' : ¬ u' = u := fun he => hne he.symm
  simp [hne']

theorem reserve_preserves_cap (l l' : Ledger) (k : Key) (u : Nat)
    (hinv : l.used ≤ l.cap) (h : reserve l k u = some l') :
    l'.used ≤ l'.cap := by
  cases hf : findAmount l.entries k with
  | none =>
      simp only [reserve, hf] at h
      by_cases hle : l.used + u ≤ l.cap
      · rw [if_pos hle] at h
        cases h
        exact hle
      · rw [if_neg hle] at h
        cases h
  | some u' =>
      simp only [reserve, hf] at h
      by_cases heq : u' = u
      · rw [if_pos heq] at h
        cases h
        exact hinv
      · rw [if_neg heq] at h
        cases h

theorem used_monotone (l l' : Ledger) (k : Key) (u : Nat)
    (h : reserve l k u = some l') : l.used ≤ l'.used := by
  cases hf : findAmount l.entries k with
  | none =>
      simp only [reserve, hf] at h
      by_cases hle : l.used + u ≤ l.cap
      · rw [if_pos hle] at h
        cases h
        show l.used ≤ l.used + u
        omega
      · rw [if_neg hle] at h
        cases h
  | some u' =>
      simp only [reserve, hf] at h
      by_cases heq : u' = u
      · rw [if_pos heq] at h
        cases h
        exact Nat.le_refl l.used
      · rw [if_neg heq] at h
        cases h

theorem reserve_key_lookup (l l' : Ledger) (k : Key) (u : Nat)
    (h : reserve l k u = some l') : findAmount l'.entries k = some u := by
  cases hf : findAmount l.entries k with
  | none =>
      simp only [reserve, hf] at h
      by_cases hle : l.used + u ≤ l.cap
      · rw [if_pos hle] at h
        cases h
        exact findAmount_append_none l.entries k u hf
      · rw [if_neg hle] at h
        cases h
  | some u' =>
      simp only [reserve, hf] at h
      by_cases heq : u' = u
      · rw [if_pos heq] at h
        cases h
        rw [heq] at hf
        exact hf
      · rw [if_neg heq] at h
        cases h

theorem reserve_key_mem (l l' : Ledger) (k : Key) (u : Nat)
    (h : reserve l k u = some l') : k ∈ l'.keys := by
  exact findAmount_some_mem l'.entries k u (reserve_key_lookup l l' k u h)

/-- 成功预留后 entries 的键仍唯一（在初始键唯一的假设下）。 -/
theorem reserve_unique_key (l l' : Ledger) (k : Key) (u : Nat)
    (hnd : l.NodupKeys) (h : reserve l k u = some l') : l'.NodupKeys := by
  cases hf : findAmount l.entries k with
  | none =>
      simp only [reserve, hf] at h
      by_cases hle : l.used + u ≤ l.cap
      · rw [if_pos hle] at h
        cases h
        unfold Ledger.NodupKeys Ledger.keys at hnd ⊢
        simp only [List.map_append, List.map_cons, List.map_nil]
        have hnot : k ∉ l.entries.map Prod.fst := findAmount_none_not_mem l.entries k hf
        rw [List.nodup_append]
        refine ⟨hnd, ?_, ?_⟩
        · simp
        · intro x hx y hy
          simp at hy
          subst hy
          intro hxy
          apply hnot
          rw [← hxy]
          exact hx
      · rw [if_neg hle] at h
        cases h
  | some u' =>
      simp only [reserve, hf] at h
      by_cases heq : u' = u
      · rw [if_pos heq] at h
        cases h
        exact hnd
      · rw [if_neg heq] at h
        cases h

theorem reserve_preserves_wellformed (l l' : Ledger) (k : Key) (u : Nat)
    (hw : l.WellFormed) (h : reserve l k u = some l') : l'.WellFormed :=
  ⟨reserve_preserves_cap l l' k u hw.1 h,
    reserve_unique_key l l' k u hw.2 h⟩

theorem reserve_idempotent (l : Ledger) (k : Key) (u : Nat)
    (h : findAmount l.entries k = some u) : reserve l k u = some l :=
  reserve_same_key_same_amount l k u h

theorem retry_no_double_charge (l l' : Ledger) (k : Key) (u : Nat)
    (h : reserve l k u = some l') : reserve l' k u = some l' := by
  have hf := reserve_key_lookup l l' k u h
  exact reserve_same_key_same_amount l' k u hf

theorem retry_different_amount_rejected (l l' : Ledger) (k : Key) (u v : Nat)
    (h : reserve l k u = some l') (hne : v ≠ u) :
    reserve l' k v = none :=
  reserve_conflict_rejected l' k v u (reserve_key_lookup l l' k u h) hne

theorem retry_no_double_charge_used (l l' : Ledger) (k : Key) (u : Nat)
    (h : reserve l k u = some l') :
    Option.map Ledger.used (reserve l' k u) = some l'.used := by
  rw [retry_no_double_charge l l' k u h]
  rfl

def nextRound (l : Ledger) : Ledger := { l with rounds := l.rounds + 1 }

theorem reset_forbidden (l : Ledger) :
    (nextRound l).deadline = l.deadline ∧
    (nextRound l).used = l.used ∧
    (nextRound l).cap = l.cap ∧
    (nextRound l).rounds = l.rounds + 1 := by
  exact ⟨rfl, rfl, rfl, rfl⟩

end V7

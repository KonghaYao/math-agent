import V7.Graph

namespace V7

/-- 抽象 kernel 定理关系：`Thm φ` 表示语法公式 `φ` 可被 kernel 接受。
`mp`、`true_intro`、`and_intro` 是关系必须满足的闭包规则。
本结构不分析 Lean 语法或 elaboration；具体实例见下方的语义解释 `interpKernel`。 -/
structure Kernel where
  Thm : Formula → Prop
  mp : ∀ {φ ψ : Formula}, Thm (.imp φ ψ) → Thm φ → Thm ψ
  true_intro : Thm .truth
  and_intro : ∀ {φ ψ : Formula}, Thm φ → Thm ψ → Thm (.and φ ψ)

/-- 从模块/前提公式列表 Γ 到公式 φ 的抽象可推导关系。
保留供接口契约使用；主定理 `merge_sound` 直接给出 `K.Thm`。 -/
inductive Derives (K : Kernel) : List Formula → Formula → Prop where
  | hyp {Γ : List Formula} {φ : Formula} : φ ∈ Γ → Derives K Γ φ
  | apply {Γ : List Formula} {φ ψ : Formula} :
      Derives K Γ (.imp φ ψ) → Derives K Γ φ → Derives K Γ ψ
  | ofThm {Γ : List Formula} {φ : Formula} :
      K.Thm φ → Derives K Γ φ
  | andIntro {Γ : List Formula} {φ ψ : Formula} :
      Derives K Γ φ → Derives K Γ ψ → Derives K Γ (.and φ ψ)

theorem Derives.subst {K : Kernel} {Γ Δ : List Formula} {ψ : Formula}
    (h : Derives K Γ ψ) (hsub : ∀ φ, φ ∈ Γ → Derives K Δ φ) :
    Derives K Δ ψ := by
  induction h with
  | hyp hmem => exact hsub _ hmem
  | apply _ _ ih1 ih2 => exact Derives.apply ih1 ih2
  | ofThm hth => exact Derives.ofThm hth
  | andIntro _ _ ih1 ih2 => exact Derives.andIntro ih1 ih2

/-- 依赖列表对应的合取前提公式（语法构造），空依赖为 `.truth`。 -/
def Prem (p : Plan) : List Node → Formula
  | [] => .truth
  | j :: t => .and (p.goal j) (Prem p t)

theorem derives_prem {K : Kernel} {p : Plan} {Γ : List Formula} (l : List Node)
    (h : ∀ j ∈ l, Derives K Γ (p.goal j)) :
    Derives K Γ (Prem p l) := by
  induction l with
  | nil => exact Derives.ofThm K.true_intro
  | cons j t ih =>
      apply Derives.andIntro
      · exact h j (by simp)
      · apply ih
        intro x hx
        exact h x (by simp [hx])

/-- 从各依赖目标定理构造合取前提的 `K.Thm`。 -/
theorem thm_prem {K : Kernel} {p : Plan} (l : List Node)
    (h : ∀ j ∈ l, K.Thm (p.goal j)) : K.Thm (Prem p l) := by
  induction l with
  | nil => exact K.true_intro
  | cons j t ih =>
      exact K.and_intro (h j (by simp))
        (ih fun x hx => h x (by simp [hx]))

/-- 每个节点 `i` 的模块证明：依赖合取前提蕴含该节点目标。 -/
def ModuleProofs (K : Kernel) (p : Plan) : Prop :=
  ∀ i : Node, K.Thm (.imp (Prem p (p.deps i)) (p.goal i))

/-- 合并可靠性：语法 WF + 各模块证明蕴含 `K.Thm .claim`。
前提与结论都是 `Formula` 层面，不再使用 `Prop` 等式比较。 -/
theorem merge_sound {p : Plan} (K : Kernel)
    (hwf : WF p) (hmod : ModuleProofs K p) : K.Thm .claim := by
  have hall : ∀ i : Node, K.Thm (p.goal i) := by
    intro i
    have strong : ∀ n : Nat, ∀ i : Node, i.val = n → K.Thm (p.goal i) := by
      intro n
      refine Nat.strongRecOn n ?_
      intro n ih i hi
      have hdeps : ∀ j ∈ p.deps i, K.Thm (p.goal j) := by
        intro j hj
        have hlt : j.val < n := by
          have hji : j.val < i.val := hwf.earlier i j hj
          omega
        exact ih j.val hlt j rfl
      have hprem : K.Thm (Prem p (p.deps i)) := thm_prem (p.deps i) hdeps
      exact K.mp (hmod i) hprem
    exact strong i.val i rfl
  have h2 : K.Thm (p.goal 2) := hall 2
  rw [hwf.finalGoal] at h2
  exact h2

/-- 具体语义解释：`claim` 解释为 `ClaimVal`，原子解释为赋值 `v`。
这是一个非退化（factive 语义）公式求值，不把 `Thm` 定义为恒真。 -/
def interp (v : Nat → Prop) (ClaimVal : Prop) : Formula → Prop
  | .claim => ClaimVal
  | .truth => True
  | .atom n => v n
  | .imp φ ψ => interp v ClaimVal φ → interp v ClaimVal ψ
  | .and φ ψ => interp v ClaimVal φ ∧ interp v ClaimVal ψ
  | .or φ ψ => interp v ClaimVal φ ∨ interp v ClaimVal ψ

/-- 语义 kernel 实例：`K.Thm φ := interp v ClaimVal φ`。 -/
def interpKernel (v : Nat → Prop) (ClaimVal : Prop) : Kernel where
  Thm := interp v ClaimVal
  mp := fun hφψ hφ => hφψ hφ
  true_intro := trivial
  and_intro := fun h1 h2 => ⟨h1, h2⟩

theorem interp_interpKernel (v : Nat → Prop) (ClaimVal : Prop) (φ : Formula) :
    (interpKernel v ClaimVal).Thm φ ↔ interp v ClaimVal φ :=
  Iff.rfl

/-- 语义推导可靠性：在 `interpKernel` 下，从满足的前提可导出的公式在语义上成立。 -/
theorem Derives.sound_interp (v : Nat → Prop) (ClaimVal : Prop)
    {Γ : List Formula} {φ : Formula}
    (h : Derives (interpKernel v ClaimVal) Γ φ)
    (hΓ : ∀ ψ ∈ Γ, interp v ClaimVal ψ) : interp v ClaimVal φ := by
  revert hΓ
  induction h with
  | hyp hmem => intro hΓ; exact hΓ _ hmem
  | apply _ _ ih1 ih2 => intro hΓ; exact ih1 hΓ (ih2 hΓ)
  | ofThm hth => intro _; exact hth
  | andIntro _ _ ih1 ih2 => intro hΓ; exact ⟨ih1 hΓ, ih2 hΓ⟩

/-- 在全真赋值与 `ClaimVal = True` 下任意公式都成立。 -/
theorem interp_true_valuation (ClaimVal : Prop) (hc : ClaimVal) (φ : Formula) :
    interp (fun _ => True) ClaimVal φ := by
  induction φ with
  | claim => exact hc
  | truth => trivial
  | atom n => trivial
  | imp φ ψ ihφ ihψ => intro _; exact ihψ
  | and φ ψ ihφ ihψ => exact ⟨ihφ, ihψ⟩
  | or φ ψ ihφ ihψ => exact Or.inl ihφ

/-- 信任接口：`GateSound accept claim` 只作为显式前提，不证明任何具体检查器满足它。 -/
def GateSound (accept claim : Prop) : Prop := accept → claim

structure GateContract (accept claim : Prop) : Prop where
  sound : GateSound accept claim

theorem final_sound {accept claim : Prop}
    (h : GateSound accept claim) (ha : accept) : claim := h ha

end V7

import Init

namespace V7

/-- 语法公式层：与任何语义解释解耦，用于表达计划目标、共享定义与抽象定理。 -/
inductive Formula where
  | claim
  | truth
  | atom (n : Nat)
  | imp (φ ψ : Formula)
  | and (φ ψ : Formula)
  | or (φ ψ : Formula)
  deriving DecidableEq, Repr

/-- 语法谓词：公式中不出现 `claim` 构造子（用于保证前驱目标不是循环的最终主张）。 -/
def noClaim : Formula → Bool
  | .claim => false
  | .truth => true
  | .atom _ => true
  | .imp φ ψ => noClaim φ && noClaim ψ
  | .and φ ψ => noClaim φ && noClaim ψ
  | .or φ ψ => noClaim φ && noClaim ψ

theorem atom_ne_claim (n : Nat) : Formula.atom n ≠ Formula.claim := by
  intro h
  cases h

theorem noClaim_atom (n : Nat) : noClaim (.atom n) = true := rfl

theorem noClaim_truth : noClaim .truth = true := rfl

theorem noClaim_imp {φ ψ : Formula} (hφ : noClaim φ = true) (hψ : noClaim ψ = true) :
    noClaim (.imp φ ψ) = true := by
  simp [noClaim, hφ, hψ]

theorem noClaim_and {φ ψ : Formula} (hφ : noClaim φ = true) (hψ : noClaim ψ = true) :
    noClaim (.and φ ψ) = true := by
  simp [noClaim, hφ, hψ]

end V7

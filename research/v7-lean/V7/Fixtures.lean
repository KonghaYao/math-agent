import V7.Graph
import V7.Proof
import V7.Protocol
import V7.Budget
import V7.Review

namespace V7

/-! ## 基础图与 WF fixtures -/

def goalAtoms (i : Node) : Formula :=
  match i.val with
  | 0 => .atom 0
  | 1 => .atom 1
  | _ => .claim

def depsChain (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => [0]
  | _ => [1]

def depsFork (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => []
  | _ => [0, 1]

def depsTriangle (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => [0]
  | _ => [0, 1]

def depsInvalid (i : Node) : List Node :=
  match i.val with
  | 0 => [1]
  | _ => []

def depsMissing (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => [0]
  | _ => [0]

def planChain : Plan :=
  { digest := 1, shared := .atom 10, goal := goalAtoms, deps := depsChain }

def planFork : Plan :=
  { digest := 2, shared := .atom 10, goal := goalAtoms, deps := depsFork }

def planTriangle : Plan :=
  { digest := 3, shared := .atom 10, goal := goalAtoms, deps := depsTriangle }

def planInvalid : Plan :=
  { digest := 4, shared := .atom 10, goal := goalAtoms, deps := depsInvalid }

def planMissing : Plan :=
  { digest := 5, shared := .atom 10, goal := goalAtoms, deps := depsMissing }

theorem planChain_wf : WF planChain := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · decide
  · decide
  · rfl
  · unfold planChain goalAtoms; decide
  · unfold planChain goalAtoms; decide
  · unfold planChain goalAtoms noClaim; decide
  · unfold planChain goalAtoms noClaim; decide
  · intro i hi
    rcases node_cases i with rfl | rfl | rfl
    · exact Reach.step (by decide : (1 : Node) ∈ depsChain 2)
        (Reach.step (by decide : (0 : Node) ∈ depsChain 1) (Reach.refl 0))
    · exact Reach.step (by decide : (1 : Node) ∈ depsChain 2) (Reach.refl 1)
    · exact absurd rfl hi

theorem planFork_wf : WF planFork := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · decide
  · decide
  · rfl
  · unfold planFork goalAtoms; decide
  · unfold planFork goalAtoms; decide
  · unfold planFork goalAtoms noClaim; decide
  · unfold planFork goalAtoms noClaim; decide
  · intro i hi
    rcases node_cases i with rfl | rfl | rfl
    · exact Reach.step (by decide : (0 : Node) ∈ depsFork 2) (Reach.refl 0)
    · exact Reach.step (by decide : (1 : Node) ∈ depsFork 2) (Reach.refl 1)
    · exact absurd rfl hi

theorem planTriangle_wf : WF planTriangle := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · decide
  · decide
  · rfl
  · unfold planTriangle goalAtoms; decide
  · unfold planTriangle goalAtoms; decide
  · unfold planTriangle goalAtoms noClaim; decide
  · unfold planTriangle goalAtoms noClaim; decide
  · intro i hi
    rcases node_cases i with rfl | rfl | rfl
    · exact Reach.step (by decide : (0 : Node) ∈ depsTriangle 2) (Reach.refl 0)
    · exact Reach.step (by decide : (1 : Node) ∈ depsTriangle 2) (Reach.refl 1)
    · exact absurd rfl hi

theorem planInvalid_not_wf : ¬ WF planInvalid := by
  intro h
  have hlt : (1 : Node).val < (0 : Node).val :=
    h.earlier 0 1 (by decide : (1 : Node) ∈ depsInvalid 0)
  omega

theorem planMissing_not_wf : ¬ WF planMissing := by
  intro h
  have hreach : Reach planMissing 2 1 := h.connected 1 (by decide)
  rcases reach_or_mem_deps hreach with h12 | ⟨k, hk⟩
  · have hv : (1 : Node).val = (2 : Node).val := congrArg Fin.val h12
    omega
  · rcases node_cases k with rfl | rfl | rfl
    · exact absurd hk (by decide)
    · exact absurd hk (by decide)
    · exact absurd hk (by decide)

theorem wf_fixture_nonempty : ∃ p : Plan, WF p :=
  ⟨planChain, planChain_wf⟩

theorem three_wf_fixtures :
    WF planChain ∧ WF planFork ∧ WF planTriangle :=
  ⟨planChain_wf, planFork_wf, planTriangle_wf⟩

theorem fixture_shapes :
    ThreeShape planChain ∧ ThreeShape planFork ∧ ThreeShape planTriangle :=
  ⟨wf_three_shapes planChain_wf, wf_three_shapes planFork_wf,
    wf_three_shapes planTriangle_wf⟩

theorem planChain_goal0_atom : planChain.goal 0 = .atom 0 := rfl

theorem planChain_goal1_atom : planChain.goal 1 = .atom 1 := rfl

theorem planChain_goal2_claim : planChain.goal 2 = .claim := rfl

theorem planChain_goal0_ne_claim : planChain.goal 0 ≠ .claim := by
  unfold planChain goalAtoms; decide

theorem planChain_noClaim_goals :
    noClaim (planChain.goal 0) = true ∧ noClaim (planChain.goal 1) = true := by
  constructor <;> (unfold planChain goalAtoms noClaim; decide)

/-! ## 失效闭包 fixtures -/

def depsOldMix (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => [0]
  | _ => []

def depsNewMix (i : Node) : List Node :=
  match i.val with
  | 0 => []
  | 1 => []
  | _ => [1]

def planOldMix : Plan :=
  { digest := 7, shared := .atom 20, goal := goalAtoms, deps := depsOldMix }

def planNewMix : Plan :=
  { digest := 8, shared := .atom 21, goal := goalAtoms, deps := depsNewMix }

def changed0 (i : Node) : Prop := i = 0

theorem old_mix_downstream_1 : downstream planOldMix changed0 1 := by
  exact ⟨0, rfl, Reach.step (by decide : (0 : Node) ∈ planOldMix.deps 1) (Reach.refl 0)⟩

theorem old_mix_not_downstream_2 : ¬ downstream planOldMix changed0 2 := by
  intro h
  rcases h with ⟨j, hj, hreach⟩
  have hj2 : j = 2 :=
    reach_of_deps_nil (p := planOldMix) (i := 2) (by decide) hreach
  unfold changed0 at hj
  rw [hj2] at hj
  exact absurd hj (by decide)

theorem new_mix_reach_2_cases {j : Node} (h : Reach planNewMix 2 j) :
    j = 2 ∨ j = 1 := by
  rcases reach_or_mem_deps h with hj2 | ⟨k, hk⟩
  · exact Or.inl hj2
  · rcases node_cases k with rfl | rfl | rfl
    · simp [planNewMix, depsNewMix] at hk
    · simp [planNewMix, depsNewMix] at hk
    · have hj1 : j = 1 := by
        simpa [planNewMix, depsNewMix] using hk
      exact Or.inr hj1

theorem new_mix_not_downstream_2 : ¬ downstream planNewMix changed0 2 := by
  intro h
  rcases h with ⟨j, hj, hreach⟩
  unfold changed0 at hj
  rcases new_mix_reach_2_cases hreach with hj2 | hj1
  · rw [hj2] at hj
    exact absurd hj (by decide)
  · rw [hj1] at hj
    exact absurd hj (by decide)

/-- 旧边 1→0 与新边 2→1 混合可达 2→0，但 2 既不在旧图也不在新图的下游；
新的失效定义必须判定 2 不失效。 -/
theorem mixed_union_not_invalidated :
    downstream planOldMix changed0 1 ∧
    ¬ invalidated planOldMix planNewMix changed0 False 2 := by
  refine ⟨old_mix_downstream_1, ?_⟩
  intro h
  rcases h with hfalse | hold | hnew
  · exact hfalse
  · exact old_mix_not_downstream_2 hold
  · exact new_mix_not_downstream_2 hnew

theorem old_mix_invalidated_1 :
    invalidated planOldMix planNewMix changed0 False 1 :=
  old_downstream_invalidated old_mix_downstream_1

theorem shared_change_fixture : sharedChanged planOldMix planNewMix := by
  unfold sharedChanged planOldMix planNewMix
  decide

theorem shared_change_invalidates_all :
    invalidated planOldMix planNewMix changed0 (sharedChanged planOldMix planNewMix) 2 :=
  invalidated_all_of_shared _ _ _ _ 2 shared_change_fixture

theorem diff_chain_fork_1 : diff planChain planFork 1 := by
  unfold diff planChain planFork goalAtoms depsChain depsFork
  right
  decide

/-! ## 证明合并 fixtures：非退化语义 kernel 正例与缺模块/坏图负例 -/

theorem merge_instance_nonvacuous :
    WF planChain ∧
    ModuleProofs (interpKernel (fun _ => True) True) planChain ∧
    (interpKernel (fun _ => True) True).Thm .claim := by
  refine ⟨planChain_wf, ?_, ?_⟩
  · intro i
    exact interp_true_valuation True trivial _
  · exact interp_true_valuation True trivial .claim

theorem merge_instance_nonvacuous_sound :
    (interpKernel (fun _ => True) True).Thm .claim :=
  merge_sound (interpKernel (fun _ => True) True) planChain_wf
    (fun _ => interp_true_valuation True trivial _)

theorem planChain_module2_absent :
    ¬ (interpKernel (fun _ => True) False).Thm
      (.imp (Prem planChain (planChain.deps 2)) (planChain.goal 2)) := by
  intro h
  have hprem : interp (fun _ => True) False (Prem planChain (planChain.deps 2)) := by
    show True ∧ True
    exact ⟨trivial, trivial⟩
  exact h hprem

theorem missing_module_fixture :
    WF planChain ∧
    ¬ ModuleProofs (interpKernel (fun _ => True) False) planChain ∧
    ¬ (interpKernel (fun _ => True) False).Thm .claim := by
  refine ⟨planChain_wf, ?_, ?_⟩
  · intro hm
    exact planChain_module2_absent (hm 2)
  · intro h
    exact h

theorem missing_module_not_derives :
    WF planChain ∧ ¬ (interpKernel (fun _ => True) False).Thm .claim :=
  ⟨planChain_wf, fun h => h⟩

theorem missing_module_no_derives :
    ¬ Derives (interpKernel (fun _ => True) False) [] .claim := by
  intro h
  have hc := Derives.sound_interp (fun _ => True) False h
    (by intro ψ hmem; cases hmem)
  exact hc

def depsCycle (i : Node) : List Node :=
  match i.val with
  | 0 => [1]
  | 1 => [0]
  | _ => [2]

def planCycle : Plan :=
  { digest := 9, shared := .atom 10, goal := goalAtoms, deps := depsCycle }

theorem planCycle_not_wf : ¬ WF planCycle := by
  intro h
  have hlt : (1 : Node).val < (0 : Node).val :=
    h.earlier 0 1 (by decide : (1 : Node) ∈ depsCycle 0)
  omega

theorem planCycle_module_proofs :
    ModuleProofs (interpKernel (fun _ => True) False) planCycle := by
  intro i
  rcases node_cases i with rfl | rfl | rfl
  · intro _; trivial
  · intro _; trivial
  · intro h; exact h.1

theorem bad_graph_fixture :
    ¬ WF planCycle ∧
    ModuleProofs (interpKernel (fun _ => True) False) planCycle ∧
    ¬ (interpKernel (fun _ => True) False).Thm .claim :=
  ⟨planCycle_not_wf, planCycle_module_proofs, fun h => h⟩

/-! ## 预算 fixtures -/

def ledgerEmpty : Ledger :=
  { cap := 2, used := 0, entries := [], deadline := 100, rounds := 0 }

def ledgerAfter : Ledger :=
  { cap := 2, used := 2, entries := [(7, 2)], deadline := 100, rounds := 0 }

theorem ledgerEmpty_nodup : ledgerEmpty.NodupKeys := by
  unfold Ledger.NodupKeys Ledger.keys ledgerEmpty
  decide

theorem ledger_wellformed_fixture :
    ledgerEmpty.used ≤ ledgerEmpty.cap ∧ ledgerEmpty.NodupKeys :=
  ⟨by decide, ledgerEmpty_nodup⟩

theorem reserve_over_limit_rejected : reserve ledgerEmpty 7 3 = none := by decide

theorem reserve_success : reserve ledgerEmpty 7 2 = some ledgerAfter := by decide

theorem reserve_same_key_same_amount_fixture :
    reserve ledgerAfter 7 2 = some ledgerAfter :=
  reserve_same_key_same_amount ledgerAfter 7 2 (by decide)

theorem reserve_conflict_fixture : reserve ledgerAfter 7 1 = none := by
  apply reserve_conflict_rejected ledgerAfter 7 1 2
  · decide
  · decide

theorem reserve_retry_no_charge :
    reserve ledgerAfter 7 2 = some ledgerAfter :=
  retry_no_double_charge ledgerEmpty ledgerAfter 7 2 reserve_success

theorem reserve_retry_no_charge_decide :
    reserve ledgerAfter 7 2 = some ledgerAfter := by decide

theorem reserve_retry_conflict_rejected :
    reserve ledgerAfter 7 1 = none :=
  retry_different_amount_rejected ledgerEmpty ledgerAfter 7 2 1
    reserve_success (by decide)

theorem reserve_unique_key_fixture : ledgerAfter.NodupKeys :=
  reserve_unique_key ledgerEmpty ledgerAfter 7 2 ledgerEmpty_nodup reserve_success

theorem ledger_after_wellformed_fixture : ledgerAfter.WellFormed :=
  reserve_preserves_wellformed ledgerEmpty ledgerAfter 7 2
    ledger_wellformed_fixture reserve_success

theorem reserve_fixture_nonempty :
    ∃ l l' : Ledger,
      reserve l 7 2 = some l' ∧ reserve l' 7 2 = some l' ∧
      reserve l' 7 1 = none :=
  ⟨ledgerEmpty, ledgerAfter, reserve_success, reserve_retry_no_charge,
    reserve_conflict_fixture⟩

theorem reset_forbidden_fixture :
    (nextRound ledgerAfter).deadline = ledgerAfter.deadline :=
  (reset_forbidden ledgerAfter).1

/-! ## 评审与身份 fixtures -/

def voteAccept (d : Digest) (rev : Id) : ReviewVote :=
  { digest := d, reviewer := rev, vote := Vote.accept }

def voteReject (d : Digest) (rev : Id) : ReviewVote :=
  { digest := d, reviewer := rev, vote := Vote.reject }

theorem veto_fixture :
    ¬ BatchDraftPasses 42 0 (voteAccept 42 1) (voteReject 42 2) :=
  veto_blocks 42 0 (voteAccept 42 1) (voteReject 42 2) (Or.inr rfl)

theorem stale_digest_fixture :
    ¬ BatchDraftPasses 42 0 (voteAccept 41 1) (voteAccept 42 2) :=
  stale_digest_blocks 42 0 (voteAccept 41 1) (voteAccept 42 2)
    (Or.inl (by decide))

theorem missing_vote_fixture :
    ¬ BatchDraftPassesOpt 42 0 (some (voteAccept 42 1)) none :=
  missing_vote_blocks 42 0 (some (voteAccept 42 1)) none (Or.inr rfl)

theorem author_cannot_review_own_fixture :
    ¬ BatchDraftPasses 42 7 (voteAccept 42 7) (voteAccept 42 8) :=
  author_cannot_review_own 42 7 (voteAccept 42 7) (voteAccept 42 8)
    (Or.inl rfl)

theorem duplicate_batch_reviewer_fixture :
    ¬ BatchDraftPasses 42 0 (voteAccept 42 5) (voteAccept 42 5) :=
  duplicate_batch_reviewer_blocks 42 0 (voteAccept 42 5) (voteAccept 42 5) rfl

theorem batch_fixture_positive :
    BatchDraftPasses 42 0 (voteAccept 42 1) (voteAccept 42 2) := by
  unfold BatchDraftPasses VotePasses voteAccept
  decide

def finalAccept (d : Digest) (rev : Id) (time : Nat) : FinalVote :=
  { digest := d, reviewer := rev, vote := Vote.accept, time := time }

def finalReject (d : Digest) (rev : Id) (time : Nat) : FinalVote :=
  { digest := d, reviewer := rev, vote := Vote.reject, time := time }

theorem final_pass_fixture :
    FinalPasses 42 (finalAccept 42 1 0) (finalAccept 42 2 10)
      (finalAccept 42 3 11) := by
  unfold FinalPasses finalAccept
  decide

theorem final_veto_fixture :
    ¬ FinalPasses 42 (finalAccept 42 1 0) (finalReject 42 2 10)
      (finalAccept 42 3 11) := by
  unfold FinalPasses finalAccept finalReject
  decide

theorem final_duplicate_reviewer_fixture :
    ¬ FinalPasses 42 (finalAccept 42 1 0) (finalAccept 42 1 10)
      (finalAccept 42 3 11) :=
  duplicate_reviewer_blocks 42 _ _ _ (Or.inl rfl)

theorem final_stale_digest_fixture :
    ¬ FinalPasses 42 (finalAccept 41 1 0) (finalAccept 42 2 10)
      (finalAccept 42 3 11) :=
  stale_locked_digest_blocks 42 _ _ _ (Or.inl (by decide))

theorem final_requires_distinct_reviewers_fixture :
    (finalAccept 42 1 0).reviewer ≠ (finalAccept 42 2 10).reviewer ∧
    (finalAccept 42 1 0).reviewer ≠ (finalAccept 42 3 11).reviewer ∧
    (finalAccept 42 2 10).reviewer ≠ (finalAccept 42 3 11).reviewer :=
  final_requires_distinct_reviewers 42 _ _ _ final_pass_fixture

theorem final_requires_all_three_fixture :
    (finalAccept 42 1 0).vote = Vote.accept ∧
    (finalAccept 42 2 10).vote = Vote.accept ∧
    (finalAccept 42 3 11).vote = Vote.accept := by
  rcases final_requires_all_three 42 _ _ _ final_pass_fixture with ⟨h1, h2, h3, _⟩
  exact ⟨h1, h2, h3⟩

theorem final_independence_fixture :
    FinalIndependence (fun r => r = 99)
      (finalAccept 42 1 0) (finalAccept 42 2 10) (finalAccept 42 3 11) :=
  ⟨by decide, by decide, by decide⟩

theorem final_independent_authors_fixture :
    ¬ ((fun r : Id => r = 99) (finalAccept 42 1 0).reviewer) ∧
    ¬ ((fun r : Id => r = 99) (finalAccept 42 2 10).reviewer) ∧
    ¬ ((fun r : Id => r = 99) (finalAccept 42 3 11).reviewer) := by
  rcases final_passes_independent_authors (isAuthor := fun r => r = 99)
      final_pass_fixture final_independence_fixture with ⟨_, _, _, h1, h2, h3⟩
  exact ⟨h1, h2, h3⟩

/-! ## 协议状态机 fixtures -/

def openState : State :=
  { phase := Phase.open
    sourceDigest := 1
    lockedDigest := none
    owner := some 10
    lease := some 10
    planVersion := 0
    plan := planChain
    invalidated := fun _ => False
    candidateApproved := false
    candidateDigest := none
    approvals := [] }

def sApproved : State :=
  { openState with candidateApproved := true, candidateDigest := some openState.sourceDigest }

def sLocked : State :=
  { sApproved with phase := Phase.locked, lockedDigest := some sApproved.sourceDigest }

def sClosed : State :=
  { sLocked with phase := Phase.closed }

theorem step_approve_candidate_valid :
    Step openState (Event.approveCandidate 9) sApproved :=
  Step.approveCandidate (s := openState) (approver := 9) rfl (by
    intro o ho heq
    have ho10 : o = 10 := by simpa [openState] using ho.symm
    rw [ho10] at heq
    exact absurd heq (by decide))

theorem step_approve_owner_impossible {s'' : State} :
    ¬ Step openState (Event.approveCandidate 10) s'' :=
  approve_owner_impossible (s := openState) (approver := 10) rfl rfl

theorem step_lock_valid : Step sApproved Event.lock sLocked :=
  Step.lock (s := sApproved) rfl rfl rfl rfl

theorem lock_requires_plan_bound_fixture :
    sApproved.sourceDigest = sApproved.plan.digest :=
  lock_requires_plan_bound step_lock_valid

def sUnbound : State :=
  { sApproved with sourceDigest := 99, candidateDigest := some 99 }

theorem lock_without_plan_bound_impossible {s'' : State} :
    ¬ Step sUnbound Event.lock s'' := by
  apply lock_without_plan_bound_not_step
  simp [sUnbound, sApproved, openState, planChain]

theorem step_close_valid : Step sLocked Event.close sClosed :=
  Step.close rfl

theorem flow_lock_close :
    Step openState (Event.approveCandidate 9) sApproved ∧
    Step sApproved Event.lock sLocked ∧
    Step sLocked Event.close sClosed :=
  ⟨step_approve_candidate_valid, step_lock_valid, step_close_valid⟩

theorem step_lock_without_approval_impossible :
    ¬ Step openState Event.lock sLocked :=
  lock_without_approval_not_step (s := openState) (s' := sLocked) rfl

def sWrongDigest : State :=
  { openState with candidateApproved := true, candidateDigest := some 99 }

def sLockedWrong : State :=
  { sWrongDigest with phase := Phase.locked, lockedDigest := some sWrongDigest.sourceDigest }

theorem step_lock_wrong_digest_impossible :
    ¬ Step sWrongDigest Event.lock sLockedWrong :=
  lock_wrong_digest_not_step (s := sWrongDigest) (s' := sLockedWrong)
    (by decide)

theorem locked_then_lock_impossible {s'' : State} :
    ¬ Step sLocked Event.lock s'' := by
  intro h
  have hc := locked_only_close h rfl
  cases hc

theorem locked_then_transfer_impossible {req : TransferRequest} {s'' : State} :
    ¬ Step sLocked (Event.transfer req) s'' := by
  intro h
  have hc := locked_only_close h rfl
  cases hc

theorem locked_then_replan_impossible {r : ReplanRequest} {s'' : State} :
    ¬ Step sLocked (Event.replan r) s'' := by
  intro h
  have hc := locked_only_close h rfl
  cases hc

theorem locked_immutable_fixture :
    sClosed.sourceDigest = sLocked.sourceDigest ∧
    sClosed.lockedDigest = sLocked.lockedDigest ∧
    sClosed.owner = sLocked.owner ∧
    sClosed.lease = sLocked.lease ∧
    sClosed.planVersion = sLocked.planVersion ∧
    sClosed.plan = sLocked.plan ∧
    sClosed.invalidated = sLocked.invalidated ∧
    sClosed.candidateApproved = sLocked.candidateApproved ∧
    sClosed.candidateDigest = sLocked.candidateDigest ∧
    sClosed.approvals = sLocked.approvals :=
  locked_immutable step_close_valid rfl

theorem closed_no_step_fixture (e : Event) (s'' : State) :
    ¬ Step sClosed e s'' :=
  closed_no_step sClosed rfl e s''

def transferOk : TransferRequest :=
  { receiver := 20, ownerAuth := true, accepted := true,
    oldReleased := true, oldSettled := true }

def sTransferred : State :=
  { openState with owner := some 20, lease := some 20 }

theorem step_transfer_valid :
    Step openState (Event.transfer transferOk) sTransferred :=
  Step.transfer (s := openState) (req := transferOk) (old := 10)
    rfl rfl rfl rfl rfl rfl rfl (by decide)

theorem transfer_single_writer_fixture : State.SingleWriter sTransferred :=
  transfer_single_writer step_transfer_valid

theorem transfer_without_auth_impossible_fixture :
    ¬ Step openState (Event.transfer { transferOk with ownerAuth := false })
      sTransferred :=
  transfer_without_auth_impossible (s := openState) (s' := sTransferred)
    (req := { transferOk with ownerAuth := false }) rfl

theorem step_transfer_without_auth_impossible :
    ¬ Step openState (Event.transfer { transferOk with ownerAuth := false })
      sTransferred :=
  transfer_without_auth_impossible_fixture

theorem transfer_without_accept_impossible_fixture :
    ¬ Step openState (Event.transfer { transferOk with accepted := false })
      sTransferred :=
  transfer_without_accept_impossible (s := openState) (s' := sTransferred)
    (req := { transferOk with accepted := false }) rfl

theorem transfer_without_release_impossible_fixture :
    ¬ Step openState (Event.transfer { transferOk with oldReleased := false })
      sTransferred :=
  transfer_without_release_impossible (s := openState) (s' := sTransferred)
    (req := { transferOk with oldReleased := false }) rfl

theorem transfer_without_settle_impossible_fixture :
    ¬ Step openState (Event.transfer { transferOk with oldSettled := false })
      sTransferred :=
  transfer_without_settle_impossible (s := openState) (s' := sTransferred)
    (req := { transferOk with oldSettled := false }) rfl

def sNoOwner : State :=
  { openState with owner := none, lease := none }

theorem transfer_without_holder_impossible_fixture {s'' : State} :
    ¬ Step sNoOwner (Event.transfer transferOk) s'' := by
  intro h
  rcases transfer_requires_old_holder h with ⟨old, ho, _⟩
  simp [sNoOwner, openState] at ho

def replanApproval : Approval :=
  { id := 5, approver := 3, digest := 1, planDigest := 2,
    approved := true, consumed := false }

def sReplanOpen : State :=
  { openState with approvals := [replanApproval] }

def replanReq : ReplanRequest :=
  { proposer := 1
    blindReviewer := 2
    approver := 3
    failedAuthor := 4
    blindSealAt := 1
    reportAt := 5
    challengeAt := 6
    digest := 1
    newDigest := 2
    approvalId := 5
    plan := planFork
    checked := true }

theorem replanReq_valid : ReplanValid sReplanOpen replanReq := by
  refine ⟨?_, rfl, ?_, ?_, rfl, ?_, rfl, rfl, planFork_wf, ?_, ?_⟩
  · unfold RolesDistinct replanReq
    decide
  · exact ⟨replanApproval, by simp [sReplanOpen, openState],
      rfl, rfl, rfl, rfl, rfl, rfl⟩
  · intro a ha _
    simp [sReplanOpen, openState] at ha
    subst ha
    rfl
  · decide
  · decide
  · decide

def sReplanned : State :=
  { sReplanOpen with
      planVersion := sReplanOpen.planVersion + 1
      sourceDigest := planFork.digest
      plan := planFork
      invalidated := invalidated planChain planFork
        (diff planChain planFork) (sharedChanged planChain planFork)
      approvals := consumeApproval sReplanOpen.approvals 5
      candidateApproved := false
      candidateDigest := none }

theorem step_replan_valid :
    Step sReplanOpen (Event.replan replanReq) sReplanned :=
  Step.replan (s := sReplanOpen) (req := replanReq) rfl replanReq_valid

theorem replan_invalidated_fixture (i : Node) :
    sReplanned.invalidated i ↔
      invalidated planChain planFork
        (diff planChain planFork) (sharedChanged planChain planFork) i :=
  replan_sets_invalidated step_replan_valid i

theorem replan_invalidates_diff_fixture :
    sReplanned.invalidated 1 :=
  replan_invalidates_diff step_replan_valid diff_chain_fork_1

theorem replan_consumes_approval_fixture :
    ∃ a ∈ sReplanned.approvals, a.id = 5 ∧ a.consumed = true :=
  replan_consumes_approval step_replan_valid
    (a := replanApproval) (by simp [sReplanOpen, openState]) rfl

theorem replan_replay_impossible_fixture {s'' : State} :
    ¬ Step sReplanned (Event.replan replanReq) s'' :=
  replan_replay_impossible step_replan_valid

theorem replan_old_ticket_stale_fixture :
    replanApproval.digest ≠ sReplanned.sourceDigest :=
  old_approval_stale_after_replan (a := replanApproval) step_replan_valid rfl

theorem replan_without_approval_not_valid :
    ¬ ReplanValid openState replanReq := by
  intro hv
  rcases hv.approval with ⟨a, ha, _⟩
  simp [openState] at ha

theorem replan_without_approval_impossible {s'' : State} :
    ¬ Step openState (Event.replan replanReq) s'' := by
  intro h
  cases h with
  | replan _ hv => exact replan_without_approval_not_valid hv

theorem replan_consumed_approval_invalid :
    ¬ ReplanValid sReplanned replanReq := by
  apply consumed_approval_blocks_replan
  intro a ha hid
  exact consumeApproval_consumed sReplanOpen.approvals 5 a ha hid

theorem replan_bad_roles_impossible {s'' : State} :
    ¬ Step sReplanOpen
      (Event.replan { replanReq with approver := 1 }) s'' := by
  intro h
  have hd := replan_requires_distinct h
  exact hd.2.1 rfl

theorem replan_then_can_lock :
    ∃ sA sL : State,
      Step sReplanned (Event.approveCandidate 9) sA ∧
      Step sA Event.lock sL := by
  let sA : State :=
    { sReplanned with
        candidateApproved := true
        candidateDigest := some sReplanned.sourceDigest }
  let sL : State :=
    { sA with
        phase := Phase.locked
        lockedDigest := some sA.sourceDigest }
  refine ⟨sA, sL, ?_, ?_⟩
  · exact Step.approveCandidate (s := sReplanned) (approver := 9) rfl (by
      intro o ho heq
      have ho10 : o = 10 := by
        simpa [sReplanned, sReplanOpen, openState] using ho.symm
      rw [ho10] at heq
      exact absurd heq (by decide))
  · exact Step.lock (s := sA) rfl rfl rfl rfl

/-! ## 新反例：审批票跨图、根目标漂移、共享定义失效 -/

def replanApprovalOther : Approval :=
  { replanApproval with planDigest := 99 }

def sReplanOpenOther : State :=
  { openState with approvals := [replanApprovalOther] }

theorem approval_other_plan_impossible :
    ¬ ReplanValid sReplanOpenOther replanReq := by
  intro hv
  exact approval_for_other_plan_impossible (s := sReplanOpenOther) (r := replanReq)
    hv (a := replanApprovalOther)
    (by simp [sReplanOpenOther, openState]) rfl (by decide)

theorem approval_other_plan_step_impossible {s'' : State} :
    ¬ Step sReplanOpenOther (Event.replan replanReq) s'' := by
  intro h
  cases h with
  | replan _ hv => exact approval_other_plan_impossible hv

def goalDrift (i : Node) : Formula :=
  match i.val with
  | 0 => .atom 0
  | 1 => .atom 1
  | _ => .atom 5

def planForkDrift : Plan :=
  { planFork with goal := goalDrift }

theorem planForkDrift_root_ne : planForkDrift.goal 2 ≠ planChain.goal 2 := by
  unfold planForkDrift planFork planChain goalDrift goalAtoms
  decide

theorem root_goal_drift_impossible_fixture {s'' : State} :
    ¬ Step sReplanOpen (Event.replan { replanReq with plan := planForkDrift }) s'' :=
  root_goal_drift_impossible
    (s := sReplanOpen) (r := { replanReq with plan := planForkDrift })
    (by
      show planForkDrift.goal 2 ≠ sReplanOpen.plan.goal 2
      exact planForkDrift_root_ne)

def planForkShared : Plan :=
  { planFork with digest := 22, shared := .atom 11 }

theorem planForkShared_wf : WF planForkShared := by
  refine ⟨?_, ?_, ?_, ?_, ?_, ?_, ?_, ?_⟩
  · decide
  · decide
  · rfl
  · unfold planForkShared planFork goalAtoms; decide
  · unfold planForkShared planFork goalAtoms; decide
  · unfold planForkShared planFork goalAtoms noClaim; decide
  · unfold planForkShared planFork goalAtoms noClaim; decide
  · intro i hi
    rcases node_cases i with rfl | rfl | rfl
    · exact Reach.step (p := planForkShared) (by decide : (0 : Node) ∈ planForkShared.deps 2) (Reach.refl 0)
    · exact Reach.step (p := planForkShared) (by decide : (1 : Node) ∈ planForkShared.deps 2) (Reach.refl 1)
    · exact absurd rfl hi

def replanApprovalShared : Approval :=
  { id := 6, approver := 3, digest := 1, planDigest := 22,
    approved := true, consumed := false }

def sReplanSharedOpen : State :=
  { openState with approvals := [replanApprovalShared] }

def replanReqShared : ReplanRequest :=
  { replanReq with newDigest := 22, approvalId := 6, plan := planForkShared }

theorem replanReqShared_valid : ReplanValid sReplanSharedOpen replanReqShared := by
  refine ⟨?_, rfl, ?_, ?_, rfl, ?_, rfl, rfl, planForkShared_wf, ?_, ?_⟩
  · unfold RolesDistinct replanReqShared replanReq
    decide
  · exact ⟨replanApprovalShared, by simp [sReplanSharedOpen, openState],
      rfl, rfl, rfl, rfl, rfl, rfl⟩
  · intro a ha _
    simp [sReplanSharedOpen, openState] at ha
    subst ha
    rfl
  · decide
  · decide
  · decide

theorem shared_chain_forkShared : sharedChanged planChain planForkShared := by
  unfold sharedChanged planChain planForkShared planFork
  decide

theorem replan_shared_all_fixture :
    ∃ s' : State, Step sReplanSharedOpen (Event.replan replanReqShared) s' ∧
      ∀ i : Node, s'.invalidated i := by
  have h : Step sReplanSharedOpen (Event.replan replanReqShared) _ :=
    Step.replan (s := sReplanSharedOpen) (req := replanReqShared) rfl replanReqShared_valid
  exact ⟨_, h, fun i => replan_shared_all h shared_chain_forkShared i⟩

/-! ## 终审连接状态 fixtures -/

theorem final_pass_locked_fixture :
    FinalPasses 1 (finalAccept 1 1 0) (finalAccept 1 2 10)
      (finalAccept 1 3 11) := by
  unfold FinalPasses finalAccept
  decide

theorem final_check_fixture :
    FinalCheck sLocked (finalAccept 1 1 0) (finalAccept 1 2 10)
      (finalAccept 1 3 11) :=
  ⟨1, rfl, rfl, rfl, final_pass_locked_fixture⟩

theorem final_pass_locked_digest_fixture :
    ∃ d : Digest, sLocked.phase = Phase.locked ∧
      sLocked.lockedDigest = some d ∧ d = sLocked.sourceDigest ∧
      (finalAccept 1 1 0).digest = d ∧
      (finalAccept 1 2 10).digest = d ∧
      (finalAccept 1 3 11).digest = d :=
  final_pass_locked_digest final_check_fixture

theorem final_without_lock_impossible_fixture :
    ¬ FinalCheck sApproved (finalAccept 1 1 0) (finalAccept 1 2 10)
      (finalAccept 1 3 11) :=
  final_without_lock_impossible (s := sApproved)
    (by simp [sApproved, openState])

def sStaleLocked : State :=
  { sLocked with lockedDigest := some 99 }

theorem final_stale_digest_impossible :
    ¬ FinalCheck sStaleLocked (finalAccept 1 1 0) (finalAccept 1 2 10)
      (finalAccept 1 3 11) :=
  final_stale_locked_digest_impossible (s := sStaleLocked) (d := 99) rfl (by decide)

/-! ## live 路径、合作与交接 fixtures -/

def goodEdge (src dst : NodeId) : Edge :=
  { src := src, dst := dst, used := true, inGraph := true,
    ablationFails := true, votesUse := true }

theorem goodEdge_valid (src dst : NodeId) : Edge.valid (goodEdge src dst) :=
  ⟨rfl, rfl, rfl, rfl⟩

def badEdge : Edge :=
  { goodEdge 0 1 with ablationFails := false }

theorem badEdge_not_valid : ¬ Edge.valid badEdge := by
  unfold Edge.valid badEdge goodEdge
  decide

def liveEdges : List Edge := [goodEdge 0 1, goodEdge 1 2]

theorem live_step_2_1 : live liveEdges 2 1 := by
  apply Live.step (start := 2) (e := goodEdge 1 2)
  · decide
  · exact goodEdge_valid 1 2
  · exact Live.refl 2

theorem live_step_2_0 : live liveEdges 2 0 := by
  apply Live.step (start := 2) (e := goodEdge 0 1)
  · decide
  · exact goodEdge_valid 0 1
  · exact live_step_2_1

def fixtureAuthor : NodeId → Author
  | 0 => 0
  | 1 => 1
  | _ => 1

theorem cooperative_fixture : Cooperative fixtureAuthor liveEdges 2 := by
  refine ⟨0, 1, live_step_2_0, live_step_2_1, ?_⟩
  decide

theorem cooperative_two_authors_fixture :
    ∃ a b : NodeId, a ≠ b ∧ live liveEdges 2 a ∧ live liveEdges 2 b ∧
      fixtureAuthor a ≠ fixtureAuthor b :=
  cooperative_two_authors fixtureAuthor liveEdges 2 cooperative_fixture

def fixtureInfo : NodeId → NodeInfo
  | 0 => { author := 0, digest := 10 }
  | 1 => { author := 1, digest := 20 }
  | _ => { author := 1, digest := 30 }

def handoffFixture : Handoff :=
  { receiver := 1, replacementDigest := 20, node := 1 }

theorem handoff_fixture_credited :
    HandoffCredited fixtureInfo liveEdges 2 handoffFixture := by
  refine ⟨?_, ?_, ?_⟩
  · exact live_step_2_1
  · rfl
  · rfl

theorem handoff_credit_fixture :
    ∃ n : NodeId, live liveEdges 2 n ∧
      (fixtureInfo n).author = handoffFixture.receiver ∧
      (fixtureInfo n).digest = handoffFixture.replacementDigest :=
  handoff_credit_on_live_path fixtureInfo liveEdges 2 handoffFixture
    handoff_fixture_credited

end V7

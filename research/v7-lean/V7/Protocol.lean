import V7.Graph

namespace V7

inductive Phase where
  | open
  | locked
  | closed
  deriving DecidableEq, Repr

abbrev Actor := Nat
abbrev ProtocolDigest := Nat

structure Approval where
  id : Nat
  approver : Actor
  digest : ProtocolDigest
  /-- 审批票绑定的新计划摘要：同一票不能用于不同新图。 -/
  planDigest : ProtocolDigest
  approved : Bool
  consumed : Bool
  deriving DecidableEq, Repr

structure State where
  phase : Phase
  sourceDigest : ProtocolDigest
  lockedDigest : Option ProtocolDigest
  owner : Option Actor
  lease : Option Actor
  planVersion : Nat
  plan : Plan
  invalidated : Node → Prop
  candidateApproved : Bool
  candidateDigest : Option ProtocolDigest
  approvals : List Approval

def State.PlanBound (s : State) : Prop :=
  s.sourceDigest = s.plan.digest

def State.SingleWriter (s : State) : Prop :=
  s.owner = s.lease

structure ReplanRequest where
  proposer : Actor
  blindReviewer : Actor
  approver : Actor
  failedAuthor : Actor
  blindSealAt : Nat
  reportAt : Nat
  challengeAt : Nat
  digest : ProtocolDigest
  newDigest : ProtocolDigest
  approvalId : Nat
  plan : Plan
  checked : Bool

def RolesDistinct (r : ReplanRequest) : Prop :=
  r.proposer ≠ r.blindReviewer ∧
  r.proposer ≠ r.approver ∧
  r.proposer ≠ r.failedAuthor ∧
  r.blindReviewer ≠ r.approver ∧
  r.blindReviewer ≠ r.failedAuthor ∧
  r.approver ≠ r.failedAuthor

structure ReplanValid (s : State) (r : ReplanRequest) : Prop where
  distinct : RolesDistinct r
  digestBound : r.digest = s.sourceDigest
  approval : ∃ a ∈ s.approvals,
    a.id = r.approvalId ∧ a.digest = s.sourceDigest ∧
    a.planDigest = r.plan.digest ∧ a.approver = r.approver ∧
    a.approved = true ∧ a.consumed = false
  /-- 同一审批 id 只能绑定新计划摘要；用于排除同票跨图复用。 -/
  approval_binds_plan : ∀ a ∈ s.approvals, a.id = r.approvalId →
    a.planDigest = r.plan.digest
  planDigestBound : r.plan.digest = r.newDigest
  digestChanges : r.newDigest ≠ s.sourceDigest
  /-- 重规划不能改变根目标（语法公式相等）。 -/
  rootGoalStable : r.plan.goal 2 = s.plan.goal 2
  checked : r.checked = true
  wf : WF r.plan
  sealBeforeReport : r.blindSealAt < r.reportAt
  sealBeforeChallenge : r.blindSealAt < r.challengeAt

structure TransferRequest where
  receiver : Actor
  ownerAuth : Bool
  accepted : Bool
  oldReleased : Bool
  oldSettled : Bool

def consumeApproval (xs : List Approval) (id : Nat) : List Approval :=
  xs.map (fun a => if a.id = id then { a with consumed := true } else a)

inductive Event where
  | approveCandidate (approver : Actor)
  | lock
  | transfer (req : TransferRequest)
  | replan (req : ReplanRequest)
  | close

inductive Step : State → Event → State → Prop where
  | approveCandidate {s : State} {approver : Actor}
      (hopen : s.phase = Phase.open)
      (hneOwner : ∀ o : Actor, s.owner = some o → approver ≠ o) :
      Step s (Event.approveCandidate approver)
        { s with candidateApproved := true, candidateDigest := some s.sourceDigest }
  | lock {s : State}
      (hopen : s.phase = Phase.open)
      (happroved : s.candidateApproved = true)
      (hbound : s.candidateDigest = some s.sourceDigest)
      (hplan : s.sourceDigest = s.plan.digest) :
      Step s Event.lock
        { s with phase := Phase.locked, lockedDigest := some s.sourceDigest }
  | transfer {s : State} {req : TransferRequest} (old : Actor)
      (hopen : s.phase = Phase.open)
      (howner : s.owner = some old)
      (hlease : s.lease = some old)
      (hauth : req.ownerAuth = true)
      (haccept : req.accepted = true)
      (hreleased : req.oldReleased = true)
      (hsettled : req.oldSettled = true)
      (hne : old ≠ req.receiver) :
      Step s (Event.transfer req)
        { s with owner := some req.receiver, lease := some req.receiver }
  | replan {s : State} {req : ReplanRequest}
      (hopen : s.phase = Phase.open)
      (hvalid : ReplanValid s req) :
      Step s (Event.replan req)
        { s with
            planVersion := s.planVersion + 1
            sourceDigest := req.plan.digest
            plan := req.plan
            invalidated := invalidated s.plan req.plan
              (diff s.plan req.plan) (sharedChanged s.plan req.plan)
            approvals := consumeApproval s.approvals req.approvalId
            candidateApproved := false
            candidateDigest := none }
  | close {s : State} (hlocked : s.phase = Phase.locked) :
      Step s Event.close { s with phase := Phase.closed }

theorem locked_immutable {s s' : State} {e : Event}
    (h : Step s e s') (hl : s.phase = Phase.locked) :
    s'.sourceDigest = s.sourceDigest ∧
    s'.lockedDigest = s.lockedDigest ∧
    s'.owner = s.owner ∧
    s'.lease = s.lease ∧
    s'.planVersion = s.planVersion ∧
    s'.plan = s.plan ∧
    s'.invalidated = s.invalidated ∧
    s'.candidateApproved = s.candidateApproved ∧
    s'.candidateDigest = s.candidateDigest ∧
    s'.approvals = s.approvals := by
  cases h with
  | approveCandidate hopen _ =>
      rw [hl] at hopen
      cases hopen
  | lock hopen _ _ _ =>
      rw [hl] at hopen
      cases hopen
  | transfer _ hopen _ _ _ _ _ _ _ =>
      rw [hl] at hopen
      cases hopen
  | replan hopen _ =>
      rw [hl] at hopen
      cases hopen
  | close _ => exact ⟨rfl, rfl, rfl, rfl, rfl, rfl, rfl, rfl, rfl, rfl⟩

theorem locked_only_close {s s' : State} {e : Event}
    (h : Step s e s') (hl : s.phase = Phase.locked) : e = Event.close := by
  cases h with
  | approveCandidate hopen _ =>
      rw [hl] at hopen
      cases hopen
  | lock hopen _ _ _ =>
      rw [hl] at hopen
      cases hopen
  | transfer _ hopen _ _ _ _ _ _ _ =>
      rw [hl] at hopen
      cases hopen
  | replan hopen _ =>
      rw [hl] at hopen
      cases hopen
  | close _ => rfl

theorem lock_sets_digest {s s' : State} (h : Step s Event.lock s') :
    s'.phase = Phase.locked ∧ s'.lockedDigest = some s.sourceDigest := by
  cases h with
  | lock _ _ _ _ => exact ⟨rfl, rfl⟩

theorem lock_requires_candidate_approval {s s' : State}
    (h : Step s Event.lock s') :
    s.candidateApproved = true ∧ s.candidateDigest = some s.sourceDigest := by
  cases h with
  | lock _ ha hb _ => exact ⟨ha, hb⟩

theorem lock_requires_plan_bound {s s' : State}
    (h : Step s Event.lock s') : s.sourceDigest = s.plan.digest := by
  cases h with
  | lock _ _ _ hp => exact hp

theorem lock_without_approval_not_step {s s' : State}
    (hno : s.candidateApproved = false) : ¬ Step s Event.lock s' := by
  intro h
  have hreq := (lock_requires_candidate_approval h).1
  rw [hno] at hreq
  cases hreq

theorem lock_wrong_digest_not_step {s s' : State}
    (hbad : s.candidateDigest ≠ some s.sourceDigest) :
    ¬ Step s Event.lock s' := by
  intro h
  exact hbad (lock_requires_candidate_approval h).2

theorem lock_without_plan_bound_not_step {s s' : State}
    (hbad : s.sourceDigest ≠ s.plan.digest) : ¬ Step s Event.lock s' := by
  intro h
  exact hbad (lock_requires_plan_bound h)

theorem lock_preserves_plan_bound {s s' : State} (h : Step s Event.lock s')
    (hb : s.sourceDigest = s.plan.digest) :
    s'.sourceDigest = s'.plan.digest := by
  cases h with
  | lock _ _ _ _ => exact hb

theorem approve_owner_impossible {s s' : State} {approver o : Actor}
    (ho : s.owner = some o) (heq : approver = o) :
    ¬ Step s (Event.approveCandidate approver) s' := by
  intro h
  cases h with
  | approveCandidate _ hne => exact hne o ho heq

theorem approve_requires_distinct_owner {s s' : State} {approver : Actor}
    (h : Step s (Event.approveCandidate approver) s') :
    ∀ o : Actor, s.owner = some o → approver ≠ o := by
  cases h with
  | approveCandidate _ hne => exact hne

theorem transfer_requires_auth {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : req.ownerAuth = true := by
  cases h with
  | transfer _ _ _ _ hauth _ _ _ _ => exact hauth

theorem transfer_requires_accept {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : req.accepted = true := by
  cases h with
  | transfer _ _ _ _ _ haccept _ _ _ => exact haccept

theorem transfer_requires_release {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : req.oldReleased = true := by
  cases h with
  | transfer _ _ _ _ _ _ hrel _ _ => exact hrel

theorem transfer_requires_settle {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : req.oldSettled = true := by
  cases h with
  | transfer _ _ _ _ _ _ _ hset _ => exact hset

theorem transfer_requires_old_holder {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') :
    ∃ old : Actor, s.owner = some old ∧ s.lease = some old ∧
      old ≠ req.receiver := by
  cases h with
  | transfer old _ howner hlease _ _ _ _ hne =>
      exact ⟨old, howner, hlease, hne⟩

theorem transfer_old_single_holder {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : s.owner = s.lease := by
  rcases transfer_requires_old_holder h with ⟨old, ho, hl, _⟩
  rw [ho, hl]

theorem transfer_single_writer {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') :
    State.SingleWriter s' := by
  cases h with
  | transfer _ _ _ _ _ _ _ _ _ => rfl

theorem transfer_without_auth_impossible {s s' : State} {req : TransferRequest}
    (hno : req.ownerAuth = false) : ¬ Step s (Event.transfer req) s' := by
  intro h
  have hreq := transfer_requires_auth h
  rw [hno] at hreq
  cases hreq

theorem transfer_without_accept_impossible {s s' : State} {req : TransferRequest}
    (hno : req.accepted = false) : ¬ Step s (Event.transfer req) s' := by
  intro h
  have hreq := transfer_requires_accept h
  rw [hno] at hreq
  cases hreq

theorem transfer_without_release_impossible {s s' : State} {req : TransferRequest}
    (hno : req.oldReleased = false) : ¬ Step s (Event.transfer req) s' := by
  intro h
  have hreq := transfer_requires_release h
  rw [hno] at hreq
  cases hreq

theorem transfer_without_settle_impossible {s s' : State} {req : TransferRequest}
    (hno : req.oldSettled = false) : ¬ Step s (Event.transfer req) s' := by
  intro h
  have hreq := transfer_requires_settle h
  rw [hno] at hreq
  cases hreq

theorem replan_requires_distinct {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : RolesDistinct r := by
  cases h with
  | replan _ hv => exact hv.distinct

theorem replan_requires_digest_bound {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : r.digest = s.sourceDigest := by
  cases h with
  | replan _ hv => exact hv.digestBound

theorem replan_requires_unconsumed_approval {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') :
    ∃ a ∈ s.approvals, a.id = r.approvalId ∧ a.digest = s.sourceDigest ∧
      a.planDigest = r.plan.digest ∧ a.approver = r.approver ∧
      a.approved = true ∧ a.consumed = false := by
  cases h with
  | replan _ hv => exact hv.approval

theorem replan_requires_wf {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : WF r.plan := by
  cases h with
  | replan _ hv => exact hv.wf

theorem replan_requires_checked {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : r.checked = true := by
  cases h with
  | replan _ hv => exact hv.checked

theorem replan_requires_plan_digest {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : r.plan.digest = r.newDigest := by
  cases h with
  | replan _ hv => exact hv.planDigestBound

theorem replan_requires_root_goal_stable {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : r.plan.goal 2 = s.plan.goal 2 := by
  cases h with
  | replan _ hv => exact hv.rootGoalStable

theorem replan_keeps_root_goal {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : s'.plan.goal 2 = s.plan.goal 2 := by
  cases h with
  | replan _ hv => exact hv.rootGoalStable

theorem root_goal_drift_not_valid {s : State} {r : ReplanRequest}
    (hdrift : r.plan.goal 2 ≠ s.plan.goal 2) : ¬ ReplanValid s r := by
  intro hv
  exact hdrift hv.rootGoalStable

theorem root_goal_drift_impossible {s s' : State} {r : ReplanRequest}
    (hdrift : r.plan.goal 2 ≠ s.plan.goal 2) :
    ¬ Step s (Event.replan r) s' := by
  intro h
  cases h with
  | replan _ hv => exact hdrift hv.rootGoalStable

theorem approval_for_other_plan_impossible {s : State} {r : ReplanRequest}
    (hv : ReplanValid s r) {a : Approval} (ha : a ∈ s.approvals)
    (hid : a.id = r.approvalId) (hother : a.planDigest ≠ r.plan.digest) : False :=
  hother (hv.approval_binds_plan a ha hid)

theorem step_approval_for_other_plan_impossible {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') {a : Approval} (ha : a ∈ s.approvals)
    (hid : a.id = r.approvalId) (hother : a.planDigest ≠ r.plan.digest) : False := by
  cases h with
  | replan _ hv => exact approval_for_other_plan_impossible hv ha hid hother

theorem blind_review_order {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') :
    r.blindSealAt < r.reportAt ∧ r.blindSealAt < r.challengeAt := by
  cases h with
  | replan _ hv => exact ⟨hv.sealBeforeReport, hv.sealBeforeChallenge⟩

theorem replan_increments_version {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : s'.planVersion = s.planVersion + 1 := by
  cases h with
  | replan _ _ => rfl

theorem replan_sets_digest {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : s'.sourceDigest = r.plan.digest := by
  cases h with
  | replan _ _ => rfl

theorem replan_sets_plan {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : s'.plan = r.plan := by
  cases h with
  | replan _ _ => rfl

theorem replan_sets_invalidated {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') (i : Node) :
    s'.invalidated i ↔
      invalidated s.plan r.plan (diff s.plan r.plan) (sharedChanged s.plan r.plan) i := by
  cases h with
  | replan _ _ => exact Iff.rfl

theorem replan_invalidates_diff {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') {i : Node} (hd : diff s.plan r.plan i) :
    s'.invalidated i := by
  rw [replan_sets_invalidated h i]
  exact diff_invalidated s.plan r.plan i hd

theorem replan_shared_all {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s')
    (hs : sharedChanged s.plan r.plan) (i : Node) :
    s'.invalidated i := by
  rw [replan_sets_invalidated h i]
  exact Or.inl hs

theorem replan_preserves_plan_bound {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') :
    s'.sourceDigest = s'.plan.digest := by
  cases h with
  | replan _ _ => rfl

theorem replan_clears_candidate {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') :
    s'.candidateApproved = false ∧ s'.candidateDigest = none := by
  cases h with
  | replan _ _ => exact ⟨rfl, rfl⟩

theorem replan_replay_impossible {s s' s'' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') : ¬ Step s' (Event.replan r) s'' := by
  intro h2
  have hd1 := replan_requires_digest_bound h
  have hd2 := replan_requires_digest_bound h2
  have hnew := replan_sets_digest h
  have hbd := replan_requires_plan_digest h
  have hchg : r.newDigest ≠ s.sourceDigest := by
    cases h with
    | replan _ hv => exact hv.digestChanges
  have heq : s.sourceDigest = r.newDigest := by
    rw [← hd1, hd2, hnew, hbd]
  exact hchg heq.symm

theorem consumeApproval_consumed (xs : List Approval) (id : Nat) :
    ∀ a ∈ consumeApproval xs id, a.id = id → a.consumed = true := by
  intro a ha hid
  unfold consumeApproval at ha
  rcases List.mem_map.mp ha with ⟨b, hb, hbeq⟩
  subst hbeq
  by_cases h : b.id = id
  · simp [h]
  · simp [h] at hid

theorem replan_consumes_approval {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') {a : Approval}
    (ha : a ∈ s.approvals) (hid : a.id = r.approvalId) :
    ∃ a' ∈ s'.approvals, a'.id = r.approvalId ∧ a'.consumed = true := by
  cases h with
  | replan _ _ =>
      refine ⟨{ a with consumed := true }, ?_, hid, rfl⟩
      unfold consumeApproval
      apply List.mem_map.mpr
      refine ⟨a, ha, ?_⟩
      simp [hid]

theorem consumed_approval_blocks_replan {s : State} {r : ReplanRequest}
    (hcons : ∀ a ∈ s.approvals, a.id = r.approvalId → a.consumed = true) :
    ¬ ReplanValid s r := by
  intro hv
  rcases hv.approval with ⟨a, ha, hid, _hd, _hpd, _hap, _hok, hbool⟩
  have htrue := hcons a ha hid
  rw [htrue] at hbool
  cases hbool

theorem old_approval_stale_after_replan {s s' : State} {r : ReplanRequest}
    (h : Step s (Event.replan r) s') {a : Approval}
    (hd : a.digest = s.sourceDigest) :
    a.digest ≠ s'.sourceDigest := by
  have hnew := replan_sets_digest h
  have hbd := replan_requires_plan_digest h
  have hchg : r.newDigest ≠ s.sourceDigest := by
    cases h with
    | replan _ hv => exact hv.digestChanges
  rw [hd, hnew, hbd]
  exact fun he => hchg he.symm

theorem closed_no_transfer {s s' : State} {req : TransferRequest}
    (h : Step s (Event.transfer req) s') : s.phase ≠ Phase.closed := by
  intro hc
  cases h with
  | transfer _ hopen _ _ _ _ _ _ _ =>
      rw [hopen] at hc
      cases hc

theorem closed_no_step (s : State) (hc : s.phase = Phase.closed)
    (e : Event) (s' : State) : ¬ Step s e s' := by
  intro h
  cases h with
  | approveCandidate hopen _ =>
      rw [hc] at hopen
      cases hopen
  | lock hopen _ _ _ =>
      rw [hc] at hopen
      cases hopen
  | transfer _ hopen _ _ _ _ _ _ _ =>
      rw [hc] at hopen
      cases hopen
  | replan hopen _ =>
      rw [hc] at hopen
      cases hopen
  | close hlocked =>
      rw [hc] at hlocked
      cases hlocked

end V7

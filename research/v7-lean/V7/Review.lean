import V7.Protocol

namespace V7

abbrev Digest := Nat
abbrev Id := Nat

inductive Vote where
  | accept
  | reject
  deriving DecidableEq, Repr

structure ReviewVote where
  digest : Digest
  reviewer : Id
  vote : Vote
  deriving DecidableEq, Repr

def VotePasses (d : Digest) (v : ReviewVote) : Prop :=
  v.digest = d ∧ v.vote = Vote.accept

/-- 批次逐稿/联合票：两票绑定同一摘要且均 accept，且审稿人两两不同、均不等于作者。 -/
def BatchDraftPasses (d : Digest) (author : Id)
    (ind joint : ReviewVote) : Prop :=
  VotePasses d ind ∧ VotePasses d joint ∧
  ind.reviewer ≠ author ∧ joint.reviewer ≠ author ∧
  ind.reviewer ≠ joint.reviewer

theorem batch_reviewers_disjoint_author (d : Digest) (author : Id)
    (ind joint : ReviewVote) (h : BatchDraftPasses d author ind joint) :
    ind.reviewer ≠ author ∧ joint.reviewer ≠ author ∧
    ind.reviewer ≠ joint.reviewer := by
  rcases h with ⟨_, _, h1, h2, h3⟩
  exact ⟨h1, h2, h3⟩

theorem author_cannot_review_own (d : Digest) (author : Id)
    (ind joint : ReviewVote)
    (h : ind.reviewer = author ∨ joint.reviewer = author) :
    ¬ BatchDraftPasses d author ind joint := by
  intro hp
  rcases batch_reviewers_disjoint_author d author ind joint hp with ⟨h1, h2, _⟩
  rcases h with h | h
  · exact h1 h
  · exact h2 h

theorem duplicate_batch_reviewer_blocks (d : Digest) (author : Id)
    (ind joint : ReviewVote) (h : ind.reviewer = joint.reviewer) :
    ¬ BatchDraftPasses d author ind joint := by
  intro hp
  rcases batch_reviewers_disjoint_author d author ind joint hp with ⟨_, _, hne⟩
  exact hne h

theorem veto_blocks (d : Digest) (author : Id) (ind joint : ReviewVote)
    (h : ind.vote = Vote.reject ∨ joint.vote = Vote.reject) :
    ¬ BatchDraftPasses d author ind joint := by
  intro hp
  rcases hp with ⟨hi, hj, _, _, _⟩
  rcases h with hrej | hrej
  · rcases hi with ⟨_, hv⟩
    rw [hrej] at hv
    cases hv
  · rcases hj with ⟨_, hv⟩
    rw [hrej] at hv
    cases hv

theorem stale_digest_blocks (d : Digest) (author : Id) (ind joint : ReviewVote)
    (h : ind.digest ≠ d ∨ joint.digest ≠ d) :
    ¬ BatchDraftPasses d author ind joint := by
  intro hp
  rcases hp with ⟨⟨hid, _⟩, ⟨hjd, _⟩, _, _, _⟩
  rcases h with hstale | hstale
  · exact hstale hid
  · exact hstale hjd

def BatchDraftPassesOpt (d : Digest) (author : Id)
    (ind joint : Option ReviewVote) : Prop :=
  ∃ i j, ind = some i ∧ joint = some j ∧ BatchDraftPasses d author i j

theorem missing_vote_blocks (d : Digest) (author : Id)
    (ind joint : Option ReviewVote)
    (h : ind = none ∨ joint = none) :
    ¬ BatchDraftPassesOpt d author ind joint := by
  intro hp
  rcases hp with ⟨i, j, hi, hj, _⟩
  rcases h with hnone | hnone
  · rw [hnone] at hi
    cases hi
  · rw [hnone] at hj
    cases hj

structure FinalVote where
  digest : Digest
  reviewer : Id
  vote : Vote
  time : Nat
  deriving DecidableEq, Repr

/-- 终审三票：V 先行于 R1/R2，三票绑定同一摘要、全 accept，且 reviewer 两两不同。 -/
def FinalPasses (d : Digest) (v r1 r2 : FinalVote) : Prop :=
  v.time < r1.time ∧ v.time < r2.time ∧
  v.digest = d ∧ r1.digest = d ∧ r2.digest = d ∧
  v.vote = Vote.accept ∧ r1.vote = Vote.accept ∧ r2.vote = Vote.accept ∧
  v.reviewer ≠ r1.reviewer ∧ v.reviewer ≠ r2.reviewer ∧
  r1.reviewer ≠ r2.reviewer

theorem final_requires_distinct_reviewers (d : Digest) (v r1 r2 : FinalVote)
    (h : FinalPasses d v r1 r2) :
    v.reviewer ≠ r1.reviewer ∧ v.reviewer ≠ r2.reviewer ∧
    r1.reviewer ≠ r2.reviewer := by
  rcases h with ⟨_, _, _, _, _, _, _, _, h1, h2, h3⟩
  exact ⟨h1, h2, h3⟩

theorem final_requires_all_three (d : Digest) (v r1 r2 : FinalVote)
    (h : FinalPasses d v r1 r2) :
    v.vote = Vote.accept ∧ r1.vote = Vote.accept ∧ r2.vote = Vote.accept ∧
    v.digest = d ∧ r1.digest = d ∧ r2.digest = d ∧
    v.time < r1.time ∧ v.time < r2.time ∧
    v.reviewer ≠ r1.reviewer ∧ v.reviewer ≠ r2.reviewer ∧
    r1.reviewer ≠ r2.reviewer := by
  rcases h with ⟨hord1, hord2, hvd, h1d, h2d, hv, h1, h2, hr1, hr2, hr3⟩
  exact ⟨hv, h1, h2, hvd, h1d, h2d, hord1, hord2, hr1, hr2, hr3⟩

theorem duplicate_reviewer_blocks (d : Digest) (v r1 r2 : FinalVote)
    (h : v.reviewer = r1.reviewer ∨ v.reviewer = r2.reviewer ∨
      r1.reviewer = r2.reviewer) :
    ¬ FinalPasses d v r1 r2 := by
  intro hp
  rcases final_requires_distinct_reviewers d v r1 r2 hp with ⟨h1, h2, h3⟩
  rcases h with h | h | h
  · exact h1 h
  · exact h2 h
  · exact h3 h

theorem stale_locked_digest_blocks (d : Digest) (v r1 r2 : FinalVote)
    (h : v.digest ≠ d ∨ r1.digest ≠ d ∨ r2.digest ≠ d) :
    ¬ FinalPasses d v r1 r2 := by
  intro hp
  rcases hp with ⟨_, _, hvd, h1d, h2d, _⟩
  rcases h with h | h | h
  · exact h hvd
  · exact h h1d
  · exact h h2d

/-- 终审谓词接到协议状态：必须处于 `locked` 阶段，且锁定摘要既是
current sourceDigest 又是三票绑定摘要。 -/
def FinalCheck (s : State) (v r1 r2 : FinalVote) : Prop :=
  ∃ d : Digest, s.phase = Phase.locked ∧ s.lockedDigest = some d ∧
    d = s.sourceDigest ∧ FinalPasses d v r1 r2

theorem final_check_requires_passes {s : State} {v r1 r2 : FinalVote}
    (h : FinalCheck s v r1 r2) :
    ∃ d : Digest, s.phase = Phase.locked ∧ s.lockedDigest = some d ∧
      d = s.sourceDigest ∧ FinalPasses d v r1 r2 := h

/-- 终审通过 ⇒ 三票摘要 = lockedDigest = sourceDigest，且阶段为 locked。 -/
theorem final_pass_locked_digest {s : State} {v r1 r2 : FinalVote}
    (h : FinalCheck s v r1 r2) :
    ∃ d : Digest, s.phase = Phase.locked ∧ s.lockedDigest = some d ∧
      d = s.sourceDigest ∧ v.digest = d ∧ r1.digest = d ∧ r2.digest = d := by
  rcases h with ⟨d, hp, hl, hsd, hpass⟩
  rcases hpass with ⟨_, _, hvd, h1d, h2d, _⟩
  exact ⟨d, hp, hl, hsd, hvd, h1d, h2d⟩

theorem final_without_lock_impossible {s : State} {v r1 r2 : FinalVote}
    (hphase : s.phase ≠ Phase.locked) : ¬ FinalCheck s v r1 r2 := by
  intro h
  rcases h with ⟨d, hp, _⟩
  exact hphase hp

theorem final_without_locked_digest_impossible {s : State} {v r1 r2 : FinalVote}
    (hl : s.lockedDigest = none) : ¬ FinalCheck s v r1 r2 := by
  intro h
  rcases h with ⟨d, _, hld, _⟩
  rw [hl] at hld
  cases hld

theorem final_stale_locked_digest_impossible {s : State} {v r1 r2 : FinalVote}
    {d : Digest} (hl : s.lockedDigest = some d) (hne : d ≠ s.sourceDigest) :
    ¬ FinalCheck s v r1 r2 := by
  intro h
  rcases h with ⟨d', _, hld', hsd', _⟩
  rw [hl] at hld'
  have hdd : d = d' := Option.some.inj hld'
  subst hdd
  exact hne hsd'

/-- 终审与作者独立的显式假设（规约要求独立时作为前提，不内建为自动事实）。 -/
structure FinalIndependence (isAuthor : Id → Prop) (v r1 r2 : FinalVote) : Prop where
  vNotAuthor : ¬ isAuthor v.reviewer
  r1NotAuthor : ¬ isAuthor r1.reviewer
  r2NotAuthor : ¬ isAuthor r2.reviewer

theorem final_passes_independent_authors {isAuthor : Id → Prop}
    {d : Digest} {v r1 r2 : FinalVote}
    (hp : FinalPasses d v r1 r2) (hi : FinalIndependence isAuthor v r1 r2) :
    v.vote = Vote.accept ∧ r1.vote = Vote.accept ∧ r2.vote = Vote.accept ∧
    ¬ isAuthor v.reviewer ∧ ¬ isAuthor r1.reviewer ∧ ¬ isAuthor r2.reviewer := by
  rcases final_requires_all_three d v r1 r2 hp with
    ⟨hv, h1, h2, _⟩
  exact ⟨hv, h1, h2, hi.vNotAuthor, hi.r1NotAuthor, hi.r2NotAuthor⟩

abbrev NodeId := Nat
abbrev Author := Nat

structure Edge where
  src : NodeId
  dst : NodeId
  used : Bool
  inGraph : Bool
  ablationFails : Bool
  votesUse : Bool
  deriving DecidableEq, Repr

def Edge.valid (e : Edge) : Prop :=
  e.used = true ∧ e.inGraph = true ∧ e.ablationFails = true ∧ e.votesUse = true

inductive Live (edges : List Edge) : NodeId → NodeId → Prop where
  | refl (n : NodeId) : Live edges n n
  | step {start : NodeId} {e : Edge} :
      e ∈ edges → Edge.valid e → Live edges start e.dst → Live edges start e.src

def live (edges : List Edge) (final : NodeId) (n : NodeId) : Prop :=
  Live edges final n

def Cooperative (authorOf : NodeId → Author) (edges : List Edge)
    (final : NodeId) : Prop :=
  ∃ a b : NodeId, live edges final a ∧ live edges final b ∧
    authorOf a ≠ authorOf b

theorem cooperative_two_authors (authorOf : NodeId → Author)
    (edges : List Edge) (final : NodeId)
    (h : Cooperative authorOf edges final) :
    ∃ a b : NodeId, a ≠ b ∧ live edges final a ∧ live edges final b ∧
      authorOf a ≠ authorOf b := by
  rcases h with ⟨a, b, ha, hb, hne⟩
  refine ⟨a, b, ?_, ha, hb, hne⟩
  intro hab
  subst b
  exact hne rfl

structure NodeInfo where
  author : Author
  digest : Digest
  deriving DecidableEq, Repr

structure Handoff where
  receiver : Author
  replacementDigest : Digest
  node : NodeId
  deriving DecidableEq, Repr

def HandoffCredited (info : NodeId → NodeInfo) (edges : List Edge)
    (final : NodeId) (h : Handoff) : Prop :=
  live edges final h.node ∧
  (info h.node).author = h.receiver ∧
  (info h.node).digest = h.replacementDigest

theorem handoff_credit_on_live_path (info : NodeId → NodeInfo)
    (edges : List Edge) (final : NodeId) (h : Handoff)
    (hc : HandoffCredited info edges final h) :
    ∃ n : NodeId, live edges final n ∧
      (info n).author = h.receiver ∧
      (info n).digest = h.replacementDigest :=
  ⟨h.node, hc.1, hc.2.1, hc.2.2⟩

end V7

# v7 Lean 4.24.0 抽象协议模型（第三轮设计修正）

本目录只用 Lean core（无 mathlib）形式化 v7 协议核心的抽象状态模型，并机器验证若干条件性不变量。
**这不是“v7 实现已整体验证”**：没有证明 TypeScript 实现到 Lean 模型的 refinement，也没有证明 Lean kernel、身份认证、会话隔离、进程/文件权限或密码学摘要的行为。

本轮针对独立验收指出的模型设计根因，完成了三项关键修正：

1. **语法/语义分离，消除 `WF`/`merge_sound` 空真**：新增独立的 `Formula` 语法层；`Plan.goal : Node → Formula`，`Plan.shared : Formula`；`WF` 的根目标与前驱目标条件都是 `Formula` 上的语法等式/递归 `noClaim` 谓词，不再使用 `Prop` 相等。`Kernel.Thm : Formula → Prop` 是抽象关系参数，`merge_sound` 从语法 `WF` 与模块证明推出 `K.Thm .claim`。另给出非退化的具体语义 kernel `interpKernel`（按赋值求值、`claim ↦ ClaimVal`）及正反例实例。
2. **重规划收紧**：`ReplanValid` 要求根目标语法不变、共享变化由 `Plan.shared` 语法不等式计算、失效集合由 `diff`/`sharedChanged` 计算而非请求字段声明；`Approval` 增加 `planDigest` 且同一审批票据不能跨新图复用；审批消费一次、重放不可能、根目标漂移与跨图审批均有反例定理。
3. **锁与终审、预算收紧**：`Step.lock` 要求 `PlanBound`；`FinalCheck` 连接到状态的 `phase/lockedDigest/sourceDigest`；账本增加 `NodupKeys` 与 `WellFormed` 不变量及 `reserve_unique_key`。

## 文件

- `V7/Formula.lean`：语法公式 `Formula`（`claim/truth/atom/imp/and/or`，`Deriving DecidableEq`）、递归 `noClaim` 及基本引理。
- `V7/Graph.lean`：三节点计划图、`diff`/`sharedChanged`、`Reach`、下游 `downstream`、失效集合 `invalidated`、语法 `WF` 与三节点形状分类。
- `V7/Proof.lean`：抽象 `Kernel`/`Thm`（`mp`、`true_intro`、`and_intro`）、`Prem`、`Derives`、`thm_prem`、`merge_sound`、语义解释 `interp`/`interpKernel`、信任接口 `GateSound`/`final_sound`。
- `V7/Protocol.lean`：阶段 `open/locked/closed`、状态与审批票据、`ReplanRequest`/`ReplanValid`、`Step` 转移（approveCandidate/lock/transfer/replan/close）、锁后不可变、交接、重规划与关闭不变量。
- `V7/Budget.lean`：有限额度账本、`NodupKeys`/`WellFormed`、`findAmount`/`reserve` 原子预留、同键同额幂等、同键异额拒绝、上限保持、键唯一保持、轮次不重置。
- `V7/Review.lean`：逐稿/联合票、终审三票 `FinalPasses` 与状态绑定 `FinalCheck`、摘要绑定、审稿人互异/作者回避、`FinalIndependence` 显式假设、`live` 有效边、合作与交接贡献。
- `V7/Fixtures.lean`：具体正反例实例（构造性 `Step`、非退化语义 kernel、坏图/缺模块、账本、票、图等）。
- `V7.lean`：汇总 import。
- `Axioms.lean`：根目录公理依赖检查脚本（`#print axioms`，共 214 项声明），不在 `V7/` 内，避免污染禁用词扫描。
- `check.sh`：在 `math-exp:v4-pruned3` 容器内用 Lean 4.24.0 编译全部模块并运行 `Axioms.lean`（编译产物放在容器 `/tmp`，不污染 `V7/`）。

## 定理分类

### A. 实质定理（在明确抽象模型内有非平凡内容）

| 定理/定义 | 内容 |
|---|---|
| `wf_reach_all` | 语法 `WF` 图从末节点 2 沿依赖反向可达全部节点 |
| `invalidated_contains_changed` / `diff_invalidated` | 变更节点 / `diff` 节点必在失效集 |
| `downstream_old_closed` / `downstream_new_closed` | 下游闭包分别对旧图和新图成立 |
| `invalidated_closed_old` / `invalidated_closed_new` | 旧/新下游闭包对应失效集包含 |
| `old_downstream_invalidated` / `new_downstream_invalidated` | 旧图/新图下游均包含于失效集 |
| `invalidated_all_of_shared` / `shared_changed_invalidates_all` | 共享变化 ⇒ 全节点失效 |
| `wf_three_shapes` | 三节点语法 `WF` 图仅可能为链/分叉/三角三种形状 |
| `Derives.subst` / `derives_prem` / `thm_prem` / `Derives.sound_interp` | 抽象推导对前提替换封闭；依赖合取前提可由各模块目标构造 |
| `merge_sound` | `WF p → (∀i, K.Thm (.imp (Prem p (deps i)) (goal i))) → K.Thm .claim`；`K` 是结构参数，`WF` 为语法条件 |
| `interp_interpKernel` / `interp_true_valuation` | 语义 kernel 实例满足 `K.Thm φ ↔ interp v ClaimVal φ`；全真赋值下任意公式成立 |
| `locked_immutable` | 锁后 `close` 保持 sourceDigest/lockedDigest/owner/lease/planVersion/plan/invalidated/candidateApproved/candidateDigest/approvals 不变；其他事件在锁态不可发生 |
| `locked_only_close` | 锁态唯一合法事件是 `close` |
| `lock_requires_candidate_approval` | `lock` 要求 `candidateApproved = true` 且候选摘要绑定当前 `sourceDigest` |
| `lock_requires_plan_bound` | `lock` 要求 `s.sourceDigest = s.plan.digest` |
| `lock_without_approval_not_step` / `lock_wrong_digest_not_step` / `lock_without_plan_bound_not_step` | 缺批准、摘要不符或未与计划摘要绑定时不可能 `lock` |
| `approve_owner_impossible` / `approve_requires_distinct_owner` | `approveCandidate` 要求 approver ≠ 当前 owner（若 owner 存在） |
| `transfer_requires_auth` / `_accept` / `_release` / `_settle` | `transfer` 分别要求四个布尔字段为 true |
| `transfer_requires_old_holder` / `transfer_old_single_holder` / `transfer_single_writer` | 转移要求旧 `owner = lease = some old`，转移后单写者 |
| `transfer_without_*_impossible` | 各授权/接受/释放/结算缺失时不存在 `Step.transfer` |
| `replan_requires_distinct` | 提案人、盲反审者、审批者、失败作者两两不同 |
| `replan_requires_digest_bound` | 重规划要求 `req.digest = current sourceDigest` |
| `replan_requires_unconsumed_approval` | 要求匹配票据 id/旧摘要/审稿人、`planDigest = r.plan.digest`、已批准且未消费 |
| `replan_requires_root_goal_stable` / `replan_keeps_root_goal` | 新计划根目标 `goal 2` 与旧计划语法相等 |
| `root_goal_drift_not_valid` / `root_goal_drift_impossible` | 根目标漂移时无 `ReplanValid`，也不存在 `Step.replan` |
| `approval_for_other_plan_impossible` / `step_approval_for_other_plan_impossible` | 匹配 id 的审批票若绑定另一 planDigest 则不可能满足 `ReplanValid`/`Step.replan` |
| `replan_requires_plan_digest` / `replan_requires_checked` / `replan_requires_wf` | 新计划摘要绑定 `newDigest`、`checked = true`、新图满足语法 `WF` |
| `replan_increments_version` / `replan_sets_digest` / `replan_sets_plan` / `replan_sets_invalidated` | 版本 +1、摘要/计划更新、失效集合按 `diff`/`sharedChanged` 计算结果写入状态 |
| `replan_invalidates_diff` | 所有 `diff` 节点在重规划后失效 |
| `replan_shared_all` | `sharedChanged` 时所有节点在重规划后失效 |
| `replan_replay_impossible` | 同一 `replan` 请求在成功一步后不能重放（摘要已变化） |
| `consumeApproval_consumed` / `replan_consumes_approval` / `consumed_approval_blocks_replan` | 审批票据被标记已消费；已消费票据不能再次满足 `ReplanValid` |
| `old_approval_stale_after_replan` | 摘要变化后旧票对当前 `sourceDigest` 失效 |
| `closed_no_transfer` / `closed_no_step` | 已关闭状态无任何后继 `Step` |
| `final_check_requires_passes` / `final_pass_locked_digest` | `FinalCheck` 通过 ⇒ 阶段为 locked，三票摘要 = `lockedDigest` = `sourceDigest` |
| `final_without_lock_impossible` / `final_without_locked_digest_impossible` / `final_stale_locked_digest_impossible` | 未锁定、无锁定摘要或锁定摘要过期时不可能 `FinalCheck` |
| `final_requires_distinct_reviewers` / `final_requires_all_three` / `duplicate_reviewer_blocks` / `stale_locked_digest_blocks` | 终审三票 reviewer 两两不同、绑定同一摘要、全 accept、V 先行 |
| `reserve_same_key_same_amount` / `reserve_conflict_rejected` | 同键同额再次预留幂等返回原账本；同键异额拒绝 |
| `reserve_preserves_cap` / `used_monotone` | `used ≤ cap` 下成功预留保持 `used ≤ cap`；`used` 不减少 |
| `reserve_key_lookup` / `reserve_key_mem` | 成功预留后键存在且查表得到请求额度 |
| `reserve_unique_key` | 初始键唯一时，成功预留后 entries 的键仍唯一 |
| `reserve_preserves_wellformed` | 良形账本（`used ≤ cap` 且键唯一）成功预留后仍良形 |
| `retry_no_double_charge` / `retry_different_amount_rejected` | 同额重试不重复扣；异额重试被拒 |

### B. 定义性/接口契约（不是实质数学内容）

- `Formula`/`noClaim`/`Plan`/`diff`/`sharedChanged`/`Prem`：语法模型与语法条件定义；其内容由上述定理使用，本身不是数学定理。
- `GateSound accept claim := accept → claim`、`GateContract`、`final_sound`：检查器可靠性只作为显式前提/接口字段，不证明任何具体 Lean 检查器满足它。
- `Derives` 是保留的抽象推导关系（`hyp/apply/ofThm/andIntro`），主定理 `merge_sound` 直接给出 `K.Thm .claim`。
- `Cooperative`、`cooperative_two_authors`、`live`、`HandoffCredited`、`handoff_credit_on_live_path`：定义与布尔/路径提取；不声称它们代表真实证明项、真实作者归属或 Lean 证明对象。
- `reset_forbidden`：只是 `nextRound` 的字段等式，说明轮次递增不重置账本。
- `Ledger.NodupKeys`/`WellFormed`：不变量的定义。

### C. 显式假设与信任边界

1. **TypeScript refinement 未证。** 没有任何定理把 `math-agent-v6/v7/src/*.ts` 的行为映射到 Lean 模型；对应关系仅表示建模意图。TS 解析、SQLite journal、文件摘要、Mini 调用、权限检查等均未形式化。
2. **Lean kernel 未证。** 安全性依赖 Lean 4.24.0 kernel 的可靠性。`Axioms.lean` 对 214 项声明执行 `#print axioms`，实际输出只出现 `propext`、`Quot.sound`（部分声明无公理）；无 `sorryAx`、无自定义 `axiom`、无 `Classical.choice`、无 `native_decide`、无 `unsafe`（禁用词扫描见下）。未形式化 kernel 自身。
3. **`Kernel`/`Thm` 是抽象关系，不是 Lean 语法模型。** `Kernel` 含 `Thm : Formula → Prop`、`mp`、`true_intro`、`and_intro`。`merge_sound` 对任意满足该结构的 `K` 成立；`interpKernel` 是其中非退化的语义实例（`interp` 按赋值与 `ClaimVal` 求值），证明合成规则可满足，但**不**声称它等同于 Lean kernel 或任何真实定理检查器。语法 `WF` 的 `goal 0/1` 禁止出现 `claim` 构造子（`noClaim`），因此不会因 `Prop` 等式把前驱目标设为 `claim` 而产生空真；但语义上 `atom 0/atom 1` 可在 `v := fun _ => True` 下为真（见 `merge_instance_nonvacuous`）。
4. **身份、隔离与密码学未证。** `Actor`/`Author`/`Reviewer`/`Id`/`Digest` 在模型中只是 `Nat`；角色分离只是数值不等式，`accepted`/`ownerAuth`/`oldReleased`/`oldSettled`/`checked` 只是布尔字段。没有证明真实会话隔离、无泄漏、无跨席记忆、文件只读视图、Docker 隔离、摘要抗碰撞、签名或身份认证。`Approval` 是状态内抽象记录，不含签名；`planDigest`/`digest` 绑定只是数值相等。
5. **`approveCandidate` 的作者维度是外部假设。** 当前 `State` 没有 `author` 字段；模型强制 `approver ≠ 当前 owner`（若 `owner = some o`）且 `phase = open`。真实审计中的“审批者 ≠ 作者”未被身份系统形式化，属于模型外显式假设；同样，终审 V/R1/R2 与作者独立由 `FinalIndependence` 结构显式假设建模，R1/R2 与 V 之间只强制 `reviewer` 两两不同，其余独立性（如审稿人与 V 互不串谋、真实分席）列为外部假设。
6. **重规划新图与审批的信任假设。** `ReplanValid` 直接要求新计划满足语法 `WF` 与 `checked = true`，`checked` 只是布尔字段，未证明具体检查器实现。`diff`/`sharedChanged` 由计划字段计算，不信任请求声明的变更集合；但 `Plan` 只含摘要数值、共享公式、目标公式和依赖列表，未建模真实内容寻址或摘要抗碰撞。审批“一次消费”只在顺序 `Step` 模型内成立，未证明并发线性一致性；`approval_binds_plan` 要求任意与请求 id 匹配的审批票据都绑定同一 `planDigest`，但没有对审批列表做全局 id 唯一性证明。
7. **协议/审查模型的抽象性。** `Step` 只检查局部阶段与事件字段；`blind_review_order` 只比较抽象 `Nat` 时间戳；`Edge.valid` 是四个布尔字段的合取，真实删参编译诊断、传递未用参数、实际票与数学用途的对应关系未在 Lean 中建模。
8. **预算模型的边界。** `reserve` 是顺序抽象模型，证明额度上限、单调、同键同额幂等、异额拒绝、键唯一保持和良形保持；未证明数据库事务原子性、并发线性一致性、真实墙钟截止、每维度独立上限或 `entries` 与 `used` 的求和等式。`deadline`/`rounds` 仅保留在 `Ledger` 中并由 `reset_forbidden` 约束 `nextRound`；**未建模 deadline/rounds 与 `reserve` 的联动**，调用方不得据此推断超时拒绝逻辑已证。
9. **非整体验证。** 即使全部 Lean 定理通过，也只说明抽象协议模型在给定显式前提下的条件性不变量；不说明 v7 实现已整体正确、已通过数学实验或具备团队独有性。

## 第三轮新增的非空真与反例 fixtures

`Fixtures.lean` 提供具体实例说明关键结构与条件可满足，同时给出反例。**它们不构成对全部定理非空真的穷尽验证。**

- **语法/语义非空真**：`merge_instance_nonvacuous`（`v := fun _ => True`、`ClaimVal := True` 下同时给出 `WF planChain`、`ModuleProofs (interpKernel ...) planChain` 与 `Thm .claim`；`planChain_goal0_atom`/`planChain_goal1_atom`/`planChain_goal2_claim` 显示语法结构）；`merge_instance_nonvacuous_sound`（直接由 `merge_sound` 得到结论）；`planChain_goal0_ne_claim`、`planChain_noClaim_goals`。
- **缺模块/坏图反例**：`missing_module_fixture`、`missing_module_not_derives`、`missing_module_no_derives`、`planChain_module2_absent`（缺末模块时语义 kernel 推不出 `.claim`，且 `Derives.sound_interp` 直接证明 `¬ Derives ... [] .claim`）；`planCycle_not_wf`、`planCycle_module_proofs`、`bad_graph_fixture`（循环坏图不满足 `WF`）。
- **重规划**：`replanReq_valid`、`step_replan_valid`、`replan_invalidates_diff_fixture`、`replan_shared_all_fixture`、`replan_replay_impossible_fixture`、`replan_old_ticket_stale_fixture`；反例 `root_goal_drift_impossible_fixture`（`planForkDrift` 根目标漂移，`planForkDrift_root_ne`）、`approval_other_plan_impossible` 与 `approval_other_plan_step_impossible`（同一 id 票据绑定另一 `planDigest` 无法重规划）；定理 `root_goal_drift_impossible`、`approval_for_other_plan_impossible`。
- **锁/终审**：`step_lock_valid`、`lock_requires_plan_bound_fixture`（正例）、`lock_without_plan_bound_impossible`（`sourceDigest := 99` 其余锁条件均满足仍无法 lock）、`step_approve_owner_impossible`；`final_check_fixture`、`final_pass_locked_digest_fixture`、`final_without_lock_impossible_fixture`、`final_stale_digest_impossible`（锁定摘要 99 与 sourceDigest 1 不一致时无法通过 `FinalCheck`）；`locked_immutable_fixture` 覆盖扩展后的十个不变字段。
- **预算**：`ledger_wellformed_fixture`（显式证明初始 `used ≤ cap` 与键唯一）、`ledgerEmpty_nodup`、`reserve_unique_key_fixture`、`ledger_after_wellformed_fixture`、`reserve_success`、`reserve_over_limit_rejected`、`reserve_same_key_same_amount_fixture`、`reserve_conflict_fixture`（同键异额拒绝）、`reserve_retry_no_charge`、`reserve_retry_conflict_rejected`、`reserve_fixture_nonempty`。
- **失效图/评审/路径等既有 fixtures**：`mixed_union_not_invalidated`、`old_mix_invalidated_1`、`shared_change_invalidates_all`、`batch_fixture_positive`、`final_pass_fixture`、`final_independent_authors_fixture`、`cooperative_fixture`、`handoff_credit_fixture` 等。

## 编译与检查

要求镜像 `math-exp:v4-pruned3`（内含 Lean 4.24.0）。在本目录执行：

```bash
bash check.sh
```

脚本在容器内按顺序编译 `V7/Formula.lean`、`V7/Graph.lean`、`V7/Proof.lean`、`V7/Protocol.lean`、`V7/Budget.lean`、`V7/Review.lean`、`V7/Fixtures.lean`、`V7.lean`（产物输出到容器 `/tmp/v7-build`），打印 Lean 版本，并运行 `Axioms.lean` 输出主定理与 fixtures 的 `#print axioms`。当前退出码为 0，输出中公理仅有 `propext` 与 `Quot.sound`。

禁用词扫描（应在 `V7/` 无命中）：

```bash
grep -rn 'sorry\|axiom\|native_decide\|unsafe' V7/
```

# V4 缺陷与问题审计 · 综合结论

## 研究问题

RQ1 V4 架构的设计/测量/治理缺陷；RQ2 任务过程的调度/预算/模型/工具缺陷；RQ3 代码/框架实现缺陷；RQ4 `not_proven` 与涌现判断的有效性。完整规划见 `00_plan.md`。

> **状态（2026-12-10）**：本结论已被 `adversarial_review.md` 裁定为 `CONCLUSION_WEAKENED`。下文保留首稿分析；`6/10`、`核心 6/6`、`0 strict proof 主要是 selection` 等 headline 以“对抗验证后的修正口径”一节为准。V4 archived 数学候选只能记为“条件成立、被削弱、未验收完毕”。

## 核心发现

### 1. V4 数学验收（独立于缺陷审计）

`03_math_acceptance.md` + `016-v4-acceptance.md`（首稿；修正见 017）：从 archived 28–37 恢复实际候选，在干净 Lean 4.24.0 下：

- 29–34 六题（positive 集 29–36 的子集）全部有 kernel-complete 候选；11 个 `solutionTypeOk=true, axiomsOk=true` 候选通过完整 gate；加 30A/31C，共 13 次 gate-pass、12 份不同证明。
- 按 post-hoc best-of 恢复，10 个 case 中 6 个至少有一份 kernel-complete 候选；**单次运行 selected 仍 0/10**。Case 28 的 counterexample 来自 28 full（独立 run）；V4 sweep 的 28 是 process-only；35/36 partial；37 process-only。
- **0 kernel proof 在 29–34 主要是 selection/protocol 假阴性**；**0 strict proof 未测**（双审/replay 未跑）；35–37 是真实不完整。
- 只到 kernel-complete；**V4 archived 数学候选条件成立但被对抗验证削弱，不能记为验收完毕**；不是 strict proof、不是 10/10、不是 V4.4。

### 2. 0 proof 的直接机制（29–34）

- `run-v4-case` 只读 `submit.solution`、忽略顶层 `lean`、只 gate 最后一个 draft。
- **Case 31 最干净**：h1 t3 的 `submit.solution` 完整 4482 B、根名 `solution`、check pass；最终 selected 是 s1 的 12 B `target_proof`；31C 用同一文件、同一 public Problem 通过 kernel gate。
- 46 个 selected 中 6 个 `submit.solution` ≥1.5 KB，其中只有 31 h1 完整且 check/gate pass；29/30/33/34 的完整证明留在 `lean`，`submit.solution` 8 B 占位，最终取 last draft。
- 11 个 candidate checks、13 次 gate-pass 是 selection 的主证据；“6 个 complete submit”只是文件大小/根名统计，其中只有 31 h1 同时完整且 check/gate pass；模型/数学不是 29–34 的 0 kernel proof 原因。

### 3. 35/36/37

- 35 只有 9 PUBLISH + 1 MORE、36 只有 4 PUBLISH + 2 MORE，无 SUBMIT；36 i2 明确说完整证明需 1000+ 行、超出回复预算；37 process-only。
- 两者均无 SUBMIT，不是 selection 假阴性；36 明确预算，35 原因未分离；不能与 29–34 混算。

### 4. 0 H/demand/bridge

- 10 case 从未出现 DEMAND/OFFER action；H=0、demand=0 是“未尝试”。36 i1 t2 的空 `offer` 被 `applyDecision` 吞掉是 latent 代码缺陷，不构成本轮 demand 尝试；`novelty=sealed` 等也是将来才会生效的缺陷。
- H 自接受、自动 obligation、`novelty=sealed` 是 latent 缺陷，只有将来尝试 H 时才影响有效性；V4.2 的“两个不完整结果不能组合”前提未实例化，不能据此证伪 V4 核心。
- 015 的“涌现 not_proven”仍成立；它不是数学候选质量的否定。

### 5. 测量/治理缺陷

- handoff 触发条件 `checks[i].includes(artifactName)` 对当前 check 恒真；28 有 42 条 handoff、33 条指向 15 B 空文件；29/31 notes 明确否认仍被记录。
- fork 复制 receiver 全部 own 历史；31C 在“不获得 handoff”下重放 h1-000003，30A 用 i1 自己的 artifact；A−C 不是 handoff 因果效应；`forkObserved` 只看结构。
- `deltaCase(false,...)`、`solvedS:false` 硬编码；Δ 全 0。
- reviewer manifest 不含 selected/grade；`auditSeatRoots` 未调用；reviewer 看不到 Problem/TASK 却看 grade；31/34 verifier 用 pool artifact 替代 selected 后 ACCEPT，且 verifier 不进入 success predicate。
- 28 full 的 gate 在 Problem 编译阶段失败：`gate28.prepare` 调两次，`Problem.lean` 重复声明 `Case28.Target`；selected 是 `¬ Target` 反例，不是 Target 证明。
- `REPORT.html:865` 是 `partial`；审计开始时 HEAD 的 `VERSION`/015 是 `not_proven`；`sweep-summary` 10/10 `ok` 只是容器 rc；`report-v4-sweep.ts:312` “架构质量好/优秀”是硬编码文案，015 曾把它当观察复述。

### 6. 过程缺陷与验证修正

- coder 无界运行/委派 handoff、并行 MCP stall、target 派生、模型 fallback、patch build、Git/core-log 口径冲突是过程缺陷；它们影响“证据链”，但不直接制造 29–34 的 0 kernel proof。
- 磁盘 session 实为 **284**（timeline 279 + 5 个失败 turn 目录），不是 293；293 把 9 个 phantom support ledger 行算进来了。
- 36 的 `unknown demand` 实为 **i1 t2 的 PLAN**（空 `demand`/`offer`），不是 i2 t2；`run-v4-case.ts:486-494` 的 `applyDecision` 对任意 action 应用 `offer`，空 demand id 触发断言并被 catch 吞掉；静态可复现。
- Exp2 首稿的 293/36 归因错误由 `02_verification.md` 纠正；本结论使用 verifier 2 口径，不覆盖 Exp2 首稿。

## 对抗验证后的修正口径

`adversarial_review.md` 的裁定是 **CONCLUSION_WEAKENED**：事实主干成立，三处 headline 需要降级。以下表述替代前文相应行。

| 原表述 | 修正后 | 依据 |
|---|---|---|
| 整体 6/10 complete | 10 个 case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of 恢复）；单次运行 selected 仍 0/10 | 攻击 1；03 |
| 核心 29–34 6/6 | 29–34 六题 6/6；positive 集 29–36 为 6/8；整体 6/10 | 攻击 2；PREFLIGHT |
| 0 strict proof 主要是 selection 假阴性 | 0 kernel proof 在 29–34 主要是 selection/protocol 假阴性；0 strict proof 受无效双审/缺失 replay 影响，未测 | 攻击 3 |
| Case 28 counterexample 属于同一 sweep | 28 full（独立 run）的 derived-target counterexample；V4 sweep 的 28 是 process-only；不把 28 full 算进同一 sweep 的 1/10 | 攻击 4 |
| 原题/sealed | public `Problem.lean` 的 Target；sealed 原题 fidelity 未知 | 攻击 5 |
| 35/36 预算/任务层 | 35/36 均无 SUBMIT，不是 selection；36 明确预算，35 原因未分离 | 攻击 7 |
| 6 complete submit | 6 个 ≥1.5 KB 的 `submit.solution`，其中只有 31 h1 完整且 check/gate pass；selection 证据用 11 candidates/13 gate-pass | 攻击 8 |
| 016 `VERDICT: PASS` | 03 的实际结论是“有条件通过”；016 的 PASS 是误引，overall 应为 conditional pass | 攻击 9 |

**修正后的验收状态**：V4 archived 数学候选 = **条件成立、被对抗验证削弱、未验收完毕**。在 E1（selection/protocol 复核）之前，不能写“V4 验收完毕”、strict proof、10/10 或 V4.4；也不能把 6/10 读成单次运行完成率。

**仍然成立的最强证据**：31 h1 t3 的 4482 B `submit.solution` 与 31C 的 `Solution.lean` 同一文件、同一 public Problem、sha256 一致，且 31 的最终 selected 是 s1 的 12 B `target_proof`；29–34 的 11 个 candidate checks 与 13 次 gate-pass 仍支持“归档中存在 kernel-complete 候选”。

## 置信度

| 结论 | 置信度 | 依据 |
|---|---|---|
| 0 kernel proof 在 29–34 主要是 selection/protocol 假阴性 | 高 | 31/31C 同一文件 gate pass；11 candidate checks；02_verification |
| 29–34 六题 6/6 kernel-complete（post-hoc；positive 29–36 为 6/8） | 高 | 03/016；干净 Lean gate；对抗验证 |
| 35/36 无 SUBMIT、不是 selection | 中高 | 无 SUBMIT；36 明确预算；35 原因未分离 |
| 0 H/demand 是未尝试；36 空 offer 是 latent 代码缺陷 | 高 | 10 case 无 DEMAND/OFFER；36 i1 t2；02/02_verification |
| handoff/fork/Δ 测量无效 | 高 | 代码/数据；02/02_verification |
| reviewer/verifier 治理无效 | 高 | manifest/predicate/代码；02/02_verification |
| V4 涌现 `not_proven` | 高 | 015/02；H/demand/bridge 0 |
| V4 archived 数学候选条件成立但被削弱、未验收完毕 | 中高 | 03/016/017；post-hoc；单次 0/10；0 strict 未测 |
| 10/10、strict proof、V4.4 正式验收 | 未测/不成立 | 35/36/37；无密封新题；无双审/replay；单次 0/10 |

## 局限

- Archived 28–37 技术复验，不是 V4.4 密封新题；不构成架构增益或 Δ 估计。
- `03` 只到 kernel-complete；未重跑双审/replay；35/36 使用 `/tmp` 语法归一化；37 无有效决定；未读 sealed/private。
- 6/10 是 post-hoc best-of，不是单次运行完成率；单次 selected 0/10。
- 29–34 的 target 是 public `Problem.lean`，不是 sealed 原题；29/30 的 prior knowledge 未控。
- 28 full 与 29–37 sweep 是混合样本；35 的具体原因未分离；02_verification 的“6 complete submit”是文件大小/根名统计。
- 双审/replay 未跑，0 strict proof 不能归因；016 的 `VERDICT: PASS` 与 03 的“有条件通过”不一致，02_verification 的 433 应为 437。
- Exp2 使用 HEAD `5b32a1c` 快照；审计期间 `03`/`016`/VERSION 被并发写入；Exp2 的 293/36 已由 verifier 2 纠正。
- 模型/预算/任务未做消融；V4.1 强单人基线、V4.4 S/I/F/H 未开始。

## 后续

1. **E1 selection/protocol**：修 SUBMIT（顶层 `lean`、完整 `submit.solution`、不覆盖、last-draft 不优先），2 个 case 即可判定 0 proof 假阴性。
2. **E2 新题/合成题**：显式 H 握手、demand/offer、run-local novelty，检验 H 是否可触发；archived 28–37 不能冒充 V4.4。
3. **E4 bridge/撤回/失败复用**：真实记录跨表示、claim 依赖、撤回传播与替代路径。
4. **E5 V4.4**：密封新题、S/I/F/H 四组、同资源、多 seed；强单人基线。
5. **治理修复**：reviewer manifest/selected/grade、`auditSeatRoots`、verifier 进入 success predicate、fork own 隔离、Δ 真实结算、report 硬编码/口径。
6. **V4 验收**：archived 数学候选条件成立但被对抗验证削弱，未验收完毕；先做 E1，再谈 V4.4；架构/涌现仍未证明。

## 来源

- [数学验收报告](03_math_acceptance.md)、[core-log 016](../core-log/entries/016-v4-acceptance.md)、[core-log 017](../core-log/entries/017-v4-acceptance-correction.md)、[对抗验证](adversarial_review.md)
- [实验 1](01_experiment_report.md)、[验证 1](01_verification.md)、[实验 2](02_experiment_report.md)、[验证 2](02_verification.md)
- [V4 sweep 报告](../../research/v4-sweep/REPORT.html)、[core-log 015](../core-log/entries/015-v4-sweep.md)、[规划](00_plan.md)

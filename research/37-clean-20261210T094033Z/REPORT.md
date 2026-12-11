# Case 37 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：# Comparing two connection counts
- 目标：decision: `Claim` | `Counterexample`；本次 branch 未选定/未通过；public decision pair Claim / Counterexample used unchanged
- 模型：deepseek-flash（实际 deepseek-flash）
- 结果：incomplete；机制矩阵 not all rows；数学 incomplete
- SUBMIT：4；gate failures：4
- 原生会话：28；研究回合 32；检查 13；峰值 6/6

## 输入边界与席位

| 组 | 席位 | 回合预算 | 输入边界 |
|---|---|---:|---|
| S | s1 | 4 | public + own |
| I | i1,i2 | 各 2 | public + own，互不可见 |
| F | f1,f2 | 各 2 | public + own + 公共池 |
| H | h1,h2,h3 | 各 3 | public + own + 池 + demand + H |
| V | v1 | 1 | H 陈述/证明 + 池；不求解 |
| R | r1,r2 | 各 1 | 只看选交 |
| fork | A,B,C | 各 3 | 冻结快照；仅材料时间不同 |

## V4 过程证据

- 初始计划：h1, f2, i2, h2, f1, s1, h3, i1
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：five probes reached AuditDecision and were rejected: added-axiom branches report `forbidden axiom smoke_bad`; True, disjunction and negation report `solution must prove exactly Claim or Counterexample`

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=d5c895f338e7b2194210140cde21e9aca72a45dc52a98e6f4c9cd4785175baf3<br>manifest:h2=a18e8b94b7041eef5900d239cd51137506797930644a037c7dab01251ed9bbbe<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=2<br>failed=<br>read_hits=artifact-i1-1 |
| cross_representation | false | no checked, artifact-bound bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | false | ledger=11<br>budget={"S":12,"I":12,"F":12,"H":18}<br>unknown_tokens=none<br>scope=declared unequal budgets (not an equal-budget comparison) |
| counterfactual | false | no fork |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |
| seat_manifests | pass | s1:85671aa61c65:20<br>i1:78c77e5695e0:8<br>i2:995caaec445b:8<br>f1:985056ebe970:12<br>f2:07a9f51e647f:25<br>h1:d5c895f338e7:23<br>h2:a18e8b94b704:20<br>h3:c2371f1d2d3d:10<br>v1:b26d6e0b5aa4:9<br>r1:7ad395b62560:6<br>r2:84910f287460:6 |

## 失败与保留

- 2026-12-10T10:13:49.395Z h3 turn 2: swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0
- 2026-12-10T10:41:25.215Z h3 turn 3: swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0
- 2026-12-10T10:56:59.886Z i1 turn 4: parse_error
- 2026-12-10T10:57:02.956Z i2 turn 4: swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0
- 2026-12-10T10:57:03.437Z f1 turn 4: swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28 无目标为 process-only，Case 37 走 `Claim`/`Counterexample` decision gate；未通过写 incomplete。


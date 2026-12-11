# Case 37 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：# Comparing two connection counts
- 目标：decision: `Claim` | `Counterexample`；本次 branch 未选定/未通过；public decision pair Claim / Counterexample used unchanged
- 模型：sonnet（实际 sonnet）
- 结果：incomplete；机制矩阵 not all rows；数学 incomplete
- SUBMIT：0；gate failures：0
- 原生会话：0；研究回合 8；检查 0；峰值 6/6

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

- 初始计划：none
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：five probes reached AuditDecision and were rejected: added-axiom branches report `forbidden axiom smoke_bad`; True, disjunction and negation report `solution must prove exactly Claim or Counterexample`

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | false | manifest:h1=7c82e428eb019de3588f8adc82b26953c046880a41c7741b41bdece5ea85a51e<br>manifest:h2=75e8eff8ddbbb096e1f5dccf58a55e529b1c64ec8388515f3a2d63d3012789ae<br>plan:h1=undefined<br>plan:h2=undefined |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=0<br>failed=<br>read_hits= |
| cross_representation | false | no checked bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | false | ledger=11<br>budget={"S":12,"I":12,"F":12,"H":18}<br>unknown_tokens=11<br>scope=declared unequal budgets (not an equal-budget comparison) |
| counterfactual | false | no fork |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |

## 失败与保留

- 2026-12-10T08:27:06.971Z s1 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:06.985Z i1 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:08.998Z i2 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:09.001Z f1 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:09.004Z f2 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:09.007Z h1 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:13.007Z h2 turn 1: swarm: terminal failure or approval required
- 2026-12-10T08:27:13.030Z h3 turn 1: swarm: terminal failure or approval required

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28 无目标为 process-only，Case 37 走 `Claim`/`Counterexample` decision gate；未通过写 incomplete。


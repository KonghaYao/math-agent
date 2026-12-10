# Case 33 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：Formulas are built from variables indexed by natural numbers using negation and conjunction. A valuation assigns a Boolean to each variable. Suppose every finite list of formulas belonging to a given theory has a single valuation satisfying all formulas on that list. Prove there is one valuation satisfying the entire theory.
- 目标：`Target`；public root Target used unchanged
- 模型：deepseek-flash（实际 deepseek-flash）
- 结果：incomplete；机制矩阵 not all rows；数学 incomplete
- 原生会话：21；研究回合 21；检查 13；峰值 6/6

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

- 初始计划：s1, f2, i2, h1, h3, i1, h2, f1
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：added axiom and local-only lemma both rejected

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=a127ec9b6270625b1673998b0725567d1d4f7863078c1e0740119252d11e1c99<br>manifest:h2=cff189eeb4d04d2d9af5d9fcec32e6815ef037eeb4f94fc88507a94363a90b2c<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=4<br>failed=<br>read_hits=artifact-h3-1,artifact-h2-2 |
| cross_representation | false | no checked bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | false | ledger=11<br>budget={"S":4,"I":4,"F":4,"H":9}<br>unknown_tokens=3<br>scope=technical-sweep: unequal budgets declared |
| counterfactual | false | no fork |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |

## 失败与保留

- 无解析/回合失败记录。

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28/37 无 Target，process-only。


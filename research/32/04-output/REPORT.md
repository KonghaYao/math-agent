# Case 32 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：A word is the first n entries of a sequence indexed from zero. A positive integer p is a period if entries p places apart within the word agree. Prove that if p and q are periods and n is at least p + q − gcd(p,q), then gcd(p,q) is a period.
- 目标：`Target`；public root Target used unchanged
- 模型：deepseek-flash（实际 deepseek-flash）
- 结果：incomplete；机制矩阵 not all rows；数学 incomplete
- 原生会话：21；研究回合 21；检查 16；峰值 6/6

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

- 初始计划：s1, h2, h3, i1, i2, f1, h1
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：added axiom and local-only lemma both rejected

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=69ce9c41c24ea09fe46fc03ba1aaf1ce513ad13d3285360cc85f61930c523eb2<br>manifest:h2=8a204fa03bf547ffa254da9df1234cf93b70ef22433150a7e98d099f3e7082d4<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=4<br>failed=<br>read_hits=artifact-i1-1,artifact-i2-2,artifact-h2-3 |
| cross_representation | false | no checked bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | false | ledger=11<br>budget={"S":4,"I":4,"F":4,"H":9}<br>unknown_tokens=3<br>scope=technical-sweep: unequal budgets declared |
| counterfactual | false | no fork |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |

## 失败与保留

- 2026-12-09T18:32:48.590Z f2 turn 1: parse_error

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28/37 无 Target，process-only。


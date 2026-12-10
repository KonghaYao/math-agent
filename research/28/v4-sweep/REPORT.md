# Case 28 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：A point has four integer coordinates. Its weight is the sum of their squares. For points x and y, write L(x,y) when m divides all four expressions in `Case28.link` in Problem.lean.
- 目标：process-only；no Target declaration in public Problem.lean; process-only
- 模型：deepseek-flash（实际 deepseek-flash）
- 结果：process-only；机制矩阵 not all rows；数学 incomplete
- 原生会话：29；研究回合 21；检查 42；峰值 6/6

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

- 初始计划：f1, h2, s1, h3, h1, i1, f2, i2
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：42；fork：fork-d5eea846412a
- 负门：process-only; no positive target gate

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=380d69a0b778e681c9242adf11612dadee6449d4fb84205e424a1098619c664e<br>manifest:h2=1126a35a7db1176bc95a9930ad3af7a6476d27eb6ed82cbd5e818c390486b9c8<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=11<br>failed=artifact-f1-2,artifact-h1-5<br>read_hits=artifact-i2-1,artifact-f2-3,artifact-h2-6 |
| cross_representation | false | no checked bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | pass | ledger=14<br>budget={"S":4,"I":4,"F":4,"H":9}<br>unknown_tokens=6<br>scope=technical-sweep: unequal budgets declared |
| counterfactual | pass | fork=fork-d5eea846412a<br>branches=A:3,B:3,C:3<br>results=A,B,C |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |

## 失败与保留

- 2026-12-09T14:58:49.194Z h3 turn 2: swarm: expected one user and one final_answer assistant; got user=1 assistant=0 final=0

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28/37 无 Target，process-only。


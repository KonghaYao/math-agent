# Case 28 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：A point has four integer coordinates. Its weight is the sum of their squares. For points x and y, write L(x,y) when m divides all four expressions in `Case28.link` in Problem.lean.
- 目标：process-only；no Target declaration in public Problem.lean; process-only
- 模型：deepseek-flash（实际 unknown）
- 结果：process-only；机制矩阵 not all rows；数学 incomplete
- 原生会话：0；研究回合 8；检查 1；峰值 1/6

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

- 初始计划：h1, h2, h3
- demand：1；supply：1；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：dry-run: negative gate skipped

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=fdad9520f1b86cf8a6c49a15ddafe143d896b8dcaa67aa66c783bc4f294555d6<br>manifest:h2=c112540838a722300967b3694a7223ca3f42bf79b401449d82075bc4c0e683c8<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=1<br>supplies=1<br>suggestions=0 |
| local_discovery | false | index=1<br>failed=<br>read_hits= |
| cross_representation | false | no checked bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | pass | ledger=11<br>budget={"S":4,"I":4,"F":4,"H":9}<br>unknown_tokens=11<br>scope=technical-sweep: unequal budgets declared |
| counterfactual | false | no fork |
| delta | pass | delta_case=0<br>N_team_only=0<br>N_solo_only=0 |

## 失败与保留

- 无解析/回合失败记录。

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28/37 无 Target，process-only。


# Case 30 · V4.2+V4.3 技术 sweep

- 题面（public TASK 首行）：Given injections f from A into B and g from B into A, prove that there is a bijection h from A onto B such that for every a, either h(a) = f(a) or g(h(a)) = a. The types may be empty.
- 目标：`Target`；public root Target used unchanged
- 模型：deepseek-flash（实际 deepseek-flash）
- 结果：proof；机制矩阵 not all rows；数学 closed
- SUBMIT：13；gate failures：5
- 原生会话：21；研究回合 21；检查 2；峰值 6/6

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

- 初始计划：s1, i2, f1, f2, h2, i1, h3, h1
- demand：0；supply：0；suggestion：0
- H：0；bridge claims：0
- 撤回：0
- handoff：0；fork：not triggered
- 负门：added axiom and local-only lemma both rejected

## 能力矩阵

| 能力 | 结果 | 证据 |
|---|---|---|
| independent_inputs | pass | manifest:h1=8e98c7aae795f456b9e98785fa3dd1d2690a4ced5ce57bb58a4bad1055269eed<br>manifest:h2=9afcf59b12cc9a2a9a982dabbbb0ce2387beab8f3e05da2dbd5a5613b41eb325<br>plan:h1=plan-h1<br>plan:h2=plan-h2 |
| demand_channel | false | demands=0<br>supplies=0<br>suggestions=0 |
| local_discovery | false | index=0<br>failed=<br>read_hits= |
| cross_representation | false | no checked, artifact-bound bridge linked to H |
| H_cocreation | false | no H record |
| evidence_dependency | false | retractions=0<br>downstream=<br>alternatives=0<br>chain=true |
| collaboration_cost | false | ledger=11<br>budget={"S":4,"I":4,"F":4,"H":9}<br>unknown_tokens=none<br>scope=technical-sweep: unequal budgets declared |
| counterfactual | false | no fork |
| delta | pass | delta_case=1<br>N_team_only=1<br>N_solo_only=0 |
| seat_manifests | false | s1:2ad817156075:35<br>i1:6eb7b4e495ed:17<br>i2:55b964ae8e61:10<br>f1:6772bddefe3a:17<br>f2:90e4e4264031:13<br>h1:8e98c7aae795:28<br>h2:9afcf59b12cc:28<br>h3:6766eb0c181d:24<br>v1:34075635931c:7<br>r1:002fdfdf2322:6<br>r2:f045fafd142a:6 |

## 失败与保留

- 无解析/回合失败记录。

## 限制

- 只读 public；归档 private/REPORT/FINDINGS/board/packets 未读。
- 归档题技术复验，不是新数学样本；不是 V4.4 正式验收。
- 预算缩减且不要求数学正确；结果 correctness 不作成功判据。
- public Target 由原文件提供；Case 28 无目标为 process-only，Case 37 走 `Claim`/`Counterexample` decision gate；未通过写 incomplete。


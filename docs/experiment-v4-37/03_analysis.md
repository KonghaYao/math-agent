# 03 · Case 37 decision run：8 个 response 的分析

- 输入：`research/37-decision-20261210T034722Z/02-run/responses`（8 个）
- 运行状态：partial，已停止；1 SUBMIT（`f1/000003`，counterexample，被 screen 拒绝）、1 个 selected 文件；0 review/replay；无 `run.json`
- 目的：从已有 response 提取数学信号，判断下一步是形式化、换模型重跑，还是继续搜索
- 说明：本文件是只读分析；H/V 的 `visible.plans` 由 controller 注入 f2 计划，S/I/F 没有；没有把 f2 当作答案注入执行；没有改 `research/37`

> **更正（2026-12-10，post-05）**：f2 的 `φ(A,B)=(A∪B,A)` **不是单射**。Lean 碰撞：`E=[(0,1)]`、`T≡true`、`u=0,v=1` 时 `p=(E,[])` 与 `q=(E,E)` 都在 `S1`，但 `φ(p)=φ(q)=(E,E)`。因此 f2 的注入证明不成立；**这不是 Claim 的反例**。投影引理仍成立。详见 `05_formalization.md`。本文件保留首稿分析，不覆盖。

## 结论摘要

1. **f2 的投影引理成立，但注入步骤不成立（05 更正）**：`φ(A,B) = (A∪B, A)`；把 cross-layer 路径投影到 layer 0 是对的；但 φ 不是单射（A、B 可重叠），Lean 碰撞见上。因此“`#cross ≤ #same`”的证明不成立；这不是 Claim 的反例。
2. **h2/h3/i1 的“反例”都是手算错误**：正确计数分别为 7/7、9/9、12/12，不是 4/7、7/9、8/12。三者都落在“v∈T 或 T=all 时两边相等”的端点情形。
3. **旧 run 的两个反例也是手算错误**：C4 为 126/126（不是 119/126），K4−uv 为 558/558（不是 374/544）。
4. **本轮没有形成共同采用，但 H/V 可见**：f2 的计划没有发布到 pool/H；H/V 的 `visible.plans` 已包含它（h2/h1/h3 prompt 可见），S/I/F 没有；没有证据 H 采用/引用；其他 seat 继续在假反例或小图搜索上消耗回合。
5. **运行层异常压过了数学层**：`deepseek-v4-pro` 超时导致 54 回合只完成 8 个 response；本轮应记为 `aborted_timeout`/partial pilot，不记 `process-only`，也不记数学失败。

## 8 个 response 的分布

| seat/turn | 时间 | 类型 | 内容 | 数学判断 |
|---|---|---|---|---|
| f2/000001 | 11:50 | PLAN | `φ(A,B)=(A∪B,A)` 注入证明；plan 指向 Claim | **投影引理正确；单射被 05 否定**；不是完整证明 |
| h2/000001 | 11:51 | PLAN | path n=3，T={0,2}，u=0,v=2；称 4<7 | **错误**；正确 7/7；v∈T |
| i1/000001 | 11:52 | PLAN | path n=3，T={0,1}，u=0,v=1；称 8<12 | **错误**；正确 12/12；v∈T |
| h3/000001 | 11:53 | PLAN | path n=3，T=all；称 7<9 | **错误**；正确 9/9；T=all |
| f1/000001 | 11:55 | PLAN | 搜索小图/反例策略 | 方向未定；后续未见反例 |
| s1/000002 | 12:14 | MORE | 小图穷举搜索，再证 winner | 搜索方向；未见完整证明 |
| h3/000002 | 12:29 | PLAN | 对小图搜索后转向“对所有 valid E 的 Claim” | **方向正确**；但只是 PLAN |
| f1/000003 | 12:36 | SUBMIT | branch=counterexample；submit-gate pass:false（`native_decide`）；候选自身 Count 2/2，不是 2<3 | 假反例，被 screen 正确拒绝 |

> 注：response 的实际 `action` 解析在 f1/f2/h2/i1 的部分文件上失败（内层 JSON 的转义/格式问题）；上表按可读 `notes`/`plan` 判断。没有发现 SUBMIT。

## f2 的注入证明（05 更正：单射不成立）

### 命题

对任意 `n, E, T, u, v`，令
- `S0 = {(A,B) | (u,0) 在 H(A,B,T) 中连通到 (v,0)}`
- `S1 = {(A,B) | (u,0) 在 H(A,B,T) 中连通到 (v,1)}`

则 `|S1| ≤ |S0|`，即 `Count E T u v true ≤ Count E T u v false`；这正是 `Claim`。

### 证明

定义 `φ(A,B) = (A ∪ B, A)`。

1. **φ 单射（05 更正：不成立）**：给定 `(C,A) = φ(A,B)`，只能恢复 `A` 和 `B \ A`；`A ∩ B` 丢失。Lean 碰撞：`E=[(0,1)]`、`T≡true`、`u=0,v=1` 时 `p=(E,[])`、`q=(E,E)` 都在 `S1`，但 `φ(p)=φ(q)=(E,E)`。所以不能由 `(A∪B,A)` 恢复 B；f2 的注入步骤失败。
2. **投影引理**：若 `Path (Linked T A B) (u,false) (v,true)`，则
   `Path (Linked T (A∪B) A) (u,false) (v,false)`。
   - 对路径做归纳。把每个顶点 `(x,l)` 投影为 `(x,false)`。
   - 同层 `A` 边（layer 0）投影后仍是 layer 0 的 `A` 边，`A ⊆ A∪B`。
   - 同层 `B` 边（layer 1）投影后是 layer 0 的 `B` 边，`B ⊆ A∪B`。
   - 竖直边 `(t,0)-(t,1)` 投影为同一点 `(t,false)`，用 `Path.here`（零步）接上，不是新的 `Linked` 步。
   - 起点 `(u,false)` 不变，终点 `(v,true)` 投影为 `(v,false)`。
3. **φ 把 S1 映入 S0**：由投影引理，`(A,B) ∈ S1` 时 `φ(A,B) ∈ S0`。
4. **基数不等式**：单射 `S1 → S0` 给出 `|S1| ≤ |S0|`；`Count` 是 `Choices E × Choices E` 上指示函数的和，`Valid E` 的 `Nodup` 保证 `Choices E` 枚举每个子集一次，因此计数即基数。

注意：这个证明**不需要** `T` 非空、`E` 连通、`u≠v` 或 `T` 的选取；`Valid E` 只用于 `Choices` 的集合语义/计数。f2 的计划里说“no need for connectivity of E or nonemptiness of T”，与这里一致。

### 独立核对

- 对 n≤4 的所有 connected graph、所有 `T`、所有 `A,B ⊆ E`、所有 `u,v`，穷举检查
  `Path(A,B,T,u0,v1) → Path(A∪B,A,T,u0,v0)`：**无违例**。
- 对 n≤5 的 C5/P5/K1,4/K2,3/K5、n=6 的 C6/P6/K1,5/K2,4/K3,3、n=7 的 P7/C7/K1,6，穷举 `Count`：**未发现 Counterexample**（与 Claim 一致；不是证明，只是证据）。
- 这只验证了投影引理，不代表 Lean 形式化已经完成；f2 的注入/计数步骤已被 05 的碰撞否定，`Claim` 仍未被证明。下一步需要新的注入/计数/coupling 方案，不是形式化 f2。

## 假反例：手算错误

| 见证 | 模型声称 | 正确计数 | 端点事实 |
|---|---|---|---|
| h2：path 0-1-2，T={0,2}，u=0,v=2 | false 4 < true 7 | **7 / 7** | v=2∈T ⇒ 两边相等 |
| h3：path 0-1-2，T=all，u=0,v=2 | false 7 < true 9 | **9 / 9** | T=all ⇒ 两边相等 |
| i1：path 0-1-2，T={0,1}，u=0,v=1 | false 8 < true 12 | **12 / 12** | v=1∈T ⇒ 两边相等 |
| 旧 f1：C4，T={1,3}，u=0,v=2 | false 119 < true 126 | **126 / 126** | 旧手算漏了经 B+竖直边的路径 |
| 旧 i1：K4−uv，T={2,3}，u=0,v=1 | false 374 < true 544 | **558 / 558** | 旧手算漏了混合路径 |

这些错误有一个共同结构：模型只数了“A 路径”或“B 路径”的一部分，漏掉了经由另一层和竖直边回到目标层的路径。旧 s1/h2 的端点引理（若 `u∈T` 或 `v∈T`，两边相等；若 `T=all`，两边相等）已经足以否定这些“反例”。**notes 里的数字不是证明；必须在 Lean 里把 `Count` 的严格不等式证出来。**

## 过程/测量观察

- decision target/prompt 生效：第一回合的 PLAN 就有 `branch`/`plan.statement`/`statement_lean`/`claim_relation`，说明模型理解了 decision 任务。
- check 语义生效：h3/s1 的 Lean fragment 被 `screen` 拒绝（`unsupported quotation, directive or control`）；`check.json` 正确记录 `hasSolution:false`/`solutionTypeOk:false`/`pass:false`。这不是数学失败，是 Lean 语法/字符问题；下一回合的 `last_check` 应该能修，但模型随后超时。
- 没有共同采用：H/V 的 `visible.plans` 包含 f2 计划（h2/h1/h3 prompt 可见），S/I/F 没有；没有证据 H 采用/引用；h3 在 t2 自己转向“小图搜索后证 Claim”，s1 也在搜索。
- 没有最终 selected/review：1 SUBMIT（`f1/000003`，被 screen 拒绝）、1 个 selected 文件；没有完整 `solution`；V/R 未启动。
- 运行层异常：见 `04_incident_report.md`；本分析只使用已落盘的 8 个 response。

## 独立贡献 / 共同采用 / 必要性 / 因果收益

| 维度 | 证据 | 判断 |
|---|---|---|
| 独立贡献 | f2/000001 的 `φ(A,B)=(A∪B,A)` 注入证明；h3/000002、s1/000002 的小图搜索转向 Claim | f2 给出了通用证明草图；h3/s1 是搜索/边界方向 |
| 共同采用 | H/V 的 `visible.plans` 有 f2；S/I/F 没有；没有 published artifact/H；没有引用/采用证据 | 可见但未采用 |
| 必要性 | f2 的投影引理不足以证明 exact `Claim`；注入步骤已被 05 否定；需要新的注入/计数方案；decision adapter 是拿到该计划的必要条件 | 数学上不充分；架构上是“让 branch 可见”的必要条件 |
| 因果收益 | f2 的计划在 turn 1 就出现，早于任何 handoff/共同采用；没有对照 | 没有证据表明 V4 协作导致该计划；收益是 f2 的独立产物 |

## 四个事件（针对 `Claim`）

| 事件 | 记录 |
|---|---|
| 首次明确提出 | f2/000001（turn 1）明确给出 φ 注入和 `#cross ≤ #same` |
| 被更强定理覆盖 | 暂无；f2 的投影引理覆盖端点引理，但单射不成立；h2/h3/i1 的假反例仍被端点计数排除 |
| 明确证明 | 尚未；f2 是 PLAN，不是 Lean 证明 |
| 实际选作交付 | 1 SUBMIT（f1/000003，counterexample，被 screen 拒绝）；1 selected 文件；最终 state.selected 未完成 |

## 下一步建议

1. **修订数学方案（f2 注入已被 05 否定）**：投影引理可保留；需要新的注入/计数/coupling 方案来证明 `Claim`；先由 advisor 给方案，再由 coder 形式化；不要重复 `φ(A,B)=(A∪B,A)` 的单射。
2. **不要把换模型/加预算当作数学修复**：这些是运行层条件，不是 `Claim` 证明；先解决数学缺口。
3. **保留本轮 partial**：记为 `aborted_timeout`/pilot，不记 `process-only`，不纳入数学成功率分母；f2 的 plan 作为“被否证的草案”保留。
4. **不要把假反例写进任何 prompt/材料**：h2/h3/i1/f1 的错误计数只作为“notes 不是证明”的证据；下一轮 blind seats 不应看到具体数字。

## 限制

- f2 只是自然语言/伪代码计划，尚未 Lean 形式化；投影引理和计数基数化仍需处理 `Choices` 的 list 表示。
- 本轮没有 `run.json`/timeline/errors；8 个 response 是全部可读材料；运行层原因部分为推断。
- 没有读 `.archive/*/private`、REPORT/FINDINGS/board/packets 或密钥；H/V 的 visible.plans 由 controller 注入 f2；S/I/F 没有；未把 f2 作为答案注入执行。
- 小图穷举是分析脚本，不是 Lean 证明；n≥8 未穷举。

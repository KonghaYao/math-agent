# Case 37 · V4 archived run 诊断与架构修改清单

- 角色：独立 advisor（只做分析，不改代码，不跑模型/API，不 commit）
- 日期：2026-12-09（session；归档 run 结束于 2026-12-09T23:21:05Z）
- 范围：`research/37` 归档 + `v4/` 目标/门/提示/审查链路 + 已有数学验收记录
- 未读：`.archive/*/private`、`REPORT.md/FINDINGS.md/board.html/packets`、密钥；未读 `research/37` 以外的私有证明材料
- 独立小规模枚举：仅用于核对归档中的算术，不写入仓库、不注入席位；它是分析脚本，不是答案。

## 结论摘要

1. **37 被判成 process-only，核心原因是目标适配缺口，而不是数学结论。** `detectTarget` 只把 `Target` 当作 target；`Claim`/`Counterexample` 已被扫描到并写进 `target.json`，但 `prepareV4Case` 和 `gateV4Case` 没有 decision 分支，`processOnly = !targetDeclaration`，因此 37 直接落到 process-only。证据：`v4/scripts/target-case.ts:72-85`、`v4/scripts/case-gate.ts:53-67, 85-95`。
2. **即使某个席位提交了 `theorem solution : Claim` 或 `: Counterexample`，当前门也会拒绝或误标。** `AuditCase.lean` 只认一个 `__TARGET__`，`gateV4Case` 在无 `Target` 时只做 compile-only 并返回 `pass:false`，`run-v4-case.ts:952` 直接把结果写成 process-only。证据：`v4/src/verify/AuditCase.lean:14-31`、`v4/scripts/case-gate.ts:85-95`、`v4/scripts/run-v4-case.ts:952`。
3. **旧 run 实际没有任何 SUBMIT。** 21 个研究回合中 0 次 SUBMIT，`state.drafts` 为空，`03-review/skipped.json` 记录 `"no submission selected"`，验证者/审查者根本没有启动。提示词反复写 `target_mode: process-only`，`submit` 只是 reply 字段列表中的一项，没有“必须交 `solution : Claim`/`Counterexample`”的明确要求。证据：`research/37/02-run/prompts/s1/000002.txt`、`research/37/03-review/skipped.json`、`v4/scripts/run-v4-case.ts:257, 271, 308`。
4. **逐回合 check 是 compile-only，且诊断不回流。** `strict:false, target:'True'`，`pass = Work.lean 编译成功`；`import Problem` 或只证边界引理也会 pass。s1 turn 4 的边界证明 `check.json` 明确写着 `hasSolution:false`、`solutionTypeOk:false`、`axioms:[]`，但 `pass:true`。模型看不到这些诊断，下一轮无法修正语法。证据：`v4/scripts/run-v4-case.ts:435`、`v4/scripts/lean-audit.ts:321-323`、`research/37/02-run/work/s1/turns/4/check-1/check.json`。
5. **旧 run 的数学失败是真实的，而且比“native_decide 失败”更严重。** f1 的 4-环 `native_decide` 失败是因为 `Count` 是 `noncomputable`（`Classical`），但它的 119/126 也算错了：正确是 126/126；i1 的 K4−uv 374/544 也错了：正确是 558/558（h1 独立算出 558/558）。s1 的 `T≡false` 边界引理是对的，但只是边界；s1/h3 的“分量平方恒等式”只证明了对 `u,v` 求和的总量，不是逐 `(u,v)` 的 `Claim`。归档里没有任何完整的 Claim/Counterexample 候选。

> 一句话：37 的 `process-only` 同时是 **gate 不支持 decision**、**prompt 说 process-only**、**check 只做 compile-only** 三者叠加的结果；它不是 29–34 那种“已有完整候选但 selection 选错”的假阴性，因为 37 根本没有出现候选。

---

## 1. 目标适配：`target-case.ts` / `prepareV4Case` / `gateV4Case` 如何把 37 判成 process-only

### 1.1 代码路径

```mermaid
flowchart TD
  P[public Problem.lean] --> D[detectTarget]
  D -->|root/namespace Target| T[target != null]
  D -->|no Target| N[target = null]
  D -->|Claim + Counterexample| C[claim/counterexample recorded]
  T --> G1[prepare: kind=positive]
  N --> G2[prepare: kind=process-only]
  C --> G3[prepare still kind=process-only]
  G1 --> A1[gate: AuditCase one target]
  G2 --> A2[gate: compile-only pass=false]
  G3 -.-> A3[gate: no decision branch]
```

- `detectTarget` 扫描声明后只把 `Case<NN>.Target` 或根 `Target` 赋给 `targetDeclaration`：
  - `targetDeclaration = namespaced ?? root`
  - `claim = pick('Claim') ?? pick('Case<NN>.Claim')`
  - `counterexample = pick('Counterexample') ?? ...`
  - `processOnly: !targetDeclaration`
  证据：`v4/scripts/target-case.ts:72-85`。
- 37 的 `Problem.lean:30-36` 只有 `Claim` 和 `Counterexample`，没有 `Target`；因此 `targetDeclaration = null`，`processOnly = true`。`research/37/01-intake/target.json:7-8,62-72` 正是这个结果：`target:null`、`claim:"Claim"`、`counterexample:"Counterexample"`、`processOnly:true`、`kind:"process-only"`、`reason:"no Target declaration; public Claim / Counterexample are decision propositions, process-only"`。
- `prepareV4Case` 只按 `target` 二选一：
  - `target = info.target`
  - `receipt = target ? 'Problem/' + target : null`
  - `kind = target ? 'positive' : 'process-only'`
  - reason 里虽然提到 `info.claim` / `info.counterexample`，但没有 `decision` kind。
  证据：`v4/scripts/case-gate.ts:53-67`。
- `gateV4Case` 在 `!prepared.target` 时走：
  - `auditWork('process-only', work, prepared.dir, {strict:false, target:'True', root:'solution', ...})`
  - 返回 `pass:false, kind:'process-only', target:null, axioms:..., reason:'no public Target; compile-only: ...'`
  证据：`v4/scripts/case-gate.ts:85-95`。
- `runV4Case` 的提示词把 `target` 设为 `null`，`target_mode` 设为 `"process-only: the public Problem.lean declares no Target"`。证据：`v4/scripts/run-v4-case.ts:257, 271`；实际提示词见 `research/37/02-run/prompts/s1/000002.txt`。
- 最终结果在 `runV4Case` 里按 `prepared.kind` 直接写成 `'process-only'`，不检查 `solution` 是否其实证明了 `Claim`/`Counterexample`。证据：`v4/scripts/run-v4-case.ts:952`。

### 1.2 `Claim` / `Counterexample` 是否被识别但未进入 target

是。代码和归档数据都证明“识别了，但没进入 target”：

- 识别：`target-case.ts:75-76` 明确 `pick('Claim')`、`pick('Counterexample')`；`research/37/01-intake/target.json:10-60` 的 declarations 列表包含这两个 def；`case.json:13-14` 有 `claim`/`counterexample` 字段。
- 未进入 target：`target.json:7` `target:null`；`target.json:68-72` `target:null, receipt:null, kind:"process-only"`；`case-gate.ts:62` `kind: target ? 'positive' : 'process-only'`；`run-v4-case.ts:952` 结果硬编码。
- 旧 prompt 是否要求 `solution : Claim` / `Counterexample`：**没有**。`run-v4-case.ts:308` 的 reply schema 只把 `submit {solution, notes}` 列为可选字段之一；`run-v4-case.ts:309` 的 rules 只写“不要 sorry/额外 axiom/unsafe/partial/meta/额外 import”，没有写“必须交完整文件、根名必须是 `solution`、类型必须是 `Claim` 或 `Counterexample`”。`target_mode` 反而告诉模型“process-only”。TASK.md 第 9–14 行确实要求 `theorem solution : Claim` 或 `: Counterexample`，但它在 turn 1 挂载、turn 2 起被隐藏（`buildSeatRoot(..., 'task')`），模型后续只看到“process-only”的 prompt。

### 1.3 这与已有数学验收定义直接冲突

`docs/experiment-v4-defects/03_math_acceptance.md:19` 已经把 kernel-complete 定义为：

> 候选文件以 `import Problem` 开头，声明 `solution : Target`（Case 28 为 `¬ Case28.Target`；**Case 37 为 `Claim` 或 `Counterexample`**）……`solution` 的类型 defeq 冻结目标……公理只含白名单……

但 V4 的 `target-case.ts` / `case-gate.ts` / `AuditCase.lean` 没有实现 Case 37 的 decision 形态。验收文档的定义比 harness 更宽；37 的 `process-only` 是 harness 能力缺口，不是数学验收结论。`03_math_acceptance.md:118-124` 也明确区分了“TASK 要求 `solution : Claim`/`Counterexample`”和“本次只有 process-only”。

---

## 2. 证明门槛：`AuditCase.lean` 只接受 `solution : Target`，decision 题需要什么改动

### 2.1 现有 audit 的硬约束

`v4/src/verify/AuditCase.lean:14-31`：

- `__TARGET__` 必须来自 `Problem`；`solution` 必须来自 `Submission`；
- `__TARGET__` 必须是 `defnInfo`（一个 def），`solution` 必须是 `thmInfo`；
- 两者都没有 universe parameters；
- `__TARGET__` 的 type 必须是 `Sort 0`（Prop）；
- `solution` 的 type 必须 defeq `mkConst __TARGET__`；
- `collectAxioms solution` 只能包含 `propext`、`Classical.choice`、`Quot.sound`；
- 写 `audit.json`：`target = "__RECEIPT__"`、`root = "Submission/solution"`、`axioms`、`graph`。

`v4/src/verify/common.ts:120-127` 检查 receipt：`a.target === target`、`a.root === root`、`a.graph[0].name === rootName`、`a.axioms` 白名单。`v4/scripts/lean-audit.ts:216` 另有一条 `shapesOk = receipt?.target === 'Problem/Target'` 的硬编码；如果 `auditKernel` 被用于非 `Problem/Target`，它会误判。

### 2.2 decision 题的最小改动

需要新增一个**与 `AuditCase.lean` 平行的** `v4/src/verify/AuditDecision.lean`，不要把两个分支硬塞进一个 `__TARGET__` 字符串。建议行为：

1. 从 `Problem` 取 `Claim` 和 `Counterexample` 两个常量（两者都是 `def : Prop`）：
   - `findModuleOf? `Claim`` = `some `Problem`；
   - `findModuleOf? `Counterexample`` = `some `Problem`；
   - 两者都 `defnInfo`，`levelParams.isEmpty`，`type` defeq `Sort 0`。
2. `solution` 必须来自 `Submission`，是 `thmInfo`，`levelParams.isEmpty`；
3. `proof.type` 必须 defeq **恰好一个**：
   - `mkConst `Claim`` → `branch = "claim"`，receipt target `Problem/Claim`；
   - `mkConst `Counterexample`` → `branch = "counterexample"`，receipt target `Problem/Counterexample`；
   - 两者都 defeq → 报 `"ambiguous decision type"`（fail closed）；
   - 两者都不 defeq → 报 `"solution must prove exactly Claim or Counterexample"`。
4. 仍然执行 `collectAxioms` 白名单与 reachable graph；`audit.json` 加 `branch` 字段。
5. `common.ts` 的 `RunOptions` 增加 `targets?: string[]`；receipt 检查改为 `targets.includes(a.target)`；`gateV4Case` 校验 `a.branch` 与 `a.target` 一致。
6. `V4GateResult` 增加 `branch: 'claim' | 'counterexample' | null`；`TargetEvidence` 增加 `branch`；`state.selected.target` 记录 branch；`settleRun` 的 `targetKernelPass` 对两个 branch 都算 true。
7. `negativeGateV4` 对 decision 生成两条 added-axiom probe（Claim、Counterexample）和一条 local-only probe，并额外生成 `Claim ∨ Counterexample` 与 `¬ Counterexample` 两个“类型不对”的 probe；期望全部被拒绝。

关键点：**只接受 `Claim` 或 `Counterexample` 的精确类型，不接受逻辑等价的 `Claim ∨ Counterexample` 或 `¬ Counterexample`。** TASK.md 第 14 行明确说“Merely proving the disjunction ... insufficient”。`Kernel.isDefEq` 是定义等价，不是命题等价，正好能实现这个要求；但必须在 prompt 里写清楚，否则模型可能交 `¬ Counterexample`。

### 2.3 公理白名单

- `AuditDecision.lean` 与 `AuditCase.lean` 使用同一白名单：`propext`、`Classical.choice`、`Quot.sound`；拒绝 `sorryAx` 和任何新 axiom。
- `Count` 是 `noncomputable`（`Problem.lean:23-28`），一个合法的 Claim 证明可能使用 `Classical.choice`；这在白名单内，不要误杀。
- `native_decide` 会引入 `Lean.ofReduceBool`/trust compiler，且 `common.ts:41` 的源 screen 已明确禁止；decision 的 Counterexample 证明不能靠 `native_decide`，要用 `decide` 或显式算术。详见 §3.3。

---

## 3. 旧 run 的实际数学失败

### 3.1 f1 的 4-环 / `native_decide` 为什么失败

`research/37/02-run/work/f1/turns/2/check-1/Work.lean`：

```lean
import Problem

def E4 : List (Edge 4) := [(0,1),(1,2),(2,3),(0,3)]
def T4 : Fin 4 → Bool := fun x => decide (x = 1 ∨ x = 3)

theorem counterexample_C4 : Count E4 T4 0 2 false < Count E4 T4 0 2 true := by
  native_decide
```

`research/37/02-run/work/f1/turns/2/check-1/check.json` 的错误是：

> `Tactic native_decide failed: Could not evaluate decidable instance. Error: (interpreter) unknown declaration 'counterexample_C4._nativeDecide_1_1'`
> `depends on declaration 'Count', which has no executable code; consider marking definition as 'noncomputable'`

原因是 `Problem.lean:23-28`：

```lean
open Classical in
noncomputable def Count {n : Nat} (E : List (Edge n)) (T : Fin n → Bool)
    (u v : Fin n) (layer : Bool) : Nat :=
  ((Choices E).map fun A =>
    ((Choices E).map fun B =>
      if Path (Linked T A B) (u,false) (v,layer) then (1 : Nat) else 0).sum).sum
```

`if Path ...` 需要 `Decidable (Path ...)`；`Path` 是一般 Prop，Lean 用 `Classical.propDecidable`，因此 `Count` 是 `noncomputable`，没有可执行代码。`native_decide` 需要编译/求值，失败是必然的。

但**更严重的是数字本身**：

- f1 声称 `Count ... false = 119 < 126 = Count ... true`；
- h3 turn 3 精确枚举 16×16 对，得 `126 = 126`（`research/37/02-run/work/h3/turns/3/reply.json`）；
- h2 turn 3 独立枚举，同样 `126 = 126`，并给出逐 A 的 `(true,false)` 表；
- h1 turn 3 也独立复核 126=126；
- 本次 advisor 的独立小枚举（n=4，E=C4，T={1,3}，u=0,v=2）得到 `(126,126)`。

所以 f1 的失败是**双重失败**：`native_decide` 不能求值 `Count`，而且即便能求值，119/126 也是错的。`native_decide` 的失败反而“掩盖”了算术错误；没有可执行 checker 的话，模型只能靠手算，而手算在这道题上不可靠。

### 3.2 s1 的 `T≡false` 边界说明了什么

`research/37/02-run/work/s1/turns/4/check-1/Work.lean` 证明了：

- `layer_inv`：从 `(u,false)` 可达的 `y` 要么 `y.2 = false`，要么存在 `s` 使 `T s = true`；
- `not_path_true`：若 `T` 恒为 false，则 `(u,false)` 不可达 `(v,true)`；
- `count_true_eq_zero_of_all_false`：`T≡false` 时 `Count E T u v true = 0`；
- `claim_of_all_false`：`T≡false` 时 `Count true ≤ Count false`。

这是一个**正确的边界引理**，但它只说明：

- 任何严格反例必须满足 `T` 至少有一个 true 顶点；
- 若 `T u = true` 或 `T v = true`，则 `Count true = Count false`（i2 turn 2、s1 turn 2/3、h2 turn 3 都给出了竖边/层交换论证）；
- 所以反例必须满足 `T u = T v = false` 且 `T` 非空。

这些是**必要条件，不是充分条件**。f1 的 C4 满足 `T={1,3}`、u=0、v=2、`T u=T v=false`，但仍 `126=126`。s1 turn 4 自己也说“迄今未发现 Count true > Count false 的实例，倾向 Claim 为真”。`03_math_acceptance.md:120,322` 也把它标为“边界情形，不是一般 Claim”。

### 3.3 `Count` 是 `noncomputable`（`Classical`）对 `native_decide`/`decide` 的影响

- `native_decide`：需要可执行代码；`Count` 是 `noncomputable`，编译器 IR check 失败。错误信息见 §3.1。
- `decide`：`decide` 需要 `Decidable` 实例并做内核归约；`Count` 的 `if` 使用 `Classical.propDecidable`，这是一个不透明的非计算实例，内核不能把它归约为 `true`/`false`。所以 `decide` 对 `Count` 本身也不工作，哪怕不等同于 `native_decide` 的失败方式。
- 一个可计算的有限见证路径是存在的，但需要三步：
  1. 在 `Submission` 内定义可计算的 `PathB : Bool`（例如在 `2n` 个顶点的双层图上做有界 BFS/可达闭包，或 `List` visited + fuel `2*n+1`）；
  2. 证明 `Path (Linked T A B) x y ↔ PathB T A B x y = true`（对 `Path` 归纳；有限图上 BFS 完备）；
  3. 定义 `CountB`（同样的 `Choices` 双求和，但用 `PathB`），证明 `Count E T u v layer = CountB E T u v layer`（`if_congr` / `List.map_congr`），最后对具体实例用 `decide`（内核）或显式算术。
- `native_decide` 不是这条路：`common.ts:41` 的源 screen 明确禁止 `native_decide`、`native`、`of_decide_eq_true_of_irrefutable`、`reduceBool`、`reduceNat`、`eval`；`decide` 没有被禁。`v4/src/verify/README.md:30` 也写明终稿拒绝 `native_decide`。
- 因此，Counterexample 的正确 Lean 形态是“可计算 `CountB` + `decide`/算术”，不是 `native_decide`；而 `Claim` 的证明不需要求值 `Count`，只需要一般的数学论证，`Classical.choice` 在白名单内。

### 3.4 是否存在可计算的有限见证路径

**存在，但有边界。**

- 若存在反例，公开定义是有限的：`n`、`E`、`T`、`u`、`v` 都是有限对象，`Choices E` 有 `2^|E|` 个元素，`Count` 是双重求和。一个可计算 checker 可以在 `O(2^{2m} · (n+m))` 内枚举 `(A,B)` 并做 BFS/并查集；n=4、m≤6 是 4096 对；n=5、m≤10 是约 1M 对；n=6 以上会迅速变大。
- 但“有限枚举找到一个见证”只证明 Counterexample；它**不能证明 Claim**。Claim 需要一般的、对所有 n/E/T/u/v 的论证。
- 旧 run 的最佳路线（s1 turn 1、h3 turn 1）是“分量平方恒等式”：
  - 固定 `(A,B)`，设 `C` 是 `(u,false)` 的分量，`L = C∩(V×{0})`，`U = C∩(V×{1})`；
  - `D_{u,v}(A,B) = [v∈L] - [v∈U]`；
  - 交换 `(A,B)` 并翻转层，会把 `D` 变成 `-D`，但**同时把起点 `(u,false)` 变成 `(u,true)`**；只有当 `u∈T`（竖边连接两层）时才是同一个起点。因此 `D(A,B)+D(B,A)=0` 只对 `u∈T` 成立；
  - 对 `u` 求和时，求和域包含两层的起点，所以总量 `Σ_u D_{u,v}` 会抵消，得到 `½ Σ_{(A,B)} Σ_C (X_C−Y_C)² ≥ 0`。这证明的是**对 `u,v` 求和的总量**，不是逐 `(u,v)` 的 `Claim`。
- s1 turn 1 的计划原文是“总量层面 theorem solution : Claim”，h3 turn 1 的计划也是“total difference... points to Claim”；两者都把“总量”当成了 `Claim`。h3 turn 3 后来自己指出“若 Claim 成立必须依赖 (A,B) 联合平均”，说明它意识到了 per-B 条件化会失败，但最终没有给出逐点证明。这是一个**真实的数学缺口**，不是 Lean 语法问题。
- 本次 advisor 的小枚举（n=2,3,4 全部连通图 × 全部 T × 全部 u,v；n=5 的 12 个随机图 × 32 个 T）没有发现反例，最小 `same−cross` 为 0。这只能说明“小规模没有反例”，不能说明 Claim 为真，也不能替代 sealed 原题；它支持“旧 run 的 f1/i1 反例是错的”，不支持“Claim 已证明”。

### 3.5 归档中的“反例/反驳”其实没有形式化

- f1 的 `counterexample_C4` 编译失败，claim 状态是 `draft`；它仍是 public pool 里的 artifact，h1/h3 读了并反驳。
- h1 的 558=558、h3 的 126=126、h2 的 126=126 都是 **notes 里的手算**；对应的 Lean artifact（`artifact-h1-6.lean`、`artifact-h3-9.lean`）只有 `joins_symm`/`linked_symm`/`path_trans`/`path_reverse` 等对称性引理，**没有 126/558 的算术定理**。
- `v4/src/lab/coop/claims.ts` 的 `addClaim` 只检查 `checker.pass`，不检查 claim 的 `statement` 是否与 Lean theorem 的类型一致；因此 `claim-artifact-h3-9` 被标成 `local`，但它实际证明的不是 126=126。`03_math_acceptance.md:123` 正确地指出“这不构成 Lean 证明”，但 V4 的 claims 状态会把它当成局部支持。
- 结论：旧 run 对 f1 的反驳是**数学上正确、形式上未验证**的；这对“是否应该提交 Counterexample”有影响，但对“为什么没有完整证明”不是核心。核心仍是 §1 的目标缺口和 §3.4 的逐点/总量混淆。

---

## 4. 预算/模型/提示：8 席、S/I/F 4 回合、H 9 回合是否足够

### 4.1 实际预算口径

- `run.json:17-22`：`S:4, I:4, F:4, H:9` 是**组总量**：S 1 席 × 4 回合 = 4；I 2 席 × 2 = 4；F 2 席 × 2 = 4；H 3 席 × 3 = 9。总研究回合 21，fork 3 分支 × 3 = 9，总 native session 30。
- `REPORT.md:11-19` 的表格写“H 各 3”，这是每席回合；`run.json` 的 `H:9` 是总量，两个口径要对齐，报告里不要混用。
- `REPORT.md:52` 明确写：“预算缩减且不要求数学正确；结果 correctness 不作成功判据。” 这是一个 **technical sweep**，不是解题 run；用它来要求完整证明本身就不匹配。
- `v4/src/lab/coop/seats.ts:50-62` 的 `SWEEP_CONFIG` 是 S4/I2/F2/H3、`balanced:false`；`DEFAULT_CONFIG`（`seats.ts:34-46`）是 S18/I9/F9/H6，研究总量 72。要完整解一道 decision 题，21 回合明显偏少；但更关键的是提示/门/check，而不是单纯加回合。

### 4.2 8 席是否足够

- 8 个研究席（S1 + I2 + F2 + H3）在人数上不少；问题在于**每个席的回合太少且没有 target 反馈**。S 只有 4 回合：turn 1 plan、turn 2 读 Problem、turn 3/4 发布；它没有第 5 回合来“看到 check 失败→修正→提交”。I/F 各 2 回合，基本只能“读题 + 发一个片段”；H 各 3 回合，H 协议要求两位作者、exact `statement_sha`、amendment、obligation、bridge，deepseek-flash 在 3 回合内没有形成任何 H（`run.json`/`REPORT.md` H=0）。
- 如果目标是数学证明，建议至少使用 `DEFAULT_CONFIG` 量级（S18/I9/F9/H6，72 研究回合）或一个明确的 decision arm（例如 S12/I6/F6/H6，且允许 S 在最后 2 回合专门修 gate 错误）；如果只是做机制 pilot，21 回合可以保留，但不要用它宣称“数学不可解”。
- H 的 9 回合是总量，不是每席 9；H 协议对 small model 过重。若数学目标是主目标，H 可以简化/可选；若机制是主目标，应单独给 H 更多回合并简化 prompt。

### 4.3 模型

- `run.json:23-25`：`deepseek-flash`。29–34 的 kernel-complete 候选也是同一模型，所以“模型太弱”不能单独解释 37；37 的数学更难，且没有反馈，flash 更容易停在边界引理。
- 如果要提高完整证明概率，可以在**单独 arm** 用更强模型；不要把模型变化和架构变化混在一次 run 里，否则无法归因。

### 4.4 旧 prompt 的具体缺陷

1. `target: null` + `target_mode: "process-only..."`（`run-v4-case.ts:257,271`）直接告诉模型“没有 Target”；TASK.md 的 `solution : Claim`/`Counterexample` 只在 turn 1 可见，turn 2 起被隐藏。s1 turn 1 的 plan 原文说“Problem.lean 本轮未挂载，Claim 的精确量化形式未知”；它到 turn 2 才读 Problem，但 prompt 仍然是 process-only。
2. `reply` schema（`run-v4-case.ts:308`）把 `submit` 列在一长串字段最后；`rules`（309）没有“必须交完整文件/根名 solution/类型必须精确”的要求；没有“何时必须 SUBMIT”的回合约束。
3. 没有 `last_check`。模型看不到上一轮 Lean 诊断；s1 的 read log 只有 TASK.md/Problem.lean，没有读自己的 `check.json`。很多错误是纯语法（`decide` 自由变量、顶层 `lemma`、`rfl` 失败），一次反馈就能修。
4. `check` 的通过语义是 compile-only（§5.1），模型即使看到“pass”也不知道自己没有证 target；它没有动机去 SUBMIT。
5. 提示词的 `submit {solution, notes}` 没有 branch 字段、没有 witness 字段；Counterexample 的“见证 + 严格不等式”要求只出现在 TASK.md，没有进入 prompt。

### 4.5 旧 run 的数学信号

- f1 在 turn 1 的 plan 已经声称“Counterexample 是正确 top-level”，但它的 C4 数字是错的；它在 turn 2 的 notes 甚至预判 `native_decide` 可能失败，仍然提交了 `native_decide` 片段；没有 SUBMIT。
- i1 turn 1 的 plan 声称 K4−uv `374 < 544`，这是一个**错误的强断言**；h1 后来独立算出 558=558（`claim-artifact-h1-4`），本次枚举也得到 558=558。i1 的错误 plan 没有被 gate；它 turn 2 转向一般 Claim 路线，但也没有完成。
- s1 turn 4 的边界引理是 37 中最完整的 Claim 边界候选（另有 f2/h2 的 `T v = true` 等式引理，也是形式化且正确的边界）；它在 `check.json` 里 `pass:true` 但 `hasSolution:false`，说明 check 并没有把它当作 target。
- h3 turn 3 的 126=126 与 s1 turn 3 的“确认 f1 的 119/126”矛盾；s1 turn 4 又改口“h3 的 126=126、倾向 Claim”。这个自相矛盾没有触发 RETRACT；`claims` 里 f1 仍是 draft，h3-9 仍是 local。证据依赖/撤回机制在 37 没有起作用（`run.json` retractions=0）。

---

## 5. 选择/审查：37 是否有 29–34 那种 selection 假阴性

### 5.1 37 的 selected/work/review 链路

- `state.drafts` 只在 `action === 'SUBMIT'` 且 `decision.submit.solution` 非空时追加（`run-v4-case.ts:567-575`）。37 的 21 个研究回合中**没有任何 SUBMIT**（逐 reply 检查，全部是 PLAN/PUBLISH/OFFER 等）；因此 `state.drafts = []`。
- 研究结束后，`run-v4-case.ts:762` 的 `if (state.drafts.length)` 不成立，不构建 verifier/reviewer，不设置 `state.selected`；`03-review/skipped.json` 写 `"reason": "no submission selected"`。
- `run-v4-case.ts:923-927` 的“如果没有 selected 但有 drafts”也不触发，因为没有 drafts。最终 `state.selected = null`，`case.json:73-74` `gate:null, target_evidence:null`，`04-output/data/settlement.json` `"selected": null, "reason": "original target is not closed"`。
- `run.json:40-57` 的 native_sessions=30 = 21 research + 9 fork；没有 v1/r1/r2 的 session。`03-review/verifier.json` 和 `03-review/reviews/*.json` 不存在。所以 37 没有“review 了占位文件”的问题，因为没有 review。

### 5.2 是否是 selection 假阴性

**不是 29–34 那种 selection 假阴性。** 29–34 的问题是：某个 `Work.lean` 里有完整证明，但 `state.selected` 只取 `state.drafts.at(-1)`（`run-v4-case.ts:763, 925`），而最后一个 draft 是占位/说明文件；`settle.ts:97-103` 只 append，不按质量选择。37 的 `drafts` 为空，`work` 里没有 `theorem solution : Claim/Counterexample` 的完整候选；`02-run/work` 的 7 个 pass check 全是部分引理（§5.3）。因此 37 没有“被选错的完整候选”。

### 5.3 37 的 process-only 是否只是 gate 不支持 decision 造成的误判

**不“只是”gate，但 gate 是必要条件；准确说是三者叠加：**

1. **gate**：`gateV4Case` 在 no target 时只做 compile-only，`pass:false`；即使 `work` 里有 `solution : Claim`，它也不会 kernel-check，更不会设 `selected`/review。
2. **prompt**：`target_mode=process-only`，`target:null`，没有交付要求；模型因此把任务当成“发布引理”。
3. **check**：`strict:false, target:'True'`，`pass=compile`；`import Problem` 也 pass；模型没有“没证 target”的信号。

如果只修 gate（加 decision 分支）而不修 prompt/check，模型仍然不会 SUBMIT；如果只修 prompt 而不修 gate，模型提交了也会被拒。三处必须一起改。

另外，37 的 `process-only` 也不是“模型已经找到完整证明但被误选”的假阴性；它确实没有完整候选。把 37 和 29–34 混为一谈会掩盖不同原因：29–34 是 selection/protocol，37 是 target/prompt/check 的 decision 缺口。

### 5.4 审查链路本身的缺陷（新 run 必须修）

- `buildSeatRoot` 对 R 用的是 `state.drafts.at(-1)`（`run-v4-case.ts:374-379`），不是 `state.selected.path`；如果多个 draft，reviewer 可能审错文件。
- R/V 的 `buildSeatRoot(..., 'both')` 把 `Problem.lean` 和 `TASK.md` 都隐藏（`run-v4-case.ts:766, 780`）；R/V 的 prompt 原文说“The public case files are not mounted for the reviewer/verifier”（`run-v4-case.ts:280, 288`）。审查者看不到 exact `Claim`/`Counterexample`，只能看 `Solution.lean`；这无法验证类型是否精确、witness 是否对应。
- `state.selected.target.reviews` 只在 `state.selected` 存在时填充（`run-v4-case.ts:797-800`）；37 没有 selected，所以没有 reviews；这不是“review 失败”，而是“没有可审对象”。
- `deliveredEvent` 要求 `reviews.length >= 2`（`settle.ts:71-75`），`settleRun` 要求 `reviewed >= 2 && replayed`（`settle.ts:127-150`）；新 run 若要 `proof`/`counterexample`，必须把 V/R 跑起来并修好上面的挂载/选择。

---

## 6. 证据表（问题 → 证据 → 影响）

| # | 问题 | 证据（文件/行号或数据） | 影响 |
|---|---|---|---|
| 1 | `detectTarget` 只认 `Target`，`Claim`/`Counterexample` 不进入 target | `v4/scripts/target-case.ts:72-85`；`research/37/01-intake/target.json:7-8,62-72` | 37 被标 process-only；后续 prepare/gate/prompt 全部走错分支 |
| 2 | `prepareV4Case` 只分 positive/process-only | `v4/scripts/case-gate.ts:53-67` | 即使识别了 decision，也生成 `kind:"process-only"`、`receipt:null` |
| 3 | `gateV4Case` 无 target 只做 compile-only 且 `pass:false` | `v4/scripts/case-gate.ts:85-95` | 正确的 `solution : Claim` 也会被拒/不进入 selected |
| 4 | 结果硬编码 process-only | `v4/scripts/run-v4-case.ts:952` | `run.json`/`case.json` 永远不是 `proof`/`counterexample` |
| 5 | prompt 说 process-only，且没有交付要求 | `v4/scripts/run-v4-case.ts:257,271,308,309`；`research/37/02-run/prompts/s1/000002.txt` | 21 回合 0 SUBMIT；模型只发布部分引理 |
| 6 | per-turn check 是 compile-only | `v4/scripts/run-v4-case.ts:435`；`v4/scripts/lean-audit.ts:321-323` | `import Problem`/边界引理也 pass；没有 target 反馈 |
| 7 | check.json 自己承认没有 solution，但 pass 仍为 true | `research/37/02-run/work/s1/turns/4/check-1/check.json`：`pass:true, hasSolution:false, solutionTypeOk:false, axioms:[]`；注意这里的 `axioms:[]` 不是“无公理”证据，而是 `#print axioms solution` 没找到根 `solution`；`03_math_acceptance.md` 的 Check 4 单独 clean 编译才得到 `propext, Classical.choice, Quot.sound` | 报告/矩阵若只看 `pass` 会高估数学完成度；也不能把 `axioms:[]` 当成公理检查通过 |
| 8 | 诊断不回流到 prompt | `visibleState` 只给 pool/demand/H/claims/plans（`run-v4-case.ts:228-246`）；s1 read log 只读 TASK/Problem | 模型无法修语法；37 多次自由变量 `decide`/顶层 `lemma` 失败 |
| 9 | `AuditCase` 只接受一个 `__TARGET__` | `v4/src/verify/AuditCase.lean:14-31` | decision 的两个根类型无法通过 |
| 10 | `common.ts` receipt 只接受一个 target；`lean-audit.ts:216` 硬编码 `Problem/Target` | `v4/src/verify/common.ts:120-127`；`v4/scripts/lean-audit.ts:216` | 即使新增 audit，也要同步改 receipt/targets，否则 `Problem/Claim` 会被判 bad receipt |
| 11 | `Count` 是 `noncomputable`（Classical） | `research/37/01-intake/public/Problem.lean:23-28`；`f1/.../check.json` 错误 | `native_decide`/直接 `decide` 不能求值 `Count`；Counterexample 必须用 `PathB`/`CountB` |
| 12 | 终稿源 screen 禁止 `native_decide` | `v4/src/verify/common.ts:41`；`v4/src/verify/README.md:30` | 即使模型修好可计算性，`native_decide` 也会被最终 gate 拒绝；per-turn check 却不 screen，二者不一致 |
| 13 | f1 的 C4 数字错误 | f1 声称 119<126；h3 turn 3/h2 turn 3/h1 turn 3 都算 126=126；advisor 枚举 (126,126) | 唯一“反例”不成立；失败不只是 Lean 语法，还有手算 |
| 14 | i1 的 K4−uv 数字错误 | i1 turn 1 声称 374<544；h1 `claim-artifact-h1-4` 算出 558=558；advisor 枚举 (558,558) | 另一个“反例”不成立；模型的强断言没有 gate |
| 15 | s1/h3 的“总量”不是逐点 Claim | s1 turn 1 plan 原文“总量层面 theorem solution : Claim”；h3 turn 1 plan “total difference... points to Claim”；`Problem.lean:30-32` 是 `∀u v` | 最强路线证明的是 `Σ_{u,v}` 不等式，不是 `Claim`；这是真实的数学缺口 |
| 16 | 归档的反驳没有形式化 | `h1/publish/artifact-h1-6.lean`、`h3/publish/artifact-h3-9.lean` 只有对称性引理；126=126 只在 notes；`claims.ts:addClaim` 只查 checker.pass | 旧 run 的“反驳 f1”是手算，不是 Lean；claims 的 local 状态可能误导 |
| 17 | 没有 selected/review | `research/37/03-review/skipped.json`；`run.json:40-57` 30 sessions=21 research+9 fork；`03-review/verifier.json` 不存在 | 37 没有独立审查；process-only 不是双审结论 |
| 18 | 预算/模型/范围 | `run.json:17-25,40-57`；`seats.ts:50-62`；`REPORT.md:52` | 21 研究回合、deepseek-flash、technical sweep；不是完整解题 run |
| 19 | 失败 claim 未撤回 | `research/37/04-output/data/evidence.json` claims：f1 `draft`、h3-9 `local`；`retractions=0` | 证据依赖机制没有处理 37 的矛盾；新 run 需要 claim 与 Lean 类型绑定 |
| 20 | 已有验收定义与 harness 不一致 | `docs/experiment-v4-defects/03_math_acceptance.md:19`（Claim/Counterexample 算 kernel-complete）vs `target-case.ts:72-85` | 验收文档比代码更宽；37 的 process-only 是 harness 能力缺口 |

---

## 7. 架构修改清单（给 coder）

### P0（不做就无法产出 decision 证明）

#### P0-1 decision-target adapter

**文件**：`v4/scripts/target-case.ts`、`v4/scripts/case-gate.ts`

**改动**：

- `TargetInfo` 增加 `kind: 'positive' | 'decision' | 'process-only'`，以及 `claim`/`counterexample`（已有）。
- `detectTarget`：
  - `target = namespaced ?? root`；
  - `claim`/`counterexample` 仍按现有 `pick`；
  - `decision = Boolean(claim && counterexample)`；
  - `kind = target ? 'positive' : decision ? 'decision' : 'process-only'`；
  - 如果只有 `Claim` 或只有 `Counterexample`，fail closed 为 `process-only` 并在 reason 写 `"incomplete decision pair"`；不要猜。
  - `processOnly = kind === 'process-only'`（只用于真正的无目标 case）。
- `PreparedV4` 增加 `kind`、`claim`、`counterexample`、`targets: string[]`；`target` 对 decision 仍为 `null`（或 `'Claim|Counterexample'` 仅作元数据），`receipt` 为 `'Problem/Claim|Problem/Counterexample'` 或 `null`。
- `prepareV4Case` 的 `kind` 与 reason 按三种 kind 生成；`target.json` 写 `kind`、`target`、`claim`、`counterexample`、`targets`、`receipt`。
- `gateV4Case` 按 `prepared.kind` 分支：
  - `positive`：保持现有 `verifyRun` + `AuditCase`；
  - `decision`：`verifyRun` + `AuditDecision` + `targets: ['Problem/Claim','Problem/Counterexample']`；
  - `process-only`：保持 compile-only，但 `pass:false`，且报告明确 `"no decision target"`。
- `V4GateResult` 增加 `branch`；`kind` 增加 `'decision'` 或保持 `'kernel'` + branch；`target` 记录实际 `Problem/Claim`/`Problem/Counterexample`。

**预期行为**：37 的 `prepareV4Case` 返回 `kind:'decision'`，`target:null`，`targets:['Claim','Counterexample']`；`run.json` 的 `target_mode` 为 `decision`，`process_only:false`。

#### P0-2 双根 audit：`AuditDecision.lean` + `common.ts` targets

**文件**：`v4/src/verify/AuditDecision.lean`（新增）、`v4/src/verify/common.ts`、`v4/scripts/case-gate.ts`、`v4/scripts/lean-audit.ts`

**改动**：

- 新增 `AuditDecision.lean`（模板），占位符 `__CLAIM__`、`__COUNTEREXAMPLE__`、`__CLAIM_RECEIPT__`、`__COUNTEREXAMPLE_RECEIPT__`；检查两者来自 `Problem`、都是 def/Prop；`solution` 来自 `Submission`、是 theorem；`proof.type` defeq 恰好一个；写 `audit.json` 的 `target`、`branch`、`root`、`axioms`、`graph`。
- `case-gate.ts` 增加 `decisionAuditSourceText(claim, counterexample)`，对两个标识符做 `^[A-Za-z_][\w'.]*$` 校验；`gateV4Case` 用 `verifyRun` 的 `auditSource:{text,module:'AuditDecision'}`。
- `common.ts` 的 `RunOptions` 增加 `targets?: string[]`；receipt 检查改为 `(options.targets ?? [target]).includes(a.target)`；同时校验 `a.branch`（如果 audit 写了 branch）。
- `lean-audit.ts:216` 的 `shapesOk = receipt?.target === 'Problem/Target'` 要么泛化（`expectedTarget`），要么明确只用于旧 positive 路径；不要让 decision 走到这里。
- `negativeGateV4` 对 decision 生成：
  - `axiom smoke_bad : Claim; theorem solution : Claim := smoke_bad`；
  - `axiom smoke_bad : Counterexample; theorem solution : Counterexample := smoke_bad`；
  - `theorem solution : True := trivial`；
  - `theorem solution : Claim ∨ Counterexample := ...`（类型不对，期望 type mismatch）；
  - `theorem solution : ¬ Counterexample := ...`（类型不对，期望 type mismatch）。
  `pass` 仅当全部被拒。

**预期行为**：一个 `solution : Claim` 或 `: Counterexample` 的干净文件通过 `audit.json`，`branch` 正确；`Claim ∨ Counterexample`、`¬ Counterexample`、`True`、added axiom 全部被拒。

#### P0-3 prompt / 交卷格式 / 反馈

**文件**：`v4/scripts/run-v4-case.ts`

**改动**：

- `promptFor` 增加 `target_mode: 'decision'`，并给出 `target: {claim: 'Claim', counterexample: 'Counterexample'}`（或等价字段）；不要再说 process-only。
- 每轮都包含一个 `deliverable` 字段，直接引用 public TASK 的提交要求（不是答案）：
  - “Submit a complete file importing only Problem.”
  - “Exactly one top-level result: `theorem solution : Claim` or `theorem solution : Counterexample`.”
  - “For Counterexample, identify the witness and certify the strict inequality in Lean.”
  - “A lemma about a special case, a disjunction, `¬ Counterexample`, `sorry`, an added axiom, or `native_decide` is not accepted.”
- `reply` 的 `submit` 字段写明：`{solution: "<complete file>", notes: "<witness/proof outline>", branch: "claim"|"counterexample"}`；`solution` 必须以 `import Problem` 开头，根名 `solution`。
- 增加 `last_check`：从 `state.checks` 取该 seat 最后一条，给 `pass/compiled/status/target/branch/diagnostics`（截断 ~800 字符）；让模型能修语法。
- 在 `applyDecision` 的 `SUBMIT` 分支，立即对提交文件跑 `gateV4Case`（或一个 draft gate），把结果作为 `last_submit` 放进下一轮 prompt；只有 `pass` 的提交才进入 `state.selected` 的候选池，失败的提交保留在 `drafts` 但标 `gate.pass=false`。
- 对 `H`/`V`/`R` 的 prompt 不要复用 `target_mode` 的 process-only 文案；V/R 要给 public Problem/TASK 和 exact `Claim`/`Counterexample`。

**预期行为**：模型在 turn 1 就看到 exact deliverable；turn 2 看到上一轮 check 诊断；提交失败会看到 gate 的明确错误（类型、axiom、source screen），可以在剩余回合修正。

#### P0-4 check 语义：compile-only 与 target-checked 分开

**文件**：`v4/scripts/run-v4-case.ts`、`v4/scripts/lean-audit.ts`、`v4/scripts/case-gate.ts`

**改动**：

- 对 positive/decision：如果 fragment 里出现顶层 `theorem solution`/`lemma solution`，用 strict target check（positive 的 `Target`，decision 的 `Claim`/`Counterexample`）；如果只是部分引理，标 `status:'compiled-only'`，`pass` 可以 true 但 `targetPass:false`，报告不要把它算成 target check。
- `CheckRow` 增加 `status: 'compiled-only' | 'target-checked' | 'solution-type-ok' | 'solution-type-mismatch'`、`branch`、`hasSolution`；`04-output`/`REPORT` 用这些字段，不要只看 `pass`。
- per-turn check 也应跑最终 gate 的 `screen`（或至少对 `native_decide`/`sorry`/`axiom` 给出与最终 gate 一致的拒绝），避免“check 通过、最终 gate 拒绝”。
- decision 的 strict check 可以用一个 `auditDecisionDraft`：先试 `#check (solution : Claim)`，失败再试 `#check (solution : Counterexample)`；两者都失败则记录两份诊断。不要用 `#check (solution : Claim ∨ Counterexample)`，那会接受 disjunction。
- 对 process-only：保留 compile-only，但 label `"process-only compile"`，不要和 target check 混在一起。

**预期行为**：`import Problem` 不再被报告为 target pass；s1 的边界引理会显示 `compiled-only`/`hasSolution:false`；一个 `solution : Claim` 的 fragment 会显示 `target-checked, branch:claim`；`native_decide` 在 check 阶段就被标记为最终 gate 不接受。

#### P0-5 gate 所有 draft + selection + review 挂载

**文件**：`v4/scripts/run-v4-case.ts`、`v4/src/lab/coop/settle.ts`

**改动**：

- 在每次 SUBMIT 时 gate；`state.drafts` 记录 `{path, sha256, gate, branch}`；保留所有提交（首稿不覆盖）。
- 研究结束后，从所有 `drafts` 中选 `gate.pass && gate.kind==='kernel'` 的最佳者（例如最新 pass，或 branch 与任务一致者）；如果都不 pass，选最后一个用于诊断，但 `state.selected` 标 `pass:false`，最终 `result:'incomplete'`。
- `state.selected.target` 记录 `branch`、`target`、`axioms`、`reviews`、`replay`。
- `buildSeatRoot` 对 R 用 `state.selected.path`，不是 `state.drafts.at(-1)`；V/R 都挂载 public `Problem.lean` + `TASK.md`（`hide='none'`），并在 prompt 中给 exact `Claim`/`Counterexample`。
- R/V prompt 明确：审查 exact statement、branch、witness；不要求解；对 Counterexample，要求核对 witness 与 `Count false < Count true`；对 Claim，要求核对 `∀ n E T u v, Valid E → ...` 的量化。
- `settleRun` 的 `targetKernelPass` 对 Claim/Counterexample 都算 true；`result` 分支：
  - `process-only` 仅用于真正无 Target/无 decision 的 case；
  - `proof` 用于 Claim pass + 2 reviews + replay；
  - `counterexample` 用于 Counterexample pass + 2 reviews + replay；
  - 否则 `incomplete`。
- `state.selected.target.reviews` 只在 pass + 2 ACCEPT 时填充；`replay` 在 fresh `gate` 目录重跑同一 bytes。

**预期行为**：一个坏提交后面跟一个好提交，不会被最后一个坏提交覆盖；reviewer 审的是 selected；37 不会再出现“没有 selected 所以没有 review”的静默跳过。

#### P0-6 结果/报告字段

**文件**：`v4/scripts/run-v4-case.ts`、`v4/scripts/report-v4-sweep.ts`、`v4/src/lab/coop/settle.ts`

**改动**：

- `run.json`/`case.json` 增加 `target_mode: 'positive'|'decision'|'process-only'`、`branch`、`submissions`、`gate_failures`、`decision_attempted`。
- `REPORT.md` 的目标行不再写“no Target → process-only”，而是写“decision: Claim | Counterexample；本次 branch/未完成”。
- capability 矩阵的 `delta`/`target` 行使用 branch；不要把“compile-only pass”计入 target check。
- `settlement.mathematics.reason` 区分 `"no decision attempt"`、`"decision attempted, no passing submission"`、`"decision gate failed: <reason>"`、`"full target kernel check..."`。
- 如果未完成，报告要保留最佳部分候选、它离 target 的差距、gate 诊断；不要只写 `process-only`。

### P1（应做，提升证明成功率与证据质量）

#### P1-1 计划/陈述保真（防止“总量”冒充 Claim）

- 在 turn 1 的 PLAN 中要求模型写出 **Lean 形状的精确目标**：`∀ n E T u v, Valid E → Count E T u v true ≤ Count E T u v false`（或 Counterexample 的 `∃...`），并标注 `claim_relation: exact | weaker | stronger | unknown`。
- `recordPlan` 保存 `statement_sha` 和 `claim_relation`；H/claim 的 `statement_lean` 必须与 `Claim`/`Counterexample` 的 exact 类型有明确关系。
- 对“总量/Σ_{u,v}”类计划，reviewer/verifier 要显式拒绝为“不是 Claim”，除非同时给出从总量到逐点的桥梁。
- 这不是硬 gate（避免误杀），但要在 `REPORT` 里把“总量”标为 weaker，不能当成 Claim 的证明。

#### P1-2 通用小规模 checker / 反例搜索工具

**建议：加，但只作为 controller-side 的通用工具，不进入 blind seat prompt。**

- 位置：`v4/tools/finite-check.ts`（TypeScript；与项目一致）。
- 输入：
  - `check` 模式：`{n, E, T, u, v}`；
  - `search` 模式：`{nMax, mMax, graphFamily?, tMax?, u?, v?}` 或一个显式的候选列表。
- 输出：
  - `check`：`N_false`、`N_true`、`D = N_false − N_true`、`witness`（若 D<0）、`valid`（`Valid E` 的独立检查）；
  - `search`：在 bound 内找到的第一个/全部 witness，或 `none`；并报告枚举的 graph/T/(u,v) 数量。
- 语义：用公开定义的可计算 BFS/并查集；`Choices` 双求和；`Valid` 检查 `Nodup`、`e.1 < e.2`、连通性；不要用 sealed target。
- 复杂度：`O(2^{2m} · (n+m))` 每个 `(n,E,T,u,v)`；n=4/m≤6 是 4096 对；n=5/m≤10 约 1M 对；n≥6 要 pruning（必要条件的 `T u=T v=false`、`T` 非空、`u/v` 对称、图自同构）。
- 防泄漏：
  - 工具输出写到 controller-only 的 `03-review/oracle/` 或 `tmp/`，**不写入** `materials/`、`02-run/pool/`、seat root、prompt；
  - 在 seats 提交之后运行，或在一个独立的 validation phase 运行；不要给 blind seats 搜索能力；
  - 如果 seat 自己想验证候选，只给它 `check`（输入自己的候选），不给 `search`（搜索会直接给答案）；
  - `promptLeak` 增加对“具体 witness 元组/计数”的检测；如果工具结果出现在 prompt，直接 fail。
- 用途：核对 f1/i1 这类手算、验证一个提交的 Counterexample witness、给 gate 的 negative probe 提供真实的“小反例/非反例”回归；**不能替代 kernel gate**，也不能因为工具说“没找到”就宣布 Claim。

#### P1-3 可计算 `PathB`/`CountB` 的通用提示与测试

- 在 prompt 的 `rules` 中加一条**技术提示**（不是数学答案）：
  - “`Count` is `noncomputable`; `native_decide` and direct `decide` on `Count` will not work. If you need a finite witness, define a computable reachability predicate `PathB`, prove `Path ↔ PathB = true`, define `CountB`, prove `Count = CountB`, then use `decide`/arithmetic.”
- 这是一条通用的 Lean 技巧，不揭示 Claim 还是 Counterexample；对 Counterexample 路线是必要的，对 Claim 路线也无害。
- 在 `common.ts` 的 `invoke` 中考虑加 `-DmaxRecDepth=10000`（bounded）或让 `decide` 的递归深度可控；`screen` 目前允许 `maxRecDepth` 但会把它替换掉，实际不生效，需明确。
- 测试：一个 `CountB`/`PathB` 的 n=4 例子用 `decide` 编译；一个 `native_decide` 例子被 `screen` 拒；一个直接 `decide` `Count` 的例子失败并给出清晰的 computability 诊断。

#### P1-4 预算 / 模型 / H 协议

- 新 decision run 使用 full budget（`DEFAULT_CONFIG` 72 研究回合）或至少 `S12/I6/F6/H6`；不要在 21 回合的 sweep 上要求完整证明。
- S 席至少留 2 回合给“看 gate 错误→修→再交”；I/F 至少 4-6 回合；H 若保留，给每席 6 回合并简化 `source_goals`/`statement_sha` 要求；若 H 不是数学主目标，允许 H=0，不把 H 失败当成数学失败。
- 模型变化单独 arm；同一 run 内固定 `deepseek-flash` 以保持可比性。

#### P1-5 claim/artifact 保真

- `addClaim` 要求 `lean_name` 且 `checker` 对应一个真实的 Lean theorem；对只有文字陈述的 claim，状态必须是 `draft`，不能是 `local`。
- 至少记录 claim 的 Lean type（或 `statement_sha` 与 theorem 名的映射）；reviewer/H gate 检查 claim 与 artifact 的 theorem 类型是否一致。
- 对 37 的 f1/h3-9 这类“notes 里有 126=126、Lean 里只有对称性引理”的情况，应标 `draft`/`text-only`，不能作为 local evidence。

### P2（可选/后续）

- `lean-audit.ts:216` 的 `Problem/Target` 硬编码泛化；`targetCheck` 的 `Case28.Target` 默认泛化。
- `report-v4-sweep.ts` 的 `process-only`/`counterexample` 标签增加 `decision`/`proof`。
- `screen` 的 `maxRecDepth`/`maxHeartbeats` 行为文档化；`auditWork` 与 `verifyRun` 的 screen 一致性。
- fork 若用于 decision，改为两个**策略臂**（proof vs disproof），而不是只改 material schedule；两臂 prompt 必须同样中性，不能告诉哪边是对的。
- `prior_counterexample` 只用于 Case 28；不要把它带进 37。
- 如果 decision adapter 成为长期标准，按 `docs/core-log/DECISION-TEMPLATE.md` 登记；本报告只是 advisor 分析，不是长期决定。

---

## 8. 干净运行协议

### 8.1 输出与只读边界

1. **fresh output**：用新的输出根，例如 `research/37-decision-<UTC>` 或 `research/v4-decision-37-<build>`；不要写进 `research/37`，不要覆盖归档的 `01-intake/02-run/03-review/04-output`。
2. **public only**：只挂载 `.archive/37/public` 的三个文件（`Problem.lean`、`TASK.md`、`lean-toolchain`）；不挂 `.archive/*/private`、`REPORT.md`、`FINDINGS.md`、`board.html`、`packets/`、密钥。
3. **hash 核对**：`Problem.lean` = `fb4e73952eee67b34c4b8bc1a939339f25f1be4907cfc18abac0a2aacf70b4e2`；`TASK.md` = `8d09def504e746a2bd625ecde2dcc4d856119d4a07b18c7580270c8e9cdf742a`；`lean-toolchain` = `42779d67b81608af8a12aa4328d2ab47ca201925b3b2bd68369587b5340bb434`（见 `research/37/01-intake/registration.md:10-14`）。`deployment.json:11-12` 的 `public_problem_sha256`/`frozen_problem_sha256` 必须一致。
4. **无缓存**：`prepareV4Case` 的 `02-run/case` 要 `rm` 后重建；`gateV4Case` 的 `check` 目录要 `rm`；`auditWork` 用 `mkdtemp`；`verifyRun` 的 `build-*` 是 fresh；输出根必须为空（`entrypoint.sh` 的 full-mode non-empty 检查）。
5. **不覆盖 `research/37`**：归档 run 只读；新 run 单独目录；报告里引用旧 run 时用只读路径。
6. **可重放**：保留 `prompts/`、`responses/`、`work/`、`native/`、`gate/`、`review/`、`replay/`、`audit.json`、`run.json`；不要只保留最终 selected。

### 8.2 运行步骤（意图，不在此执行）

- 用 `math-exp:v4-sweep`（Lean 4.24.0）或更新后的镜像，在单容器内运行：
  - `node v4/scripts/run-v4-case.ts --mode full --confirm-full --fork --case-id 37 --case /workspace/case --out <fresh-out>`
- 运行前确认 `EXPERIMENT_V4_SWEEP=1` 的 `CASE=37`，`DOGFOOD_OUT=<fresh-out>`；`entrypoint.sh` 的 full-mode 只允许空目录/`smoke`/`smoke-v4`。
- 运行后核对：
  - `run.json` 的 `target_mode:'decision'`、`result:'proof'|'counterexample'|'incomplete'`、`mathematics.pass`；
  - `03-review/gate/check/audit.json` 的 `target`/`branch`/`root`/`axioms`/`graph`；
  - `03-review/reviews/r1.json`、`r2.json` 的 `ACCEPT`；
  - `03-review/replay` 的 gate pass；
  - `04-output/data/checks.json` 的 `status`/`hasSolution`/`branch`。
- 若失败，保留 `incomplete`，记录 `gate_failures`/`last_check`，不要改写成 process-only。

### 8.3 运行前的最小门槛

- `AuditDecision.lean` 在 synthetic `Claim=True`/`Counterexample=False` 上通过两个 branch 的单元测试；
- `common.ts` `targets` receipt 测试通过；
- `screen` 对 `decide` 放行、对 `native_decide`/`sorry`/`axiom` 拒绝；
- `run-v4-case.ts` 的 scripted `SUBMIT` 能在 dry-run/smoke 中触发 selection/review/replay（不跑模型）。

---

## 9. 验收标准

### 9.1 什么算这次循环成功

至少满足以下全部：

1. 干净输出目录；只读 public；无缓存；未覆盖 `research/37`；未读 private/sealed。
2. 提交文件以 `import Problem` 开头，根名 `solution`，类型**精确**为 `Claim` 或 `Counterexample`（`Kernel.isDefEq`，不是 `Claim ∨ Counterexample`/`¬ Counterexample`/`True`）。
3. `AuditDecision.lean` 通过：`Claim`/`Counterexample` 均来自 `Problem` 且为 Prop；`solution` 来自 `Submission`；`branch` 唯一。
4. 公理只有 `propext`、`Classical.choice`、`Quot.sound`；无 `sorryAx`；无新 axiom；无 `native_decide`；无额外 import/placeholder。
5. 若为 `Counterexample`：给出可核对的 witness（`n,E,T,u,v`）和 `Valid E`；严格不等式 `Count ... false < Count ... true` 在 Lean 中成立；controller/checker 用公开定义重算一致；witness 不是 gate 里硬编码的。
6. 若为 `Claim`：类型是逐 `(u,v)` 的 `∀ n E T u v, Valid E → ...`，不是总量/聚合/弱化陈述；证明由 kernel 检查。
7. 两名独立 reviewer（r1/r2）ACCEPT，且 reviewer 能看到 public `Problem.lean`/`TASK.md` 和 selected `solution`；verifier 独立；review 不是对占位文件。
8. clean replay：在 fresh gate 目录对同一 bytes 重跑，pass；`sha256` 一致。
9. `run.json`/`case.json` 的 `result` 为 `proof` 或 `counterexample`，`mathematics.pass:true`，`incomplete:false`；`REPORT.md` 记录 branch、witness/关键引理、成本、限制。
10. 若没有完整证明：`result:'incomplete'`，记录最佳部分候选、与 target 的差距、gate 诊断；**不能**写成 `process-only` 来掩盖 decision 尝试。

### 9.2 是否需要双审

- **建议：最终对外结果保留双审（r1/r2）**，与现有 `deliveredEvent`/`settleRun` 的 `reviews.length>=2` 一致。kernel gate 已经证明“类型正确 + 公理干净”，但双审仍能发现：类型虽然精确、但不是 TASK 想要的 branch（例如 `Claim` 的量化被换成语义等价但不同的陈述）、witness 不是 TASK 要求的“precise finite construction”、或者 proof 依赖了未声明的本地假设。
- 如果这次只是**技术 pilot**，可以降为“1 个独立 reviewer + 机器 witness check”，但报告必须明确写 `pilot`，不能称 `strict proof`。对 Counterexample，机器 witness check（用公开定义重算）比第二个 reviewer 更关键；对 Claim，第二个 reviewer 的价值更高。
- 无论单审/双审，`Counterexample` 都应有独立的 checker 重算 `Valid` 与严格不等式；`Claim` 都应有 reviewer 检查 quantifier 是逐点而非总量。

---

## 10. 风险与反例（哪些修改可能破坏独立性/泄漏/变成硬编码 gate）

| 风险 | 具体表现 | 避免方式 |
|---|---|---|
| 答案泄漏（小枚举工具） | 工具搜索到 witness，controller 把它写进 prompt/pool；或 prompt 说“Claim 为真” | 工具只在 controller-only 路径运行；不写 `materials`/prompt；seats 只能 `check` 自己的候选，不能 `search`；`promptLeak` 增加 witness/答案模式；在 seats 提交后运行 |
| 硬编码 gate | gate 只接受某个特定 witness/某个特定 proof | `AuditDecision` 只检查 `solution` 的类型 defeq public `Claim`/`Counterexample`；不检查 witness 的具体值；`negativeGate` 用合成的 added-axiom/local 探针，不依赖答案 |
| 破坏独立性 | prompt 暗示“Claim 更可能”或“Counterexample 更可能”；或 fork 给一边答案 | `target_mode:'decision'` 中性；两 branch 同样 prompt；不把 prior counterexample 带进 37；不在 H/demand 里注入方向 |
| 误杀正确 proof | `screen` 禁了 `decide`/`omega`，或 `AuditDecision` 把 `Claim`/`Counterexample` 的类型判错 | 加 unit test：`decide` 允许，`native_decide` 拒绝；`Claim`/`Counterexample` 两个 branch 都通过；`Claim ∨ Counterexample` 拒绝 |
| 假阳性 | `solution : Claim` 实际是总量/弱化陈述；或 `Counterexample` 的 witness 不 Valid | exact type check；Claim reviewer 检查 quantifier；Counterexample 用 checker 重算 `Valid` 与 strict inequality；要求 `witness` |
| `native_decide` 政策不一致 | per-turn check 允许，最终 gate 拒绝；模型浪费回合 | per-turn check 也跑 `screen`；prompt 明说 `native_decide` 不接受；`decide`/`PathB` 提示 |
| `Count` 不可计算导致 Counterexample 无法提交 | 模型只会 `native_decide`，或 `decide` 卡住 | prompt 给 `PathB`/`CountB` 通用技巧；gate 允许 `decide`；测试 `decide` 规模；必要时加 bounded `-DmaxRecDepth` |
| Claim/Counterexample 逻辑等价但类型不同 | 模型交 `¬ Counterexample`，以为等价于 Claim | prompt 明说 exact type；`AuditDecision` 只接受 defeq `Claim`/`Counterexample`；negative probe 包含 `¬ Counterexample` |
| reviewer 审占位/审错文件 | `buildSeatRoot` R 用 `drafts.at(-1)`；R/V 不挂 Problem/TASK | R 用 `state.selected`；V/R 挂 public Problem/TASK；prompt 要求 exact statement/witness；双审 |
| 归档被覆盖 | 新 run 写进 `research/37` | 新输出根；`runV4Case` 拒已存在 `run.json`；`entrypoint.sh` 拒非空目录；不 commit |
| 把 37 与 29–34 混为一谈 | 把 37 的 process-only 说成 selection 假阴性，或把 29–34 的 gate-pass 当成 37 的候选 | 报告分开写：29–34 selection；37 target/prompt/check；不把 37 计入“已有完整候选” |

---

## 11. 未决问题 / 需要 coder 先做的小实验

1. **`AuditDecision.lean` 双 branch 单元测试**：用 synthetic `Problem`（`def Claim : Prop := True`，`def Counterexample : Prop := False`）分别提交 `theorem solution : Claim := trivial` 和 `theorem solution : Counterexample := ...`（第二个用可证的 synthetic counterexample），确认 `audit.json` 的 `target`/`branch` 正确；再提交 `Claim ∨ Counterexample` 和 `¬ Counterexample`，确认被拒。**预期**：两个正例 pass，两个错型 fail。
2. **`screen` 测试**：`by decide` 通过，`by native_decide` 被拒，`by sorry` 被拒，`axiom smoke` 被拒，额外 `import` 被拒；per-turn check 与 final gate 一致。**预期**：同一份文件在两个入口得到同一 reject/pass。
3. **`PathB`/`CountB` 的 `decide` 规模测试**：在 scratch 中为 n=4、m=4/6 的具体实例定义 `PathB`/`CountB`，证明 `Count = CountB`，用 `decide` 算 `126`/`558`；测编译时间和 `maxRecDepth`。**预期**：`decide` 在 kernel 可接受的时间/深度内；若不行，改用 `simp`/`norm_num` 表。
4. **`claim` 与 Lean type 的保真测试**：构造一个 claim 文字说 `126=126`、Lean 只证 `joins_symm` 的 artifact，确认 `addClaim` 不会把它标为 `local`；修正后要求 `lean_name`/type 匹配。**预期**：text-only claim 只能是 `draft`。
5. **gate-all-drafts / selection 测试**：用 scripted responses 先交一个 `theorem solution : True`（坏），再交一个正确的 `solution : Claim`（好）；确认 `state.selected` 选好文件，reviewer root 是 `selected`，不是最后一个 draft。**预期**：好文件被选中；坏文件保留在 `drafts` 作为首稿记录。
6. **`last_check` 反馈测试**：用 scripted 坏 fragment（例如自由变量 `decide`）→ 好 fragment；确认第二轮 prompt 的 `last_check` 带上第一轮 diagnostics。**预期**：模型（或 scripted 检查）能看到错误行。
7. **Counterexample witness checker 测试**：用 f1 的 C4（126=126，非反例）和 i1 的 K4−uv（558=558，非反例）跑 checker，确认它拒绝把两者当反例；再用一个 synthetic 小反例（如果构造得到）确认 checker 报 witness。**预期**：checker 与 Lean/手算一致；不硬编码 37 答案。
8. **reviewer 挂载测试**：R/V 的 seat root 是否含 `Problem.lean`/`TASK.md`；prompt 是否能读到 exact `Claim`/`Counterexample`；reviewer 能否指出 `Claim ∨ Counterexample` 不是 exact type。**预期**：可以；不再出现“public case files are not mounted”。
9. **fork decision arm（可选）**：如果要保留 fork，给 A/B 两个 branch 分别“proof”与“disproof”策略（同预算、同材料），但 prompt 必须中性；否则不要用 fork 做 decision，只做 material schedule。
10. **预算校准**：用 scripted 成功提交在 dry-run/smoke 中跑完整 selection/review/replay；再用真实模型跑一个 full decision arm（至少 40–72 研究回合）看是否能产出候选。**预期**：若 40–72 回合仍无候选，问题在模型/数学难度；若 21 回合无候选，不能据此断言不可解。

---

## 12. 对主线的建议（一句话版本）

先做 P0-1/2/3/4（decision adapter + dual-root audit + prompt/deliverable/last_check + check 语义），再做一个 fresh 的 decision run；不要先加预算或换模型，因为当前 gate/prompt/check 会在任何预算下把 37 压成 process-only。P1 的小规模 checker 只作为 controller-side 验证工具，不进入 blind seats；P1 的 claim/type 保真用于防止“总量/手算”被当成证明。最终以 `solution : Claim` 或 `solution : Counterexample` 的干净 kernel gate + 双审 + replay 为准；若没有，就诚实记 `incomplete`，不要记 `process-only`。

---

## 13. 附：本次 advisor 的独立小枚举（仅分析，不是答案注入）

- 方法：用公开 `Problem.lean` 的定义（`Edge`、`Vertex`、`Path`、`Joins`、`Valid`、`Choices`、`Linked`、`Count`）在 scratch shell 中写 Python 枚举；不写仓库文件，不进入 seat prompt。
- 结果：
  - n=2：1 个连通图；n=3：4 个；n=4：38 个；全部 T、全部 u,v；`same−cross` 最小值 0，无负值。
  - f1 的 C4：`Count false=126`、`Count true=126`（不是 119/126）。
  - i1 的 K4−uv：`Count false=558`、`Count true=558`（不是 374/544）；h1 的 `claim-artifact-h1-4` 也写 558=558。
  - 三角形 T={1}，u=0,v=2：`Count false=40`、`Count true=25`（与 i2 的 40/25 一致）。
  - n=5：12 个随机连通图 × 32 个 T，`same−cross` 最小值 0，无负值（样本，不是穷举）。
- 解释：这些结果只能说明“归档中的 f1/i1 反例是错的”“小规模没有反例”，不能证明 Claim，也不能替代 sealed 原题；它们支持“旧 run 的数学失败包含手算错误”，不支持“Claim 已经被证明”。

---

### Critical Files for Implementation

- `v4/scripts/target-case.ts`（decision target detection）
- `v4/scripts/case-gate.ts`（prepare/gate/negative branches）
- `v4/scripts/run-v4-case.ts`（prompt/submit/selection/review/result）
- `v4/src/verify/AuditCase.lean`（新增平行的 `AuditDecision.lean`）
- `v4/src/verify/common.ts`（`targets` receipt 与 source screen）

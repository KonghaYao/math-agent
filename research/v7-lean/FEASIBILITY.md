# v7 有效性的 Lean 形式化：调研、原型与可行性判断

- 日期：2026-12-17
- 对象：`math-agent-v6/v7/`（三层证明循环：自修 / 接力 / 重规划）
- 产物：`research/v7-lean/`（Lean 4.24.0，无 mathlib，无 `sorry`，无自定义 `axiom`）
- 方法：独立实现 → 独立对抗验证（三轮）；未使用 mathlib，未证明 TypeScript 实现 refinement。

## 结论

**部分可行，且分层差距很大：**

| 层 | 结论 | 说明 |
|---|---|---|
| 协议抽象模型不变量 | **可行，已完成原型** | 约 2,400 行 Lean 核心；独立验收 PASS；机器验证图、合并、锁卷、交接、重规划、预算、评审、贡献归因 |
| TypeScript 实现 → 模型 refinement | **低可行性** | 需要 TS/Node/SQLite/文件系统语义或可信提取；当前实现还有多处未强制规约；估计 6–24+ 人月且风险高 |
| Lean kernel / 检查器可靠性 | **只能作为信任假设** | 以 `GateSound` 前提表示，不写成 axiom；证明 kernel 自身不在范围内 |
| 身份、隔离、摘要、统计 | **不是定理** | 会话隔离、真实作者身份、摘要抗碰撞、盲审无侧信道、团队效果都是外部假设或经验命题 |

**一句话**：可以把 v7 的协议核心形式化并得到有意义的条件性安全定理，但不能说“v7 实现已被 Lean 证明有效”。当前 Lean 项目是协议模型原型，不是实现验证。

## 1. “v7 有效性”分解

| 类 | 命题 | 能否进 Lean |
|---|---|---|
| A | 图/计划良构：三节点顺序、依赖只向前、末节点 `Claim`、前两项不引用 `Claim`、反向可达 | 可（语法公式层） |
| B | 证明检查与归因：模块推导合成 `Claim`；有效边/消融；终审三票 | 可抽象建模；具体 Lean 检查器是信任边界 |
| C | 状态机：锁卷、单写入者、交接授权/释放/结算、重规划审批、失效闭包、预算不超支/幂等 | 可 |
| D | 评审与身份：审查员互异、作者回避、盲反审顺序 | 身份/隔离是假设；互异/摘要绑定可建模 |
| E | 实验/统计：团队是否优于单席、是否拓展边界 | 不是定理；预注册实验问题 |

## 2. Lean 项目内容（`research/v7-lean/`）

| 文件 | 行数 | 内容 |
|---|---:|---|
| `V7/Formula.lean` | 40 | 语法公式 `claim/truth/atom/imp/and/or`，`DecidableEq`，递归 `noClaim` |
| `V7/Graph.lean` | 272 | `Plan`（`goal : Node → Formula`、`shared`、`deps`、`digest`）、语法 `WF`、`diff`、下游闭包、`invalidated = 旧下游 ∪ 新下游`、三节点形状 |
| `V7/Proof.lean` | 140 | 抽象 `Kernel.Thm : Formula → Prop`（`mp`/`true_intro`/`and_intro`）、`merge_sound`、语义 `interp`/`interpKernel`、`GateSound` 信任接口 |
| `V7/Protocol.lean` | 509 | 阶段、状态、审批票（含 `planDigest`）、`ReplanValid`（根目标稳定、审批绑定、角色互异）、`Step`、锁卷/交接/重规划/关闭不变量 |
| `V7/Budget.lean` | 246 | 账本 `NodupKeys`/`WellFormed`、`reserve` 同键同额幂等/异额拒绝、上限保持、键唯一 |
| `V7/Review.lean` | 266 | 批次/终审票（含 reviewer）、`FinalPasses`、`FinalCheck` 接 `lockedDigest`、`FinalIndependence` 假设、live/贡献 |
| `V7/Fixtures.lean` | 934 | 正反例实例（非退化语义 kernel、坏图、根目标漂移、跨图审批、无 PlanBound 锁、过期摘要、账本冲突等） |
| `V7.lean` / `Axioms.lean` / `check.sh` / `README.md` | 363 | 汇总、214 项 `#print axioms`、容器编译、边界说明 |

验证（第三轮独立验收 PASS）：

- `bash check.sh` exit 0（容器内 Lean 4.24.0）。
- 无 `sorry` / 自定义 `axiom` / `native_decide` / `unsafe` / `Classical.choice`。
- 214 项公理检查：61 项无公理，153 项只用 `propext`/`Quot.sound`。
- 关键定理：`merge_sound`、`wf_three_shapes`、`invalidated` 闭包、`replan_invalidates_diff`、`root_goal_drift_impossible`、`approval_for_other_plan_impossible`、`lock_requires_plan_bound`、`replan_replay_impossible`、`final_pass_locked_digest`、`final_stale_locked_digest_impossible`、`reserve_conflict_rejected`、`final_requires_distinct_reviewers`、`cooperative_two_authors`。

### 关键设计教训（三轮修正）

1. 第一版用 `Prop` 直接当目标，`WF` 的 `goal 0 ≠ Claim` 在 factive kernel 下与模块证明矛盾——`merge_sound` 空真。
2. 第二版引入抽象 kernel 但仍用 `Prop` 目标，非空真只靠“证明一切”的退化 kernel。
3. 第三版把 `Formula` 语法与解释分离，`claim` 是构造子，`≠` 是语法不等；`interpKernel` 用非一致赋值给出非空真正例，空真消除。

## 3. 已证明的模型结论（示例）

- 三节点语法 `WF` 图只可能是链/分叉/三角三种；末节点反向可达所有节点。
- 模块证明（对依赖合取蕴含目标）在 `WF` 下可合成 `Kernel.Thm .claim`；`merge_sound` 有非退化语义实例。
- 失效集合 = 旧图下游 ∪ 新图下游；`diff` 节点必失效；共享变化全图失效。
- 锁卷要求候选批准 + `sourceDigest = plan.digest`；锁后仅 `close` 合法且 10 个字段不变。
- 交接要求旧 owner/lease 存在、授权、接受、旧租约释放、旧尝试结算、旧≠新，转移后单写者。
- 重规划要求根目标语法不变、审批票绑定旧摘要与 `planDigest`、票据一次消费、角色互异、新图 `WF`、失效集由计划差异计算；重放、根漂移、跨图审批均不可能。
- 账本同键同额幂等、同键异额拒绝、`used ≤ cap` 与键唯一保持。
- 终审三票 reviewer 两两不同、摘要等于 `lockedDigest = sourceDigest`；未锁定/过期摘要不可通过；作者回避由 `FinalIndependence` 显式假设表达。

## 4. 模型边界与未证内容

**信任边界（不是定理）**：
- Lean kernel/门控可靠性（`GateSound` 前提；`Thm` 不建模 Lean 语法/elaboration）。
- TypeScript 实现到 Lean 模型的 refinement（完全没有）。
- 真实身份/会话隔离/文件权限/Docker 边界/摘要抗碰撞/模型无跨席记忆。
- 真实删参编译诊断、真实票与数学用途对应、统计与因果效果。

**第三轮验收仍列出的模型缺口（已披露，未致 FAIL）**：
- 审批绑定的是 `Plan.digest` 数值，不绑定 Plan 内容；同 digest 不同内容可复用（未建模内容寻址/抗碰撞）。
- `owner = none` 时 `approver ≠ owner` 可绕过；`open` 状态无 owner 不变量。
- 失效节点不阻止锁卷（`invalidated` 与 `lock` 无联动）。
- `FinalCheck` 未接入 `close` 事件流；`close` 不要求终审通过。
- `WellFormed` 不约束 entries 金额与 `used` 求和。
- 若干“实质定理”实为构造子投影/定义展开，README 分类偏宽。

## 5. 代码–规约差距（若声称实现有效必须先补）

来自对 `v7/src/*.ts` 的只读调研：

- 审稿人与作者身份未显式检查；终审不给作者信息。
- 盲反审只保证载荷顺序，不保证无侧信道；按席文件视图未实现。
- 交接缺尝试级租约/停止/结算事件；单写入者依赖单驱动串行模型。
- 锁卷后 `note` 仍可写入；预算无结算/释放阶段、终审额度硬编码。
- `score` 与 `FinalVote` 信任控制器提供的票/交接标记。
- 共享定义“不含证明”只查顶层类型不是 `Prop`。
- 部分规约功能未实现（并行备选图、拒稿片段提取、自动消融、容器部署）。

## 6. 工作量估计与建议

- **协议模型原型**：已完成（约 2.4k 行 Lean，3 轮迭代）。继续补上述缺口（内容寻址绑定、owner 不变量、失效阻止锁卷、FinalCheck 接入 close）预计 **1–2 周**。
- **TS refinement**：**低可行性**；需要 TS/Node 语义或重写为可提取核心，6–24+ 人月，且仍留身份/隔离/kernel TCB。不建议当前投入。
- **现实中间档**：把 Lean 模型当**可执行规范/参考模型**，对 v7 TS 运行轨迹做差分测试与运行时断言；先修第 5 节的实现缺口；实验效果用预注册对照。
- **不要表述**为“v7 已整体验证”；正确表述是“v7 协议核心模型的关键不变量在显式信任假设下已机器验证”。

## 7. 复现

```bash
cd research/v7-lean
bash check.sh          # 需要镜像 math-exp:v4-pruned3（Lean 4.24.0）
```

期望：exit 0，214 项 `#print axioms`，无 `sorryAx`/自定义 axiom/`Classical.choice`。

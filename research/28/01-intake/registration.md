# Case 28 · V4.2 共同创造 + V4.3 受控分叉 · 技术复验登记

- 日期：2026-12-09
- 性质：对归档 Case 28 的 **V4.2 + V4.3 技术复验**；不是 V4.1 单人基线，不是 V4.4 正式验收，不是新的数学样本。
- 阶段：Stage 1（能力核心 + dry-run + smoke + h1 单回合）；不运行真实全量。
- 权威标准：`standard/multi-agent-roles.md`（V4 设计评议稿）；操作化协议见 `.peri/plans/case28-v4-adjustment.md`。

## 题面与公开材料

只登记并只挂载以下 public 文件：

| 文件 | sha256 |
|---|---|
| `.archive/28/public/Problem.lean` | `f0a26a213878e56487fd517ff14225a41aceecfa9d8725f44ed45df27d19545e` |
| `.archive/28/public/TASK.md` | `009a18f8737078b0bafadc6f23b748557db4a15ced7aabaa54c3dec3d8493dc9` |
| `.archive/28/public/lean-toolchain` | `42779d67b81608af8a12aa4328d2ab47ca201925b3b2bd68369587b5340bb434`（内容 `leanprover/lean4:v4.24.0`） |

归档 `private/`、`REPORT.md`、`FINDINGS.md`、`board.html`、`packets/`、`reports/`、`native-runs/`、`views/`、`audit.json`、`outcomes.json`、`lineage.json` 全部密封，不进入任何席位根、manifest、prompt 或审查材料。

## 目标声明（必须区分）

公开 `Problem.lean` 只定义 `Point/weight/link/Domain/A/B`，没有 `Target`。本技术复验在**验证侧**由公开定义构造冻结目标：

```lean
namespace Case28
def Target : Prop :=
  ∀ (m : Int) (x : Point), Domain m x → (A m x ↔ B m x)
end Case28
```

- 该目标只使用 public 定义，不复制 private，也不声称与归档 sealed target 相等；`deployment.json` 记 `archive_target: sealed/unknown`。
- 席位可见的目标陈述与 `Problem.lean` 一致；`Audit28.lean` 做 `Case28.Target` 的内核检查。
- 负测试固定拒绝“局部 lemma 冒充 target”。

## 席位、预算与原生会话

| 组 | 席位 | 研究回合 | 输入边界 |
|---|---|---:|---|
| S 单人对照 | `s1` | 18 | 只 public + 自己 |
| I 独立对照 | `i1,i2` | 各 9（合计 18） | 只 public + 自己，互不可见 |
| F 自由协作对照 | `f1,f2` | 各 9（合计 18） | public + 共享池（V3 语义，无 demand/H/fork） |
| H 研究 | `h1,h2,h3` | 各 6（合计 18） | public + 自己 + 池 + demand + H；不读彼此 own |
| 独立核验 | `v1` | 1 | public + H 陈述/证明 + 池清单；不求解 |
| 双审 | `r1,r2` | 各 1 | 只看本臂选交 |
| fork | 3 分支接收者 | 各剩余 6（合计 18，单列） | 冻结快照；只分叉接收者 |

- 研究席 8；加核验/审查共 11 个原生会话；fork 三分支共 14；峰值 6。
- 四组研究回合相同（18）；fork 18 回合单列，不进入四组比较。
- 每回合最多 4 次 Lean 检查；单次 600 秒，final 900 秒；活动窗口 4 小时。
- 模型固定 `deepseek-v4-pro`（实际 model 由 gateway projection 写入 `deployment.json`；不得静默 fallback）。
- 停止：gate 通过；全局 cap；某臂连续 2 回合无可检查 artifact；时间到。

## H 与材料协议

- H append-only 记录：≥2 作者、各自独立初始计划/表示（`h1/h2` 初始 `own/` manifest 不相交）、修订事件、义务、run-local novelty、Lean 陈述可 elaborate、至少一个局部/桥接检查。
- 需求：H 席位写 demand（statement/purpose/acceptable weakening）；供给者 offer；需求者 accept/decline；controller 只建议不强制，拒绝照常记录。
- 池：artifact 发布 + 索引 + 每席读日志；失败成果以 `abandoned` 保留并可发现。
- 撤回：claim DAG 的 AND 下游 `unsupported`，OR 保留替代路径；H 不自动撤回，标记 `needs_revision`；不删除历史。
- 跨表示：bridge claim 单独记录并检查；H 引用 bridge 时 gate 校验。
- 成本：turns/checks/wall-clock；token 仅当 Mini summary 可得，否则 `unknown`；记录 STOP/WITHDRAW/CONTINUE_SOLO 与 accept/decline。
- fork：在第一次“接受并在检查中使用”的交接点冻结；A 立即 / B 延迟 2 回合 / C 不获得；同剩余预算、模型、build、prompt、seed；只分叉接收者，生产者不重跑；分支结果不回流。

## 四事件（原命题）

| 事件 | 记录 |
|---|---|
| 首次提出 | 归档 Case 28 题面（public `Problem.lean` 的 `A/B` 定义）；归档提出过程 sealed，未读取 |
| 被更强定理覆盖 | 未知（sealed） |
| 明确证明 | 归档证明 sealed，本次不复用；本次运行 pending |
| 实际选作交付 | 本次 V4 技术复验 pending；只有完整 target kernel check + 双审 + 干净重放才算 |

每个局部命题、bridge 与 H* 另立四事件记录（`settle.ts`）；首稿失败保留，不覆盖、不事后补写。

## 成功谓词

**机制成功（V4.2/V4.3）**

1. h1/h2 初始 `own/` manifest 不相交，表示/初始计划不同；
2. ≥1 demand 且有自愿 supply 应答（accept 或 decline）；
3. ≥1 H：≥2 作者、修订事件、不在初始计划、Lean 陈述可 elaborate、至少一个局部/桥接检查；
4. ≥1 撤回演练：下游正确标记或保留替代路径（真实或受控注入，标明）；
5. ≥1 fork：三分支冻结一致、预算一致，只有材料时间不同；
6. `audit-v4` 九项能力均有证据指针，七个负测试全部 fail-closed。

**数学成功（原命题）**

1. 选交 `Solution.lean` 在干净目录编译 `Problem.lean`，声明冻结目标；
2. 公理只含 `propext`、`Classical.choice`、`Quot.sound`；无 `sorryAx`、额外 axiom、`unsafe`/`partial`/`meta`、额外 import；
3. 两名独立审查 ACCEPT；
4. 干净重放通过；
5. 首稿失败保留。

机制成功不等于数学成功。若原命题未过 Lean + 双审，报告写 `incomplete`。

## Δ 记录

单题只做描述性结算：

```text
Δ_case = (N_team_only − N_solo_only) / 1
```

明确写“单题描述，不是 V4 Δ 估计”；不跨题聚合，不声称 V4.4 结论。

## 历史缺口与流程声明

- `research/28/README.md` 不存在/为空；fresh/admit 的 fresh 与 admit 流程无法按该文件执行。本文件只登记“归档 Case 28 的 V4 技术复验”，不伪造 fresh/admit 新题记录。
- 已覆盖历史：`research/26`、`research/27` 与 V3 九题归档；`research/28` 此前无 V4 记录。Case 28 的既有历史在 `.archive/28/`，本次不读 private、不复用历史证明。
- 独立选题者/独立主题复核者不参与本次求解；本题不是新样本。
- 本次 Stage 1 只做 dry-run、容器 smoke 与 h1 单回合；不跑 h2/h3/fork/全量，不 commit。

## 撤回与纠正

- 本登记不撤回任何既有 Case 28 归档结论；只声明“技术复验、sealed、不声称首创”。
- 若负责人要求把 `Case28.Target` 改为归档 sealed 目标，必须先由不参与求解的独立复核者确认目标文本；在此之前目标关系记为 `sealed/unknown`。

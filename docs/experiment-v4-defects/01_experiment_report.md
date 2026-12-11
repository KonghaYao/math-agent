# 实验 1：V4 架构 + 科学证据缺陷审计

## 基本信息

- 日期：2026-12-10（数据截至 `2026-12-09T23:21:09Z`，见 `research/v4-sweep/sweep-summary.json`）
- 角色：experiment-driven-research 执行 subagent，只读审计；第 1 轮 / 共 2 轮
- 主题：V4 架构 + 本轮 V4 sweep 的科学证据缺陷；第 2 轮再做过程与代码/框架
- 运行底座：Peri Swarm Mini 公开接口；单容器/case；镜像 `math-exp:v4-sweep`（patch layer，基础镜像 `math-exp:case28-v4`，不是 clean build）；Lean 4.24.0；模型 `deepseek-flash`；顺序 MCP；峰值并发 6
- Swarm 规模：10 个 case（28–37）；每 case 8 个研究席（S1 + I2 + F2 + H3）+ 1 verifier + 2 reviewers + 3 个 fork 分支；名义 14 席/case
- 人数口径：80 个研究席次、30 个支持席次、30 个 fork 分支席次，合计 140 个名义席次；这里的人数是 agent 实例/席次，不是人类参与者
- 协作模式：host 串行 `docker run`；每 case 独立容器、独立命名卷；研究席以峰值 6 并发；fork 三支并发；报告由 `report-v4-sweep.ts` 离线生成，self-contained
- 原始数据：258 原生会话、284 turns、223 Lean checks；0 strict proof；8 incomplete；2 process-only；H/demand/bridge/撤回均为 0
- 证据边界：只读 public；未读 `.archive/*/private`、REPORT/FINDINGS/board/packets、密钥/凭据；未跑 Docker/模型/新 Lean 实验；未修改代码、标准、V4 docs 或 core-log；本报告是唯一写入
- 历史缺口：`research/28/README.md` 不存在（`v4/scripts/run-v4-case.ts:1106` 自述），fresh 与 admit 流程无法按该文件执行；Case 28–37 是 archived 技术复验，不是新数学样本，不满足 V4.4 的密封新题要求
- 研究问题：V4 架构、任务过程、代码/框架、科学证据/涌现。第 1 轮回答 RQ1 与 RQ4；RQ2/RQ3 留给第 2 轮
- 本轮 H1：`not_proven` 是设计可操作化、测量、实现、预算/模型、任务/目标多因素混合；V4 核心未被证伪，但当前证据不足以支撑“智能涌现”；V4 架构存在可列出的设计/测量/治理/评估缺陷

## 实验方法

1. **Claims inventory**：把 V4 设计与标准中的核心主张拆成 18 条：独立表示、demand、局部发现、跨表示 bridge、H 共创、证据依赖/撤回、协作成本、反事实、Δ、V4.1–V4.4、S/I/F/H、成功谓词、盲边界、角色/权限/材料、架构质量。
2. **证据映射**：逐条映射到 `standard/multi-agent-roles.md`、`standard/architecture.md`、`docs/core-log/entries/015-v4-sweep.md`、`docs/VERSION.md`、`research/v4-sweep/REPORT.html`、`sweep-summary.json`、`PREFLIGHT.md`；10 个 case 的 `run.json`、`case.json`、`deployment.json`、`04-output/data/{checks,capability,settlement,evidence}.json`；原始 `02-run/{responses,work,selected,forks,seats,03-review}`。
3. **代码接口核对**：只读 `v4/src/lab/coop/*`、`run-v4-case.ts`、`run-case28-v4.ts`、`case-gate.ts`、`target-case.ts`、`lean-audit.ts`、`report-v4-sweep.ts`、`sweep-v4.sh`、`v4/tests/tools/v4case.test.ts`，核对“记录了什么”和“实际检查了什么”。
4. **缺陷分类**：设计可操作化、测量、治理、评估四类；每条给证据、严重度、根因、影响、修复/实验。
5. **混杂分析**：区分“机制未触发”与“架构被证伪”；把实现桩、预算/模型、任务/目标、先验知识、verifier/reviewer/fork 骨架、patch build、Case 28 假目标列为竞争解释。
6. **可证伪实验**：为每个竞争解释设计最小干预实验，给指标、成功/失败判据、样本与代价；不把“再堆量”当实验。
7. **报告规则**：事实、推断、未知分栏；首稿失败不覆盖；不选择性报告；不把 `not_proven` 或“V4 优秀”当已证；缺测写未知。本轮没有独立 verifier 复核本报告，只有执行者内部交叉核对，故报告状态为 `DONE_WITH_CONCERNS`。

## 原始数据（关键数据表/证据指针）

### 2.1 10 case 总表

数据源：各 case `run.json`、`case.json`、`04-output/data/checks.json`、`04-output/data/evidence.json`；`REPORT.html` §执行摘要。

| case | 目标 | 结果 | 会话 | turns | checks | H | demand | bridge | 撤回 | 候选检查* | fork 解出 | gate |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| 28 | process-only | process-only | 29 | 33 | 42 | 0 | 0 | 0 | 0 | 0 | — | process-only |
| 29 | root `Target` | incomplete | 30 | 33 | 21 | 0 | 0 | 0 | 0 | 4 | — | fail: begin with `import Problem` |
| 30 | root `Target` | incomplete | 27 | 32 | 16 | 0 | 0 | 0 | 0 | 1 | A | fail: begin with `import Problem` |
| 31 | root `Target` | incomplete | 30 | 33 | 19 | 0 | 0 | 0 | 0 | 2 | C | fail: begin with `import Problem` |
| 32 | root `Target` | incomplete | 21 | 24 | 16 | 0 | 0 | 0 | 0 | 1 | — | fail: begin with `import Problem` |
| 33 | root `Target` | incomplete | 21 | 24 | 13 | 0 | 0 | 0 | 0 | 1 | — | fail: begin with `import Problem` |
| 34 | root `Target` | incomplete | 21 | 24 | 12 | 0 | 0 | 0 | 0 | 2 | — | fail: begin with `import Problem` |
| 35 | root `Target` | incomplete | 28 | 30 | 43 | 0 | 0 | 0 | 0 | 0 | — | 无 selected（no submission） |
| 36 | root `Target` | incomplete | 21 | 21 | 16 | 0 | 0 | 0 | 0 | 0 | — | 无 selected（no submission） |
| 37 | process-only | process-only | 30 | 30 | 25 | 0 | 0 | 0 | 0 | 0 | — | process-only |
| **合计** | | **0 proof / 8 incomplete / 2 process-only** | **258** | **284** | **223** | **0** | **0** | **0** | **0** | **11** | **2 branches** | |

\* “候选检查”指 `02-run/work/<seat>/turns/<n>/check-*/check.json` 同时满足 `pass=true`、`solutionTypeOk=true`、`axiomsOk=true` 的检查实例；这是 `auditWork` 的严格字段，但不是最终 `gateV4Case` + 双审 + replay 的 strict proof。11 个是检查实例，不保证是 11 个互不相同的证明。

### 2.2 0 proof 与“已有候选证明”的分离

strict proof 的定义见 `standard/architecture.md:90`、`standard/experiment-lifecycle.md:39` 和 `v4/src/lab/coop/settle.ts:137-147`：完整原题目标 + kernel gate + 两票语义审查 + 干净重放。按此定义，本轮 **0/10**；这不是争议。

但本轮并非“没有产生可检验的证明候选”：

| case | 候选检查（实例） | 关键字段 | 最终 selected | strict 结果 |
|---|---|---|---|---:|
| 29 | `h1/turns/3/check-1`、`s1/turns/4/check-1`、`s1/turns/2/check-1`、`s1/turns/2/check-3` | `pass=true`、`solutionTypeOk=true`、`axioms=[]` | `s1-000004.lean`，内容仅 `solution` | fail: begin with `import Problem` |
| 30 | `h1/turns/3/check-1` | `solutionTypeOk=true`、axioms=`[propext, Classical.choice, Quot.sound]` | `s1-000004.lean`，内容仅 `solution` | fail: begin with `import Problem` |
| 31 | `h1/turns/3/check-1`、`h3/turns/3/check-1` | `solutionTypeOk=true`、axioms 白名单内 | `s1-000004.lean`，内容仅 `solution` | fail: begin with `import Problem` |
| 32 | `s1/turns/4/check-1` | `solutionTypeOk=true`、axioms 白名单内 | `s1-000004.lean` | fail: begin with `import Problem` |
| 33 | `h2/turns/3/check-1` | `solutionTypeOk=true`、axioms 白名单内 | `s1-000004.lean` | fail: begin with `import Problem` |
| 34 | `h3/turns/3/check-1`、`s1/turns/4/check-1` | `solutionTypeOk=true`、axioms 白名单内 | `h2-000003.lean`，内容仅 `solution` | fail: begin with `import Problem` |

完整 kernel gate 另有两个分支通过：

| case / 分支 | 门 | 证据 |
|---|---|---|
| 30 / fork A | `gateV4Case` pass，`AuditCase.lean` 生成 `audit.json` | `research/30/02-run/forks/A/gate/check/grade.json`：`pass:true`；`audit.json`：`root=Submission/solution`, `target=Problem/Target`, axioms=`Classical.choice, propext, Quot.sound` |
| 31 / fork C | `gateV4Case` pass | `research/31/02-run/forks/C/gate/check/grade.json`：`pass:true` |

这两个分支是 **kernel gate 通过** 的证明候选；它们仍未进入双审/replay，因此不能记 strict proof。它们至少证明：本轮任务对 `deepseek-flash` 并非不可解。

### 2.3 Case 29 的“证明已产生但未被选中”链

这是本轮最关键的单条证据链：

| 层 | 实际内容 | 证据 |
|---|---|---|
| 模型回复 | `action=SUBMIT`；顶层 `lean` 是 1661 字符的完整 Lean 证明；`submit.solution` 仅写 `"solution"` | `research/29/02-run/responses/h1/000003.json`：keys `action, notes, lean, submit`；`submit.solution="solution"` |
| 控制器检查 | 同一轮的 `lean` 被写入 `check-1/Work.lean`，`check.json`：`compiled=true`、`hasSolution=true`、`solutionTypeOk=true`、`axioms=[]`、`pass=true`、`Audit.lean exit=0`，诊断含 `'solution' does not depend on any axioms` | `research/29/02-run/work/h1/turns/3/check-1/check.json`、`Work.lean` |
| 控制器选交 | 只读 `decision.submit.solution`，写入 `selected/h1-000003.lean`，内容为 `solution` | `v4/scripts/run-v4-case.ts:567-575`；`research/29/02-run/selected/h1-000003.lean` |
| 最终选择 | 取 `state.drafts.at(-1)`，即最后一个 SUBMIT，而不是通过 gate 的最佳 SUBMIT | `v4/scripts/run-v4-case.ts:763-764`；`research/29/02-run/selected/s1-000004.lean` 内容为 `solution` |
| 最终 gate | `Error: begin with import Problem` | `research/29/case.json.gate`；`REPORT.html` §Case 29 |

```mermaid
flowchart LR
  A["模型 SUBMIT"] --> B["顶层 lean：完整证明"]
  A --> C["submit.solution：'solution'"]
  B --> D["check-1：pass, solutionTypeOk, axioms=[]"]
  C --> E["selected/h1-000003.lean：'solution'"]
  E --> F["只取最后一个 draft"]
  F --> G["gate: begin with import Problem"]
  D -. "未进入 selected" .-> F
```

同一模式在 Case 30–34 重复。Case 30 的 `f1` 顶层 `lean` 是 3230 字符的完整 CBS 证明片段，`submit.solution` 只有一行 `theorem cantor_bernstein_target : Target (complete proof in the lean fragment)`；`s1-000002.lean` 本身是 3171 字符、含 `theorem target : Target` 的证明文件，但最终 `selected/s1-000004.lean` 只有 `solution`。Case 31 的 `h1-000003.lean` 本身是 4163 字符、以 `import Problem` 开头且含 `theorem solution : Target` 的证明文件，但它不是最后一个 draft，最终被 `s1-000004.lean` 覆盖。

### 2.4 根名不匹配

在 V4 sweep 的 main-run `02-run/selected/*.lean` 中（46 个 SUBMIT 文件；不含 fork）：

- 29 个文件没有声明任何 `theorem ... : Target`；
- 17 个文件至少声明一个 `Target` 定理，但只有 4 个使用 gate 要求的根名 `solution`；
- 其他根名包括 `target` 7、`target_proof` 5、`main` 1、`cantor_bernstein_target` 1（同一文件可能含多个 `Target` 定理，故计数为声明数）。

gate 的 `Submission/solution` 与 `target` 固定见 `v4/scripts/case-gate.ts:97-101`、`v4/src/verify/AuditCase.lean:18-27`；任务文本要求 `theorem solution : Target`。但 per-turn prompt 的 `reply` schema（`v4/scripts/run-v4-case.ts:308`）没有重复根名要求，且从 turn 2 起 `TASK.md` 不再挂载（`run-v4-case.ts:275`），模型很容易在最终提交时改用 `target` 或 `target_proof`。

统计口径：遍历 `research/28/v4-sweep/02-run/selected/*.lean` 与 `research/29..37/02-run/selected/*.lean`（不包含 fork），对每个文件用正则 `theorem\s+([A-Za-z_][\w']*)\s*:\s*Target` 匹配；46 个文件、29 个无匹配、17 个至少一个匹配；匹配到的声明名为 `target` 7、`target_proof` 5、`solution` 4、`main` 1、`cantor_bernstein_target` 1（同一文件可有多个声明）。候选检查统计口径：遍历 `research/28/v4-sweep/02-run/work/*/turns/*/check-*/check.json` 与 `research/29..37/02-run/work/*/turns/*/check-*/check.json`，计 `pass=true && solutionTypeOk=true && axiomsOk=true`；共 11 个实例。

### 2.5 H / demand / bridge / 撤回 = 0

10 个 case 的 `04-output/data/evidence.json` 与 `04-output/data/capability.json`：

| 机制 | 观测 | 证据 |
|---|---|---|
| H 记录 | 0 | 各 case `evidence.hs=[]`；`capability.H_cocreation` 均为 `no H record` |
| demand / supply / suggestion | 0 / 0 / 0 | 各 case `capability.demand_channel`：`demands=0 supplies=0 suggestions=0` |
| bridge claim | 0 | 各 case `claims.claims` 只有 `lemma`，没有 `kind=bridge` |
| 撤回 | 0 | 各 case `claims.events` 只有 `add`，没有 `retract` |

原始 responses 的 `action` 分布只有 `PLAN`、`PUBLISH`、`SUBMIT`、`MORE`；没有 `DEMAND`、`OFFER`、`RESPOND`、`PROPOSE_H`、`AMEND_H`、`ACCEPT_H`、`RETRACT`、`STOP`、`WITHDRAW`、`CONTINUE_SOLO`。这不是“H 被创建后失败”，而是 **V4 特有动作从未被尝试**。

### 2.6 fork / handoff 的实际内容

| case | fork | 首个 handoff | 首个 artifact | 分支结果 | A−C (solved/turns/checks) |
|---|---|---|---|---|---:|
| 28 | 有 | f1 → f2 | `artifact-f1-2`，15 B，内容仅 `import Problem` | A/B/C 均未解出 | 0/0/-1 |
| 29 | 有 | s1 → h1 | `artifact-s1-1`，15 B，内容仅 `import Problem` | A/B/C 均未解出 | 0/0/0 |
| 30 | 有 | h1 → i1 | `artifact-h1-1`，非空 | A 解出，B/C 未 | 1/2/2 |
| 31 | 有 | s1 → h1 | `artifact-s1-1`，非空 | C 解出，A/B 未 | -1/0/0 |
| 32 | 无 | — | — | — | — |
| 33 | 无 | — | — | — | — |
| 34 | 无 | — | — | — | — |
| 35 | 有 | s1 → h1 | `artifact-s1-7`，15 B，内容仅 `import Problem` | A/B/C 均未解出 | 0/-1/-4 |
| 36 | 无 | — | — | — | — |
| 37 | 有 | h3 → s1 | `artifact-h3-9`，非空 | A/B/C 均未解出 | 0/0/-2 |

Case 28 的 42 条 handoff 中有 33 条的 `artifact_sha` 是 `162623f4...`，即 `sha256("import Problem\n")`；Case 29、35 的 fork 触发点也是这个空文件。详见 `research/28/v4-sweep/04-output/data/evidence.json`、`research/29/.../evidence.json`、`research/35/.../evidence.json`，以及对应的 `02-run/pool/materials/*.lean`（15 B）。

### 2.7 审查与 verifier

| case | r1 | r2 | verifier | 最终 |
|---|---|---|---|---|
| 28 | REJECT | REJECT | ACCEPT（process-only 摘要） | process-only |
| 29 | REJECT | REJECT | REJECT | incomplete |
| 30 | REJECT | REJECT | REJECT | incomplete |
| 31 | REJECT | REJECT | **ACCEPT（用 pool artifact 替代 selected）** | incomplete |
| 32 | REJECT | REJECT | REJECT | incomplete |
| 33 | REJECT | REJECT | REJECT | incomplete |
| 34 | REJECT | REJECT | **ACCEPT（用 pool artifact 替代 selected）** | incomplete |
| 35 | 无 | 无 | 无 | incomplete |
| 36 | 无 | 无 | 无 | incomplete |
| 37 | 无 | 无 | 无 | process-only |

`REPORT.html` 的 per-case 行写“reviews：none”，容易被读成“没有审查”；实际上 28–34 都有两票 REJECT，31/34 还有 verifier ACCEPT。`reviews: none` 只表示 `state.selected.target.reviews` 里没有 ACCEPT（`run-v4-case.ts:796-798`），不是“没有审查发生”。

### 2.8 Case 28 full 与 h1 反例

- `research/28/02-run/run.json`：`mechanism:false, mathematics:false, incomplete:true`；预算 S/I/F/H 各 18；实际研究回合 8/6/9/9/9/4/6（至少 7 个席位的 ledger 可见）。
- `research/28/02-run/deployment.json`：`target:"Case28.Target"`；`archive_target:"sealed/unknown"`。
- `research/28/01-intake/h1-fix-report.md:16`：h1 的 PLAN 断言 `Case28.Target` 为假，反例 `m=9, x=(3,0,0,0)`；控制器侧 Lean 4.24.0 独立复算通过 `¬ Case28.Target`（仅 `propext`）。
- `research/28/smoke-h1/exp28-h1-flash-seq-20261209T112545Z/work/h1/turns/1/counterexample/result.json`：`claim:"¬ Case28.Target"`、`counterexample:{"m":9,"x":[3,0,0,0]}`、`exit:0`、`axioms:["propext"]`、`scope:"partial-check-counterexample"`。
- 因此 `28/02-run` 的 full 是一个**已知假目标上的压力测试**，不能作为 V4 正例；`28/v4-sweep` 改走 process-only 是正确的止损，但也意味着 Case 28 不提供正向证据。

### 2.9 报告与 core-log 的口径不一致

- `research/v4-sweep/REPORT.html` §涌现判断（约 line 865）：**本轮判定 `partial`**；分布 observed 0 / partial 1 / not_proven 9。
- `docs/core-log/entries/015-v4-sweep.md:11-13`：报告判定涌现 `not_proven`；8 incomplete / 2 process-only；H/demand/bridge/撤回 0。
- `docs/VERSION.md:5`：`涌现 not_proven`。

同一轮 sweep，报告页写 `partial`，核心日志/版本页写 `not_proven`。这不是措辞差异：`partial` 来自 Case 35 一个 case 的“部分机制片段”，而 `not_proven` 是全局判断；两者没有在同一口径下对齐。

## 分析结果

### 3.1 Claims × Evidence

状态口径：**支持** = 数据满足主张；**部分支持** = 只满足较弱/局部版本；**不支持** = 数据与主张相反；**未测** = 没有可检验的观测；**不可判定** = 观测存在但测量无效。

| # | V4 主张 | 本轮观测 | 状态 | 关键证据/说明 |
|---:|---|---|---|---|
| 1 | 独立表示：研究者形成并保持不同的问题理解 | `independent_inputs` 9/10；仅检查 h1/h2 的 initial manifest/plan；Case 30 因 h1 缺 plan 失败 | **部分支持 / 未测长期性** | `audit.ts:94-109`；`seats.ts:142-145`；只证明“初始 own 空间不相交 + 初始 plan 不同”，没有测后续是否收敛；Case 30 的失败是 parse_error，不是独立性缺失 |
| 2 | demand：研究者可公开表达需求，供给者回应，拒绝有效 | demands/supplies/suggestions = 0；无任何 DEMAND/OFFER/RESPOND | **未测 / 结构性受限** | 仅 H 席有 demand 目录（`run-v4-case.ts:330-333`）；`demandEvidence` 还要求 supply 来自 H 席（`demand.ts:128`）；F/S/I 没有通道；“所有研究者可 demand”的设计未实现 |
| 3 | 局部发现：失败/放弃的 artifact 可被他人发现并转化为能力 | `local_discovery` 仅 Case 35 pass；该失败 artifact 是 15 B 的 `import Problem`；无 H/claim 进入 | **弱支持 / 未测下游** | `audit.ts:117-123` 只要求“有失败 artifact 且被读”，不要求不同席、不要求进入 H/claim；`research/35/02-run/pool/materials/artifact-i1-1.lean` 15 B；`h1.read-log.jsonl` 读取它 |
| 4 | 跨表示：不同表示由 checked bridge 连接，并被 H 引用 | bridge claims = 0；`cross_representation` 0/10 | **未测** | 没有 bridge 尝试；`audit.ts:126-131` 的“checked”也只是 local check（编译）而非语义连接 |
| 5 | H 共创：≥2 作者、修订、run-local novelty、checked obligation、进入最终 proof | H = 0；`H_cocreation` 0/10 | **未测** | 没有 H 尝试；设计前提（两个不完整结果不能组合）没有在本轮任务中实例化 |
| 6 | 证据依赖：撤回沿 AND/OR 传播，保留替代路径 | 撤回 = 0；`evidence_dependency` 0/10 | **未测** | 代码有 `claims.ts`，但本轮没有 RETRACT；Case 28 V4 有 2 个带依赖 claim，但没有撤回 |
| 7 | 协作成本：可拒绝、退出、独研，成本可见 | `collaboration_cost` 6/10；80 个 seat 中 48 个 token unknown；fork token 全 unknown | **部分可观测 / 不支持成本结论** | `audit.ts:160-172` 的 pass 条件是 `equal` 或 `sweep` + 任一 handoff/exit + token source 非 unknown；这不是成本比较；`REPORT.html` 汇总“48 个 seat 为 unknown” |
| 8 | 反事实：在真实交接点冻结，A/B/C 只差材料时间，比较结果与成本 | 6/10 结构 pass；Case 28/29/35 的 fork 触发于 15 B 空 artifact；Case 31 C（无材料）解出而 A 未解 | **结构跑通 / 效度不支持** | `run-v4-case.ts:442-447` 的 handoff 由文本 mention/notes 触发；`fork.ts:106-132` 只校验结构；`REPORT` 的 `forkObserved` 只看结构（`report-v4-sweep.ts:143-145`） |
| 9 | Δ：团队净增益 / 全部题目 | 10 case 的 `delta_case=0`；`delta` capability 10/10 pass | **未测 / 不可判定** | `run-v4-case.ts:942,949` 硬编码 `solvedS:false`；`settle.ts:105-116` 的 denominator 固定 1；`audit.ts:187-190` 只检查结构；没有 S 评估、没有跨题聚合 |
| 10 | V4.1：强单人基线 + 有区分度题库 | 未运行 4 个新题族 × 21 席；S 只是 1 席 × 4 turns | **未测** | `standard/multi-agent-roles.md:207-223`；`SWEEP_CONFIG`（`seats.ts:50-61`） |
| 11 | V4.2：共同创造新的中间命题 | 0 H；任务多为标准定理，单人/单席可在 3–4 turns 内给出候选证明 | **未观察到 / 任务不满足前提** | `standard/multi-agent-roles.md:225-237`；Case 29/30 的候选检查；Case 30 fork A 解出 |
| 12 | V4.3：一次合作的价值 | 6 个 fork 结构跑通；交接点多为空 artifact/mention-only；A−C 方向不一致 | **结构跑通 / 效度不支持** | 同上；Case 30 A 解出、Case 31 C 解出；n=1 |
| 13 | V4.4：四组同题、等资源、30 名义席、密封新题 | 未运行；本轮 8 研究席 + 3 支持 + 3 fork，预算 4/4/4/9，archived 题 | **未测** | `standard/multi-agent-roles.md:265-286`；`REPORT.html` §限制；`docs/core-log/entries/015-v4-sweep.md:17` |
| 14 | S/I/F/H 对照 | S1/I2/F2/H3；研究预算 S4/I4/F4/H9；flash；archived | **不支持作为对照** | `seats.ts:50-61`；`SWEEP_CONFIG.balanced=false`；`REPORT.html` 明说 unequal budgets |
| 15 | 成功谓词：完整原题 + kernel + 双审 + replay | 实现存在；0/10 达成；但候选证明被 selection 丢弃 | **实现 / 0 达成 / 测量有假阴性** | `settle.ts:137-147`；`architecture.md:90`；`run-v4-case.ts:952-954` |
| 16 | 盲边界：盲组不看 private/历史证明/评分目标 | 只挂 public；`promptLeak` 负探针通过；但 archived 标准定理可被模型识别（Newman/CBS），无 prior-knowledge 控制 | **部分支持 / 污染未控** | `case-gate.ts:39-70`；`promptLeak`（`audit.ts:69-80`）；Case 29/30 notes 明确识别定理 |
| 17 | 角色/权限/材料：审查有原题、gate 不看审查、verifier 独立 | reviewers 的 root 含 `grade.json`，r1/r2 明确引用；reviewers 不挂载 Problem/TASK；verifier 不被计入 success，且 31/34 用 pool artifact 替代 selected | **有缺陷** | `run-v4-case.ts:374-381,780`；`reviews/r1.json`；`verifier.json`（31/34）；`standard/architecture.md:64-65,83` |
| 18 | 架构质量“好/优秀” | 报告生成器无条件写出 | **不支持** | `report-v4-sweep.ts:312` 是硬编码句子，不是任何 rubric 的输出 |

### 3.2 Defect table

严重度：Critical = 直接使本轮核心结论无效；High = 使某一类证据/治理失效；Medium = 显著削弱解释力或可复现性；Low = 报告/语义问题。

| ID | 类别 | 严重度 | 缺陷 | 证据 | 根因 | 影响 | 修复 / 实验 |
|---|---|---|---|---|---|---|---|
| D01 | 实现/选择 | Critical | `SUBMIT` 只读 `submit.solution`，忽略同轮顶层 `lean`；完整证明留在 `lean` 时被判为“未提交” | `run-v4-case.ts:567-575`；`responses/h1/000003.json`；`selected/h1-000003.lean`；`check-1/check.json` | 协议解析不兼容 | 至少 6/8 positive case 有候选证明却 0 strict proof；0 proof 不能解释为模型不能证明 | E1：接受顶层 `lean` 作为 `submit.solution` 的回退；对每个候选做 gate |
| D02 | 实现/选择 | Critical | 最终 `selected` 取 `state.drafts.at(-1)`，不是通过 gate 的最佳 draft；gate/review 只针对最后一个 | `run-v4-case.ts:763-764,923-926`；`settle.ts:97-103` | 控制器自动“最后提交即选交”，没有 selector | 后到的 placeholder 覆盖先前有效证明 | E1：对所有 draft 跑 gate；按预登记规则选“最佳通过者”；记录 selector 与理由 |
| D03 | 协议/任务 | High | gate 要求根名 `solution`，但 per-turn prompt 不重复该要求；46 个 main-run SUBMIT 文件中 29 个没有 `Target` 定理，17 个有 `Target` 的文件里仅 4 个用 `solution` | `case-gate.ts:97-101`；`AuditCase.lean:18-27`；`run-v4-case.ts:308`；static glob | 任务文本与 JSON schema 不一致 | 数学正确但根名不同的证明被拒 | E1：在 schema 中显式要求 `theorem solution : Target`；或 gate 支持预登记别名 |
| D04 | 测量/Δ | Critical | `deltaCase(false, ...)` 硬编码 S=false；`delta` capability 只检查结构；没有 S 评估、没有跨题聚合 | `run-v4-case.ts:942,949`；`settle.ts:105-116`；`audit.ts:187-190` | Δ 未实现 | “delta pass 10/10”无信息量；N_solo_only 永远 0 | E5：S/H 各自评估，等预算，真实成功谓词；跨题聚合 |
| D05 | 测量/反事实 | Critical | handoff 由文本 mention/notes 触发；空 `import Problem\n` artifact 也算 `used_in_check`；fork 可建在空 artifact 上 | `run-v4-case.ts:442-447`；`evidence.json` handoffs；15 B artifact 文件 | 依赖检测不是证明依赖 | Case 28/29/35 的 fork 无效；反事实结论不可用 | E4：以 import/证明项/声明依赖记录 handoff；禁止空 artifact 触发 |
| D06 | 测量/反事实 | High | `forkObserved` 只看结构，不看 A−C 方向/效应；Case 31 C 解出、A 未解仍 `observed` | `report-v4-sweep.ts:143-145`；Case 31 fork results | 判据是结构不是因果 | “counterfactual pass 6/10”误导 | E4：加入方向、效应量、CI；A/C 都解出或都未解时判“无信息” |
| D07 | 设计/H | High | H gate 接受 controller 自动添加的 `h-statement-elaborates` 义务；作者可 `ACCEPT_H` 自接受；`novelty` 默认 `sealed` | `run-v4-case.ts:537-549,558-560,512-514`；`cocreate.ts:105-115` | 门槛可被语法满足 | H 可能出现假阳性；H 的数学义务未被强制 | E2：要求独立数学 obligation；禁止作者自接受；novelty 由独立检查 |
| D08 | 设计/H | High | `source_goals` 只查席位不查 `statement_sha`；`incompatibility` 只查非空；bridge 只查编译 | `cocreate.ts:86-92`；`audit.ts:126-131` | 语义未校验 | H/bridge 的“共同创造”可被文字满足 | E2/E4：核对 source goal hash、表示差异、bridge 语义 |
| D09 | 设计/治理 | Medium | demand 仅 H 席；F/S/I 没有 demand 目录；supply 也只 H；controller `suggest` 未使用 | `demand.ts:52-55,120-133`；`run-v4-case.ts:330-333,168-171` | 权限收窄/实现未完成 | “所有研究者可 demand”未测 | E2：要么向所有研究席开放，要么在设计/报告中明确 H-only |
| D10 | 测量/局部发现 | High | `local_discovery` 只要求失败 artifact 被读；不要求不同 seat、不要求进入 H/claim；Case 35 唯一 pass 是读 15 B 空文件 | `audit.ts:117-123`；`research/35/.../artifact-i1-1.lean`；`h1.read-log.jsonl` | 判据弱 | “失败→新能力”被过度解释 | E4：要求失败 artifact 进入后续 claim/H，或沿依赖撤回并保留替代 |
| D11 | 测量/独立表示 | Medium | `independent_inputs` 只查 h1/h2、只看 initial plan；不查 h3/S/I/F，不查后续收敛 | `audit.ts:94-109` | 只做初始输入检查 | “独立表示长期存在”未测 | E2/E5：跟踪多轮 plan/representation 差异与收敛 |
| D12 | 测量/成本 | Medium | `collaboration_cost` 的 pass 包含 `equal` 或 `sweep` 和任一 handoff/exit；不衡量成本；48/80 seat token unknown；fork token 全 unknown | `audit.ts:160-172`；`REPORT.html` 汇总 | 指标名不副实 | “cost pass”不是成本结论 | E5：真实 token/wall-clock；缺测不补造；fork 成本回填 |
| D13 | 治理/审查 | Critical | reviewers 的 root 含 gate `grade.json`；r1/r2 明确引用它；reviewers 不挂载 Problem/TASK，无法对照原题 | `run-v4-case.ts:374-381,780`；`reviews/r1.json`；review prompt `run-v4-case.ts:285-291` | 材料边界实现错 | 语义审查受 gate 污染且缺原题，双审证据无效 | E1：reviewer root 移除 grade；挂载冻结 Problem/TASK；只看本臂选交 |
| D14 | 治理/验证 | High | verifier 的 ACCEPT/REJECT 不进入 success predicate；verifier 可用 pool artifact 替代 selected（31/34 ACCEPT） | `run-v4-case.ts:773,796-798`；`research/31/03-review/verifier.json`；`research/34/03-review/verifier.json` | verifier 角色未接线/越权 | 假阳性不被拦截；独立验证名存实亡 | E1：verifier 计入验收；禁止用非 selected artifact 替代；记录替换为失败 |
| D15 | 评估/成功谓词 | High | 0 strict proof 正确，但报告未披露候选证明；“0 proof”被当成模型能力结论 | `REPORT.html` §执行摘要；`check.json` 候选；`core-log/015` | 只报 strict predicate | 科学解释错误：把 pipeline 假阴性读成数学失败 | E1：报告同时列 strict proof、gate-pass candidate、review/replay 状态 |
| D16 | 报告/质量 | High | “V4 架构的设计质量：好/优秀”是硬编码句子，不是测量 | `report-v4-sweep.ts:312` | 叙述性断言 | 无证据的架构评价；与缺陷表冲突 | 删除或改为可复核 rubric；不把设计评议当测量 |
| D17 | 报告/一致性 | Medium | 报告 overall `partial` vs core-log/VERSION `not_proven`；Case 35 partial 基于空 artifact read | `REPORT.html:865`；`core-log/015`；`VERSION.md:5`；Case 35 | 判定口径不一致 | 结论不可复现 | 统一三值口径；partial 必须列明触发的具体机制与证据 |
| D18 | 测量/四事件 | Medium | 四事件函数存在但 sweep 未使用；`case.json`/`settlement.json` 没有 proposition tracks | `settle.ts:46-76`；`run-v4-case.ts` 未调用；`case.json` 键 | 未接线 | “首次提出/被覆盖/证明/交付”无法审计 | E1：把四事件写入 case.json/settlement；首稿失败保留 |
| D19 | 任务/外部效度 | Critical | archived 标准定理、单人可解；V4.2 需要“两个不完整结果不能组合”的真实案例，sweep 未实例化 | `standard/multi-agent-roles.md:225-237`；Case 29/30 notes；候选检查；Case 30 fork A | 任务不满足前提 | 0 H/demand 是预期；不能检验 V4 核心 | E2/E5：新题/合成题要求 H；单人基线证明题目超出单人 |
| D20 | 盲/污染 | High | 模型在 notes 识别 Newman/CBS；archived 题可记忆；无 prior-knowledge 控制 | Case 29/30 responses；`run-v4-case.ts:309` | 公开题可识别 | 证明可能来自记忆，不是协作 | E6：新题或同构新题；识别即排除/分层 |
| D21 | 预算/模型 | Medium | `deepseek-flash`；S/I/F/H 4/4/4/9 不等；H 3 turns；每 case ~1.5 h；每回合 4 checks | `seats.ts:50-61`；`PREFLIGHT.md`；`REPORT.html` §限制 | 技术 sweep 缩减 | 不能归因模型/预算 | E3：flash/pro × 3/9 turns 的 2×2 消融 |
| D22 | 构建/环境 | Medium | patch layer，不是 clean build；gateway 并行 MCP stall；parse error | `PREFLIGHT.md:12-13,68-70,109`；Case 30 errors | 环境/工具 | 可复现性差；可能改变触发率 | clean build；顺序 MCP；失败保留 |
| D23 | 过程/目标 | High | Case 28 full 使用已知 false 的 `Case28.Target`；h1 反例 `m=9,x=(3,0,0,0)` | `h1-fix-report.md:16`；`counterexample/result.json`；`28/02-run/deployment.json` | 目标派生错误 | full 不能作正例；浪费预算 | 把 Case 28 改为反例/否定任务；不把 positive full 当证明 |
| D24 | 报告/汇总 | Low | `sweep-summary.json` 10/10 status `ok` 只是容器退出码 | `sweep-v4.sh:110-132`；`sweep-summary.json` | 语义混淆 | 可能被读成 10/10 成功 | 改名为 `container_ok`；另列 case_result |
| D25 | 统计/样本 | High | n=1/case；无重复种子、无 power、无预注册；`not_proven` 是后验标签 | 10 个 `run.json`；`REPORT.html` | 单次 sweep | 不能估计率/因果；不能支撑“涌现未发生” | E2/E5：多种子、预注册 endpoint、power/CI |

### 3.3 设计、测量、治理、评估四类分析

**设计可操作化。** V4 的六个核心词——独立表示、demand、局部发现、bridge、H、证据依赖——在代码里都有类型和函数，但多数只被实现为“记录结构”，不是“可检验的数学/协作事件”：

- `independent_inputs` 只看 h1/h2 的初始 plan 和 own manifest，未测“独立性长期存在”（`audit.ts:94-109`）。
- `demand` 只对 H 席开放，F/S/I 没有通道；`supply` 也只能来自 H（`demand.ts:120-133`）。
- `local_discovery` 只要求“失败 artifact 被读”，不要求“被发现后进入 H/claim”；Case 35 的唯一 pass 是读一个 15 B 空文件（`artifact-i1-1.lean`）。
- `bridge` 的 checked 只是 local check（编译）；H 只需 `bridge_claim` 指向它，不要求语义连接或最终 proof 使用（`audit.ts:126-131`）。
- H gate 的“checked obligation”可以被 controller 自动添加的 `h-statement-elaborates` 满足；`ACCEPT_H` 可由作者自己调用；`novelty.archive_match` 缺省即 `sealed`（`run-v4-case.ts:537-549,558-560,512-514`）。
- 证据依赖的撤回机制存在，但本轮 0 次触发；没有数据说明 AND/OR 传播、替代路径在真实运行中有效。

**测量。** 这是本轮最严重的层：

- 223 checks 中，per-claim “local” 检查是 `strict:false` 的编译检查；`lean-audit.ts:321-323` 明确 `pass = workRun.status === 0`。`solutionTypeOk/axiomsOk` 虽然被计算，但不参与 pass 判定。因此“checked claim”不等于“证明 claim”。
- handoff 由检查文本或 notes 的字符串 mention 触发（`run-v4-case.ts:442-447`），不是 import/证明项依赖；空文件 `import Problem\n` 可以成为“被使用的材料”。Case 28 的 42 条 handoff 中 33 条是空文件；Case 29/35 的 fork 直接触发在空文件上。
- `counterfactual` 的 `forkObserved` 只看 fork 结构、3 个结果和 A−C 数值存在，不看方向/效应；Case 31 的 C（无材料）解出、A 未解，仍被记为 `observed`。
- `delta` 的 S 侧硬编码 false，denominator 固定 1；capability 只检查字段结构。`delta pass 10/10` 不是测量结果。
- `collaboration_cost` 的 pass 不是成本比较；48/80 seat 的 token 未知，fork token 全 unknown。
- `local_discovery` 允许作者自己读自己的失败 artifact；没有排除 self-read。
- 报告生成器的 `architecture quality = 好/优秀` 是硬编码字符串，不是 rubric 输出。

**治理。** 角色/材料边界有多处与标准冲突：

- `standard/architecture.md:64-65,83` 要求语义审查只读本臂选交/原题，不读 gate 结论；实现把 `grade.json` 复制进 reviewer 的 `selected` 目录（`run-v4-case.ts:380-381`），r1/r2 的 reasons 明确引用 `grade.json`。
- reviewers 的 root 同时隐藏 `Problem.lean` 与 `TASK.md`（`buildSeatRoot(..., 'both')`，`run-v4-case.ts:321-328,780`），所以它们无法对照原题；这解释了它们为什么依赖 `grade.json`。
- verifier 的 decision 只写入 `verifier.json`，不进入 `state.selected.target.reviews` 或 success predicate（`run-v4-case.ts:773,796-798`）。Case 31/34 的 verifier 甚至用 pool artifact 替代 selected submission，仍给 ACCEPT。
- 没有 selector 角色；`selected` 是控制器取最后一个 draft，不是“研究者自主选择交付”，也没有选择理由。
- H 的作者可以自己 `ACCEPT_H`；H 的独立 verifier 字段可选，gate 不要求。
- `research/28/README.md` 不存在，fresh/admit 流程无法执行；Case 28–37 是 archived 技术复验，不是新样本。这不是本轮独有，但必须影响“涌现”结论的外部效度。

**评估。** 成功谓词本身实现得比较严格（kernel target + 两票 + replay），但：

- 它只对最后一个 draft 执行；候选证明没有被评估。
- 两票审查受 gate 污染且缺原题，不能算独立语义审查。
- verifier 不在谓词内。
- 0/10 是“没有满足完整谓词”，不是“没有产生证明候选”；两者必须分开报告。
- `not_proven` 是观察标签，不是对 V4 架构的统计检验；样本 n=1/case、无种子、无 power。

### 3.4 Confounders

| 类别 | 混杂 | 证据 | 方向 | 本轮能否分离 |
|---|---|---|---|---|
| 实现 | `SUBMIT` 忽略顶层 `lean` | `run-v4-case.ts:567-575`；Case 29/30 | 降低 proof 数；制造假阴性 | 否；需 E1 |
| 实现 | 只选最后一个 draft | `run-v4-case.ts:763-764` | 后到 placeholder 覆盖有效证明 | 否；需 E1 |
| 实现 | 根名 `solution` 要求未在 schema 重复 | `case-gate.ts:97-101`；46 个 draft 统计 | 降低 gate 通过率 | 否；需 E1 |
| 测量 | local check 是编译检查 | `lean-audit.ts:321-323` | 高估“checked claim” | 否；需 E4/重定义 |
| 测量 | handoff 是 mention-only | `run-v4-case.ts:442-447` | 高估 handoff/反事实 | 否；需 E4 |
| 测量 | Δ 硬编码 | `run-v4-case.ts:942,949` | 使 Δ 无信息 | 否；需 E5 |
| 预算/模型 | flash；4/4/4/9 不等；H 3 turns | `seats.ts:50-61`；`REPORT.html` | 降低 H/证明触发率 | 否；需 E3 |
| 任务/目标 | archived 标准定理、单人可解 | Case 29/30 notes；候选检查；Case 30 fork A | 使 H/demand 非必要 | 否；需 E2/E5 |
| 任务/目标 | Case 28 目标已知 false | `h1-fix-report.md:16`；`result.json` | full 不能作正例 | 已识别；需改反例任务 |
| 先验知识 | 模型识别 Newman/CBS | Case 29/30 notes | 高估证明能力；污染“涌现” | 否；需 E6 |
| 环境 | patch layer；gateway stall；parse error | `PREFLIGHT.md:12-13,68-70,109`；Case 30 | 降低完成率；引入噪声 | 部分；需 clean build |
| 治理 | reviewers 看 gate、无原题 | `run-v4-case.ts:374-381,780` | 审查证据无效 | 否；需 E1 |
| 治理 | verifier 不计入、可替代 selected | `run-v4-case.ts:773,796-798`；31/34 | 假阳性不被拦截 | 否；需 E1 |
| 报告 | `not_proven` vs `partial` | `REPORT.html:865`；`core-log/015` | 结论不可复现 | 已识别；需统一口径 |
| 样本 | n=1/case；无种子/power | 10 个 `run.json` | 不能估计率/因果 | 否；需 E2/E5 |

### 3.5 Emergence verdict 分析

把“涌现”拆成三个层次，能避免本轮最大的范畴错误：

| 层次 | 问题 | 本轮证据 | 判定 |
|---|---|---|---|
| L1 现象 | 是否在一个 run 中观察到 H、bridge、真实 handoff、失败复用、撤回传播？ | H=0、bridge=0、demand=0、撤回=0；local_discovery 仅 1 个空文件读；fork 有效触发仅 6/10 且 3 个在空 artifact 上 | **未观察到**（不是“未发生”） |
| L2 能力 | 在受控干预下，机制能否被触发并产生可检验的数学结果？ | 没有干预实验；prompt 只有可选协议；任务单人可解 | **未测** |
| L3 架构效应 | 在等资源、新题、强单人/独立/自由协作对照下，H 组是否稳定优于 S/I/F？ | V4.4 未运行；S/I/F/H 预算不等；Δ 硬编码 | **未测** |

因此：

1. **`not_proven` 只能作为 L1 的“未观察到”标签，不能作为 L2/L3 的否定结论。** 说“V4 架构没有涌现”或“V4 核心被证伪”都超出了数据。
2. **`0 proof` 也不是 L1 的干净观测。** 至少 6 个 case 的 per-turn check 有 `solutionTypeOk+axiomsOk` 的候选；2 个 fork 分支通过 kernel gate；这些候选被 selection/protocol 丢弃。把 0 proof 解释成“模型不能证明”是假阴性。
3. **报告页的 `partial` 不应成立为总体判定。** 它来自 Case 35 一个 case 的 `observedCount=2`（counterfactual 结构 + 空文件 local_discovery），而 H/bridge 都为 0；`evaluateEmergence` 的 `overall` 是“observedCount>=2 或 touched>=3”的计数规则（`report-v4-sweep.ts:180-184`），不是“同时满足 H+bridge+反事实+失败复用”的合取规则。Case 35 的 `partial` 不能支撑“V4 出现部分涌现”。
4. **“V4 架构设计质量好/优秀”是报告生成器的固定句子**（`report-v4-sweep.ts:312`），不是对设计的测量；本轮缺陷表反而列出了多个设计/治理缺口。设计评议稿本身也标注“当前为设计评议稿，尚未启动 V4 实验”（`standard/multi-agent-roles.md:323`），没有 approved V4 运行标准。
5. **V4 核心“未被证伪”是一个弱命题。** 逻辑上成立：没有在满足前提的任务上触发机制，就不能否定机制。但它同样不构成“V4 核心有效”的证据；正确的表述是“**未测**，不是“保留”或“优秀”。

本轮最合理的 verdict 是：

> **inconclusive / not observed under an underpowered, confounded technical sweep**：  
> 0 strict proof 是成功谓词结果，不是能力结论；0 H/demand/bridge 是机制未触发，不是机制不存在；反事实与 Δ 的现有记录无效；V4 架构的核心效应尚未被检验。  
> 因实现/测量缺陷，本轮不能支持“智能涌现”，也不能支持“V4 架构失败”。

### 3.6 事实 / 推断 / 未知

| 事实（可直接指认） | 推断（有证据但非直接观测） | 未知（本轮不能判定） |
|---|---|---|
| 10 case、258 sessions、284 turns、223 checks、0 strict proof、8 incomplete、2 process-only | 0 proof 至少部分是 selection/protocol 假阴性，不是数学能力不足 | 6 个 case 的候选证明能否通过 `gateV4Case` + 双审 + replay |
| H/demand/bridge/撤回 = 0；V4 特有 action 从未出现 | 0 H/demand 的候选解释是任务不需合作 + prompt 未强制/未示例 + 模型选择；尚无消融 | 更强模型/更长预算/更好 prompt 能否触发 H/demand |
| 29–34 的 per-turn check 有 11 个 `solutionTypeOk+axiomsOk` 候选；30A/31C fork gate pass | 本轮任务对 `deepseek-flash` 可解；V4.2 的“不可组合”前提未实例化 | 这些候选在 clean build/不同种子下是否稳定 |
| main-run 46 个 SUBMIT 文件，29 个无 Target 定理，仅 4 个用 `solution` | 根名/协议不匹配是 gate 失败的另一个直接原因 | 模型是否会在明确 schema 下稳定使用 `solution` |
| Case 28/29/35 的 fork 触发于 15 B 空 artifact；Case 28 42 handoff 中 33 条为空 | handoff/反事实测量效度不成立 | 真实的“证明依赖 handoff”是否会产生不同分支结果 |
| reviewers 的 root 含 grade.json；r1/r2 引用它；reviewers 无 Problem | 双审不是独立语义审查，不能支撑 success predicate | 若给原题且移除 gate，审查结论会怎样 |
| verifier 在 31/34 用 pool artifact 替代 selected 并 ACCEPT；verifier 不计入 success | verifier 角色未接线且可能假阳性 | 严格 verifier 会接受还是拒绝这些候选 |
| `deltaCase(false,...)` 硬编码；delta capability 只查结构 | Δ 未测；`delta pass 10/10` 无意义 | 等资源 S/I/F/H 的真实 Δ |
| 报告 overall partial vs core-log/VERSION not_proven | 判定口径不一致；Case 35 partial 不成立为总体 | 统一口径后的正式 verdict |
| Case 28 full 使用已知 false 的 Case28.Target；h1 反例 `m=9,x=(3,0,0,0)` | full 是压力测试，不是正例 | 反例任务能否转化为新的研究能力 |
| 80 seat 中 48 个 token unknown；fork token 全 unknown | 成本比较不可做 | 真实 token/美元/墙钟成本 |
| archived 标准定理可被识别（Newman/CBS） | 先验知识是证明能力的混杂 | 新题上是否仍有同样证明率 |

### 3.7 可证伪实验（最小集）

原则：每个实验只改变一个竞争解释；成功/失败判据预先写清；不把“再跑 10 个 archived case”当实验。代价按本轮 ~0.9 h/case 的 wall-clock 粗估，含启动/报告，不含新题设计与人工审查。

| ID | 问题 | 设计 | 指标 | 成功判据 | 失败判据 | 样本 / 代价 |
|---|---|---|---|---|---|---|
| E1 | 0 proof 是否主要是 selection/protocol 假阴性？ | 只改控制器：接受顶层 `lean` 作为 SUBMIT 回退；对每个 draft/候选 check 跑 gate；选“通过 gate 的最佳者”；记录 selector；reviewer 不看 grade、挂载原题；verifier 计入 | strict proof；候选→gate→review→replay 转化率；根名合规率 | 至少 1 个 case 达到 strict proof，或至少 3 个 gate-pass 候选 | 仍无 gate-pass 候选 | 2 case（29/30）× 8 席 × 3 turns；2 容器；约 2–3 h |
| E2 | 0 H/demand 是 prompt/任务，还是模型/架构？ | 2 个“两路线不能组合”的新题/合成题；2 种 prompt（现状 vs 显式 H 握手 + demand 示例 + 共同作者通知）；同模型同预算；2 seeds | H 提案数、H gate pass、H 进入最终 proof；demand/supply/decline | ≥1 个 H 通过 gate 且被最终 proof 使用；demand 事件 >0 | 无 H 或 H 只满足语法 | 2 题 × 2 条件 × 2 seeds × 8 席 × 6 turns；8 容器；约 8–12 h |
| E3 | 预算/模型是否是 H/证明的瓶颈？ | 2 题 × 2 模型（flash / pro）× 2 预算（3 / 9 turns）；其他不变 | H 发生率；strict proof；token/墙钟 | 预算或模型至少一个主效应显著且方向合理 | 两者均无差异 | 8 容器；约 12 h |
| E4 | bridge/撤回/失败复用是记录有效，还是实现桩？ | 2 个合成题：两个表示 + 一个 seeded false claim；条件：无注入 / 注入；要求 bridge 与撤回传播 | bridge linked to H；retraction downstream/alternative；failed artifact 进入 claim | 两项都按设计记录并可复核 | 只记录结构、无下游效果 | 2 题 × 2 条件 × 8 席 × 3 turns；4 容器；约 4–6 h |
| E5 | V4 架构是否在等资源下优于 S/I/F？ | 4 臂 S/I/F/H，等总研究 turns（如 18）；2 个密封新题，1 seed 先导；正式 4 题 × 3 seeds；预注册 Δ/成功谓词；H 必须进入 proof | strict proof rate；Δ；H/bridge 发生率；成本 | 先导可行；正式 H>S、H>I、H>F（预注册效应/CI） | 任一对照不劣于 H，或 H 机制不发生 | 先导 8 容器 ≈12 h；正式 48 容器 ≈72 h+；不含新题设计 |
| E6 | archived 题是否被先验知识污染？ | 2 个 archived 题 vs 2 个同构新题；同模型/预算；记录 recognition | 识别率；strict proof；H 发生率 | 新题证明率显著低于 archived，或识别与证明相关 | 无差异 | 4 容器；约 5 h |

**决定性实验是 E5，不是本轮 sweep。** 只有在新题、等资源、S/I/F/H 四臂、H 被最终 proof 使用的条件下，才能对“V4 架构扩大可解范围”做支持/否定。E1/E2/E4 是先决条件；如果 E1 不能恢复候选证明、E2 不能触发 H、E4 不能记录真实依赖，E5 没有解释力。

## 结论（相对 H1）

**H1 判定：部分支持（实现/测量部分成立；预算/模型/任务部分未分离）。**

1. **`not_proven` 确实是多因素混合，其中实现/测量因素已被本轮数据直接证明。**  
   - 至少 6 个 case 有 per-turn 候选证明；2 个 fork 分支通过 kernel gate；但 `SUBMIT` 只读 `submit.solution`、`selected` 取最后一个 draft、gate 只跑最后一个 draft，导致候选被丢弃。  
   - 根名 `solution` 的要求没有在 per-turn schema 重复；46 个 main-run SUBMIT 文件中 29 个没有 `Target` 定理，17 个有 `Target` 的文件里仅 4 个用 `solution`。  
   - 因此“0 proof”是成功谓词结果，不是“模型没有产生证明”。

2. **预算/模型、任务/目标因素**目前是**合理解释但未被分离**。  
   - `deepseek-flash`、S/I/F/H 4/4/4/9 不等、H 3 turns、每 case ~1.5 h，确实会降低 H/长证明的触发率。  
   - archived 标准定理、单人可解、模型识别 Newman/CBS，使 H/demand 非必要；Case 28 的目标已知为假。  
   - 但没有 E2/E3/E6，不能量化这些因素各自贡献；H1 中“预算/模型/任务/目标”的部分应标为“未分离的候选解释”，不是已证。

3. **V4 核心未被证伪，但也没有被支持。**  
   - 0 H/demand/bridge/撤回是“机制未触发”，不是“机制不存在”。  
   - 任务没有实例化 V4.2 的前提（两个不完整、不能组合的结果）；因此本轮不是对 H 共创的检验。  
   - 正确的状态是“未测/inconclusive”，不是“V4 保留”或“V4 优秀”。

4. **V4 架构存在可列出的设计/测量/治理/评估缺陷。**  
   - 设计：H gate 可被语法满足；demand 仅 H；bridge 只编译；Δ 硬编码；独立表示只测初始。  
   - 测量：compile-only local checks、mention-only handoff、空 artifact fork、结构 counterfactual、结构 Δ、local discovery 空文件。  
   - 治理：reviewers 看 gate 且无原题；verifier 不计入且可替代 selected；无 selector；H 可自接受；fresh/admit 历史缺失。  
   - 评估：0/10 是完整谓词结果，但报告未披露候选；`not_proven` vs `partial` 不一致；“架构质量好/优秀”是硬编码。

**置信度表：**

| 结论 | 置信度 | 依据 |
|---|---|---|
| 0 proof 至少部分是 pipeline 假阴性，不是模型不能证明 | 高 | 候选 check、fork gate、selected 内容、代码路径 |
| 0 H/demand/bridge 不能证伪 V4 核心 | 高 | 任务单人可解、动作从未出现、V4.2 前提未实例化 |
| 反事实与 Δ 现有记录无效 | 高 | 空 artifact、mention-only handoff、硬编码 S=false |
| 双审/verifier 治理不合规 | 高 | reviewers 引用 grade.json；verifier 替代 selected |
| 架构质量“好/优秀”无证据 | 高 | 硬编码字符串 |
| 预算/模型对 H 的贡献 | 中/低 | 未做 2×2 消融 |
| 任务/先验知识对证明的贡献 | 中 | 模型识别标准定理，但无对照 |
| 候选证明可通过完整 gate/双审/replay | 未知 | 未运行；只观察到 `auditWork` 字段和两个 fork gate |
| V4 H 组在等资源下优于 S/I/F | 未知 | V4.4 未运行；Δ 未测 |

**什么会改变本结论：** E1 若仍无法恢复任何 gate-pass 候选，则“0 proof 是 pipeline 假阴性”被削弱；E2 若在明确 H 握手和必要任务下仍 0 H，则“任务/prompt 是主因”被削弱，模型/架构因素上升；E3 若预算/模型显著提升 H，则“预算/模型”从候选变为已证；E5 若 H 不优于 S/I/F，则 V4 架构层面的增益被否定。

## 异常与发现

1. **“0 proof”与“0 候选”是两件事。** 本轮 strict proof 0/10 正确；但 29–34 每个 case 至少有一个 `solutionTypeOk=true, axiomsOk=true` 的 per-turn check，30A/31C 两个 fork 分支通过 kernel gate。报告只报前者，不报后者，导致“模型不能证明”的误读。
2. **Case 29 的完整证明被一个单词覆盖。** 模型在 `lean` 里给了完整证明，在 `submit.solution` 里只写 `"solution"`；控制器只读后者；最终 gate 报 `begin with import Problem`。这不是数学失败，是接口/选择失败。
3. **根名不合规是系统性的。** 46 个 main-run SUBMIT 文件中 29 个没有 `Target` 定理；17 个有 `Target` 的文件里仅 4 个用 `solution`。模型常用 `target`/`target_proof`；gate 只认 `solution`。
4. **空 artifact 被当成 handoff。** `162623f4...` 是 `sha256("import Problem\n")`；Case 28 42 条 handoff 中 33 条是它；Case 29/35 的 fork 也触发在它上面。反事实的“材料”是空文件。
5. **Case 31 的 C 分支（永不获得材料）解出，A 分支（立即获得）未解。** 这与“handoff 有正收益”相反；Case 30 则 A 解出、C 未解。两个 case 方向相反，n=1，不能据此说反事实有效或无效——但足以说明当前 `counterfactual pass` 不是因果结论。
6. **reviewers 读了 gate 结论。** r1/r2 的 reasons 明确引用 `grade.json`；reviewer 的 root 里确实有 `grade.json`（`run-v4-case.ts:380-381`），且没有 Problem/TASK。语义审查被 gate 污染，且无法对照原题。
7. **verifier 用 pool artifact 替代 selected。** Case 31/34 的 verifier 看到 selected 只有一个定理名，就从 materials 里找同名定理并 ACCEPT；这不是对 selected submission 的验证。verifier 还不进入 success predicate。
8. **Case 35 的 `partial` 不成立为总体涌现。** 它的 `local_discovery` 是读 15 B 空文件；`counterfactual` 是结构 fork；H/bridge 都为 0。`evaluateEmergence` 的计数规则把它抬成 `partial`，再抬成全局 `partial`。
9. **报告页与 core-log 口径冲突。** 报告页 `partial`，core-log 015/VERSION `not_proven`；同一轮数据两个结论。
10. **“V4 架构设计质量好/优秀”是固定文案。** 它不在任何数据文件里，也不在任何 rubric 里；它是 `report-v4-sweep.ts:312` 的字符串。
11. **Case 28 full 跑了已知假目标。** h1 反例 `m=9,x=(3,0,0,0)` 在 full 之前已由控制器复算；full 仍以 `Case28.Target` 启动，结果只能是 incomplete。它可以作为反例/压力测试，但不能作为正例。
12. **`sweep-summary.json` 的 10/10 `ok` 是容器退出码。** `sweep-v4.sh:110-132` 在 `docker run` rc=0 时写 `ok`；它与 case 的数学/机制结果无关。
13. **48/80 seat token unknown；fork token 全 unknown。** 成本比较无法做；“collaboration_cost pass”不是成本结论。
14. **`research/28/README.md` 不存在。** fresh/admit 流程无法执行；Case 28–37 是 archived 技术复验，不是新样本；这与 V4.4 的密封新题要求冲突。
15. **测试覆盖不到这些失败。** `v4/tests/tools/v4case.test.ts:122-123` 的 `fakeAudit`/`fakeGate` 永远 pass；测试用 `theorem solution : Target := by trivial`（line 109）也能全 9 项 pass。它验证的是能力矩阵结构，不是实际 gate/选择/审查。

## 下一步建议

按“先修复测量，再谈架构”的顺序：

1. **立即停止把本轮 `not_proven` 当架构结论。** 在 core-log/REPORT/VERSION 中统一改为“not observed / inconclusive under this sweep”；把 0 strict proof 与 0 候选分开写；把 Case 35 的 partial 降级为“结构片段”，不参与全局判定。
2. **修 D01/D02/D03，跑 E1。** 接受顶层 `lean` 作为 SUBMIT 回退；对每个 draft/候选 check 跑 gate；选“通过 gate 的最佳者”并记录 selector；在 schema 中显式要求 `theorem solution : Target`；reviewer 不看 grade、挂载原题；verifier 计入验收且禁止替代 selected。E1 只需 2 个 case，能直接判定 0 proof 是否假阴性。
3. **修 D05/D06/D10/D18，跑 E4。** 以 import/证明项/声明依赖记录 handoff；禁止空 artifact 触发；local discovery 要求不同 seat 且进入 H/claim；把四事件写入 case.json/settlement；counterfactual 加方向/效应/CI。
4. **造一个真正需要 H 的任务，跑 E2。** 不能再用 archived 标准定理；任务必须有两个不完整、不能组合的路线，H 是必要中间命题；prompt 要有共同作者通知/修订握手；否则 0 H 没有解释力。
5. **如果 E2 触发 H，再做 E3。** 2×2（flash/pro × 3/9 turns）分离预算/模型；如果 E2 仍 0 H，先改任务/模型/协议，不要直接上 V4.4。
6. **V4.4 只能用新题、等资源、四臂、预注册。** S/I/F/H 等总 turns；新密封题；多种子；H 必须进入最终 proof；Δ 真实计算；先做 1-seed 先导，再做正式。Archived 28–37 只能作为技术复验，不能冒充 V4.4。
7. **保留首稿与失败。** Case 28 full 的假目标、Case 29 的 `solution` 覆盖、Case 30/31 的 fork 反向结果都应保留在 evidence，不得覆盖；报告应同时列 strict proof、gate-pass candidate、review/replay 状态。
8. **不要新增“V4 优秀”结论。** 设计评议稿本身是 draft（`standard/multi-agent-roles.md:323`）；在 E1–E5 完成前，最多说“基础设施可运行，核心机制未测”。

---

**状态：DONE_WITH_CONCERNS**

完成：claims inventory、10 case 证据映射、缺陷表、混杂分析、涌现 verdict 分析、可证伪实验设计。  
主要 concern：本轮 `0 proof` 与 `0 H/demand/bridge` 不能作为 V4 架构的能力/失败证据；现有报告存在 pipeline 假阴性、反事实/Δ 测量失效、双审/verifier 治理不合规、以及 `not_proven`/`partial` 口径冲突。建议先执行 E1/E2/E4，再讨论 V4.4。

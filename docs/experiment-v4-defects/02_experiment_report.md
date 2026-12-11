# 实验 2：任务过程 + 代码/框架缺陷审计

## 基本信息

- 日期：2026-12-10；数据截至 `2026-12-09T23:21:09Z`（`research/v4-sweep/sweep-summary.json`）。
- 角色：experiment-driven-research 执行 subagent，只读审计；第 2 轮 / 共 2 轮。本轮只回答 RQ2（任务过程）与 RQ3（代码/框架），不重新论证 RQ1/RQ4。
- 本轮 H2：任务过程中的 coder/handoff、并行 MCP、target 派生、verifier/reviewer/fork 骨架、patch build、预算/模型、报告/Git，以及 V4 代码中的选择/协议/测试桩，是 0 proof/H 的直接原因之一；这些缺陷可与模型能力、任务设计、框架设计分离。
- 运行底座：Peri Swarm Mini 公开接口；单容器/case；host 串行 `docker run`；镜像 `math-exp:v4-sweep`（`01496cf3c640`，是 `math-exp:case28-v4`=`13ea36bcf548` 上的 patch layer，不是 clean build）；Lean 4.24.0；Node 24.22.3；模型 `deepseek-flash`；顺序 MCP（提示词层约束“一条 assistant 消息最多一个 `case_files` 调用”）；研究席峰值并发 6；fork 三支并发；未接 Cluster，未改上游 Mini，未使用 Codex 直跑。
- Swarm 规模：10 个 case（28–37）；每 case 8 个研究席（S1 + I2 + F2 + H3）+ 1 verifier + 2 reviewers + 3 个 fork 分支；名义 14 席/case、合计 140 名义席次。实际执行：80 个研究席、21 个 verifier/reviewer 会话（30 个名义支持席，35–37 无选交故未执行审查）、18 个 fork 分支（6 个 case 各有 3 支；30 个名义 fork 席）。这里的人数是 agent 实例/席次，不是人类参与者。
- 协作模式：主会话只做调度/验收；每 case 独立容器、独立命名卷；研究席 6 并发；verifier 单席、reviewers 顺序两席；fork A/B/C 三支并发；报告由 `report-v4-sweep.ts` 离线生成。Case 28/37 是 process-only；29–36 是 archived `Target` 技术复验；不是 V4.4 正式样本。
- 累计与峰值：累计 258 个 controller 记录的 research/fork 会话、284 个 timeline turns、223 个 Lean checks；研究席 token 合计 55,926,599（80 席均 `mini_summary`）；峰值 6 个并发研究席，fork 峰值 3，host 同时只跑 1 个 case。
- 证据边界：归档侧只读 public；未读 `.archive/*/private` 与 `.archive` 内的 REPORT/FINDINGS/board/packets、密钥/凭据；按任务要求读了 `research/v4-sweep/REPORT.html` 这一公开报告。未重跑 10 case，未启动 Docker/模型/新 Lean 实验；未修改代码、标准、V4 docs、Exp1/verification；本 subagent 只写本报告，但审计期间存在其他会话的并发写入（见异常 12）。
- 历史缺口：`research/28/README.md` 不存在；`v4/scripts/run-v4-case.ts:1106` 与各 `01-intake/registration.md` 都自述 fresh/admit 流程无法按该文件执行。28–37 是 archived 技术复验，不是新数学样本。
- 独立报告：本文件是 Round 2 的独立报告；总索引/综合结论由主会话在 `conclusion.md` 维护，本 subagent 不写其他文件。
- 前序反馈：`01_verification.md` 给出 PARTIAL，并列出 12 项关键问题与 8 组改进建议。本报告逐项吸收，见 §3.7；不重复前序指出的 token 分母、Case 30/31 selected 内容、墙钟等错误口径。

## 实验方法

1. **过程时间线重建**：从 `research/v4-sweep/sweep.log`、`case-28..37.log`、各 `run.json` 的 `started_at/ended_at/counts`、`04-output/data/timeline.json`、`research/28/02-run/EXECUTOR-TIMELINE.md` 重建每 case 起止、墙钟、峰值、会话、turns、checks、失败。墙钟按 `ended_at - started_at` 计算，不采用 PREFLIGHT 的 1.5 h 调度上限。Case 28 的 14:02 full 与 14:44 sweep 分开记录。
2. **运行计数对账**：把 `run.json.counts` 与 `04-output/data/ledger.json`、`timeline.json`、`02-run/native/*/*/session.json`、`02-run/forks/*/native/*/session.json` 交叉核对；区分名义/实际、成功/失败、研究/支持/fork。发现 258、279、293 三个不同口径，见 §2.2。
3. **代码路径审计**：逐行核对 `run-v4-case.ts`、`run-case28-v4.ts`、`gate28.ts`、`case-gate.ts`、`target-case.ts`、`audit.ts`、`settle.ts`、`cocreate.ts`、`demand.ts`、`report-v4-sweep.ts`、`sweep-v4.sh`、`Dockerfile.sweep`、`entrypoint.sh`、`v4/tests/tools/v4case.test.ts`。以“代码实际做什么”而不是注释/文件名判断。
4. **产物取证**：对 46 个 main-run `selected` 文件做内容/根名统计；对 11 个 `pass && solutionTypeOk && axiomsOk` 候选检查逐条定位；对 30A/31C 的 `grade.json`、`audit.json`、selected 文件做 sha256；对 handoff 的 artifact_sha、字节数、notes 做对照。关键比对：31C selected 与 31 h1-000003 完全相同（`8f3aee88...`）；30A selected 与 30 artifact-i1-2 只差根名一行。
5. **测试/类型检查**：在 host 运行 `cd v4 && npx tsc --noEmit` 与 `node --test tests/lab tests/mini tests/verify tests/runtime tests/tools`；不改代码。host 为 Node 26.9.0，容器 runtime 为 Node 24.22.3/Lean 4.24.0，host 无 Lean，故 7 个 Lean 测试 skip。
6. **分层与分离**：每个缺陷标为过程/代码/框架/模型/任务层；对“0 proof”与“0 H/demand”分别判断直接原因；对不能由现有数据区分的原因写“未知”，不把过程缺陷直接归因于模型能力。
7. **报告规则**：事实、推断、未知分栏；保留失败与反例；不把 `not_proven` 或“架构优秀”当已证；不选择性报告；不读 private。

## 原始数据（时间线/运行计数/代码定位）

### 2.1 每 case 时间线（sweep 实测）

数据源：`sweep.log`、各 `run.json`。`fail` 为 `turn_failures`，`parse` 为 `parse_errors`；所有 case `peak_observed=6`、`peak_configured=6`。

| case | 起 (UTC) | 止 (UTC) | 墙钟 h | sessions* | turns | checks | fail/parse | 结果 | gate |
|---|---|---:|---:|---:|---:|---:|---:|---|---|
| 28 | 14:44:17 | 15:47:26 | 1.05 | 29 | 33 | 42 | 1/0 | process-only | process-only，compile fail |
| 29 | 15:47:39 | 16:46:22 | 0.98 | 30 | 33 | 21 | 0/0 | incomplete | fail: begin with `import Problem` |
| 30 | 16:46:35 | 17:43:26 | 0.95 | 27 | 32 | 16 | 2/1 | incomplete | fail: begin with `import Problem` |
| 31 | 17:43:39 | 18:25:45 | 0.70 | 30 | 33 | 19 | 0/0 | incomplete | fail: begin with `import Problem` |
| 32 | 18:25:58 | 19:08:55 | 0.72 | 21 | 24 | 16 | 0/1 | incomplete | fail: begin with `import Problem` |
| 33 | 19:09:09 | 19:53:03 | 0.73 | 21 | 24 | 13 | 0/0 | incomplete | fail: begin with `import Problem` |
| 34 | 19:53:16 | 20:39:07 | 0.76 | 21 | 24 | 12 | 0/1 | incomplete | fail: begin with `import Problem` |
| 35 | 20:39:20 | 21:41:00 | 1.03 | 28 | 30 | 43 | 2/0 | incomplete | 无 selected，无 gate |
| 36 | 21:41:14 | 22:16:49 | 0.59 | 21 | 21 | 16 | 1/0 | incomplete | 无 selected，无 gate |
| 37 | 22:17:04 | 23:21:05 | 1.07 | 30 | 30 | 25 | 0/0 | process-only | 无 selected，无 gate |
| **合计** | | | **8.58** | **258** | **284** | **223** | **6/3** | 0 proof / 8 incomplete / 2 process-only | 29–34 全为 import 错误 |

\* `sessions` 是 `run.json.counts.native_sessions`，即 controller 的 `state.sessions.size`；它只包含 research/fork 的成功会话，不含 verifier/reviewer，也不含 failed turn。实际 disk 会话更多，见 §2.2。不得把它读成“全部 gateway session”。

补充：

- 实测区间 0.59–1.07 h/case，均值 0.858 h/case，10 case 合计 8.58 h。PREFLIGHT 的 1.5 h 是研究调度 cap，不是实测值。
- Case 28 另有 14:02:20 启动的 full 尝试（`math-exp-28-full-flash-20261209T140220Z`，镜像 p7）。`EXECUTOR-TIMELINE.md:10-26` 记录 s1 在 14:02:47/14:02:49 顺序读取 TASK/Problem，14:04:39 gateway 报 `stream_interrupted`，14:04:45–14:05:08 四次 TLS retry，14:05:18 起挂起，预计 14:32:43 到 30 min poll deadline。`research/28/02-run/run.json` 没有 `started_at/ended_at/counts`，故这次 full 的完整墙钟未知；14:44 的 sweep case 28 是另一次 process-only 运行。两者是否在 14:44–15:47 重叠，未知。
- 记录到的 900 s 级超时/失败：30 h2 t2 `901,960 ms`、30 forkC t2 `901,577 ms`、35 forkA t3 `900,865 ms`、35 h1 t2 `391,293 ms`、28 h3 t2 `186,614 ms`，合计约 54.7 min。加上 14:02 full 的 30 min stall，过程损耗至少约 85 min；这不计入 8.58 h。

### 2.2 计数对账：258 / 279 / 293

| 口径 | 数值 | 来源/定义 | 说明 |
|---|---:|---|---|
| controller `native_sessions` | 258 | `run.json.counts.native_sessions`；`run-v4-case.ts:962` = `state.sessions.size` | 只加入 research 成功回合（`:701`）与 fork 成功回合（`:870`）；verifier/reviewer 结果没有 `state.sessions.add`。所以 258 = research+fork 成功会话，不是全部原生会话。 |
| timeline 非空 session 去重 | 279 | 各 `04-output/data/timeline.json` 的 `session` 字段去重 | 比 258 多 21 个 verifier/reviewer 会话（28–34 每 case 3 个；35–37 无审查）。 |
| 磁盘 `session.json` 去重 | 293 | `02-run/native/*/*/session.json` + `02-run/forks/*/native/*/session.json` | 比 279 多 14 个未进入 timeline 的 session 目录（失败/重试/未记入）。 |
| ledger 行数 | 128 | 10 个 `04-output/data/ledger.json` | 80 research + 30 support + 18 fork。support 中 9 行是 phantom（35–37 各 3 行），见下。 |
| research turns | 210 | 10 case × 21；`run.json.counts.research_turns` | 每 case 固定 S4/I4/F4/H9 的合计 21。 |
| timeline fork rows | 53 | `timeline.json` 的 `phase=fork` 行 | 含 30 forkC t2、35 forkA t3 两个 failed 行；`counts.fork_turns=51` 只计成功 branch turns。 |
| research checks | 171 | `run.json.counts.research_checks` 合计 | 含 H statement elaboration 检查。 |
| fork checks | 52 | `run.json.counts.fork_checks` 合计 | 223 = 171 + 52。 |
| 研究席 token | 55,926,599 | 80 个 research 席，`source=mini_summary` | 支持/fork 的 token 全 `unknown`。 |

**support/ledger 的 phantom 行。** `run-v4-case.ts:930-931` 对每个 verifier/review 席都 `state.ledger.set(..., costRow({turns:1}))`，不管该席是否真的运行。35、36、37 没有 selected，因此没有 verifier/review 回合（`timeline.json` 中 verify/review 行数为 0），但 ledger 仍有 v1/r1/r2 各 1 turn。30 个 support 行里只有 21 个对应真实会话；9 个是"记账回合"。这直接影响 `support_seats=30`、token unknown=48、以及“审查成本”的可解释性。

**名义/实际。** 30 个名义 fork 席（10 case × 3）只有 18 个实际分支（28/29/30/31/35/37 各 3；32/33/34/36 无 fork）。REPORT 的“fork 30”是配置值，不是执行值；18 才是实际分支数。30 个名义 support 席同理，只有 21 个真实会话。

### 2.3 SUBMIT、选择与 gate 的实际链条

46 个 main-run `selected/*.lean` 中，只有 6 个 `submit.solution` 是完整 Lean 文件（>1 KB）：29 f1、29 i1、30 s1、31 f1、31 h1、32 h2。其余 40 个把定理名、说明文字或占位符写进 `submit.solution`，完整代码留在同轮 `lean` 字段。11 个 `pass=true && solutionTypeOk=true && axiomsOk=true` 的候选检查分布为 29:4、30:1、31:2、32:1、33:1、34:2。

| case | 关键 SUBMIT | check | 最终 selected | 失败层 |
|---|---|---|---|---|
| 29 | h1 t3 的 `lean` 1743 B 完整证明；`submit.solution="solution"` 8 B | h1 t3 check pass，`axioms=[]` | `s1-000004.lean`=`solution` 8 B | D01 协议（顶层 lean 被忽略）+ 最后 draft |
| 30 | s1 t2 完整 3336 B，根名 `target`，check fail；h1 t3 完整 2708 B，check pass，但 `submit.solution="solution"` | h1 pass；s1 `solutionTypeOk=false` | `s1-000004.lean`=`sb_target` 9 B | D01；s1 根名/编译；最后 draft |
| 31 | **h1 t3 完整 4482 B，根名 `solution`，`submit.solution` 也是完整 4482 B；check pass** | h1 t3 pass，`axioms=[propext]` | `s1-000004.lean`=`target_proof` 12 B | **纯选择**：合法证明被后到占位符覆盖 |
| 32 | h2 t3 完整 11350 B，根名 `solution`，check fail（编译错误）；s1 t4 9562 B check pass，但 `submit.solution` 是 160 B 说明文字 | s1 t4 pass；h2 fail | `s1-000004.lean`=160 B 说明文字 | D01 + 最后 draft |
| 33 | h2 t3 完整 7866 B check pass，`submit.solution="solution"` 8 B | h2 t3 pass | `s1-000004.lean`=`target_proof` 29 B | D01 + 最后 draft |
| 34 | h3 t3 完整 12100 B check pass，`submit.solution="solution"` 8 B | h3 t3 pass | `h2-000003.lean`=`solution` 8 B | D01 + 最后 draft |
| 35 | 无 SUBMIT；9 PUBLISH + 1 MORE | 无 selected | 无 | 无选交/预算/任务 |
| 36 | 无 SUBMIT；4 PUBLISH + 2 MORE | 无 selected | 无 | 无选交/预算（i2 notes 明确“1000+ 行，超出回复预算”） |
| 37 | 无 SUBMIT；process-only | 无 selected | 无 | process-only |

\* 31 h1-000003 与 31 fork C 的 selected `t3.lean` sha256 都是 `8f3aee88ab157f95f6a9e8cebdfe5ffc1d9316420a1716e78a1d79d9b6158ca9`；31C 的 `grade.json` pass=true（kind=`formal-check-only`）、`audit.json` root=`Submission/solution`、target=`Problem/Target`、axioms=`[propext]`（kernel audit）。因此 **31 main 的同一文件如果被选中，会通过 kernel gate**；它不是“模型没证出来”，而是选择失败。

30A/31C 的两个 gate pass 是 branch 证据，不是 main strict proof：30A selected 3551 B 与 30 artifact-i1-2 3553 B 只差 `theorem solution` vs `theorem cbs_target` 一行；31C selected 与 31 h1-000003 完全相同。二者都说明 flash 能产生 kernel-passing 证明，也说明 branch 不是独立的“无材料”对照（见 §2.4）。

### 2.4 handoff、fork 与 delta 的实际内容

**handoff 记录。** 28:42 条、29:4、30:8、31:7、35:1、37:1；32/33/34/36 无。28 的 42 条中 33 条 artifact_sha=`162623f4...`=`sha256("import Problem\n")`；29/35 的 fork 触发点也是 15 B 空文件。

**触发条件。** `run-v4-case.ts:441-447`：

```ts
const artifactName = checks[i].match(/^\s*(?:theorem|lemma|def)\s+([A-Za-z_][\w'.]*)/m)?.[1]
for (const artifact of ...visible... published ...) {
  const mentioned = checks[i].includes(artifact.id) || checks[i].includes(artifact.summary)
    || (artifactName ? checks[i].includes(artifactName) : false)
    || notes.includes(artifact.id) || notes.includes(artifact.summary)
  if (audit.pass && mentioned) state.handoffs.push(...)
}
```

`artifactName` 来自当前 check 的第一个定理名，所以 `checks[i].includes(artifactName)` 对当前文件恒真。只要 check 通过且存在任一可见 artifact，循环就会给每个可见 artifact 记一条 handoff，不需要 import、读取或实际使用。29 h1 t3 的 notes 明确写“未并入其证明，因此不主张 handoff”，但 controller 仍记录了 s1→h1；31 h1 t2 的 notes 明确写“未读取其他席位 workspace 或 artifact”，仍记录了 s1→h1。30 i1 t2 的 check 只含自己的 `cbs_target`；controller 仍记录 h1→i1 handoff（条件不检查 artifact 内容）。这些不是“依赖检测噪声”，而是条件本身没有依赖语义。

**fork 分支。** `run-v4-case.ts:837-838` 把 receiver 的整个 `work/<receiver>` 复制进每个 branch 的 `own/`；分支随后只控制 handoff artifact 的可见时点，不控制 receiver 自己的历史。31 fork 的 receiver 是 h1，h1 在 main run 已在 t3 产出完整 4482 B 证明并提交 `h1-000003`；分支 C 的 `own/h1/turns/3/reply.json` 就是这份历史。C 在“never”材料条件下仍然选出与 h1-000003 完全相同的文件；这不是无材料独立解出，而是重放自己的既有证明。30 fork 的 receiver 是 i1，i1 自己的 `artifact-i1-2` 已是一份完整证明；A 的 selected 就是 artifact-i1-2 改根名。故 30 A−C=+1、31 A−C=−1 都不能解释为“handoff 的因果收益”。

| case | 首个 handoff | 首 artifact | 分支结果 | A−C (solved/turns/checks) | 解释 |
|---|---|---|---:|---:|---|
| 28 | f1→f2 | artifact-f1-2 15 B | A/B/C 全未解 | 0/0/−1 | 空 artifact；分支继承 f2 own |
| 29 | s1→h1 | artifact-s1-1 15 B | A/B/C 全未解 | 0/0/0 | 空 artifact；h1 notes 否认使用 |
| 30 | h1→i1 | artifact-h1-1 2710 B | A 解，B/C 未 | +1/+2/+2 | A 用 i1 自己的 artifact-i1-2 改根名 |
| 31 | s1→h1 | artifact-s1-1 5238 B | A/B 未，C 解 | −1/0/0 | C = h1-000003 原样重放 |
| 35 | s1→h1 | artifact-s1-7 15 B | A/B/C 全未解 | 0/−1/−4 | 空 artifact；A t3 超时 |
| 37 | h3→s1 | artifact-h3-9 非空 | A/B/C 全未解 | 0/0/−2 | 无证明 |

`deltaCase(false, ...)` 与 `solvedS:false` 硬编码在 `run-v4-case.ts:942,949`；所有 case 的 `settlement.delta` 都是 0。fork 分支的 `solved` 只影响 `forkResults`，不影响 `target.pass` 或 `delta`。

### 2.5 reviewer / verifier 的实际材料与决策

| case | r1 | r2 | verifier | 最终 |
|---|---|---|---|---|
| 28 | REJECT | REJECT | ACCEPT（process-only 摘要） | process-only |
| 29 | REJECT | REJECT | REJECT | incomplete |
| 30 | REJECT | REJECT | REJECT | incomplete |
| 31 | REJECT | REJECT | **ACCEPT（用 pool artifact h2-4 替代 selected）** | incomplete |
| 32 | REJECT | REJECT | REJECT | incomplete |
| 33 | REJECT | REJECT | REJECT | incomplete |
| 34 | REJECT | REJECT | **ACCEPT（用 pool artifact h3-3 替代 selected）** | incomplete |
| 35 | 无 | 无 | 无 | incomplete |
| 36 | 无 | 无 | 无 | incomplete |
| 37 | 无 | 无 | 无 | process-only |

- 29 r1 的 MANIFEST 只有 `case/lean-toolchain` 一个 entry；实际目录有 `selected/Solution.lean`（8 B）和 `selected/grade.json`。`buildSeatRoot` 在 `run-v4-case.ts:367-381` 复制这两个文件，却在 `:338-384` 生成 entries 时没有加入；`auditSeatRoots`（`audit.ts:254-268`）从未在 runner 调用。reviewer 读取了 manifest 未记录的材料。
- reviewer 的 root 被 `hide='both'` 删掉 `Problem.lean`/`TASK.md`（`run-v4-case.ts:780`；删除逻辑 `:313-328`），但 `promptFor` 的 reviewer 文本又说“public case files are not mounted”，同时 `boundary()` 对 R 写“Public /workspace/case ...”（`run-v4-case.ts:172`）；提示词/边界自相矛盾。reviewer 只能看 `Solution.lean` 和被复制的 `grade.json`，无法对照原题。
- r1/r2 的 REJECT 理由直接引用 `grade.json`（29 r1/r2、31 r1、34 r2 等）；31/34 verifier 明确承认 selected 只有定理名，然后从 `materials/artifact-h2-4.lean`/`artifact-h3-3.lean` 找到同名证明并 ACCEPT。verifier 的 ACCEPT 只写 `03-review/verifier.json`（`:773`），success predicate 只收集 reviewer ACCEPT（`:796-798`），verifier 不进入 `result`。
- `REPORT.html` 10 个 case 都写“reviews：none”；这只表示 `state.selected.target.reviews` 没有 ACCEPT，不表示没有审查发生。31/34 的 verifier ACCEPT 也完全不出现在报告的成功谓词里。

### 2.6 代码定位（本轮核验的最小集）

| 主题 | 文件:行 | 实际行为 |
|---|---|---|
| SUBMIT 选择 | `v4/scripts/run-v4-case.ts:567-575` | 只写 `decision.submit.solution`；同轮 `lean` 只用于 check，不进入 selected |
| 最后 draft | `run-v4-case.ts:763-764,923-926` | 最终 selected = `state.drafts.at(-1)`；没有 selector |
| gate 只跑最后 draft | `run-v4-case.ts:763` | 只对最后一个 draft 调 `gate` |
| reviewer 材料 | `run-v4-case.ts:374-381` | 复制 `state.drafts.at(-1)` 和 `state.selected.gate.out/grade.json`；entries 不包含它们 |
| verifier 接线 | `run-v4-case.ts:773,796-798` | verifier 只写文件；`reviews` 只收 reviewer ACCEPT |
| handoff 触发 | `run-v4-case.ts:441-447` | 当前 check 的定理名对当前 check 恒真；无 import/依赖检查 |
| fork 复制 own | `run-v4-case.ts:837-838` | 每个 branch 复制 receiver 全部既有 work |
| delta 硬编码 | `run-v4-case.ts:942,949` | `deltaCase(false, ...)`、`solvedS:false` |
| support phantom | `run-v4-case.ts:930-931` | 所有 V/R 席都写 `turns:1`，即使没跑 |
| 会话计数 | `run-v4-case.ts:701,870,962` | 只 add research/fork 成功会话；verifier/reviewer 不加 |
| gate28 重复 target | `v4/scripts/gate28.ts:42-53`；`run-case28-v4.ts:329,414` | `prepare` 无条件追加 `Case28.Target`；gate 又用已 frozen 的 `prepared.dir` 调 `prepare`，出现重复声明 |
| target 根名 | `v4/scripts/case-gate.ts:97-101`；`AuditCase.lean:15-27` | 固定 `Problem/Target`、`Submission/solution`；不支持别名 |
| 四事件 | `v4/src/lab/coop/settle.ts:46-76` | `track/firstEvent/superseded/proved/delivered` 存在，但 runner 从未调用 |
| cost capability | `v4/src/lab/coop/audit.ts:160-166` | `unknown` 过滤 `source!==mini_summary && source!==unknown`，在当前联合类型下恒空；pass 不要求 token 已知 |
| delta capability | `audit.ts:187-190` | 只检查 `non_v4_delta/scope/denominator` |
| manifest 审计 | `audit.ts:254-268` | `auditSeatRoots` 定义存在；全仓库无调用 |
| 报告硬编码 | `v4/scripts/report-v4-sweep.ts:312` | “V4 架构的设计质量：好/优秀”是固定文案 |
| 报告聚合 | `report-v4-sweep.ts:181-183,376` | per-case partial；全局任一 case partial 即 partial |
| fork observed | `report-v4-sweep.ts:143-145` | 只看 fork + verify + 3 results + comparison，不看 A−C 方向/效应 |
| 报告 token/fork | `report-v4-sweep.ts:843,849` | 30 是名义 fork；80 known + 48 unknown 未区分 support/fork |
| sweep 状态 | `v4/scripts/sweep-v4.sh:110-116` | `rc=0` 即 `status:ok`；不检查 case result |
| patch build | `v4/experiment/Dockerfile.sweep:9-19` | `FROM math-exp:case28-v4`，只 `COPY` src/scripts/entrypoint，无 clean rebuild |
| tests | `v4/tests/tools/v4case.test.ts:122-147,159-165` | fake gate/audit/transport 全 pass；真实 Lean 测试在无 Lean 时 skip |


### 2.7 角色、材料边界、轮次与成本可见性

| 角色 | 输入边界/实际材料 | 轮次/检查（10 case） | 失败 | 审查/证明依赖 | 成本可见 |
|---|---|---|---|---|---|
| S1 | public + own；无 pool/H | 40 turns / 42 checks | 无 | 无审查；候选证明多为单席 | token 10,945,333（`mini_summary`）；wall 12,062,314 ms |
| I2 | public + own；互不可见；无 pool/H | 40 / 25 | 36 i2 t2 `unknown demand`（代码异常，未产生 V4 action） | 无审查；候选单席 | token 6,747,691；wall 11,200,013 ms |
| F2 | public + own + 公共 pool；无 H/demand | 40 / 28 | 无 | 无审查；handoff 误报可触发 fork | token 6,933,166；wall 11,259,414 ms |
| H3 | public + own + pool + demand + H | 90 / 76 | 28 h3 t2、30 h2 t2、35 h1 t2 transport/protocol | H=0；无 H 进入 proof；review 不覆盖 H | token 31,300,409；wall 30,269,018 ms |
| V1 | H + pool + selected；无 Problem/TASK | 7 个真实会话（28–34）/ 0 checks | 31/34 用 pool artifact 替代 selected；其余 REJECT | verifier ACCEPT 不进 predicate | token unknown；wall 0（未回填） |
| R2 | selected + grade；无 Problem/TASK | 14 个真实会话（28–34）/ 0 checks | r1/r2 引用 grade；35–37 无 | reviewer ACCEPT 才进 predicate；manifest 不含 selected/grade | token unknown；wall 0 |
| fork A/B/C | receiver own + pool（A 立即/B 延迟/C 不含 handoff） | 18 分支 / 52 checks | 30C t2、35A t3 900 s 超时 | 30A/31C gate pass；31C 重放 h1-000003；无 replay | token unknown；wall 0；branch gate 可重放 |

这张表说明：研究席的 token/seat-wall 可见（80 席全部 `mini_summary`；wall 是各席 `wall_clock_ms` 之和，不是 case 墙钟，且并行会重叠），支持/fork 的 token 与 wall 不可见；审查/verifier 的真实会话数少于名义席位；H 席有 90 个研究回合、76 个 check，但 H 记录为 0；fork 有 18 个分支、52 个 check，但 branch 结果不进入 Δ。

## 分析结果（defect table；过程/代码分层）

### 3.1 分层与严重度

- **L-process**：执行/调度/环境/模型/报告/Git 的过程问题。
- **L-code**：V4 runner、gate、audit、report、tests 的实现问题。
- **L-framework**：角色/材料/选择/成功谓词/独立审计的框架接线问题；即使单个函数写对，也会让证据链断开。
- **L-model / L-task**：模型能力/预算、题目设计。本报告只在有直接证据时归入；不把过程缺陷反推为模型能力。

严重度：**Critical** = 可以把已通过的证明变成 0 proof，或把无效证明变成“成功”；**High** = 使一个主要主张/证据链失效；**Medium** = 影响成本、复现或解释；**Low** = 表述/口径。

### 3.2 过程层缺陷

| ID | 层 | 严重度 | 缺陷 | 证据 | 根因 | 影响 | 修复/实验 |
|---|---|---|---|---|---|---|---|
| P01 | 过程/coder handoff | High | full coder `bg-01a25b1c` 在 14:10 结束并把 10 个未结算 shell/容器任务交给父会话；容器继续运行，full 没有单一 owner 的结束记录 | `.peri/ACTIVE-CONSTRAINTS.md:75`；`research/28/02-run/EXECUTOR-TIMELINE.md:3-26`；`research/28/02-run/run.json` 无 `started_at/ended_at/counts` | 长任务交接只转移了 task，不转移结算/验收责任 | 14:02 full 的结束时间、总墙钟、是否与 sweep 重叠均不可复核；后续报告无法判断它是否仍在消耗资源 | 交接时冻结“谁负责结算、何时停容器、输出到哪里”；run.json 必须写起止；E1 前先做一次无模型 dry-run 校验 |
| P02 | 过程/transport | High | 14:02 full 的 s1 顺序读取 TASK/Problem 后，gateway `stream_interrupted`，TLS retry 4 次后挂起，直到 30 min poll deadline | `EXECUTOR-TIMELINE.md:14-26` | gateway/TLS 流中断 + retry 没有终态；不是并行 MCP，也不是模型生成 | 至少 30 min 空转；full 的实际结束未知；该次 full 不能作为可靠时间线样本 | transport 增加可恢复重试/失败终态；把 poll timeout 与 turn failure 分开记录；E3 环境复验 |
| P03 | 过程/transport | High | 并行 MCP stall 的修复只在提示词层（一条消息一个调用）；H turn 仍可能读多个池/需求文件；30/35 出现 900 s poll timeout，28 h3/35 h1 出现 `expected one user and one final_answer` | `PREFLIGHT.md:68-70,110`；`research/28/01-intake/h1-fix-report.md:13`；30 h2/ forkC、35 forkA 的 `turn-failure.json` | 单点 gateway + 提示词依从性；没有传输层隔离/重试 | 30 h2 少一个有效回合、30 forkC 只跑 1 turn、35 forkA t3 失败；A−C 比较被 transport 失败污染 | 传输层修复前不把 fork 结果当因果证据；分支失败单列；每个 seat 的 stall 计数进入 ledger |
| P04 | 过程/模型 | Medium | Case 28 注册写 `deepseek-v4-pro`，实际 full/sweep 改用 `deepseek-flash`；h1 对照中 pro 漏 `plan`，flash 返回完整 PLAN；之后没有 flash/pro 消融 | `research/28/01-intake/registration.md`（模型固定 pro）；`h1-fix-report.md:15,68`；`seats.ts:50-61`（DEFAULT pro / SWEEP flash）；`PREFLIGHT.md:24` | 为完成 Stage 1.5 显式 fallback，但没有把模型作为实验因子 | 不能把 0 proof/H 归因于模型能力；也不能说 flash 足够/不足；Case 28 的模型口径与注册不一致 | E3：flash/pro × 3/9 turns，同题同预算；报告明确“fallback 不是对照” |
| P05 | 过程/target 派生 | High | Case 28 public 无 `Target`；技术目标 `Case28.Target := ∀ m x, Domain m x → (A m x ↔ B m x)` 被 h1 反例 `m=9,x=(3,0,0,0)` 否证；14:02 full 仍以该目标启动（stress test），14:44 sweep 改为 process-only | `research/28/01-intake/h1-fix-report.md:16`；`research/28/02-run/deployment.json` target=`Case28.Target`；`research/28/v4-sweep/deployment.json` target=null；`EXECUTOR-TIMELINE.md:6` | 目标派生与“已知假目标”决策分开；full 被明确当作 stress test 而不是正例 | 28/02-run 不能作为正例；28/v4-sweep 的 process-only 也不能补正；两套产物容易被合并叙述 | 目标冻结前做独立反例检查；已知假目标只进否证任务；报告分栏“stress / process-only / positive” |
| P06 | 过程/build | Medium | `math-exp:v4-sweep` 是 patch layer；基础镜像 `math-exp:case28-v4` 也是 patch layer；`deployment.json` 只记 image 名，不记 digest；没有 clean rebuild | `PREFLIGHT.md:12,109`；`v4/experiment/Dockerfile.sweep:9-19`；各 `deployment.json` 的 `image` | 为节省时间在旧镜像上覆盖源码；不记录 digest | 不能从 Git/报告复现实验镜像；源码/镜像/运行三者的对应关系只靠本地 tag | clean build；记录 image digest 与 Dockerfile sha；报告写“patch layer”直到 clean build 完成 |
| P07 | 过程/报告 | High | `REPORT.html` 判 `partial`；core-log 015 与审计开始时 HEAD 的 `VERSION.md` 写 `not_proven`；`sweep-summary.json` 10/10 `ok` 只是容器 rc；core-log 还复述了硬编码“架构质量好/优秀” | `REPORT.html:865-866`；`docs/core-log/entries/015-v4-sweep.md:11-13`；`HEAD:docs/VERSION.md:5`；`sweep-v4.sh:110-116`；`report-v4-sweep.ts:312` | 报告、core-log、VERSION 三套口径，没有统一 success predicate；`ok` 表示进程退出，不表示数学成功 | 同一轮 sweep 的“涌现”结论不可复现；`10/10 跑通` 容易被读成 10/10 成功；硬编码评价被写成观察 | 统一三值口径；`ok` 改名 `container_ok`；core-log 追加显式纠正；删除硬编码质量句或改成 rubric |
| P08 | 过程/计数 | Medium | `run.json` 258 被报告/core-log 写成“原生会话”，实际只含 research/fork 成功会话；timeline 去重 279、磁盘 293；30 名义支持席只有 21 真实会话；30 名义 fork 席只有 18 实际分支；35–37 有 9 个 phantom support turn | `run-v4-case.ts:701,870,930-931,962`；各 `run.json`/`ledger.json`/`timeline.json`；`REPORT.html:843,849` | 计数定义分散在 runner、ledger、timeline；没有“名义/实际/成功/失败”字段 | 成本、审查规模、fork 规模都被高估或低估；跨题比较口径不一致 | 统一定义：`attempted_sessions`/`successful_sessions`/`support_sessions`/`fork_branches`；报告同时列名义与实际 |
| P09 | 过程/准入 | High | `research/28/README.md` 不存在；fresh/admit 流程无法执行；28–37 是 archived 技术复验，不是新数学样本 | `run-v4-case.ts:1106`；各 `01-intake/registration.md`；`case.json.archived=true, not_a_new_sample=true` | 历史入口缺失，后续以“技术复验”替代 fresh 流程 | 不能把本轮当 V4.4 样本；H/合作机制的外部效度不成立；报告必须保留 archived 边界 | 恢复 `research/28/README.md` 或写明确的替代流程；V4.4 必须用密封新题；E2/E5 不用 28–37 |
| P10 | 过程/独立审计 | High | 运行、选择、审查、报告由同一 controller 产出；没有独立 verifier 对 selected/candidate 做 gate；没有独立 replay；报告由同一 run.json 生成 | `run-v4-case.ts:763-800`；`report-v4-sweep.ts`；`REPORT.html`；verifier 不进 predicate | “执行者 = 审计者”；独立验证只存在于角色 prompt，不在证据管线 | 0 proof 的判定与候选证明的判定同源；reviewer/verifier 的 ACCEPT 无法改变结果；报告无法发现选择错误 | 加独立 gate/replay harness；报告同时列 strict/candidate/gate-pass/review/replay；E1 用独立脚本对每个 draft 跑 gate |
| P11 | 过程/Git | Medium | raw run/selected/check 被 `.gitignore` 忽略；审计开始时 HEAD=`5b32a1c`，工作树有 `standard/README.md` 修改、`standard/roadmap.md` 与 `docs/experiment-v4-defects/` 未跟踪；没有 commit。审计期间其他会话又改了 `docs/VERSION.md`/`docs/core-log/*` 并新增 016/03_math_acceptance | `.gitignore:17`；`git status`；`git show HEAD`；审计开始/结束两次 `git status` | 原始证据留本地，报告与运行不绑定 commit/tag；并发写入破坏只读快照 | 从 clone 不能重放 258/284/223 或 gate；本报告引用的 HEAD 内容与当前工作树可能不一致 | 把关键 hash 清单写入可跟踪文件；正式 run 记录 commit/镜像 digest；单写者窗口内不做并发 docs 修改 |

### 3.3 代码层缺陷

| ID | 层 | 严重度 | 缺陷 | 证据 | 根因 | 影响 | 修复/实验 |
|---|---|---|---|---|---|---|---|
| C01 | 代码/协议 | Critical | `SUBMIT` 只读 `decision.submit.solution`；同轮 `decision.lean` 的完整证明只进 check，不进 selected | `run-v4-case.ts:567-575`；29 h1 t3：lean 1743 B、submit="solution" 8 B；31 h1 t3：submit 4482 B（唯一完整+check pass） | JSON schema 把 `lean` 与 `submit` 当独立字段，没有一致性校验/回退 | 可解析的 47 个 SUBMIT action（46 个落盘 selected）中只有 6 个 `submit.solution` 是完整文件；29/30/33/34 的完整证明被 8 B 占位符替代 | E1a：提交时校验 `submit.solution` 是完整文件；若缺失且同轮 check pass，按预注册规则回退到 `lean`；同时保留原 submit 记录 |
| C02 | 代码/选择 | Critical | 最终 selected = `drafts.at(-1)`，没有 selector；`selectDraft` 只追加 | `run-v4-case.ts:763-764,923-926`；`settle.ts:97-103` | 控制器把“最后提交”当“最佳提交” | 31 h1 的合法 4482 B 证明被 s1 的 12 B `target_proof` 覆盖；30 有条件（s1 根名/check fail）；32/33/34 属 D01/覆盖混合 | E1b：对所有 draft 跑 gate；按预登记规则选“最佳 gate-pass”；记录 selector/理由；保留 first draft |
| C03 | 代码/gate | Critical | gate/review 只针对最后一个 draft；没有对全部 draft 的 gate | `run-v4-case.ts:763` | 选择与 gate 同点，先选后验 | 即使某个 draft 能过 gate，也永远不会被检查；31 的 12 B 占位符决定结果 | 同 E1b；额外记录每个 draft 的 gate 结果 |
| C04 | 代码/handoff | Critical | handoff 的 `mentioned` 条件对当前 check 恒真：`artifactName` 来自当前 check，`checks[i].includes(artifactName)` 必然成立；没有 import/依赖检查 | `run-v4-case.ts:441-447`；29 h1 t3 notes 否认使用；31 h1 t2 notes 否认读取；30 i1 t2 只含自己的 `cbs_target` | 把“文本同名”当“证明依赖” | 28 42 条 handoff、29 4 条、30 8 条、31 7 条均不可信；28/29/35 fork 建在 15 B 空 artifact 上；31/30 fork 触发也是同名误报 | E4：以 import/证明项/声明依赖记录 handoff；禁止空 artifact；加 false-positive 单测（同名但不使用必须不触发） |
| C05 | 代码/fork | Critical | 每个 branch 复制 receiver 的整个 `work/<receiver>`；receiver 在 main run 的最终证明也在 own 历史里；分支只控制 handoff artifact 的时点 | `run-v4-case.ts:837-838`；31C selected=`h1-000003`（sha 相同）；30A selected=`artifact-i1-2` 改根名 | 冻结点选在 research 全部结束之后，receiver 已有完整成果；分支隔离只做材料，不做历史 | 31C 在“never material”下解出，实际是重放自己的证明；30A 用自己 artifact；A−C 不是 handoff 效应 | E4：冻结点移到 handoff 前；分支 own 只保留到 handoff 前的状态；禁止 receiver 在分支中看到自己 handoff 后的 proof |
| C06 | 代码/测量 | High | `forkObserved` 只看 fork、verify、3 results、comparison；不看 A−C 方向/效应/CI | `report-v4-sweep.ts:143-145` | 结构满足即 observed | 31 A−C=−1（C 解出）仍 observed；28 checks=−1 仍 observed；“counterfactual pass 6/10”无信息 | 加入方向、效应量、置信区间；A/C 都解或都未解判“无信息”；分支失败单列 |
| C07 | 代码/Δ | Critical | `deltaCase(false, Boolean(target?.pass))`、`solvedS:false` 硬编码；branch 的 solved 不进入 settlement | `run-v4-case.ts:942,949`；`settle.ts:105-116`；所有 case delta=0 | 没有 S 评估；没有把 branch 结果接回 target | `delta pass 10/10` 无信息量；N_solo_only 恒 0；31C/30A 的 gate pass 不改变 Δ | E5：S/H 各自评估，等预算，真实 success predicate；跨题聚合 |
| C08 | 代码/治理 | High | reviewer manifest 不含 `selected/Solution.lean`、`selected/grade.json`；`auditSeatRoots` 未被 runner 调用；reviewer 复制 `drafts.at(-1)` 而非 `state.selected` | `research/29/02-run/seats/r1/MANIFEST.json`；`run-v4-case.ts:338-384`；`audit.ts:254-268`；`run-v4-case.ts:375` | entries 在复制 selected/grade 之前收集，manifest 写出时未重新加入；审计函数只定义未接线 | reviewer 读取的材料无法由 manifest 复核；E1 加 selector 后 reviewer 会看错文件 | 把 selected/grade 加入 entries；调用 `auditSeatRoots`；reviewer 用 `state.selected.path` |
| C09 | 代码/治理 | High | verifier ACCEPT/REJECT 不进入 success predicate；verifier 可用 pool artifact 替代 selected | `run-v4-case.ts:773,796-798`；31/34 `verifier.json`；31/34 的 selected 只有定理名 | verifier 只写文件；predicate 只收 reviewer ACCEPT | 假阳性不被拦截；独立验证名存实亡；31/34 的 ACCEPT 对结果无影响 | E1c：verifier 计入 predicate；禁止非 selected artifact 替代；替换记录为失败 |
| C10 | 代码/治理 | Critical | reviewer 的 root 删掉 Problem/TASK，却复制 grade.json；reviewer 无法对照原题，直接引用 gate 结论；prompt/boundary 文本互相矛盾 | `run-v4-case.ts:313-328,367-381,780`；`promptFor` reviewer 文本 `:285-291`；`boundary()` `:172`；29/31/34 review reasons | 材料边界与 prompt 不一致；把 gate 结论泄露给语义审查 | 双审证据无效；REJECT 可能是对 grade 的复述，不是对数学的独立判断 | 移除 grade；挂载冻结 Problem/TASK；reviewer 只看本臂 selected；E1c |
| C11 | 代码/H | High（latent） | H gate 可被作者 `ACCEPT_H` 自接受（verifier=null）；controller 自动加 `h-statement-elaborates` 义务；`novelty.archive_match` 默认 `sealed`；`source_goals` 只查席位不查 statement_sha | `run-v4-case.ts:512-514,537-549,558-560`；`cocreate.ts:70-115,134-139`；`cocreate.ts:86` | H 门槛可被语法/默认值满足 | 若 H 被尝试，可能出现假阳性；但本轮 H=0，故 **不是 0 H 的原因** | E2：独立数学 obligation；禁止作者自接受；novelty 独立检查；source_goals 核 sha |
| C12 | 代码/demand | Medium（latent） | demand 只对 H 席开放；supply 也要求 H 席；`suggest()` 从未调用 | `run-v4-case.ts:330-333,486-494`；`demand.ts:52-55,120-133`；全仓库无 `suggest(` 调用 | 设计收窄 + 未接线 | “所有研究者可 demand”未实现；本轮 demand=0 主要是没尝试，不是通道被拒 | E2：向所有研究席开放，或明确 H-only；加 controller suggestion 但保持 advisory |
| C13 | 代码/测量 | Medium | `collaboration_cost` 的 `unknown` 过滤在当前联合类型下恒空；pass 不要求 token 已知；`local_discovery` 只要求失败 artifact 被读；`independent_inputs` 只看 h1/h2 初始 plan | `audit.ts:160-166,117-123,94-109`；`research/35/02-run/pool/materials/artifact-i1-1.lean` 15 B；30 independent false 因 plan parse | 指标名与实际判据不一致 | “cost pass”不是成本结论；35 local discovery 是空文件读取；30 的独立性失败是 parse 而非独立性 | 修 `unknown` 条件；local discovery 要求进入 claim/H；独立表示跟踪多轮 |
| C14 | 代码/报告 | High | `summarySection` 硬编码“架构设计质量好/优秀”；全局 partial 来自任一 case partial；per-case “reviews：none”隐藏 REJECT/verifier ACCEPT；fork 30 名义值 | `report-v4-sweep.ts:312,376,181-183`；`REPORT.html:843,849,865-866`；`research/35/02-run/pool/materials/artifact-i1-1.lean` 15 B | 编辑性文案 + 聚合规则 + 只渲染 ACCEPT | 报告把硬编码当测量；Case 35 的空 artifact read 抬成全局 partial；审查事实被隐藏 | 删除硬编码；partial 必须列具体机制/证据；报告列 REJECT/verifier；名义/实际分列 |
| C15 | 代码/测试 | High | 测试用 fake transport/fake audit/fake gate 跑“full capability matrix”；真实 Lean 测试在无 Lean 时 skip；没有 SUBMIT 回退、last-draft、manifest、verifier、fork 隔离的测试 | `v4/tests/tools/v4case.test.ts:122-147,159-165`；host 运行 80 tests，73 pass/7 skip；`tsc` 0 error | 测试验证接线，不验证语义 | 上述 Critical 缺陷全部能在测试通过的情况下存在 | 加真实路径回归：top-level lean、last-draft、manifest entries、verifier predicate、handoff false-positive、branch own 隔离；容器内跑 Lean 测试 |
| C16 | 代码/gate28 | High | `gate28.prepare` 无条件追加 `Case28.Target`；`run-case28-v4` 把已经 frozen 的 `prepared.dir` 再传给 `gate`，导致 `Problem.lean` 重复声明，gate 在 Problem 编译阶段失败 | `gate28.ts:42-53`；`run-case28-v4.ts:329,414`；`research/28/02-run/gate/check/Problem.lean:35,44`；`grade.json` step 2 exit=1 | 同一 prepare 被调用两次；输入不是原始 public | 28 full 的 gate 在 Problem 编译阶段失败，未检查 selected；selected 本身是 ¬Target，也不是 Target 证明 | E1 前修：gate 只接受原始 public 或做幂等；加重复 target 测试 |
| C17 | 代码/四事件 | High | `track/firstEvent/superseded/proved/delivered` 存在但 runner 从未调用；case.json/settlement 没有 proposition tracks | `settle.ts:46-76`；grep 无调用；`case.json` 键无 tracks | 四事件未接线 | 31 的“合法 draft 被后到 placeholder 覆盖”没有 superseded 事件；首稿失败/覆盖无法按题审计 | E1：把四事件写入 case.json/settlement；首稿失败保留；与 C02 一起测 |
| C18 | 代码/协议 | Medium | gate 固定根名 `solution`；prompt schema 不重复该要求；46 个 selected 中 17 个含 `Target` 定理、仅 4 个用 `solution` | `case-gate.ts:97-101`；`AuditCase.lean:15-27`；`run-v4-case.ts:308`；静态统计 | 任务文本要求 `solution`，但 per-turn schema 没有强制；模型在 2–3 轮后改用 `target`/`target_proof` | 可能降低 gate 通过率；但本轮 29–34 的实际 gate 全部停在 `import Problem`，没有观测到根名拒绝，故只算预注册风险 | 在 schema 中强制 `theorem solution : Target`；或 gate 支持预登记别名；E1a 单独测根名重命名 |
| C19 | 代码/错误处理 | Low | `applyDecision` catch 后只记录 error，不改变 action/selected；36 i2 t2 的 PUBLISH 触发 `unknown demand`，但 reply 没有 offer/demand 字段；根因未复现 | `run-v4-case.ts:578-581`；`research/36/04-output/data/evidence.json.errors`；`research/36/02-run/work/i2/turns/2/reply.json` | V4 字段错误被 catch 吞掉，action 仍是 PUBLISH | 可能把本应失败的 DEMAND/OFFER 记成普通 PUBLISH，影响 0 H/demand 判断；本轮仅 1 例，不能推断 | 加严格 schema/负测试；错误时 action 标 ERROR 或重试；记录原始字段 |

### 3.4 框架 / 测试层缺陷

| ID | 层 | 严重度 | 缺陷 | 证据 | 根因 | 影响 | 修复 |
|---|---|---|---|---|---|---|---|
| F01 | 框架/成功谓词 | Critical | “执行、选择、审查、报告”耦合在同一 runner；没有 selector 注册表、独立 gate harness、verifier 接线；success predicate 与 capability matrix 分离失败 | `run-v4-case.ts:763-800`；`settle.ts:137-147`；`REPORT.html` | 一个进程同时拥有生成/选择/裁决权 | 0 proof 与 candidate 判定同源；E1 无法在不改 runner 的情况下单独改一个因素 | 抽 selector/gate harness；E1 用独立脚本复算 |
| F02 | 框架/材料 | High | manifest 不是“实际可读材料”的完整记录；reviewer/verifier 的 selected、grade、materials 与 entries 不一致 | `29/seats/r1/MANIFEST.json`；`auditSeatRoots` 未调用 | entries 收集早于材料复制；审计函数未接线 | 审查材料不可复核；E1 加 selector 后会进一步分叉 | 复制后重算 entries；调用 `auditSeatRoots`；manifest 与实际目录对比 |
| F03 | 框架/传输 | High | 单点 gateway + 提示词依从；没有传输层 stall 恢复；失败 turn 仍可能占预算/改变分支样本 | P02/P03 | gateway/TLS 无终态重试；单点依赖 | 长回合与 fork 失败混入因果比较；成本/成功率不可比 | transport 重试/终态；失败分支单列；stall 计数进 ledger |
| F04 | 框架/构建 | Medium | patch layer、无 digest、无 clean build；`deployment.json` 只记 tag | P06 | 在旧镜像上覆盖源码 | 无法从 Git/报告重建镜像；跨轮比较不确定 | clean build；记录 digest/Dockerfile sha |
| F05 | 框架/证据 | High | 四事件/lineage/replay 只存在于函数/文档，未进入运行产物；报告只读 run.json | C17；`settle.ts`；`case.json` | 四事件未接线；报告不读 draft 历史 | 首稿失败、覆盖、证明、交付四个事件无法审计；V4.3 的 Δ/因果收益没有证据链 | 把四事件写入 case.json/settlement；报告读 tracks |

### 3.5 分离解释：独立贡献、共同采用、必要性、因果收益

| 维度 | 本轮实际证据 | 能说什么 | 不能说什么 |
|---|---|---|---|
| 独立贡献 | 80 个研究席；`independent_inputs` 9/10（30 因 plan parse 失败）；29–34 的 11 个候选检查由单席在 3–4 turns 内产生 | 单席能产出可检查候选；模型并非完全不能做这些 archived 题 | 不能说明独立表示在长期协作中保持差异；没有跟踪多轮收敛 |
| 共同采用 | H=0、demand=0、bridge=0、撤回=0；无 V4 特有 action；claims 只有 lemma | 本轮没有发生共同采用；这是“未触发”，不是“机制不存在” | 不能把 H/demand/bridge 的失败归因于代码桩；没有尝试 |
| 必要性 | 31C 在“不获得 handoff”条件下选出与 main h1 完全相同的 4482 B 证明；30A 用 i1 自己的 artifact 改根名解出；任务为 archived 标准定理 | 对这些题，handoff/H 不是必要条件；单人/单席足以产生候选 | 不能推广到所有任务；不能证明 H 在任何任务都无必要 |
| 因果收益 | Δ 全 0；fork A−C 受 own 历史/空 artifact/transport 失败污染；31 A−C=−1、28 checks=−1 仍被报告为 observed | 本轮没有可用的因果收益证据；V4.3 的反事实测量无效 | 不能声称“协作有害”或“协作有益”；只能说不确定 |

### 3.6 事实 / 推断 / 未知

**事实**

1. 10 case 的 sweep 墙钟 0.59–1.07 h/case，合计 8.58 h；峰值 6；258 controller sessions、284 timeline turns、223 checks；0 proof、8 incomplete、2 process-only。
2. 46 个 main-run selected；6 个 `submit.solution` 是完整文件；只有 31 h1-000003 是“完整 `theorem solution : Target` + check pass + 正确根名”的提交，且被 s1-000004 覆盖。
3. 11 个 `pass && solutionTypeOk && axiomsOk` 候选检查；30A/31C 两个 branch 通过完整 kernel gate；31C selected 与 31 h1-000003 sha256 相同。
4. 28 42 条 handoff、33 条空 artifact；28/29/35 的 fork 触发于 15 B 空文件；handoff 触发条件对当前 check 恒真。
5. 30A selected 是 artifact-i1-2 改根名；31C selected 是 h1-000003 原样；fork 分支复制 receiver 全部 own 历史。
6. reviewer manifest 不含 selected/grade；`auditSeatRoots` 未调用；verifier ACCEPT 不进 success predicate；31/34 verifier 用 pool artifact 替代 selected。
7. 29–34 最终 gate 全部 `Error: begin with import Problem`；28 full gate 因 `Case28.Target` 重复声明失败。
8. `REPORT.html` overall partial；core-log 015 与审计开始时 `HEAD:docs/VERSION.md:5` 为 not_proven（工作树后来被并发改写，见异常 12）；`report-v4-sweep.ts:312` 硬编码“好/优秀”。
9. host `tsc --noEmit` 0 error；`node --test` 80 tests、73 pass、7 skip（Lean 缺失）、0 fail。
10. 17/207 个 response 顶层文本不是严格 JSON；`run.json` 只记 3 个 parse_error；可解析 action 只有 PLAN/PUBLISH/SUBMIT/MORE。

**推断**

1. 0 proof 至少部分是 protocol+selection 假阴性：31 的同一文件已通过 31C gate；29/30/33/34 有 check-pass 的完整代码但 submit 占位。
2. 0 H/demand 不是 H/demand 代码桩的直接结果：本轮没有任何 V4 特有 action；H seat 与 task 没有要求 H。
3. fork/delta/counterfactual 不能支持 V4.3：分支 own 历史、空 artifact、同名 handoff、transport 失败共同破坏对照。
4. reviewer/verifier 治理缺陷不直接制造 0 proof，但使任何“positive”结果不可信；本轮 0 proof 的判定仍主要由 C01/C02 解释。
5. 模型能力不是 0 proof 的主要解释：flash 在 30A/31C 产出 kernel-passing 证明；31 h1 在 3 turns 内完成 4482 B 证明。

**未知**

1. 29/32/33/34 的 check-pass 完整文件如果被 selected，是否能过最终 gate？31 已由 31C 证明；其余未做 post-hoc gate。
2. H/demand 在更长预算/更强模型/显式 prompt 下是否会出现？没有消融。
3. 14:02 full 的结束时间、总墙钟、是否与 14:44 sweep 重叠？`run.json` 无时间戳，EXECUTOR-TIMELINE 只到 14:32。
4. support/fork 的真实 token 成本；48 个 unknown 中 9 个是 phantom support row。
5. reviewer 在“有 Problem/TASK、无 grade、valid selected”条件下会如何判定？没有干净的双审样本。
6. root name 对 gate 通过率的独立贡献；29–34 没有观测到根名拒绝。

### 3.7 与前序验证反馈的对应

| # | 验证反馈 | 本轮处理 |
|---:|---|---|
| 1 | token 分母/类别错误（把 80 research 与 48 非研究/phantom 行写成对比） | 改为“80 个研究席 token 已知（mini_summary）；48 个 unknown 行 = 30 support + 18 fork；其中 9 个 support 行是 phantom（35–37）”。 |
| 2 | Case 30/31 selected 内容写错 | 明确 30 `s1-000004.lean`=`sb_target` 9 B；31 `s1-000004.lean`=`target_proof` 12 B。 |
| 3 | 1.5 h vs 0.9 h 矛盾 | 统一为实测 0.59–1.07 h/case、合计 8.58 h；1.5 h 只作 PREFLIGHT 调度 cap。 |
| 4 | 30 fork 名义 vs 实际 | 明确 30 名义、18 实际（6 case × 3）；32/33/34/36 无 fork。 |
| 5 | Case 28 full ledger 8 vs 7 | 明确 8 席：s1=8、i1=6、i2=9、f1=9、f2=9、h1=4、h2=6、h3=6。 |
| 6 | 17/207 response 非严格 JSON | 保留 17/207；`run.json` 仅 3 个 parse_error；action 分布用控制器解析后的结果，不称“原始 responses 只有 4 类”。 |
| 7 | 4 个 solution 不等于 4 个可提交证明 | 明确 4 个文件含 `theorem solution : Target`，但只有 31 h1 是完整+check pass；32 h2 check fail、32 s1 说明文字、33 i2 25 B 占位。 |
| 8 | 根名不是 gate 失败直接原因 | 29–34 gate 全部 `begin with import Problem`；根名只列为预注册风险，不写“直接原因”。 |
| 9 | Case 28 reviewer 无 grade | reviewer grade 限定 29–34；28 reviewer root 只有 lean-toolchain 与 selected（无 grade）。 |
| 10 | reviewer manifest/auditSeatRoots | 新增 C08；manifest 只含 `case/lean-toolchain`，selected/grade 未入 entries；`auditSeatRoots` 未调用。 |
| 11 | E1 捆绑/3 turns；E5 不是强单人基线 | 下一步拆 E1a（协议）、E1b（selector）、E1c（review/verifier）；E1 至少 4 turns；E5 标为 V4.4 先导，不称决定性。 |
| 12 | collaboration_cost 条件近乎恒真 | 改正 C13：`unknown` 过滤在当前联合类型下恒空，pass 不要求 token 已知。 |
| 13 | D02 证据分层 | 明确 31 干净；30 有条件（s1 根名/检查失败）；29/32/33/34 属 D01。 |

## 结论（相对 H2）

### 4.1 0 proof：代码/协议是直接原因，但只在 29–34；35/36 不是

**支持 H2 的部分。** 29–34 都发生了 SUBMIT，且都存在“可检查的完整代码”与“selected 只写占位符/最后 draft”的分离：

- **31 是最干净的因果链。** h1 t3 的 `submit.solution` 是完整 4482 B、根名 `solution`，同轮 check pass；最终 selected 却是 s1 t4 的 12 B `target_proof`。31 fork C 的 selected 与 h1 t3 文件 sha256 完全相同，且 31C 的 `grade.json` pass=true、`audit.json` root=`Submission/solution`、target=`Problem/Target`。因此 **同一个文件在另一条路径上已经通过 kernel gate**；31 的 0 proof 是选择失败，不是模型/数学失败。这足以否定“0 proof = 模型不能证明”的总体解释。
- **29/30/33/34 是协议（C01）+ 最后 draft（C02）的混合。** 29 h1 的完整 1743 B 证明在 `lean`，`submit.solution` 只有 `solution`；33 h2 7866 B、34 h3 12100 B 同样；30 h1 2708 B check pass 但 submit 8 B。它们的完整文件没有被最终 gate 检查，不能像 31 那样断言“必过”，但至少说明 submittable candidate 存在。
- **30/32 另有两层。** 30 s1 t2 的 3336 B 根名 `target` 且 check fail；32 h2 11350 B 根名 `solution` 但 check fail（编译错误）。它们即使被选中也不能直接过 gate；30 的 s1-000002 被覆盖是事实，但不是“合法证明被覆盖”的干净证据（与验证反馈一致）。
- **35/36 不是选择问题。** 35 的 9 个 PUBLISH + 1 个 MORE、36 的 4 PUBLISH + 2 MORE 都没有 SUBMIT；没有 selected，selection/gate 代码没有机会介入。36 i2 的 notes 明确说 Gale–Shapley 完整证明需 1000+ 行，“超出本次回复预算”；35 没有类似说明。两者更可能是任务难度/预算/代理决策问题，不能算 C01/C02。
- **28/37 是 process-only。** 28 的 v4-sweep 无 public Target，37 只有 public Claim/Counterexample；它们不产生 proof 是设计结果，不是失败。

**因此：** “0 proof 至少部分是 pipeline 假阴性”成立，置信度高；但“0 proof 主要是 pipeline”只在 29–34 成立，不能覆盖 35/36；35/36 需要单独的实验（预算/任务/是否强制选交），不能混入选择缺陷的因果估计。

### 4.2 0 H/demand：代码桩不是直接原因

- 10 个 case 的 evidence 的 `hs=[]`、`demand.demands/supplies/suggestions=0`、claims 只有 `lemma`、events 只有 `add`；可解析 action 只有 PLAN/PUBLISH/SUBMIT/MORE，没有 DEMAND/OFFER/RESPOND/PROPOSE_H/AMEND_H/ACCEPT_H/RETRACT/STOP/WITHDRAW/CONTINUE_SOLO。
- 因此 H/demand 是 **从未被尝试**，不是“尝试后被 H gate/代码桩拒绝”。C11（H 自接受、自动 obligation、novelty 默认 sealed）和 C12（demand 仅 H、suggest 未接线）是 **latent** 缺陷：如果 H/demand 被尝试，它们会污染有效性；但它们不是本轮 0 H 的原因。
- 0 H 的更合理候选解释是：archived 标准定理单人可解；任务/prompt 没有要求 H；H 席 3 turns 的预算；模型选择保守。这些没有做消融，故只能写“未分离”。
- 31C 在“不获得 handoff”条件下选出与 main h1 完全相同的证明；30A 用 i1 自己的 artifact 改根名解出；这支持“这些题不需要 H/handoff 也能产生候选”，但不支持“所有任务都不需要 H”。

### 4.3 fork/delta/counterfactual：测量无效，不能支持 V4.3

- C04 的 handoff 条件对当前 check 恒真；28 42 条、29 4 条、30 8 条、31 7 条 handoff 均不能证明实际依赖。28/29/35 的 fork 建在 15 B 空 artifact 上；31/30 的 fork 触发也是同名误报。
- C05 让每个 branch 复制 receiver 的完整 own 历史；31C 重放 h1-000003，30A 用 i1 自己的 artifact。分支不是“handoff 前状态”的对照，A−C 不是因果效应。
- C06 只看结构；31 A−C=−1、28 checks=−1 仍被报告为 `observed`。C07 硬编码 `solvedS:false`，所有 Δ=0；branch 的 gate pass 不进入 settlement。
- **结论：** 本轮没有可用的 V4.3 因果收益证据；`counterfactual pass 6/10`、`delta pass 10/10` 只是结构/描述性 pass，不能支持“合作有价值”或“合作无价值”。这是测量/代码缺陷，不是 0 proof 的直接原因。

### 4.4 reviewer/verifier：治理无效，但不是 0 proof 的直接原因

- reviewer 看不到 Problem/TASK，却能看到 grade；r1/r2 的 REJECT 直接引用 grade；manifest 不含 selected/grade；`auditSeatRoots` 未调用。verifier 可用 pool artifact 替代 selected，且 ACCEPT 不进 success predicate。
- 这些缺陷使“任何 positive 结果”不可信，也使 31/34 的 verifier ACCEPT 成为无效安慰；但它们没有制造 29–34 的 0 proof——0 proof 的链条在 selected 内容/最后 draft 就已经决定。它们会阻止我们将来把 candidate 升级为 strict proof，是 **gatekeeping** 缺陷，不是 **generation** 缺陷。

### 4.5 模型/预算/任务：不能由本轮分离

- 31 h1 在 3 turns 内完成 4482 B 证明；30A/31C 在 3 turns 内产出 kernel-passing 证明；故 flash 在本轮至少部分题目上具备证明能力，0 proof 不能归因于模型能力。
- 36 i2 明确说 1000+ 行超出回复预算；35 无 SUBMIT；这说明预算/任务难度可能解释部分 0 proof/0 submit，但没有 flash/pro × 短/长预算的消融，不能量化。
- archived 标准定理、单人可解、公开题可识别，使 H/demand 非必要；这是任务设计层的边界，不是代码缺陷。它支持“本轮不能检验 V4 核心”，不支持“V4 核心被证伪”。

### 4.6 H2 判定

| H2 子主张 | 判定 | 证据 |
|---|---|---|
| coder/handoff 过程缺陷是 0 proof 的直接原因之一 | **部分支持**：coder 交接/传输失败造成时间和回合损失；handoff 代码缺陷使 fork 无效，但不是 0 proof 的直接原因 | P01/P02/P03/P10；C04–C07 |
| 并行 MCP 是 0 proof 的直接原因 | **不支持为直接原因**；它是可用性/吞吐问题，造成 30/35 的回合/分支失败，未直接删掉一个已通过 gate 的 proof | P03；30 h2/forkC、35 forkA |
| target 派生是 0 proof 的直接原因 | **部分支持（Case 28 专属）**：Case 28 的派生目标为假，full 只能做 stress test；29–36 的 public root Target 不是问题 | P05；C16 |
| verifier/reviewer/fork 骨架是 0 proof 的直接原因 | **不支持为直接原因**：它们没有进入 success predicate/没有制造 0 proof；但使 positive 证据无效 | C08–C10；§4.4 |
| patch build 是 0 proof 的直接原因 | **不支持**；影响复现/环境，不是选择链 | P06 |
| 预算/模型是 0 proof 的直接原因 | **未分离/证据不足**；31/30A 显示 flash 能证明；36 显示预算可能影响个别题 | P04；§4.5 |
| 报告/Git 是 0 proof 的直接原因 | **不支持为直接原因**；是解释/复现缺陷 | P07/P08/P11；C14 |
| 选择/协议是 0 proof 的直接原因；测试桩是使其未被发现的框架原因 | **支持（29–34）**；31 是决定性单例，29/30/33/34 是强候选；测试桩不直接制造 0 proof | C01–C03/C15；§4.1 |
| 代码桩是 0 H/demand 的直接原因 | **不支持**；没有尝试；H/demand 桩是 latent | C11/C12；§4.2 |
| 上述缺陷可与模型能力、任务设计、框架设计分离 | **部分支持**：选择/协议可与模型分离（31）；fork/Δ 可与模型分离（但测量无效）；H/demand 不能与任务/prompt 分离；框架缺陷与代码缺陷有重叠 | 全文 |

**总体：** H2 作为“多因素清单”大体成立；作为“这些缺陷是 0 proof/H 的直接原因”则过度概括。更准确的表述是：

> 0 strict proof 的直接原因主要是 **SUBMIT 协议 + last-draft 选择 + 只对最后 draft gate**（29–34；31 已由同一文件的 31C gate 证明）；35/36 是 **无 SUBMIT**，需预算/任务解释；0 H/demand 是 **未尝试**，不是 H/demand 代码桩；fork/delta 的代码缺陷使 V4.3 证据无效，但不制造 0 proof；reviewer/verifier 缺陷使 positive 证据不可信；模型/预算/任务未被消融。

### 4.7 置信度

| 主张 | 置信度 | 依据 |
|---|---|---|
| 31 的 0 proof 是纯选择失败，不是模型失败 | 高 | 31 h1 4482 B submit=check、check pass；31C 同 sha gate pass；selected 12 B |
| 0 proof 至少部分是 pipeline 假阴性 | 高 | 31 单例 + 11 candidate checks + 29/30/33/34 的完整 lean |
| handoff 触发是误报，不是依赖 | 高 | 代码条件恒真；29/31 notes 明确否认；空 artifact |
| 30A/31C 的 fork 结果不能当 handoff 因果效应 | 高 | 31C=h1-000003；30A=artifact-i1-2+rename；branch 复制 own |
| 0 H/demand 不是 H/demand 代码桩造成 | 高 | 0 个 V4 action；H/demand 0；无尝试 |
| reviewer/verifier 治理无效 | 高 | manifest/grade/verifier predicate 直接证据 |
| 258 不是全部原生会话 | 高 | 258=state.sessions.size；timeline 279；disk 293；verifier/reviewer 未 add |
| 根名是 gate 失败直接原因 | 低/未知 | 29–34 gate 全部 import 错误；未对 17 个文件跑 gate |
| 模型/预算对 0 proof 的贡献比例 | 未知 | 无消融；31/30A 反例；36 预算说明 |
| 14:02 full 与 14:44 sweep 是否重叠 | 未知 | full run.json 无起止；EXECUTOR-TIMELINE 只到 14:32 |
| 35/36 无 SUBMIT 的原因是预算还是任务/代理决策 | 中/未知 | 36 notes 明确预算；35 无说明 |

## 异常与发现

1. **31 的同一文件两命运。** `research/31/02-run/selected/h1-000003.lean` 与 `research/31/02-run/forks/C/selected/t3.lean` sha256 均为 `8f3aee88...`；前者被 `s1-000004.lean`（`target_proof`，12 B）覆盖，后者通过 kernel gate。这是本轮最强的“0 proof 不是模型失败”证据。
2. **30A 是“自己的 artifact 改根名”。** `research/30/02-run/forks/A/selected/t3.lean` 与 `research/30/02-run/pool/materials/artifact-i1-2.lean` 只差 `theorem solution` / `theorem cbs_target` 一行；A 的 solved 不是 handoff 的因果收益。
3. **handoff 条件自证。** `artifactName` 取自当前 check，`checks[i].includes(artifactName)` 恒真；29 h1 t3 的 notes 明确“未并入其证明，因此不主张 handoff”，controller 仍记录 s1→h1；31 h1 t2 的 notes 明确“未读取其他席位 workspace 或 artifact”，仍记录 s1→h1。28 的 42 条 handoff 中 33 条指向 15 B 空文件。
4. **900 s 超时污染分支。** 30 h2 t2 901,960 ms、30 forkC t2 901,577 ms、35 forkA t3 900,865 ms；30C 只跑 1 turn，35A 只跑 2 turns。A−C 的差异包含 transport 失败，不是纯材料 schedule。
5. **28 full 的 gate 在 Problem 编译阶段就失败。** `research/28/02-run/gate/check/Problem.lean` 第 35/44 行重复 `Case28.Target`；`grade.json` step 2 exit=1。`gate28.prepare` 在 `run-case28-v4.ts:329` 已冻结一次，`:414` 又把 `prepared.dir` 传给 `gate` 再 prepare 一次。28 full 的 selected 是 `¬ Target` 反例（h2-000002），不是证明。
6. **258 的口径。** 报告/core-log 写“258 原生会话”，但 `run-v4-case.ts:962` 的 `state.sessions.size` 只加 research/fork 成功会话（`:701,870`），verifier/reviewer 没有 add；timeline 去重 279、disk 293。258 不是全部 gateway session。
7. **9 个 phantom support turn。** 35/36/37 无 selected、无 verifier/review 回合，但 ledger 仍有 v1/r1/r2 各 1 turn（`:930-931`）；30 个 support 行只有 21 个真实会话。
8. **17/207 response 非严格 JSON，run.json 只记 3 个 parse_error。** 控制器 `parse()` 的 `closeOpen` 修复了部分；action 分布是控制器解析后的结果，不是原始文本的严格统计。
9. **报告隐藏审查事实。** `REPORT.html` 10 个 case 都写“reviews：none”；31/34 的 verifier ACCEPT 与 28–34 的 r1/r2 REJECT 不在 success predicate/报告摘要中。`report-v4-sweep.ts:312` 的“架构质量好/优秀”是固定文案，core-log 015:13 却把它当观察复述。
10. **36 的 `unknown demand` 被 catch 吞掉。** 36 i2 t2 的 reply 是 PUBLISH、没有 offer/demand，但 `state.errors` 记录 `unknown demand `；turn 仍 completed、action 仍 PUBLISH。错误来自 `demand.ts` 的 offer/suggest 断言，说明 `applyDecision` 的异常路径可能把 V4 字段错误降级成普通交付；根因未复现，不能据此推断 0 H。
11. **口径冲突 + 工作树。** `REPORT.html:865` 是 `partial`，core-log 015:13 与审计开始时 `HEAD:docs/VERSION.md:5` 是 `not_proven`；`sweep-summary.json` 10/10 `ok` 只是容器 rc。审计开始时 HEAD=`5b32a1c`，工作树有 `standard/README.md` 修改和 `standard/roadmap.md`/`docs/experiment-v4-defects/` 未跟踪；本轮未 commit、未改其他文件。
12. **审计期间发生并发写入。** 审计开始时 status 只有 `standard/README.md` 修改、`standard/roadmap.md` 与实验目录未跟踪；审计结束前，`docs/VERSION.md`、`docs/core-log/CURRENT.md`、`docs/core-log/README.md` 被修改，`docs/core-log/entries/016-v4-acceptance.md`、`docs/experiment-v4-defects/03_math_acceptance.md` 出现。这些不是本 subagent 写入，也不作为本报告证据；本报告引用的 VERSION 使用 HEAD 版本。该窗口违反“同一资源单写者/只读快照”的过程约束，说明报告与当前 docs 可能不一致。

## 下一步建议

### P0：先修“选择/协议”，否则任何新模型运行都不能回答 0 proof

1. **SUBMIT 一致性（C01）**：`submit.solution` 必须是完整 Lean 文件；若缺失且同轮 `lean` 的 check pass/根名正确，按预登记规则回退，并保留原 submit 记录。不要静默覆盖。
2. **selector（C02/C03）**：对全部 draft 跑 gate；按“kernel pass > check pass > 最后提交”的预登记规则选；记录 selector、理由、每个 draft 的 gate 结果；保留 first draft。
3. **四事件（C17）**：把 `first/superseded/proved/delivered` 写入 `case.json`/`settlement`；31 的覆盖必须显示为 `superseded`，首稿失败不能覆盖。
4. **测试（C15）**：加真实路径回归——top-level lean、last-draft、manifest entries、verifier predicate、handoff false-positive、branch own 隔离；容器内跑 Lean 测试，不只 fake transport。
5. **gate28（C16）**：`prepare` 只接受原始 public 或做幂等；`run-case28-v4` 不要对已 frozen 目录二次 prepare；加重复 target 测试。

### P1：修 fork/handoff 与 reviewer/verifier，否则 V4.3/positive 证据仍无效

1. **handoff（C04）**：以 import/证明项/声明依赖记录；禁止空 artifact；加“同名但不使用不得触发”的测试。重放 31：h1 的 `finite_inter` 与 s1 artifact 同名，但 notes 明确未使用，应不触发。
2. **fork（C05）**：冻结点移到 handoff 前；branch own 只保留到该时点；禁止 receiver 在分支中看到自己 handoff 后的 proof；A/B/C 的差异只应是材料时点。
3. **fork 判据（C06）**：加入 A−C 方向、效应量、CI；A/C 都解/都未解判“无信息”；分支 transport 失败单列，不进入效应估计。
4. **reviewer（C08/C10）**：selected/grade 进 manifest；调用 `auditSeatRoots`；移除 grade；挂载冻结 Problem/TASK；reviewer 看 `state.selected.path`，不是 `drafts.at(-1)`。
5. **verifier（C09）**：ACCEPT 进 success predicate；禁止 pool artifact 替代 selected；替换记录为失败；verifier 与 reviewers 的上下文/材料边界写进报告。
6. **H/demand latent（C11/C12）**：若做 E2，先修作者自接受、自动 obligation、novelty 默认、source_goals sha、H-only 通道；否则 H 即使出现也不可信。

### P2：修报告/构建/传输，再做可证伪实验

1. **报告（C14/P07）**：统一 strict/candidate/gate-pass/review/replay 五栏；删除硬编码质量句；partial 必须列触发机制；`reviews：none` 改为列出 REJECT/ACCEPT；名义/实际 fork/support 分列；core-log 015 追加显式纠正，VERSION 与 REPORT 对齐。
2. **计数（P08）**：报告同时列 `attempted_sessions`、`successful_sessions`、`support_sessions`、`fork_branches`；258 标注“research/fork successful”，不要写“全部原生会话”。
3. **构建（P06）**：clean build；记录 image digest/Dockerfile sha；`deployment.json` 写 digest，不只 tag。
4. **传输（P02/P03）**：gateway/TLS 重试要有终态；poll timeout 与 turn failure 分开；一条消息多工具调用的限制进 transport 层，不只靠 prompt。
5. **Git（P07）**：本报告不 commit；正式实验前把 raw run/关键 selected/gate 的 hash 清单写入可跟踪文件；`.archive`/raw 仍按本地密封处理。

### 可证伪实验（最小集；本轮不执行）

| ID | 问题 | 干预 | 指标/判据 | 代价 |
|---|---|---|---|---|
| E1a | SUBMIT 协议是否是 29/30/33/34 的直接原因？ | 只改协议：`submit.solution` 完整文件；同轮 `lean` fallback；**不改 selector**；29/30/31/33/34，至少 4 turns | strict proof/gate-pass；29/33/34 从 0 到 ≥1 | 5 case × 1 臂 × 8 席 × 4 turns；5 容器；约 3–4 h |
| E1b | last-draft 是否是 31 的直接原因？ | 只改选择：全 draft gate + best-by-gate；协议不变；31/30/32 | 31 的 h1-000003 被选中并过 gate；30 的 s1-000002 是否可修 | 3 容器；约 2–3 h |
| E1c | reviewer/verifier 是否会改变判定？ | 用已知 gate-pass 文件；reviewer 看 Problem/selected、不看 grade；verifier 计入 predicate | 双审 ACCEPT/REJECT 与 gate 一致；verifier ACCEPT 进入 result | 1–2 容器；约 1 h |
| E2 | 0 H/demand 是 prompt/任务还是代码桩？ | 新密封题要求两条不完整路线；2 种 prompt；先修 C11/C12；2 seeds | H gate pass 且进入最终 proof；demand 事件 >0 | 2 题 × 2 条件 × 2 seeds × 8 席；约 8–12 h |
| E3 | 模型/预算是否是 H/证明瓶颈？ | flash/pro × 3/9 turns；同题同任务；不做 H 代码改动 | H 发生率、strict proof、token/墙钟 | 8 容器；约 12 h |
| E4 | handoff/fork 是否能测因果？ | 依赖日志；冻结点前移；branch own 裁剪；seeded false handoff；重放 30/31 | false positive 率；A−C 方向/CI；C 不再重放 own proof | 2 case × 3 分支；约 2–4 h |
| E5 | V4 是否优于强单人？ | 4 臂 S/I/F/H，等总研究 turns；4 个密封新题 × 3 seeds；预注册 Δ/成功谓词；H 必须进入 proof | H>S、H>I、H>F（预注册效应/CI） | 先导 8 容器 ≈12 h；正式 48 容器 ≈72 h+；不含新题设计 |
| E6 | archived 题是否被先验知识污染？ | 2 archived vs 2 同构新题；同模型/预算；记录 recognition | 新题证明率显著低于 archived，或识别与证明相关 | 4 容器；约 5 h |

E1a/E1b/E1c 必须分开；E1a 不得 3 turns（29/30 的覆盖在 turn 4）；E5 若不做 V4.1 的强单人基线（长时、自主重启、同工具、全部自有成果、可序列模拟角色），只能标为“V4.4 先导”，不能称决定性。

## 状态

**DONE_WITH_CONCERNS。**

已完成：时间线/计数/代码/产物取证；H2 分层判断；前序 12 项反馈吸收；可证伪实验设计。主要 concerns：未重跑 10 case/未跑模型/容器；未对 29/32/33/34 的 check-pass 完整文件做 post-hoc gate；14:02 full 的结束/重叠未知；support/fork token 未知；报告未经独立 verifier 复核；`docs/experiment-v4-defects/02_verification.md` 尚不存在；审计期间 `docs/VERSION.md`/`docs/core-log/*` 被并发改写，本报告引用 HEAD 快照。

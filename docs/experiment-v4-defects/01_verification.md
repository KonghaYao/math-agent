# 验证报告 1：V4 架构 + 科学证据缺陷审计

## 总体评估

**PARTIAL**

报告的主干和核心判断大体成立：`0 strict proof` 不能解释为“模型不能证明”；`0 H/demand/bridge` 是机制未触发，不能据此证伪 V4 核心；当前 counterfactual/Δ 记录没有因果效度；双审/verifier 治理确实不合规；`REPORT.html` 与 core-log/VERSION 的 `partial`/`not_proven` 口径冲突也真实存在。

但不能给 PASS：报告有若干可复核的事实错误和方法过度概括，其中 token 口径（“80 seat 中 48 unknown”）与 Case 30/31 最终 selected 内容写错，直接影响证据表；D03 的“根名不合规是 gate 失败直接原因”没有被运行数据直接证明；D02 的“Case 30–34 重复”也过宽。报告的结论方向不受这些错误整体推翻，因此也不构成 FAIL。

本验证只读报告、代码、run.json、case.json、04-output/data、selected/work/forks/03-review 与公开 REPORT.html；未重跑 10 case，未启动 Docker/模型，未修改其他文件。

## 逐维度评估

### 数据完整性: PARTIAL

**已核对且可追溯的关键数字：**

- 10 case：`research/28/v4-sweep/run.json` + `research/29..37/run.json`；合计 `native_sessions=258`、`turns=284`、`checks=223`，与报告 §2.1 和 core-log 015 一致。
- 峰值并发：每个 case `peak_observed=6`，跨 case 取最大值为 6（不是把 10 个 6 相加）；报告“峰值 6”正确。
- 结果分布：0 proof、8 incomplete、2 process-only；`run.json.result` 逐题核对一致。
- H/demand/bridge/撤回：10 个 `04-output/data/evidence.json` 的 `hs=[]`、`demand.demands/supplies/suggestions=0`、claims 仅有 `kind=lemma`、events 仅有 `add`；与报告 §2.5 一致。
- 候选检查：按 `pass=true && solutionTypeOk=true && axiomsOk=true` 遍历 `02-run/work/*/turns/*/check-*/check.json`，得到 11 个实例，分布 29:4、30:1、31:2、32:1、33:1、34:2；与报告 §2.2 的表逐条一致。
- 根名统计：46 个 main-run selected 文件；29 个无 `theorem ... : Target`；17 个至少一个；声明名计数 `target=7, target_proof=5, solution=4, main=1, cantor_bernstein_target=1`。与报告 §2.4 完全一致（正则口径相同）。
- Case 28 handoff：42 条，其中 33 条 `artifact_sha=162623f4...`，即 `sha256("import Problem\n")`；Case 28/29/35 的 fork frozen handoff 均指向该空 artifact；与报告 §2.6 一致。
- Case 28 full：`run.json` 为 `mechanism:false, mathematics:false, incomplete:true`，预算 S/I/F/H 各 18；`deployment.json` target=`Case28.Target`；h1 counterexample `m=9,x=(3,0,0,0)` 有 `result.json`；与报告 §2.8 一致。
- 能力矩阵逐题计数：`independent_inputs` 9/10、`collaboration_cost` 6/10、`counterfactual` 6/10、`delta` 10/10、`local_discovery` 1/10；与报告 §3.1 一致。
- `REPORT.html:865` 确实是 overall `partial`；`docs/core-log/entries/015-v4-sweep.md:13` 与 `docs/VERSION.md:5` 确实写 `not_proven`；`report-v4-sweep.ts:312` 确实是硬编码“好/优秀”。

**数据错误/不完整：**

1. **“80 seat 中 48 个 token unknown”是错误口径。**  
   实际 `04-output/data/ledger.json`：80 个研究席（S/I/F/H）全部 `tokens.source=mini_summary`，0 个 unknown；48 个 unknown 是 30 个支持席（每 case V1+R2=3，×10）加 18 个实际 fork 分支行（6 个有 fork 的 case × 3）。`REPORT.html:849` 的“80 个 seat 的 token 来自 gateway usage；48 个 seat 为 unknown”把“80 已知 + 48 未知（非研究席）”写成了对比关系；报告 §3.1 第 7 行、D12、§3.6、异常 13 反复写成“48/80”。这不是小数误差，而是把 unknown 的类别和分母搞错。研究席 token 实际上有数据，支持/fork 席才是未知。
2. **Case 30/31 最终 selected 内容写错。**  
   - Case 30 `research/30/02-run/selected/s1-000004.lean` 实际内容是 `sb_target`（9 B），报告 §2.2/§2.3 写“只有 `solution`”。  
   - Case 31 `research/31/02-run/selected/s1-000004.lean` 实际内容是 `target_proof`（12 B），报告 §2.2 写“内容仅 `solution`”。  
   两处不影响“后到 placeholder 覆盖”的方向，但证据表的事实陈述错误；评审人 r1/r2 的实际理由也分别引用 `sb_target` 与 `target_proof`（`research/30/03-review/reviews/r1.json`、`research/31/03-review/reviews/r1.json`）。
3. **“每 case ~1.5 h”与“~0.9 h/case”自相矛盾，且 1.5 h 不符合 run.json。**  
   `run.json` 的 `started_at/ended_at` 实际为 0.59–1.07 h/case，10 case 合计约 8.5 h；报告 D21/§2.9 后的结论写“~1.5 h”，§3.7 又写“~0.9 h/case”。应统一为实测区间/均值，或明确 1.5 h 是含启动/报告的保守上界。
4. **“30 个 fork 分支席次”是名义值，不是实际执行值。**  
   `run.json` 对每个 case 都记 `fork_seats=3`，合计 30；但 `evidence.fork_results` 只有 28/29/30/31/35/37 六个 case 各有 3 个分支，实际 18 个分支。报告没有明确区分“名义 30”与“实际 18”，与“明确计划与实际”的要求有差距。
5. **Case 28 full 的 ledger 有 8 个研究席，不是 7 个。**  
   `research/28/02-run/ledger.json` 的 turns 为 s1=8、i1=6、i2=9、f1=9、f2=9、h1=4、h2=6、h3=6。报告写“8/6/9/9/9/4/6（至少 7 个席位可见）”，不是假话，但漏掉 h3=6，削弱“预算实际使用”证据。
6. **动作分布忽略了不可严格解析的 response 文本。**  
   逐文件严格 JSON 解析：207 个 response 中 17 个顶层文本不是严格合法 JSON（多为多余 `]`/未转义引号/单引号）；控制器 `parse()` 的 `closeOpen` 会修复部分，`run.json` 只记录 3 个 `parse_error`。报告 §2.5 只列 `PLAN/PUBLISH/SUBMIT/MORE`，没有说明这 17 个文本的可解析状态。它不影响“没有 V4 特有 action”的结论，但“原始 responses 只有……”的表述不精确。
7. **“4 个使用 solution”不等于 4 个 gate 兼容证明。**  
   17 个含 `Target` 的 selected 文件中，`solution=4` 的计数正确，但四个文件并非四个可提交证明：Case 31 `h1-000003.lean`（4482 B）是完整且 check 通过的候选；Case 32 `h2-000003.lean`（11350 B）是完整文件但 `h2/turns/3/check-1` 失败；Case 32 `s1-000004.lean` 是带中文说明的 `theorem solution : Target（...` 文本；Case 33 `i2-000002.lean` 是 25 B 的 `theorem solution : Target` 占位。报告把“根名合规率”与“数学正确性”并列时，容易让读者把 4 个当成 4 个可提交证明。
8. **根名分布不是 gate 失败的直接观测。**  
   29–34 的最终 gate 全部报 `Error: begin with import Problem`（`case.json.gate.reason`），没有一次是 `unknown identifier solution` 或 `type mismatch`；报告 D03/§3.4 把“根名不合规”写成 gate 失败的“另一个直接原因”，但本轮没有对 17 个非 `solution` 根名文件跑 gate。它最多是预注册风险，不是已观测因果。
9. **Case 28 的 reviewer root 没有 grade.json，D13 的“reviewers root 含 grade”不是全称。**  
   `research/28/v4-sweep/02-run/seats/r1` 只有 `case/lean-toolchain`、`MANIFEST.json`、`selected/Solution.lean`；29–34 的 reviewer root 才有 `selected/grade.json`。报告 §2.7/D13 的总结应加“29–34”限定。
10. **Reviewer manifest 不覆盖 selected/grade；`auditSeatRoots` 未被 runner 调用。**  
    `research/29/02-run/seats/r1/MANIFEST.json` 只有 `case/lean-toolchain` 一个 entry，实际目录却有 `selected/Solution.lean` 与 `selected/grade.json`；`buildSeatRoot` 在 `run-v4-case.ts:374-381` 复制这两个文件，但没有把它们加入 `entries`，manifest 在 `:384` 写出。`auditSeatRoots`（`audit.ts:254-268`）也没有在 `run-v4-case.ts` 中调用。这是报告缺陷表没有列出的治理/测量缺口：reviewer 读取了未被 manifest 记录的材料。

### 方法正确性: PARTIAL

**成立的部分：**

- 报告按 claims inventory（18 条）→ evidence mapping → defect table（D01–D25）→ confounders → falsifiable experiments（E1–E6）组织，和 RQ1/RQ4 匹配；RQ2/RQ3 明确留给第 2 轮。
- 它明确区分 L1 现象、L2 能力、L3 架构效应，并没有把“机制未触发”误判为“架构被证伪”；`not_proven` 被限定为 L1 的“未观察到”，这是本轮最重要的方法正确性。
- confounder 表同时列实现、测量、预算/模型、任务/目标、先验知识、环境、治理、样本，方向清楚；没有把 0 proof 简单归因模型能力。
- 对 counterfactual、Δ、local discovery、collaboration cost 的“结构 pass ≠ 因果/成本结论”判断，和代码一致。

**不足：**

1. **E1 把多个干预绑在一起。**  
   E1 同时改 SUBMIT 回退、全 draft gate、selector、reviewer 挂原题/去 grade、verifier 计入；这违反报告自己写的“每个实验只改变一个竞争解释”。即使 E1 成功，也无法分辨是协议回退、选择规则还是审查/verifier 修复带来的收益。
2. **E1 的 3 turns 可能复现不了本轮的关键 4-turn 场景。**  
   Case 29 的最终覆盖发生在 s1 turn 4（`s1-000004.lean`），Case 30 也是 s1 turn 4（`s1-000004.lean`）；只跑 3 turns 会截断“最后一个 draft 覆盖”的原始触发链。E1 若要验证 D02，应至少保持 4 turns，最好原样重复 29/30 的完整 turn 预算。
3. **候选检查没有统一跑 `gateV4Case`。**  
   报告已诚实说明候选是 `auditWork` 的 `solutionTypeOk+axiomsOk`，不是最终 gate；但结论“0 proof 至少部分是 pipeline 假阴性”仍主要依赖这些候选。30A/31C 是直接 gate 证据，29–34 的 11 个候选不是。若要把“6/8 positive case 有候选证明”升级为“候选可过 gate”，需要 E1 对每个候选跑 gate；当前只能支持“高度可疑的假阴性”，不能支持“全部候选都可过 gate”。
4. **D03 的因果方向没有被实验分离。**  
   根名合规率是静态统计；实际 gate 失败全部停在 `import Problem`。报告没有做“把 17 个非 solution 根名文件中的有效证明重命名后 gate”的最小实验，因此不能把根名写成 0 proof 的直接原因。
5. **D02 的“Case 30–34 重复”过宽。**  
   - Case 31 是干净的“完整证明 h1-000003 被后到 placeholder s1-000004 覆盖”。  
   - Case 30 的 s1-000002 完整证明根名是 `target`，不是 gate 要求的 `solution`；且 `s1/turns/2/check-1` 的 `solutionTypeOk=false`，它没有通过 check。它被覆盖是事实，但即使不被覆盖也不能直接过 gate，需先重命名/修复。  
   - Case 29 的完整证明在顶层 `lean`，`submit.solution="solution"`，它从未成为合法 draft；这是 D01，不是 D02。  
   - Case 32/33/34 的完整证明也没有成为最终 selected；32/33/34 的最终 selected 是占位/说明文本，但没有“先有合法证明 draft、再被后到 placeholder 覆盖”的干净链。  
   建议把 D02 的证据限定为“Case 31 干净；Case 30 有条件；29/32/33/34 属 D01”。
6. **E5 的 S 臂不是 V4.1 的强单人基线。**  
   V4.1 要求强单人对照（长时、自主重启、同工具、全部自有成果、可串行模拟角色），并建议 4 个新题族 × 21 席；E5 只写“4 臂 S/I/F/H，等总研究 turns（如 18）”，没有说明 S 臂如何获得强单人能力、21/30 席如何对齐、审查席如何配置。它可以作为先导，但不足以作为 V4.4 的决定性验收设计。
7. **报告未给出 10 个题面的题目/哈希清单。**  
    表 2.1 只写 root `Target`；读者必须去 `case.json.title` 或 REPORT.html 才能知道题目。对于外部效度和复现，应列题名/题面哈希/archived 标志；本轮是审计而非新数学实验，但这仍是可复现性缺口。

### 结论合理性: PARTIAL

**成立的核心结论：**

- **H1“部分支持”合理。** 实现/测量因素有直接证据（D01/D02/D05/D06/D13/D14），预算/模型/任务没有消融，不能量化；报告没有把未分离因素写成已证。
- **`not_proven` 只能当 L1 标签**，不能作为 L2/L3 的否定；报告对 L1/L2/L3 的拆分是本轮最有价值的判断。
- **0 proof 不是“模型不能证明”。** 30A/31C 两个 fork 分支通过完整 kernel gate（`grade.json.pass=true`，`audit.json` root=`Submission/solution`、target=`Problem/Target`），29–34 又有 11 个 `solutionTypeOk+axiomsOk` 候选；因此“至少部分假阴性”置信度高。
- **0 H/demand/bridge 是机制未触发，不是机制不存在。** 10 个 case 的 evidence 全为空；任务为 archived 标准定理；29–34 的候选证明多在 3–4 turns 内由单席给出；30A/31C 也解出。V4.2 的“两名研究者各有不完整、不能直接组合的成果”前提没有被实例化。报告明确说“尚未消融”，没有过度断言任务/模型/预算的贡献比例。
- **反事实/Δ 记录无效**：handoff 由 check 文本/notes mention 触发（`run-v4-case.ts:442-447`），空 `import Problem\n` 也能触发；Case 28 42 条中 33 条为空；Case 28/29/35 的 fork 冻结在空 artifact；`deltaCase(false, ...)` 与 `solvedS:false` 硬编码（`:942,949`）；delta capability 只校验结构（`audit.ts:187-190`）。结论“delta pass 10/10 无信息量”成立。
- **治理缺陷成立**：reviewer root 含 `grade.json` 且 r1/r2 引用它（29/31/34 等）；reviewer 不挂载 Problem/TASK；verifier 不进入 success predicate（`:773,796-798`）；31/34 verifier 明确用 pool artifact 替代 selected 并 ACCEPT；无 selector；H 可由作者 `ACCEPT_H`（`:558-560` + `cocreate.ts:134-139`）。
- **报告口径冲突成立**：`REPORT.html:865` 是 `partial`；`core-log/015:13` 与 `VERSION:5` 是 `not_proven`；`report-v4-sweep.ts:312` 是硬编码“好/优秀”，不是 rubric/测量输出。`REPORT.html:869` 虽有“架构质量 vs empirical emergence”的限定，但不改变该句是固定文案。

**结论上的过度推广/未分离点：**

1. **“根名不合规是 gate 失败的另一个直接原因”**（§3.2/D03/结论 1）应降级为“预注册风险”；直接 gate 错误全部是 `begin with import Problem`，没有观测到根名导致的 gate 拒绝。
2. **“Case 30–34 重复”**应降级为“D01 在 29–34 重复；D02 的干净覆盖只见于 Case 31，Case 30 有根名 caveat”。
3. **“0 proof 不能解释为模型不能证明”**整体成立，但报告有时把它写成“0 proof 是 pipeline 假阴性”（例如 D01 impact），容易被读成“所有候选都能过 gate”。报告已在 §2.2 脚注区分，建议在结论处也保持“至少部分/候选未全部 gate”的措辞。
4. **“collaboration cost 6/10”**的 pass 条件被报告写成“token source 非 unknown”；代码实际是 `unknown.length === 0`，其中 `unknown` 变量过滤的是 `source !== 'mini_summary' && source !== 'unknown'`，而类型只允许这两个值，所以该条件在当前数据上近乎恒真，并不要求 token 已知（`audit.ts:160-172`）。结论“pass 不是成本结论”仍然成立，但代码解释应改正。
5. **“0 H/demand 是任务不需合作 + prompt 未强制 + 模型选择”**是合理候选解释，但报告没有做 prompt/任务/模型的消融；它已标注“未分离”，这一点是诚实的。不要把“标准定理单人可解”扩展成“所有任务都不需要合作”；本轮只支持“这 10 个 archived 题不需要 H 也能产生候选”。
6. **“V4 核心未被证伪”**是弱命题，报告已写“未测/inconclusive”，没有说“V4 保留/优秀”；这一点正确。若读者只看标题，仍可能误读，应在摘要处显式写“未测，不是有效”。

### 报告质量: PARTIAL

**优点：**

- Defect table 有 ID、类别、严重度、缺陷、证据（文件:行/数据）、根因、影响、修复/实验；25 条覆盖面广，Critical/High/Medium/Low 定义清楚。
- §3.6 把事实/推断/未知分表；§3.5 把 L1/L2/L3 分开；§3.7 的 E1–E6 有指标、成功/失败判据、样本/代价；没有把“再堆量”当实验。
- 大多数关键证据指针可定位；report 的异常列表也保留了失败（Case 28 假目标、Case 29 覆盖、Case 31 反向 fork）。
- 状态 `DONE_WITH_CONCERNS` 与“执行者内部交叉核对、无独立 verifier”自述一致；本轮验证后仍应保留 concerns，不应直接改为完成。

**质量缺口：**

- 上述数据错误（48/80、Case 30/31 selected 内容、1.5 h vs 0.9 h、30 fork 席名义/实际、8 vs 7 席、17 个不可严格解析 response）会降低可复现性；其中 48/80 与 selected 内容是硬错误，不是措辞问题。
- 部分 citation 不精确：
  - `responses/h1/000003.json` 顶层 keys 实际是 `seat, turn, at, text`；`action, notes, lean, submit` 在 `text` 字段内部，报告写成文件 keys。
  - D09 的 `run-v4-case.ts:168-171` 实际是 `boundary()` 文本，不是 controller `suggest`；`suggest()` 未被调用是事实，但应引 `demand.ts:72`。
  - §3.5 说 `evaluateEmergence` 的 `overall` 计数规则“再抬成全局 partial”；per-case 规则确实在 `report-v4-sweep.ts:181-183`，但全局 `partial` 来自 `:376` 的“任一 case partial”聚合。应同时引 `:376`。
- 没有列 10 个题名/题面哈希；没有给出复现 258/284/223 的一行命令或脚本片段（虽然数据路径足够）。
- D13 的“reviewers root 含 grade”没有限定 29–34；D13 也没有提到 reviewer manifest 不含 selected/grade、`auditSeatRoots` 未接线、reviewer 复制的是 `state.drafts.at(-1)` 而不是 `state.selected`（当前二者相同，E1 加 selector 后会分叉）。这些是治理/测量缺陷表应补的条目。

## 关键问题

| # | 严重度 | 问题 | 证据 | 影响 |
|---:|---|---|---|---|
| 1 | 高（数据） | “80 seat 中 48 token unknown”错误；实际 80 个研究席全部 `mini_summary`，48 个 unknown 是 30 支持席 + 18 实际 fork 行 | `research/*/04-output/data/ledger.json`；`REPORT.html:849` | 成本证据的分母/类别错误；研究席成本并非未知，支持/fork 才未知 |
| 2 | 中（数据） | Case 30/31 最终 selected 内容写成 `solution`，实际 `sb_target` / `target_proof` | `research/30/02-run/selected/s1-000004.lean`；`research/31/02-run/selected/s1-000004.lean`；报告 §2.2/§2.3 | 证据表事实错误；不影响“placeholder 覆盖”方向 |
| 3 | 中（方法/结论） | 把“根名不合规”写成 gate 失败直接原因；实际 gate 错误全是 `begin with import Problem` | `research/29..34/case.json.gate.reason`；`case-gate.ts:97-101`；`AuditCase.lean:18-27` | 未直接观测因果；应降级为风险/待实验 |
| 4 | 中（方法/结论） | “Case 30–34 重复 D02”过宽；干净覆盖只有 Case 31，Case 30 有根名 caveat，29/32/33/34 属 D01 | `research/31/02-run/selected/h1-000003.lean` vs `s1-000004.lean`；`research/30/02-run/selected/s1-000002.lean`（root `target`） | 把选择失败与协议失败混在一起，削弱可分离性 |
| 5 | 中（代码/报告） | `collaboration_cost` 的 pass 条件被写成“token source 非 unknown”；代码实际近乎恒真，不要求已知 token | `audit.ts:160-172`；`settle.ts:24` | 结论“pass 不是成本”仍成立，但代码解释错误，需修正 |
| 6 | 中（方法） | E1 3 turns 可能截断 Case 29/30 的 4-turn 覆盖链；E1 同时捆绑 D01/D02/D03/D13/D14，不能归因 | 报告 §3.7 E1；`research/29/02-run/selected/s1-000004.lean`、`research/30/.../s1-000004.lean` | E1 可能无法复现 D02，且即使成功也无法分离干预 |
| 7 | 中（方法） | E5 的 S 臂不是 V4.1 强单人基线（无长时/自主重启/21 席/30 名义席说明） | 报告 §3.7 E5；`standard/multi-agent-roles.md:207-223,265-286` | E5 作为决定性实验的外部效度不足 |
| 8 | 中（治理遗漏） | Reviewer manifest 不含 selected/grade；`auditSeatRoots` 未在 runner 调用；reviewer 复制 `drafts.at(-1)` 而非 `selected` | `research/29/02-run/seats/r1/MANIFEST.json`；`run-v4-case.ts:374-384`；`audit.ts:254-268` | 审查材料不可由 manifest 复核；E1 加 selector 后 reviewer 会看错文件 |
| 9 | 低（报告） | “每 case ~1.5 h”与“~0.9 h/case”矛盾；实测 0.59–1.07 h | `research/*/run.json started_at/ended_at`；报告 D21/§3.7 | 成本估算不一致，影响 E1–E5 代价外推 |
| 10 | 低（数据） | 17/207 response 顶层文本不是严格 JSON；报告动作分布只列 4 类未说明 | `responses` 逐文件解析；`run-v4-case.ts` `parse()` | 不影响“无 V4 action”，但“原始 responses 只有”不精确 |
| 11 | 低（报告） | `REPORT.html` 全局 partial 来自 `:376` 任一 case partial，不是 `evaluateEmergence` 的 per-case 计数规则直接产生 | `report-v4-sweep.ts:181-183,376` | 口径解释不精确；结论“Case 35 抬全局”方向正确 |
| 12 | 低（报告） | Case 28 full ledger 有 8 席，报告列 7 席；30 fork 席名义值未区分实际 18 | `research/28/02-run/ledger.json`；`research/*/run.json counts.fork_seats` | 计划/实际口径不够清楚 |

## 重点主张核验

### 1. 0 proof 假阴性

| 主张 | 判定 | 证据 |
|---|---|---|
| `SUBMIT` 只读 `submit.solution`，忽略顶层 `lean` | **成立** | `run-v4-case.ts:567-575` 只写 `s.solution`；顶层 `decision.lean` 只在 `:427` 进入 checks，不在 SUBMIT 分支 |
| 最终 `selected` 只取最后一个 draft | **成立** | `:763-764` 取 `state.drafts.at(-1)`；`:923-926` 兜底同样取最后一个 |
| gate 只跑最后一个 draft | **成立** | 同上；`state.selected` 的 gate 只针对 `drafts.at(-1)` |
| Case 29 完整证明被 `submit.solution="solution"` 覆盖 | **成立** | `responses/h1/000003.json` 的 `text` 解析：`lean` 1661 字符、`submit.solution="solution"`；`work/h1/turns/3/check-1/check.json` pass、`solutionTypeOk=true`、`axioms=[]`；`selected/h1-000003.lean` 为 `solution`；最终 `selected/s1-000004.lean` 也为 `solution`；`case.json.gate.reason="Error: begin with import Problem"` |
| 29–34 确有 `solutionTypeOk=true, axiomsOk=true` 候选检查 | **成立** | 11 个实例：29×4、30×1、31×2、32×1、33×1、34×2；逐条见 `02-run/work/*/turns/*/check-*/check.json` |
| 30A/31C fork 通过完整 kernel gate | **成立** | `research/30/02-run/forks/A/gate/check/grade.json` pass=true；`audit.json` root=`Submission/solution`、target=`Problem/Target`、axioms=`Classical.choice,propext,Quot.sound`；`research/31/02-run/forks/C/gate/check/grade.json` pass=true；`audit.json` root=`Submission/solution`、target=`Problem/Target`、axioms=`propext` |
| 0 proof 至少部分是 pipeline 假阴性 | **成立（有边界）** | 30A/31C 是直接 gate 证据；11 个候选是 `auditWork` 强字段但不是最终 gate。报告自身在 §2.2 脚注已区分，结论应保持“至少部分/候选未全部 gate” |
| “Case 30–34 重复” | **部分成立** | D01（顶层 lean 被忽略）在 29–34 都有例证；D02（合法 draft 被后到 placeholder 覆盖）干净只见于 31；30 的 s1-000002 是 `theorem target`，不满足 gate 根名；29/32/33/34 属 D01 |
| “根名不合规是 gate 失败直接原因” | **不成立（未直接观测）** | 29–34 gate reason 全部是 `begin with import Problem`；没有对 17 个非 `solution` 根名文件跑 gate。根名是风险/待实验，不是已证原因 |

**结论：** “0 proof 不能解释为模型不能证明”成立，置信度高；但“0 proof 至少部分是 pipeline 假阴性”应保留“候选未经最终 gate”的限定。Case 29 的链条是报告中最干净的单条证据，成立。

### 2. 0 H/demand/bridge

| 主张 | 判定 | 证据 |
|---|---|---|
| 10 个 case 从未出现 V4 特有 action/demand/H | **成立（action 字段）** | 解析 207 个 response 的 action：PLAN 90、PUBLISH 64、SUBMIT 47、MORE 6；无 DEMAND/OFFER/RESPOND/PROPOSE_H/AMEND_H/ACCEPT_H/RETRACT/STOP/WITHDRAW/CONTINUE_SOLO。evidence 的 `hs=[]`、`demand=0`、claims 仅 lemma |
| “从未被尝试” | **部分成立** | action 字段成立；但 17/207 response 顶层文本需控制器修复/记录 parse error；`research/28/v4-sweep/02-run/responses/f2/000002.json` 的 notes 有一句 `no PROPOSE_H (no statement_sha to cite)`，这是文本提及，不是 action |
| V4.2 的“两名研究者各有不完整、不能组合的成果”前提未实例化 | **成立** | 10 题是 archived 标准定理（`case.json.title`：Newman、Cantor–Bernstein、紧 Hausdorff、Fine–Wilf、命题紧致性、前缀码、Turán、稳定婚姻等）；29–34 的候选检查在 3–4 turns 内产生；30A/31C 解出 |
| archived/单人可解使 H 非必要 | **成立** | `case.json.archived=true, not_a_new_sample=true`；单席候选 checks；30A/31C gate pass |
| 不能据此证伪 V4 核心 | **成立** | 没有在满足 V4.2 前提的任务上触发机制；报告 L1/L2/L3 拆分正确；`not_proven` 只能是 L1 标签 |
| 0 H/demand 是机制未触发 | **成立** | 无 H/demand 记录；无 V4 action；报告明确“不是机制不存在” |

**结论：** 报告关于 0 H/demand/bridge 的判断成立；需要注意“原始 responses 只有 4 类 action”应写成“可解析/控制器动作”；`PROPOSE_H` 只出现在 notes 说明中，不是尝试。

### 3. counterfactual / Δ

| 主张 | 判定 | 证据 |
|---|---|---|
| handoff 由文本 mention/notes 触发 | **成立** | `run-v4-case.ts:442-447`：`checks[i].includes(artifact.id/summary/theorem name) || notes.includes(...)`，且 `audit.pass` 即可 |
| Case 28 42 条 handoff 中 33 条为空 `import Problem` | **成立** | `research/28/v4-sweep/04-output/data/evidence.json`：42 条，33 条 sha=`162623f4...`=`sha256("import Problem\n")` |
| fork 落在空 artifact | **成立** | Case 28 `artifact-f1-2` 15 B；29 `artifact-s1-1` 15 B；35 `artifact-s1-7` 15 B；均 `import Problem\n` |
| `deltaCase(false,...)` 硬编码 S=false | **成立** | `run-v4-case.ts:942` `deltaCase(false, ...)`；`:949` `solvedS:false`；`settle.ts:105-116` denominator 固定 1 |
| `delta pass 10/10` 只是结构检查 | **成立** | `audit.ts:187-190` 只检查 `non_v4_delta/scope/denominator`；10 个 case 全 true |
| Case 31 C 无材料解出、A 未解 | **成立** | `research/31/04-output/data/evidence.json` fork_results：A solved=false、C solved=true；`fork` frozen handoff 是 s1-1 |
| `forkObserved` 只看结构 | **成立** | `report-v4-sweep.ts:143-145`：fork + verifyFork + 3 results + comparison 即 observed，不看 A−C 方向/效应 |

**结论：** 反事实/Δ 无效的判断成立，置信度高。补充：`deltaCase` 函数本身是参数化的，硬编码在 `run-v4-case.ts` 的调用；报告引用两者，方向正确。

### 4. 治理

| 主张 | 判定 | 证据 |
|---|---|---|
| reviewers 的 selected 含 `grade.json` | **成立（29–34）** | `research/29..34/02-run/seats/r1/selected/grade.json` 存在；Case 28 reviewer root 没有 grade，报告应加限定 |
| r1/r2 引用 grade.json | **成立** | `research/29/03-review/reviews/r1.json`、`r2.json`；`research/31/...`、`research/34/...` 均明确引用 grade |
| reviewers 不挂载 Problem/TASK | **成立** | `buildSeatRoot(..., 'both')` 删除 `Problem.lean`、`TASK.md`、`target.json`（`run-v4-case.ts:313-328,780`）；reviewer root 只有 `case/lean-toolchain` |
| verifier 的 ACCEPT/REJECT 不进入 success predicate | **成立** | `run-v4-case.ts:773` 只写 `verifier.json`；`:787-798` 的 `reviews` 只收集 `role==='review'`，`target.reviews` 只过滤 reviewer ACCEPT |
| 31/34 verifier 用 pool artifact 替代 selected 后 ACCEPT | **成立** | `research/31/03-review/verifier.json`：selected 只有 `target_proof`，从 `materials/artifact-h2-4.lean` 找同名定理后 ACCEPT；`research/34/03-review/verifier.json`：selected 只有 `solution`，从 `materials/artifact-h3-3.lean` 找 `theorem solution` 后 ACCEPT |
| 无 selector | **成立** | `run-v4-case.ts` 无 selector/selectedBy；`selectDraft` 只是追加 draft（`settle.ts:97-103`）；最终 selected 是 `drafts.at(-1)` |
| H 可由作者自接受 | **成立** | `run-v4-case.ts:558-560` 对 `ACCEPT_H` 调 `accept(h, seat.group==='V'? seat.id:null,...)`；`cocreate.ts:134-139` 不检查接受者是否为作者；H gate 的 verifier 字段可选（`cocreate.ts:105-115`） |
| Reviewer manifest 可复核审查材料 | **不成立/有缺口** | `research/29/02-run/seats/r1/MANIFEST.json` 只有 `case/lean-toolchain`；selected/grade 未入 entries；`auditSeatRoots` 未在 runner 调用 |
| reviewer 看的是 `selected` | **部分成立** | 当前 `selected=drafts.at(-1)`，所以实际一致；但代码 `run-v4-case.ts:375` 复制 `state.drafts.at(-1)`，不是 `state.selected`，E1 加 selector 后会分叉 |

**结论：** 治理不合规成立，且比报告写得更严重：reviewer 材料没有 manifest 覆盖，reviewer 复制的是最后 draft 而不是 selected。报告 D13/D14 的核心判断正确，应补充这两条。

### 5. 报告口径

| 主张 | 判定 | 证据 |
|---|---|---|
| `REPORT.html` 本轮 overall 是 `partial` | **成立** | `research/v4-sweep/REPORT.html:865`；分布 `:866` observed 0 / partial 1 / not_proven 9 |
| core-log 015 / VERSION 写 `not_proven` | **成立** | `docs/core-log/entries/015-v4-sweep.md:13`；`docs/VERSION.md:5` |
| `V4 架构设计质量好/优秀` 是 `report-v4-sweep.ts:312` 硬编码文案 | **成立** | `:312` 固定字符串；`REPORT.html:869` 有“架构质量 vs empirical emergence”限定，但不改变它是编辑性断言，不是 rubric 输出 |
| `partial` 来自 Case 35 一个 case 的部分机制 | **成立（但引用链不精确）** | Case 35 `evaluateEmergence` 的 `observedCount=2`（counterfactual + local_discovery）→ per-case partial；全局 `partial` 由 `report-v4-sweep.ts:376` “任一 case partial”聚合，不是 per-case 计数规则直接产生 |
| Case 35 的 `local_discovery` 是读 15 B 空文件 | **成立** | `research/35/02-run/pool/materials/artifact-i1-1.lean` 15 B；`research/35/02-run/seats/h1.read-log.jsonl` 读取该路径 |

**结论：** 口径冲突成立；报告对“Case 35 partial 被抬成全局”的方向正确，但应同时引 `report-v4-sweep.ts:376` 的聚合规则。

### 6. 报告状态、结论与边界

| 主张 | 判定 | 证据 |
|---|---|---|
| Experiment 1 状态 `DONE_WITH_CONCERNS` | **成立** | 报告末尾 `:421`；当时无独立 verifier，状态恰当 |
| 结论（H1 部分支持）与证据一致 | **成立** | D01/D02/D05/D06/D13/D14 支持实现/测量因素；E2/E3/E6 未做，预算/模型/任务未分离；报告明确写“未分离的候选解释” |
| 下一步 E1/E2/E4/E5 与证据方向一致 | **部分成立** | 方向正确；但 E1 3 turns 可能截断 4-turn 覆盖链且捆绑多个干预；E5 的 S 臂不是 V4.1 强单人基线/21 席/30 名义席；E2/E4 设计基本合理 |
| Archived 28–37 不冒充 V4.4 | **成立** | `case.json.archived=true, not_a_new_sample=true`；报告 §2.1、§3.5、§5 反复限定“technical sweep, not V4.4”；E5 使用新题而不是 28–37 |
| 1.5 h/case 与 0.9 h/case 一致 | **不成立** | 报告 D21/结论写 ~1.5 h，§3.7 写 ~0.9 h；实测 0.59–1.07 h/case |

**结论：** 状态与 archived 边界成立；结论方向成立；下一步实验需要修正 E1/E5。

## 改进建议

1. **先改数据表，不改结论方向。**
   - 把“48/80 seat unknown”改为“80 个研究席 token 已知（mini_summary）；48 个 unknown 为 30 个支持席 + 18 个实际 fork 行”；或列 `research/support/fork` 三行 token 表。
   - 修正 Case 30 `s1-000004.lean`=`sb_target`、Case 31 `s1-000004.lean`=`target_proof`；在表 2.2/§2.3 保留“placeholder 覆盖”的判断，但不要写错文件名/内容。
   - 统一 wall-clock：实测 0.59–1.07 h/case、约 8.5 h 总时长；把 1.5 h 明确为“含启动/报告的保守上界”或删除。
2. **把 D03 从“已证直接原因”降为“预注册风险”。**  
   做一个最小实验：取 30/31/32/33 的非 `solution` 根名完整证明，重命名为 `solution` 后跑 `gateV4Case`；如果能过 gate，才把根名列为 0 proof 的已证原因。没有这个实验，只能写“根名不合规率 17/46，可能降低 gate 通过率”。
3. **把 D02 的证据分层。**  
   - 干净覆盖：Case 31 h1-000003→s1-000004；  
   - 有根名 caveat：Case 30 s1-000002（`theorem target`）→s1-000004；  
   - 仅 D01：Case 29/32/33/34。  
   这样 D01（协议）与 D02（选择）不会混在一起。
4. **修 `collaboration_cost` 的实现/描述。**  
   `audit.ts:164` 的 `unknown` 变量过滤 `source !== mini_summary && source !== unknown`，在当前类型下没有实际约束；应改成真正统计 `source==='unknown'` 并要求已知，或明确该 capability 只检查“有事件/预算声明”。报告的 pass 条件描述也要同步改。
5. **补 reviewer manifest 与 selector 安全。**  
   - 把 `selected/Solution.lean`、`selected/grade.json` 加入 reviewer `MANIFEST.json` entries；  
   - 在 runner 调用 `auditSeatRoots`；  
   - reviewer 复制 `state.selected.path`，不是 `state.drafts.at(-1)`；  
   - 把这三条加入 D13/D14 或新 defect。
6. **修 E1/E5 设计。**  
   - E1 至少 4 turns（最好原样 29/30 的 4 turns），把“回退/全 draft gate/selector/审查/verifier”拆成 2–3 个独立干预，或明确 E1 是 bundle 并预注册“无法归因”的限制。  
   - E5 若声称决定性，S 臂要按 V4.1 做强单人基线（长时、自主重启、同工具、全部自有成果、可串行模拟角色），并说明 4 臂人数/总 turns/审查席如何对齐；否则把 E5 标为“V4.4 先导”，不要称决定性。
7. **补报告口径与可复现性。**  
   - `REPORT.html` 的全局 partial 引 `report-v4-sweep.ts:376`；per-case 规则引 `:181-183`；  
   - `responses` 引用写成“`text` 字段解析后的 JSON”，不要写成文件顶层 keys；  
   - 列 10 个题名/题面哈希/archived 标志；  
   - 给出一行复现 258/284/223 的脚本或命令；  
   - 把 17 个不可严格解析 response 与 3 个 parse_error 分开写；说明 `PROPOSE_H` 只出现在 Case 28 f2 notes 的“本轮不可用”说明中。
8. **保留边界。**  
   Archived 28–37 已明确是技术复验；不要在摘要/标题中把“未测”写成“V4 核心有效”或“V4 优秀”。本轮最合理的总判断仍是“inconclusive / not observed under an underpowered, confounded technical sweep”。

## 上一轮反馈处理

（无）

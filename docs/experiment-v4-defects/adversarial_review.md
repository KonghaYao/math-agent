# 对抗验证报告：V4 缺陷与问题审计

## 总结

我按“尽量推翻或削弱 `conclusion.md`”执行，只读结论、两轮实验/验证、`03_math_acceptance.md`、`016-v4-acceptance.md`、V4 sweep 数据、`v4/` 关键代码与 29–37 的 public/work/selected/forks。没有读 `.archive/*/private`、REPORT/FINDINGS/board/packets 或密钥，没有跑 Docker/模型，没有修改其他文件。

**结论的主干有证据支撑，不能推翻：**

- 29–34 确实存在 kernel-complete 候选；31 h1 t3 的 `submit.solution` 是 4482 B 完整文件、根名 `solution`、check pass，最终 selected 却是 s1 的 12 B `target_proof`，31C 用同一文件、同一 public Problem 通过 kernel gate（`research/31/02-run/selected/h1-000003.lean`、`forks/C/gate/check/Solution.lean`、`responses/h1/000003.json`）。
- 11 个 `solutionTypeOk=true, axiomsOk=true` 候选在 `03` 的干净 gate 下全部 pass；30A/31C 另有两个 fork gate pass；12 份不同证明文本的说法可核对。
- 35/36 没有 SUBMIT，35 只有 r=1 类特化，36 只有 n=0 特化和最佳元引理；37 是 process-only，没有有效 Claim/Counterexample。
- 0 H/demand/bridge/撤回是“未尝试”；handoff 由文本/notes mention 触发，29/31 的 notes 明确否认仍被记录；fork 复制 receiver 的 own 历史，31C 是 h1 的重放，30A 是 i1 自己的 artifact；Δ 全 0；reviewer 没有 Problem/TASK、manifest 不含 selected/grade，verifier 用 pool artifact 替代 selected 且不进 success predicate；28 full 的 gate 因 `Case28.Target` 重复声明在 Problem 编译阶段失败。
- 结论正确地把“数学候选”和“V4.4/架构/涌现”分开，没有把 6/10 冒充 10/10 或 V4.4。

**但三个 headline 需要削弱：**

1. **6/10 是 post-hoc best-of 恢复，不是 V4 单次运行的完成率。** `03` 明确“恢复实际最佳候选”，在 46 个 selected、多个 forks、work 与 response 中按 case 取最好的一份；这不是 harness 的实际 selected（0/10）。把 6/10 当作 V4 的运行完成率会高估；把它当作“归档中每个 case 至少有一份完整候选”才成立。
2. **“核心 6/6”是后验子集。** V4 sweep 的 positive Target 是 29–36（PREFLIGHT 原话），35/36 也是 root `Target`；29–34 恰好是“有完整候选”的六题。按 positive 集应报 6/8，而不是 6/6。“核心”没有在 `00_plan` 或 PREFLIGHT 预注册，属于循环选择。
3. **“0 strict proof 主要是 selection 假阴性”混淆了 kernel-complete 与 strict proof。** 13 次 gate-pass 只证明 kernel；strict proof 还要求两名独立审查 ACCEPT + clean replay。archived reviews 评的是 selected 占位文件，reviewer 没有 Problem/TASK、却看 grade；replay 没有跑。`03` 自己只说“至少部分”是 selection。因此应写“0 kernel proof 主要是 selection；0 strict proof 还缺有效双审/replay，未测”。

另有若干**样本/因果/证据链**问题：`03` 的 Case 28 用的是 `research/28/02-run`（28 full），不是 V4 sweep 的 `research/28/v4-sweep`（后者 process-only），所以“整体 6/10 + 1/10 counterexample”是 28 full + 29–37 sweep 的混合样本；29–34 的 target 是 public `Problem.lean` 的 Target，sealed 原题未读；29/30 被模型明确识别为 Newman/CBS，prior knowledge 未控；35 的“预算/任务层”是推断，35 没有 36 那样的明确预算说明；02_verification 的“6 complete submit”是文件大小/根名统计，不是 6 份正确证明；016 把 03 概括为 `VERDICT: PASS`，而 03 的真实结论是“有条件通过，若要求 10/10 则不通过”；02_verification 又把 016 的行数说成 433（016 实际写 437），验证层自身也有一个事实错误。

**最终裁定：CONCLUSION_WEAKENED。** 结论的事实主干成立；`核心 6/6`、`0 strict proof 主要是 selection`、`6/10 作为运行完成率`、`28 counterexample 属于同一 sweep`、`原题`、`35/36 预算/任务层`、`6 complete submit`、`016 VERDICT: PASS` 这些表述需要改写或降级。

## 攻击结果

### 攻击 1：6/10 是 post-hoc best-of，不是 harness 的实际产出；“selection 假阴性”是反事实

- **目标结论**：`conclusion.md:14`“整体 6/10 complete”；`:15`“0 strict proof 主要是 selection 假阴性”；`:63`“V4 数学候选条件通过（archived）”。
- **攻击角度**：selection/恢复偏差（best-of 选择）。
- **攻击内容**：
  - `03_math_acceptance.md:26` 的方法是“以 controller 写入 `Work.lean` 的顶层 `lean` 字段为主，结合 `selected`、`forks/*/gate/check/Solution.lean`、`check.json` 与 response 原文，恢复**实际最佳候选**”；`:27` 明确“不使用报告里的 selected/0 proof 作为候选”。
  - 被恢复的 6 个 case 分别取的是 29 h1/s1、30 h1/fork A、31 h1/h3/fork C、32 s1、33 h2、34 h3/s1；这是跨 46 个 selected（`01_experiment_report.md:101`、`02_verification.md:41`）、多个 work/check、fork 和 response 的**逐 case 最大值**。
  - 因此 6/10 的正确读法是“10 个 case 中每个 case 至少有一份 kernel-complete 候选”，不是“V4 单次运行会完成 6/10”。harness 实际 selected 的结果仍是 0/10；`03` 的 6/10 是对归档做 max 后的**能力/候选**指标。
  - `03:354` 自己写的是“因此 ‘0 proof’ **至少部分**是 selection 假阴性”；结论把它升级成“主要是”，但“主要”是反事实（如果 selector 选最佳，是否会 strict proof？）而非运行观测。
  - 31 是唯一“完整 submit + 正确根名 + check pass”的干净单例；29/30/32/33/34 的 gate pass 是 `03` 在 `/tmp` 里 post-hoc 重跑的结果，不是 harness 当时的选择。31C 的 gate pass 很强，但它也是 fork 对 h1 原文件的重放。
- **严重程度**：**严重**（削弱 6/10 的解释，不推翻“存在候选”的事实）。
- **建议处理**：报告同时列两行——“单次运行实际 0/10 selected”“归档 best-of 恢复 6/10 有至少一份 kernel-complete 候选”；不要把 6/10 写成 V4 的完成率或模型单次能力。把“selection 假阴性”明确标为反事实/待 E1 验证。
- **可证伪条件**：若 `03` 实际只统计每个 case 的最后一个 selected/draft，而不是“最佳候选”，本攻击失效；`03:26` 明确说“最佳候选”，故攻击成立。

### 攻击 2：“核心 6/6”是后验子集；positive 集是 29–36（8 题），6/8 而不是 6/6

- **目标结论**：`conclusion.md:13`“核心 29–34 六个 positive case 全部有 kernel-complete 候选”；`:63`“V4 数学候选核心 6/6 kernel-complete”。
- **攻击角度**：数据选择性/cherry-pick。
- **攻击内容**：
  - `research/v4-sweep/PREFLIGHT.md:114` 的原话是“不与 29–36 的 positive Target 混淆”；`:42–43` 把 29/30 列为 positive。35/36 的 `case.json` 也是 `target.source="root Target"`、`target.process_only=false`，即同样是 positive。
  - `03:303–306` 自己把 35/36 记为 partial，`:315` 却写“核心 positive 集 29–34”。00_plan 没有“core”定义，PREFLIGHT 也没有；29–34 恰好是六道“有完整候选”的题。把 35/36 从 positive 集排除后称“核心 6/6”，等于用结果定义样本。
  - 正确的 positive 分母是 29–36 的 8 题：6/8 complete、2/8 partial；整体 10 题是 6/10 complete + 1 counterexample + 2 partial + 1 process-only。`03:323` 的“核心 positive 集 6/6”是循环的。
- **严重程度**：**严重**（影响 headline 的正面程度，不影响 6/10 的计数）。
- **建议处理**：删除“核心 6/6”，或明确“29–34 六题 6/6；positive 集 29–36 为 6/8；整体 6/10”。若确实要保留“core”，必须在 `00_plan` 运行前定义并说明为何 35/36 不属于 core。
- **可证伪条件**：若 00_plan/PREFLIGHT 在运行前把 29–34 预注册为 core，且 35/36 是另一层样本，则攻击失效；现有文本没有该定义。

### 攻击 3：“0 strict proof 主要是 selection”混淆 kernel-complete 与 strict proof；双审/replay 是独立屏障且未重跑

- **目标结论**：`conclusion.md:15`“0 strict proof 主要是 selection 假阴性”；`:16`“只到 kernel-complete，未重跑双审/replay”；`:56`“29–34 的 0 proof 主要是 selection/protocol 假阴性”置信度高。
- **攻击角度**：方法论放大/逻辑链跳跃。
- **攻击内容**：
  - `03:20` 的 strict proof 定义是 kernel-complete + 两名独立审查 ACCEPT + clean replay；`03:355` 明确“没有重跑双审与 replay”；`03:388` 明确 archived reviews 评的是 selected 占位文件，不是恢复出的 `Work.lean`。
  - `03:352` 说“0 strict proof 在 harness 自己的定义下是技术上成立的”；`:354` 只说“‘0 proof’至少部分是 selection 假阴性”。结论把“至少部分”升级为“主要”，但没有观测“修好 selector 后双审/replay 会通过”。
  - 双审本身无效：reviewer 的 root 没有 Problem/TASK（`01_verification.md:193`），manifest 只有 `case/lean-toolchain`（`research/29/02-run/seats/r1/MANIFEST.json`），29 r1 的 reasons 明确引用 `grade.json`；verifier 不进入 `settleRun` 的 `mathPass`（`v4/src/lab/coop/settle.ts:138`），31/34 verifier 还用 pool artifact 替代 selected 后 ACCEPT。
  - 因此正确的拆分是：**0 kernel proof** 在 29–34 主要是 selection/protocol 假阴性（11 candidates + 13 gate-pass 支持）；**0 strict proof** 还受无效双审、缺失 replay 影响，且未重跑，不能归为“主要 selection”。`03` 的“至少部分”比结论的“主要”更准确。
- **严重程度**：**严重**（结论最核心的因果句被过度概括）。
- **建议处理**：把“0 strict proof”改成“0 kernel proof / 0 mathematical proof”；对 strict proof 写“未测：需要重跑两名独立审查 + clean replay，当前 reviews 是 on placeholders，不能复用”。置信度从“高”降为“高（kernel）/中（strict）”。
- **可证伪条件**：若 E1 修复 selector 后，恢复出的候选在两名独立审查 + clean replay 下达到 strict proof，则“selection 是主要屏障”得到支持；当前没有该实验。

### 攻击 4：“整体 6/10”是 28 full + 29–37 sweep 的混合样本；V4 sweep 的 28 是 process-only，“1/10 counterexample”不是 sweep 的 28

- **目标结论**：`conclusion.md:11`“从 archived 28–37 恢复实际候选”；`:14`“整体 6/10 complete；Case 28 为 derived-target counterexample”；`:63`“整体 6/10”。
- **攻击角度**：数据选择性/样本一致性。
- **攻击内容**：
  - `03:5` 的范围写“V4 sweep case 28–37 的 archived 技术复验”，但 `03:43–47` 的 Case 28 用的是 `research/28/02-run`（28 full，`started_target: Case28.Target`，`run.json` 的 `mode:"full"`），不是 V4 sweep 的 `research/28/v4-sweep`。
  - `research/28/v4-sweep/case.json` 的 `result` 是 `process-only`，`gate.reason` 是“no public Target”；V4 sweep 的 28 根本没有 Target。`research/v4-sweep/REPORT.html` 的 Case 28 也是 process-only。
  - 所以“整体 6/10 complete + 1/10 counterexample”的“1 counterexample”来自另一个 run（28 full），而“6 complete”来自 29–34 sweep。6/10 complete 的计数不受影响（28 full 不计 complete），但“10 个 case 的同一 sweep”与“28 是 counterexample”这两个描述不成立；10 个 case 的样本是异质的。
  - 28 full 的 gate 还因 `gate28.prepare` 调两次、`Problem.lean` 重复声明 `Case28.Target` 在 Problem 编译阶段失败（`research/28/02-run/gate/check/grade.json`：`Case28.Target has already been declared`）。这属于 28 full 的代码缺陷，不是 V4 sweep 的 28。
- **严重程度**：**严重**（对“整体”与“V4 sweep”的叙述；不影响 6/10 complete 的计数）。
- **建议处理**：把 28 full 与 29–37 sweep 分开写：`29–37 sweep: 6 complete (29–34), 2 partial (35–36), 1 process-only (37); 28 full (separate run): derived-target counterexample, gate failed at Problem compile`。若坚持“10 case”，必须说明 28 使用的是 full run，不是 sweep。
- **可证伪条件**：若 V4 sweep 的 28 也有 derived `Target` 且 `03` 使用的是 `research/28/v4-sweep`，攻击失效；现有 case.json 是 process-only，故成立。

### 攻击 5：target 是 public 派生目标，不是 sealed 原题；28 已证明派生目标可为假，29–34 的 sealed target 仍是 unknown

- **目标结论**：`conclusion.md:16`“V4 archived technical acceptance 条件通过”；`:63`“V4 数学候选条件通过（archived）”；`03:15`“是否证明了原题目标”；`03:363`“目标就是公开 Problem.lean 的完整 Target”。
- **攻击角度**：外部效度/target 派生。
- **攻击内容**：
  - `03:43` 对 28 明确“public 文件本身没有 Target；归档 sealed target 未读，记为 unknown”；`:47` 明确反例否证的是“本次实验由 public 定义派生的技术目标，不是归档 sealed target”。
  - `03:387` 明确 29–37 的 `.archive/*/private` 也未读；各 case 的 `case.json` 都是 `archive_target:"sealed/unknown"`。29–34 的 `Target` 是 public `Problem.lean` 里的定义，模型看到的也是它；它与 sealed 原题是否一致**没有验证**。
  - 28 已经证明 public 派生目标可以为假（`m=9, x=(3,0,0,0)` 反例）；它与 sealed 原题的关系（弱/错/不同）未读 private，unknown。29–34 的 public Target 看起来是标准定理的完整陈述，但“看起来”不是 sealed 对比。`03:15` 的“原题目标”与 `03:363` 的“public Problem.lean 的完整 Target”之间有一个未证明的跳跃。
  - 结论虽然写了“archived 不是 V4.4、未读 sealed”，但 `V4 数学候选条件通过` 仍可能被读成“原题通过”。正确说法是“public Target 的 kernel-complete 候选条件通过；sealed 原题 fidelity unknown”。
- **严重程度**：**严重/中等**（结论的“archived technical acceptance”已有限定，但“原题”措辞过强）。
- **建议处理**：全文用“public Target”，不用“原题”；在 29–34 的 complete 行注明“against public Target；sealed target unknown”；不要在没有 sealed 对比时使用“原题被证明”。
- **可证伪条件**：若 29–34 的 sealed target 被读取并与 public Target 做过 sha/defeq 对比且一致，攻击失效；`03:387` 说未读。

### 攻击 6：prior knowledge/memorization 未进入结论的限制；29/30 被明确识别为 Newman/CBS，“model can prove”只对 archived 标准定理成立

- **目标结论**：`conclusion.md:63`“V4 数学候选条件通过（archived）”置信度高；`:68–71` 的局限只写“archived、不是 V4.4”，没有写先验知识。
- **攻击角度**：替代解释/外部效度。
- **攻击内容**：
  - `01_experiment_report.md:197` 的 D20 把“盲/污染”标为 High：“模型识别 Newman/CBS；archived 题可记忆；无 prior-knowledge 控制”；`:284` 的混杂表也列“先验知识：模型识别 Newman/CBS”；`:330` 的事实表列“archived 标准定理可被识别”。
  - 原始 notes 直接承认：29 h1 t3“识别：题目即 Newman 引理”；30 h1 t3“这是 Cantor–Bernstein–Schröder 的标准教科书证明”；31 h3“这是 Hausdorff 空间分离两个不交紧集的标准拓扑结论，我熟悉其常规证明”。`03:381` 也说“29/30 甚至可被模型识别为 Newman/CBS”。
  - 结论的“6/10 complete”是“模型在 archived 标准定理上的输出”；它不能区分“独立证明”与“训练记忆/识别”。这不否定 selection 假阴性（harness 确实丢弃了候选），但削弱“V4 数学能力/可解范围”的外推，尤其是 V4.4 新题。
- **严重程度**：**中等**（结论已说 archived/not V4.4，但没有把 prior knowledge 列为限制）。
- **建议处理**：在局限中加“29–34 是标准定理，29/30/31 的 notes 明确识别；prior knowledge 未控，6/10 不能外推到新题或 V4.4”；E6 识别对照仍是必要实验。
- **可证伪条件**：若新题/同构新题上仍有同样的候选率，且识别与证明不相关，则攻击减弱；当前没有该对照。

### 攻击 7：35/36 的“预算/任务层”对 35 是推断；35 没有 36 那样的明确预算说明，02_verification 说 35 原因未分离

- **目标结论**：`conclusion.md:27–28`“35 只有 9 PUBLISH + 1 MORE、36 只有 4 PUBLISH + 2 MORE，无 SUBMIT；36 i2 明确说完整证明需 1000+ 行、超出回复预算；37 process-only。这些是预算/任务层不完整，不是 selection 假阴性”。
- **攻击角度**：因果过度概括。
- **攻击内容**：
  - 36 的 i2 t2 notes 确实明确“约1000+行核心 Lean……超出本次回复预算”；36 的 4 PUBLISH + 2 MORE、无 SUBMIT 成立。
  - 35 有 9 PUBLISH + 1 MORE、无 SUBMIT，但 `01_experiment_report.md:43` 只写“无 selected（no submission）”，没有预算说明；35 的 h3 target_r1 是 r=1 特化，s1 exists_max_clique 是一般引理，h2 target_one 也是 r=1。`02_verification.md:123` 明确“35 的具体原因是任务/预算/代理决策仍未分离”。
  - 所以“35/36 是预算/任务层”对 36 有直接证据，对 35 是候选解释；可以确定的是“35/36 不是 selection 假阴性（没有 SUBMIT）”，不能确定 35 的具体原因。
- **严重程度**：**中等**（不影响“35/36 不完整、不是 selection”的主判断）。
- **建议处理**：改成“35/36 均无 SUBMIT，因此不是 selection；36 明确是回复预算，35 的原因（任务难度/预算/代理决策）未分离”。
- **可证伪条件**：若 35 的 notes 或 ledger 有明确的预算中止说明，或 02_verification 已分离 35 原因，攻击失效；现有文本没有。

### 攻击 8：“6 个 complete submit”是文件大小/根名统计，不是 6 份正确证明；30 s1 3336 B 编译失败、32 h2 11350 B check 失败；“29/30/33/34 完整证明留在 lean”过度概括

- **目标结论**：`conclusion.md:22`“46 个 selected 中仅 6 个 `submit.solution` 完整；29/30/33/34 的完整证明留在 `lean`，`submit.solution` 8 B 占位，最终取 last draft”。
- **攻击角度**：数据精度/统计口径。
- **攻击内容**：
  - `02_verification.md:43` 的“complete submit 6”是 29 f1 1541 B、29 i1 1810 B、30 s1 3336 B、31 f1 6009 B、31 h1 4482 B、32 h2 11350 B。这是按文件大小/根名统计的“完整文本”，不是“6 份通过 gate 的证明”。
  - `03:66` 明确 30 s1 3336 B 的 `theorem target : Target` 与 selected 副本编译失败（`unknown tactic`/unsolved goals）；`01_verification.md:47` 明确 32 h2 11350 B 的 check 失败。29 f1/i1 是 complete submit，但结论只说“29/30/33/34 的完整证明留在 lean”，没有提 29 f1/i1 的 complete submit；`02_verification.md:102–103` 也提醒“对所列席位成立，但不是全集”。
  - 真正的 selection 证据是 11 个 candidate checks + 13 次 gate-pass（`03:310–315`），不是“6 complete submit”。把“6 complete”当作“6 份正确证明”会夸大格式统计的意义。
- **严重程度**：**中等**（不推翻 11 candidates/13 gate-pass 的核验，只削弱“6 complete submit”的表述）。
- **建议处理**：写“6 个 `submit.solution` 文件 ≥1.5 KB，其中只有 31 h1 是完整且 check/gate pass 的 submit；selection 证据用 11 candidate checks/13 gate-pass，而不是 6 complete submit”；逐席位列 29 f1/i1、30 s1、31 h1、32 h2 的真实状态。
- **可证伪条件**：若这 6 份都通过完整的 `gateV4Case`，攻击失效；30 s1/32 h2 明确失败。

### 攻击 9：016 的 `VERDICT: PASS` 与 03 的“有条件通过”不一致；结论引用 03/016 时继承了过强的概括

- **目标结论**：`conclusion.md:13`“`03_math_acceptance.md` + `016-v4-acceptance.md`”；`:16`“V4 archived technical acceptance 条件通过”；`:63`“V4 数学候选条件通过（archived）”。
- **攻击角度**：证据链/治理。
- **攻击内容**：
  - `016-v4-acceptance.md:11` 写“`03_math_acceptance.md`（437 行，独立 verification，`VERDICT: PASS`）”；但 `03:359` 的验收建议是“**有条件通过**”，`03:377` 明确“如果验收口径要求 10/10 全部 complete：则**不通过**”，`03` 全文没有 `VERDICT: PASS` 这一行（grep 无匹配）。
  - 016 的“代际决定”写“条件通过”，但“关键证据”的 `VERDICT: PASS` 更强；结论的“条件通过”与 03 一致，但引用 016 时把“PASS”带了进来。
  - `02_verification.md:124` 说“016 把它概括为 `VERDICT: PASS`、`433 行`”；016 实际写 437 行，所以 02_verification 的“433”是一个**验证层的新事实错误**。结论没有重复 433，但 016/02_verification 的证据链都不是干净的。
- **严重程度**：**中等**（结论的“条件通过”正确，但 016 的 PASS 会误导；02_verification 自身有 433 错误）。
- **建议处理**：引用 03 的“有条件通过”原文；把 016 的“VERDICT: PASS”改为“per-check PASS；overall conditional pass”；在 02_verification 中修正 433→437。
- **可证伪条件**：若 03 确实有 `VERDICT: PASS` 且“10/10 则不通过”只是附注，攻击减弱；03 的验收建议明确是有条件。

### 攻击 10：H2 子主张表不一致未进入结论；02_verification 的修正没有完全反映

- **目标结论**：`conclusion.md:47–50`“过程缺陷与验证修正”只列 coder/handoff、并行 MCP、target 派生、模型 fallback、patch build、Git/core-log 口径冲突，以及 293/36 的修正。
- **攻击角度**：遗漏。
- **攻击内容**：
  - `02_verification.md:20` 和 `:88–91` 明确指出 02_experiment_report 的 H2 子主张表有两行“部分支持”与最终因果图不一致：`:350` 把 coder/handoff 写成 0 proof 的直接原因之一，`:352` 把 target 派生写成 0 proof 的直接原因之一；报告自己的最终 `:363` 又说 0 proof 主要是 SUBMIT + last-draft + 只 gate 最后 draft，35/36 是无 SUBMIT，reviewer/verifier 是 gatekeeping 缺陷，不是 0 proof 的直接原因。
  - 结论采用了最终因果图（这是对的），但没有记录 H2 表的这两行不一致；读者只读结论会不知道 02 报告的这一处自我矛盾。
- **严重程度**：**轻微**（结论的最终因果图正确，遗漏的是过程记录）。
- **建议处理**：在“过程缺陷与验证修正”加一行“02 的 H2 子主张表 `:350/:352` 与最终因果图不一致；结论采用最终因果图，不采用这两行”。
- **可证伪条件**：若结论已写该修正，攻击失效；现有结论没有。

### 攻击 11：36 的 i1 t2 空 `offer` 被 `applyDecision` 吞掉；“0 H/demand 不是代码桩直接结果”对 action 层成立，但代码 bug 可掩盖空字段尝试

- **目标结论**：`conclusion.md:32`“10 case 从未出现 V4 特有 action；H=0、demand=0 是‘未尝试’，不是 H/demand 代码桩的直接结果”。
- **攻击角度**：机制/因果。
- **攻击内容**：
  - `research/36/04-output/data/evidence.json.errors` 只有一条：`seat:"i1", turn:2, error:"unknown demand "`；`research/36/02-run/work/i1/turns/2/reply.json` 的 action 是 `PLAN`，带空的 `demand`/`offer` 字段。
  - `v4/scripts/run-v4-case.ts:486–494` 对任意 action 都执行 `offer(state.demand, ...)`；`v4/src/lab/coop/demand.ts:78–82` 对空 demand id 断言 `unknown demand `；`applyDecision` 的 catch 只记录错误，不改变 action。这是静态可复现的代码缺陷。
  - 但这是**空字段/malformed**，不是 `DEMAND`/`OFFER` action；10 个 case 的可解析 action 只有 PLAN/PUBLISH/SUBMIT/MORE。结论的“未尝试”在 action 层成立；代码 bug 的影响是“如果将来有合法的 demand/offer，可能被错误处理”，不是“本轮 0 demand 由代码桩制造”。
  - 结论的 `:49` 已经写了这个 36 错误，所以不是完全遗漏；但 `:32` 的“不是 H/demand 代码桩的直接结果”应限定为“不是 0 action 的直接结果”，不能说代码桩对 demand 通道没有影响。
- **严重程度**：**轻微**（action 层的“未尝试”成立，攻击的是因果措辞）。
- **建议处理**：写“0 个 DEMAND/OFFER action；36 i1 t2 的空 offer 被 `applyDecision` 吞掉，是一个 latent 代码缺陷，不构成本轮 demand 尝试”。
- **可证伪条件**：若存在一个合法的 DEMAND/OFFER action 被代码吞掉，攻击更强；现有 action 分布没有。

### 攻击 12：REPORT.html 的 partial 与 015/VERSION 的 not_proven 未在结论中明确裁决；结论选 not_proven，但应说明 partial 是 per-case 聚合

- **目标结论**：`conclusion.md:43`“`REPORT.html:865` 是 `partial`；审计开始时 HEAD 的 `VERSION`/015 是 `not_proven`”；`:62`“V4 涌现 `not_proven`”置信度高。
- **攻击角度**：口径冲突/治理。
- **攻击内容**：
  - `research/v4-sweep/REPORT.html:865` 的“本轮判定”是 `partial`，分布 `observed 0 / partial 1 / not_proven 9`；`docs/core-log/entries/015-v4-sweep.md:13` 和 `docs/VERSION.md:5` 是 `not_proven`。
  - `01_experiment_report.md:305` 说 `partial` 来自 Case 35 一个 case 的 `observedCount=2`（counterfactual + 空文件 local_discovery），`report-v4-sweep.ts:181–183` 是 per-case 计数，`:376` 是“任一 case partial”聚合；它不是 H/bridge/失败复用同时满足的整体 verdict。
  - 结论的 `not_proven` 判断有 H/bridge=0、local_discovery 空文件、counterfactual 结构化的证据，方向正确；但它没有在结论里明确“REPORT.html 的 partial 是 per-case 聚合，不作为整体 verdict”，只列了两句事实。读者可能仍把 `partial` 当作另一个官方结论。
- **严重程度**：**轻微**（结论的 not_proven 成立，冲突是治理/口径问题）。
- **建议处理**：明确写“整体 verdict 采用 015/VERSION 的 `not_proven`；REPORT.html 的 `partial` 是 per-case 聚合，不能作为整体涌现判定；REPORT.html 应改为 `not_proven` 或列明聚合规则”。
- **可证伪条件**：若 REPORT.html 的 `partial` 实际是整体 verdict 且有独立依据，攻击更强；`01:305` 说明它是 Case 35 的 per-case 聚合。

## 综合评估

| 攻击 | 严重程度 | 结论是否仍成立 |
|---|---|---|
| 1. 6/10 是 post-hoc best-of | 严重 | **部分成立**：作为“归档中至少一份完整候选”成立；作为“单次运行完成率”不成立 |
| 2. “核心 6/6”是后验子集 | 严重 | **不成立为 6/6**：29–34 6/6 成立；positive 集 29–36 是 6/8；整体 6/10 成立 |
| 3. “0 strict proof 主要是 selection” | 严重 | **部分成立**：0 kernel proof 主要是 selection；0 strict proof 还缺有效双审/replay，未测 |
| 4. 28 full + sweep 混合样本 | 严重 | **6/10 complete 成立**；但“1/10 counterexample 属于同一 sweep”不成立，28 full 是另一个 run |
| 5. public target vs sealed 原题 | 严重/中等 | **public Target 的 kernel-complete 成立**；sealed 原题的“原题被证明”未证 |
| 6. prior knowledge 未控 | 中等 | **archived 6/10 输出成立**；不能外推到新题/V4.4 |
| 7. 35/36 预算/任务层 | 中等 | **35/36 不完整、不是 selection 成立**；35 的具体原因未分离，不能都归为预算/任务 |
| 8. 6 complete submit 统计 | 中等 | **6/10 complete 由 11 candidates/13 gate-pass 支持**；“6 complete submit”不是 6 份正确证明 |
| 9. 016 `VERDICT: PASS` vs 03 有条件通过 | 中等 | **结论的“条件通过”成立**；016 的 PASS 需纠正，02_verification 的 433 也需修正 |
| 10. H2 子主张表不一致未反映 | 轻微 | **最终因果图成立**；结论遗漏了 02_verification 的这处修正 |
| 11. 36 空 offer 被吞 | 轻微 | **“0 H/demand 未尝试”成立**；代码缺陷是 latent，不影响 action 层结论 |
| 12. REPORT partial vs 015 not_proven | 轻微 | **not_proven 成立**；REPORT.html 的 partial 是 per-case 聚合，应明确排除 |

**结论中未被削弱的部分**（我找不到有效攻击）：

- 29–34 的 11 个 candidate checks 在 03 的干净 gate 下全部 pass；30A/31C 另有两个 fork gate pass；31 h1/31C 同一文件、同一 public Problem、`Solution.lean` 的 sha256 一致（`8f3aee88ab15…`）；这是本轮最强的单条 selection 证据。
- 35/36 没有完整 `Target`：我额外扫了 35/36 的全部 `work/*.lean`，没有发现 `Target` 或完整 `∀ n r ...`/`∃ P : Pairing n ...` 声明；35 的 `target_r1`/`target_one` 都是 r=1，36 的 `exists_pairing_zero` 是 n=0，`exists_best` 是引理。03 的 partial 分级成立。
- 37 是 process-only：f1 的 4-环 `native_decide` 失败，s1 的 T≡false 只是边界；没有一般 Claim/Counterexample。
- 0 H/demand/bridge/撤回：10 个 case 的可解析 action 只有 PLAN/PUBLISH/SUBMIT/MORE；`evidence.hs=[]`、`demand=0`、claims 只有 lemma、events 只有 add。`01_experiment_report.md:122`、`02_verification.md:82` 一致。
- handoff 假阳性：29/31 的 notes 明确否认 handoff，仍被记录；29 有 4 条 handoff，31 有 7 条；28 有 42 条、33 条指向 `sha256("import Problem\n")`。这比结论写的更严重，不是更轻。
- fork/Δ：31C 是 h1 的重放、30A 是 i1 自己的 artifact；fork 复制 receiver 全部 own 历史；`deltaCase(false,...)`、`solvedS:false`；Δ 全 0。结论成立。
- reviewer/verifier：reviewer root 没有 Problem/TASK，manifest 只有 `case/lean-toolchain`，r1 引用 `grade.json`；31/34 verifier 用 pool artifact 替代 selected 后 ACCEPT；verifier 不进入 `mathPass`。结论成立。
- 28 full gate：`Case28.Target` 重复声明，Problem 编译失败；selected 是 `¬ Target` 反例，不是 Target 证明。结论成立。
- REPORT.html 的“架构质量好/优秀”是 `report-v4-sweep.ts:312` 的硬编码；`sweep-summary` 10/10 `ok` 是容器 rc；015 曾复述该文案。结论成立。
- V4.4/强单人基线未做；archived 不是密封新题；`not_proven` 是 L1 的未观察到，不是架构被证伪。结论的 L1/L2/L3 分离成立。

## 最终裁定

**CONCLUSION_WEAKENED**

不是 `CONCLUSION_OVERTURNED`：结论的核心事实（29–34 有 kernel-complete 候选、整体 6/10 至少一份候选、35/36 partial、37 process-only、0 H/demand、handoff/Δ/reviewer/verifier 无效、28 full gate 失败、V4.4 未测）都有可核对证据；我无法找到“29–34 没有完整候选”或“0 H/demand 是代码桩制造”的反例。

也不是 `CONCLUSION_STANDS`：结论的 headline 有三处实质性过度：

1. **6/10 是 post-hoc best-of**，不是单次运行完成率；“0 proof 主要是 selection”是对 best-of 与 last-draft 之差的反事实描述，不是已测的 strict proof 因果。
2. **“核心 6/6”是后验子集**；按 positive 集是 6/8，按整体是 6/10。保留“核心 6/6”会把 35/36 的失败从 positive 分母里删掉。
3. **“0 strict proof 主要是 selection”** 混淆 kernel 与 strict；双审/replay 是独立、未重跑的屏障，且当前 reviews 评的是 placeholder、reviewer 缺原题、verifier 不进谓词。

需要的改写（最小集）：

- `6/10` → “10 个 case 中 6 个至少有一份 kernel-complete 候选（best-of 恢复）；单次运行 selected 仍是 0/10”。
- `核心 6/6` → “29–34 六题 6/6；positive 集 29–36 为 6/8；整体 6/10”。
- `0 strict proof 主要是 selection` → “0 kernel proof 在 29–34 主要是 selection/protocol 假阴性；0 strict proof 还受无效双审/缺失 replay 影响，未测”。
- `Case 28 counterexample` → “28 full（独立 run）的 derived-target counterexample；V4 sweep 的 28 是 process-only；不要把 28 full 算进同一 sweep 的 1/10”。
- `原题` → “public Target”；sealed 原题 fidelity unknown（29–37 均未读 private）。
- 35/36 → “均无 SUBMIT，不是 selection；36 明确预算，35 原因未分离”。
- `6 complete submit` → “6 个 ≥1.5 KB 的 submit.solution，其中只有 31 h1 是完整 check/gate pass；selection 证据用 11 candidates/13 gate-pass”。
- 016 → “03 的 overall 是 conditional pass；016 的 `VERDICT: PASS` 与 03 的‘有条件通过’不一致，需说明它是否只指逐项 check，否则应改为 conditional pass”。

**什么会改变本裁定：**

- 若 E1 在修复 selector/SUBMIT 后，恢复候选在两名独立审查 + clean replay 下达到 strict proof，则“0 strict proof 主要是 selection”从反事实变成实测，结论可回到 `CONCLUSION_STANDS`（但仍受 public target/prior knowledge 限制）。
- 若 29–34 的 sealed target 被读取并与 public Target 对比后不一致，或 28 的 public 派生错误在 29–34 也出现，则“6/10 数学候选”会被进一步削弱，可能接近 `CONCLUSION_OVERTURNED`（数学部分）。
- 若新题/同构新题上 29–34 的候选率显著下降，则“model can prove”只能限定为 archived 标准定理，V4.4 仍不能通过；这不会推翻 selection 假阴性，但会推翻“V4 数学能力”的外推。
- 若 35 的原因被证明是任务难度而非预算/代理决策，则“35/36 预算/任务层”需再改；不影响“35/36 不是 selection”。

**可重放材料与边界：**

- 本报告只读；未跑 Docker/模型；未改代码/标准/docs；未 commit。
- 03 的 `/tmp/v4-math-acceptance/gate-matrix.ts`、`gate-extra.ts`、`neg-gate.ts` 在本机仍存在，我读了脚本与 `gate-matrix.json`；它们不在 repo 内，属于临时材料，长期可重放性依赖 `/tmp` 保留。
- 29/31 的 handoff 反证、36 的 i1 t2 空 offer、28 full 的 `Case28.Target` 重复声明、31C 的 sha256 都是我直接读文件核对的事实；未读 `.archive/*/private`。

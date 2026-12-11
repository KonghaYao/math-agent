# 验证报告 2：任务过程 + 代码/框架缺陷审计

## 总体评估

**PARTIAL**

本轮报告的主干结论成立，且比第 1 轮更谨慎：

- 0 strict proof 至少部分是实现/选择假阴性；**Case 31 是最干净的单例**：h1 t3 的 `submit.solution` 是完整 4482 B，check pass、根名 `solution`；最终 selected 却是 s1 的 12 B `target_proof`；31C 用**同一个文件、同一份 public Problem** 通过 kernel gate。
- 0 H/demand 是“未触发/未尝试”，不是 H/demand 代码桩的直接结果；H 自接受、自动 obligation、`novelty=sealed` 是 latent 缺陷。
- handoff/fork/Δ 的测量无效：触发条件对当前 check 恒真；fork 复制 receiver 全部 own 历史；`deltaCase(false,...)`、`solvedS:false` 硬编码；Δ 全 0。
- reviewer/verifier 治理无效：manifest 不含 selected/grade；reviewer 看不到 Problem/TASK 却看 grade；verifier 可用 pool artifact 替代 selected，且不进 success predicate。
- H2 作为“多因素清单”成立，作为“这些缺陷都是 0 proof 的直接原因”过度概括；报告最后改写的因果图（SUBMIT + last-draft + 只 gate 最后 draft；35/36 无 SUBMIT；0 H/demand 未尝试；fork/Δ 测量无效；reviewer/verifier 是 gatekeeping 缺陷）有证据支撑，且与 Exp1/验证 1 的修正一致。

不能给 PASS，因为有两处硬数据错误，且会直接影响证据表：

1. **磁盘 session 数 293 错误。** 按报告自己写的两个 glob（`02-run/native/*/*/session.json` + `02-run/forks/*/native/*/session.json`），实际去重是 **284**，比 timeline 279 多 **5**，不是 14。多出的 5 个正好是 5 个失败 turn 的目录；293 只能由 279+5+9 得到，等于把 9 个 phantom support ledger 行也当成了磁盘 session。
2. **36 的 `unknown demand` 记错席位和机制。** `evidence.json.errors` 记录的是 **i1 t2**，不是 i2 t2；i1 t2 的 reply 是 **PLAN**，带有空的 `demand`/`offer` 字段；i2 t2 才是 PUBLISH，且没有 offer/demand。C19 说“根因未复现”，但静态即可复现：`applyDecision` 对任意 action 都应用 `offer`，空 `offer.demand` 触发 `assert`，错误被 catch 吞掉。

另外，H2 子主张表有两行“部分支持”与报告自己的最终因果图不一致：coder/handoff 和 target 派生被写成“0 proof 的直接原因之一”，但正文和最终结论都说不直接制造 0 proof。核心方向不受这些错误推翻，因此不构成 FAIL。

本轮只读：读取了 `02_experiment_report.md`、`01_verification.md`、`00_plan.md`、公开 `research/28..37` 的 run/selected/work/forks/review/data、`v4` 代码与测试、`REPORT.html`、core-log/VERSION 的 HEAD 版本；未读 `.archive/*/private`、REPORT/FINDINGS/board/packets、密钥；未启动 Docker/模型，未重跑 10 case；只写了本文件。为核对测试与类型，host 运行了 `npx tsc --noEmit` 与 `node --test`（只读）。

## 逐维度评估

### 数据完整性: PARTIAL

**可追溯且核对一致的数字：**

| 项 | 报告值 | 核对 | 判定 |
|---|---:|---|---|
| 10 case | 28–37 | 28 `v4-sweep/run.json` + 29–37 `run.json` | 成立 |
| 墙钟 | 0.59–1.07 h/case，合计 8.58 h | 逐 case 计算 1.053/0.978/0.947/0.701/0.716/0.732/0.764/1.028/0.593/1.067，合计 8.579 h，均值 0.858 | 成立 |
| controller sessions | 258 | 逐 case `counts.native_sessions` 求和 | 成立 |
| timeline turns | 284 | 210 research + 21 verify/review + 53 fork 行（51 成功 + 2 失败） | 成立 |
| checks | 223 | 171 research + 52 fork | 成立 |
| 峰值 | 6 | 10 个 `run.json` 均 `peak_observed=6` | 成立 |
| research tokens | 55,926,599 | 80 个研究席全部 `source=mini_summary`，求和一致 | 成立 |
| support/fork token | unknown | 30 support 行 + 18 fork 行全 `unknown`；其中 9 个 support 行是 phantom | 成立 |
| 28 full ledger | 8 席 | s1=8、i1=6、i2=9、f1=9、f2=9、h1=4、h2=6、h3=6 | 成立 |
| selected | 46 | 28:1 + 29:8 + 30:8 + 31:9 + 32:7 + 33:8 + 34:5 | 成立 |
| SUBMIT | 47 | 207 个 response 中 47 个 SUBMIT；46 个落盘 selected（34 f2 的 0 B submit 未落盘） | 成立 |
| complete submit | 6 | 29 f1 1541 B、29 i1 1810 B、30 s1 3336 B、31 f1 6009 B、31 h1 4482 B、32 h2 11350 B | 成立 |
| 11 candidate checks | 29:4、30:1、31:2、32:1、33:1、34:2 | `pass && solutionTypeOk && axiomsOk` 逐条定位 | 成立 |
| 28 handoff | 42 条，33 条空 artifact | `evidence.json`：33 条 sha=`162623f4...`=`sha256("import Problem\n")` | 成立 |
| fork 分支 | 30 名义 / 18 实际 | 28/29/30/31/35/37 各 3；32/33/34/36 无 | 成立 |
| Δ | 全 0 | 10 个 `settlement.json` 的 `delta_case=0` | 成立 |

**硬错误 1：磁盘 session 293 不可复现。**

- 报告 `02_experiment_report.md:61` 写“磁盘 `session.json` 去重 293，比 279 多 14 个未进入 timeline 的 session 目录（失败/重试/未记入）”。
- 按报告定义的 `02-run/native/*/*/session.json` + `02-run/forks/*/native/*/session.json` 逐 case 统计：28 33、29 33、30 32、31 33、32 24、33 24、34 24、35 30、36 21、37 30，合计 **284**。
- timeline 去重是 279；差值是 **5**，不是 14。5 个额外目录正好对应 5 个失败 turn：`research/28/v4-sweep/02-run/native/h3/000002`、`research/30/02-run/native/h2/000002`、`research/30/02-run/forks/C/native/000002`、`research/35/02-run/native/h1/000002`、`research/35/02-run/forks/A/native/000003`。
- 报告自己在 `:69` 和 `:389` 说 30 个 support 行里只有 21 个真实会话、9 个是 phantom ledger 行；把 9 个 phantom ledger 行加进“磁盘 session”会得到 279+5+9=293，但这是把 ledger 行和磁盘 session 目录混算，和 `:61` 的定义不一致。
- 影响：P08/异常 6 的“293”与“+14”都应改为 284 和 +5；研究席 80 known、support/fork unknown、9 phantom 的其余口径不受影响。

**硬错误 2：36 的 `unknown demand` 记错席位与机制。**

- 报告 `:178` 把 `unknown demand` 放在 I2 行；`:392` 异常 10 写“36 i2 t2 的 reply 是 PUBLISH、没有 offer/demand，但 `state.errors` 记录 `unknown demand`”；`:236` C19 写“36 i2 t2 的 PUBLISH 触发 `unknown demand`……根因未复现”。
- 实际 `research/36/04-output/data/evidence.json.errors` 只有一条：`seat: "i1", turn: 2, error: "unknown demand "`。
- `research/36/02-run/work/i1/turns/2/reply.json` 的 action 是 **PLAN**，不是 PUBLISH；字段里有 `demand: {statement:"", purpose:"", acceptable_weakening:""}` 和 `offer: {demand:"", note:""}`，都是空串。
- `research/36/02-run/work/i2/turns/2/reply.json` 才是 PUBLISH，且没有 offer/demand 字段；它没有触发错误。
- 根因静态可复现：`v4/scripts/run-v4-case.ts:486-494` 对 `decision.offer` 不检查 action、不检查席位组，直接调用 `offer(state.demand, {...})`；`v4/src/lab/coop/demand.ts:78-82` 的 `offer` 对空 demand id 断言 `unknown demand `；`applyDecision` 的 catch 只记录 error，不改变 action，所以 i1 t2 仍显示 PLAN。i1 不是 H 席，`addDemand` 那一步被 `seat.group === 'H'` 跳过，随后 `offer` 抛错。
- 影响：C19、§2.7 I2 行、异常 10 都需要改；这不推翻“0 H/demand 未尝试”的主结论，但“根因未复现”不成立，且错误并非 PUBLISH 触发。

**其他小误差/遗漏：**

- `:53` 的 28 h3 t2 `186,614 ms`，`turn-failure.json` 是 186,608；30 forkC 901,577 vs 901,574；35 forkA 900,865 vs 900,864。差异很小，可能来自 timeline 的 `duration_ms` 与 failure 的 `elapsed_ms` 不同，不改变 900 s 结论。
- `:167` 的“报告 token/fork `report-v4-sweep.ts:843,849`”引用错文件：`report-v4-sweep.ts` 只有 558 行；token 文案在 `report-v4-sweep.ts:329-330`，`REPORT.html:843,849` 才是生成后的表格/段落。
- 没有一张“6 个 complete submit”的逐文件表（case/seat/file/size/root/check/final selected），读者要从 §2.3 文字和 §3.7 第 7 项拼出来；也没有 10 个题名/题面哈希清单和一行复现 258/284/223 的脚本。第 1 轮已建议补题名/哈希，本轮未完全吸收。
- 31 h3 的 check 也 pass、根名 `solution`，但 selected 是 8 B `solution` 占位；31 因此有 2 个 candidate checks。报告在 11 candidate 分布里写了 31:2，但 §2.3 表只分析 h1，容易让读者以为 31 只有一个候选。29 s1 t4（3385 B、check pass、submit 8 B）和 34 s1 t4（12368 B、PUBLISH、check pass）也是同类完整代码，报告没有列。
- 历史缺口记录正确：`research/28/README.md` 不存在；`run-v4-case.ts:1106` 与各 `01-intake/registration.md` 自述 fresh/admit 无法按该文件执行；28–37 是 archived 技术复验，不是新数学样本。报告没有把 archived 结果冒充 V4.4 样本。

**结论：** 绝大多数关键数字可追溯，258/279/284 的关系清楚；但 293 和 36 席位是硬错误，且 293 与报告自己的 phantom 口径矛盾。数据完整性只能 PARTIAL。

### 方法正确性: PARTIAL

**成立的部分：**

- 报告把缺陷分为 `L-process`、`L-code`、`L-framework`、`L-model/L-task`，并在 `:194` 明确不把过程缺陷反推为模型能力；这直接回应了 RQ2/RQ3 的“过程/代码/框架/模型/任务”分离要求。
- 报告把“选择失败”和“模型不能证明”分开：31 的同一文件在 31C 通过 kernel gate；29/30/33/34 的完整 `lean` 与 8 B `submit.solution` 分离；35/36 没有 SUBMIT，因此不是选择问题；30/32 的完整文件本身 check fail，不能算“合法证明被覆盖”。这与验证 1 的 D01/D02 分层一致。
- 0 H/demand 的因果链基本正确：10 个 case 的 `evidence.hs=[]`、`demand` 三项全 0、claims 只有 `lemma`、events 只有 `add`；可解析 action 只有 PLAN/PUBLISH/SUBMIT/MORE；17 个非严格 JSON 的 response 也只含这四类 action 字符串，没有 V4 特有 action。因此“未尝试”在 action 层成立。
- fork/Δ 的因果链成立：`checks[i].includes(artifactName)` 对当前 check 恒真；28/29/35 的 fork 冻结点是 15 B 空 artifact；31C 重放 h1-000003；30A 用 i1 自己的 artifact 改根名；`deltaCase(false,...)`、`solvedS:false` 硬编码；Δ 全 0。
- reviewer/verifier 的治理链成立：29 r1 的 manifest 只有 `case/lean-toolchain`；实际目录有 `selected/Solution.lean` 和 `selected/grade.json`；`auditSeatRoots` 只在 `audit.ts:254` 定义、从未调用；reviewer 的 root 被 `hide='both'` 删掉 Problem/TASK，却复制 grade；31/34 verifier 用 pool artifact 替代 selected 后 ACCEPT；verifier 不进入 `settleRun` 的 `mathPass`。

**不足：**

1. **H2 子主张表有两行过宽。**  
   - `:350` 把“coder/handoff 过程缺陷是 0 proof 的直接原因之一”判为“部分支持”，理由却是“coder 交接/传输失败造成时间和回合损失；handoff 代码缺陷使 fork 无效，但不是 0 proof 的直接原因”。如果理由明确说“不是直接原因”，判定应是“不支持为直接原因”，而不是“部分支持”。
   - `:352` 把“target 派生是 0 proof 的直接原因”判为“部分支持（Case 28 专属）”；但 Case 28 是 process-only，不是 10 case sweep 里的 proof 失败样本；29–36 的 public root Target 不是问题。把它写成 0 proof 的直接原因之一，与最终 `:363` 的因果图不一致。
   - `:363` 的总括其实是对的：0 proof 的直接原因主要是 SUBMIT 协议 + last-draft + 只 gate 最后 draft（29–34），35/36 是无 SUBMIT，0 H/demand 是未尝试，fork/Δ 是测量无效，reviewer/verifier 是 gatekeeping 缺陷。建议把 `:350/:352` 改成同一口径。

2. **handoff 触发条件还漏了一层：`audit.pass` 在非 strict 模式下只是“Work.lean 编译通过”。**  
   `v4/scripts/lean-audit.ts:320-322`：`strict=false` 时 `pass = workRun.status === 0`，不看 Audit.lean 是否找到 `solution`、是否 type-correct。30 i1 t2 的 `check.json` 就是 `pass:true`、`compiled:true`，但 diagnostics 是 `Audit.lean ... Unknown identifier solution`，`solutionTypeOk:false`；controller 仍据此记录 h1→i1 handoff。报告 `:109` 说“只要 check 通过且存在任一可见 artifact 就会记 handoff”，方向对，但没有说明这里的“check 通过”只是编译通过。这使 C04 比报告写的更强：handoff 可以建立在“没有证明 Target 的编译成功”上。建议在 C04 和 30 的例子中补这一层，并把 handoff 条件改为 `solutionTypeOk && axiomsOk` 或真实依赖证据。

3. **36 的席位/机制错误削弱了 0 H/demand 的证据链。**  
   结论“没有 V4 特有 action”仍成立；但报告用 i2 的 PUBLISH 解释 `unknown demand`，与实际 i1 的 PLAN + 空 offer 不符。正确解释反而更支持“未尝试”：这是一个非 H 席在 PLAN 里带了空 V4 字段，controller 误把它当 offer 处理，错误被吞掉；不是一次真正的 DEMAND/OFFER。C19 应改为“空字段/错误 action 被 applyDecision 吞掉”，而不是“PUBLISH 触发、根因未复现”。

4. **“31 单例”需要限定。**  
   31 h1 是唯一“完整 submit + 正确根名 + check pass”的提交，这个“唯一”成立；但 31 还有 h3 t3 的 check pass（根名 `solution`，submit 8 B 占位），所以 31 不是“只有一个候选 check”。报告在 11 candidate 分布里写了 31:2，但 §2.3 的表格只列 h1；建议在“31 单例”旁注明“唯一完整 submit；另有 h3 的 check-pass 占位”。

5. **“29/30/33/34 的完整证明在 lean、submit 8 B、最终 last draft”对所列席位成立，但不是全集。**  
   29 s1 t4 也是 3385 B、check pass、submit 8 B；34 s1 t4 是 12368 B、PUBLISH、check pass；它们同样是“完整代码没有成为 selected”。报告的表只列 h1/h2/h3，容易让读者低估协议问题的覆盖范围。可以保留“代表性席位”，但应说明不是全部。

**结论：** 方法框架正确，关键因果链大部分成立；但 H2 子主张表的口径、handoff 的 `pass` 语义、36 的错误归因需要修正。方法正确性 PARTIAL。

### 结论合理性: PARTIAL

**成立的核心结论：**

- **H2“部分支持，需改写因果图”有证据支撑。** 报告最后的总括 `:363` 是本轮最准确的表述：29–34 的 0 proof 主要是协议/选择；35/36 是无 SUBMIT；0 H/demand 是未尝试；fork/Δ 测量无效；reviewer/verifier 是 gatekeeping 缺陷；模型/预算/任务未消融。这个结论没有把“未触发”写成“机制不存在”，也没有把“0 proof”写成“模型不能证明”。
- **31 的 0 proof 是选择失败，不是模型/数学失败。** 证据链完整：h1 t3 的 `submit.solution` 是 4482 B，根名 `solution`，check pass（`root=solution`、`type=Target`、`axioms=[propext]`）；最终 selected 是 s1 的 12 B `target_proof`；31C 的 selected 与 h1-000003 sha256 完全相同（`8f3aee88...`），31C 的 gate `pass=true`、`root=Submission/solution`、`target=Problem/Target`；31C gate 的 Problem.lean sha256 与 31 public Problem 相同（`db6c2d20...`）。因此“同一个文件换一条路径会过 gate”是强证据。
- **0 H/demand 不是 H/demand 代码桩的直接结果。** 10 个 case 没有 V4 特有 action；H 席有 90 turns/76 checks 但 H=0；任务为 archived 标准定理；31C/30A 显示单席也能产生候选。H 自接受、自动 obligation、`novelty=sealed` 是 latent 缺陷，不是本轮 0 H 的直接原因。
- **fork/Δ 不能支持 V4.3。** 31C/30A 不是“handoff 的因果收益”：31C 是 h1-000003 原样重放，30A 是 i1 自己的 artifact 改根名；fork 复制 receiver 全部 own 历史；28/29/35 冻结点是空 artifact；`forkObserved` 只看结构；Δ 全 0。
- **reviewer/verifier 治理无效，但不是 0 proof 的直接原因。** 它们使 positive 证据不可信、使 31/34 的 verifier ACCEPT 成为无效安慰，但没有制造 29–34 的 0 proof；0 proof 在 selected 内容/最后 draft 就已经决定。
- **与 Exp1/验证 1 的修正一致。** 31 干净；D02 只适用于 31（30 有条件）；根名只列为预注册风险；4 个 `solution` 不等于 4 个 gate 兼容证明；35/36 无 SUBMIT；0 H 未尝试；reviewer manifest/auditSeatRoots 缺口。Exp2 基本吸收了这些修正。

**过度概括/不一致：**

1. **H2 子主张表的两行“部分支持”**（见方法正确性第 1 条）与最终因果图不一致；如果只看表，会以为 coder/handoff 和 target 派生是 0 proof 的直接原因之一。
2. **36 的解释**把“unknown demand”写成 i2 的 PUBLISH 触发；这会让读者误以为有一个 V4 字段尝试发生在 PUBLISH 上。实际是 i1 的 PLAN 带空 offer/demand。0 H 的结论不受影响，但证据叙述不准确。
3. **31 的“单例”**没有说明 31 还有 h3 的 check-pass 占位；这不影响 31 h1 的强证据，但“只有 31 h1”应限定为“唯一完整 submit”。
4. **35/36 的原因**：报告说 35 “无 SUBMIT；9 PUBLISH + 1 MORE；无说明”，36 “4 PUBLISH + 2 MORE；i2 明确 1000+ 行超出预算”。这支持“35/36 不是选择问题”，但 35 的具体原因是任务/预算/代理决策仍未分离；报告在 `:316/:343` 已写“更可能/未分离”，没有过度断言。这一点是合理的。
5. **当前 03/016 验收层不是 Exp2 的证据。** 03 报告（437 行）在干净 Docker/Lean 下声称 29–34 6/6 complete、整体 6/10 complete、13 次 gate-pass/12 份不同文本，结论是“有条件通过”；016 把它概括为“VERDICT: PASS”“433 行”，与 03 的实际行数和“有条件通过”不一致。Exp2 使用审计开始时 HEAD=`5b32a1c` 的 VERSION（`:5` 为 `not_proven`），并在 `:394` 明确记录了 03/016 是审计期间其他会话写入、未作为证据。这个边界处理正确；但不能把 03/016 的“6/10 complete”倒读成 Exp2 已证明的结论，也不能用当前 VERSION 的 2026-12-10 条目否定 Exp2 的 HEAD 口径。03 的“11 candidates 全部过 gate”比 Exp2 的“只有 30A/31C 直接 gate，29/30/33/34 未 post-hoc gate”更强；它是后续验收层，不是本轮实验的结果。

**结论：** H2 的最终改写图成立，没有把“未测”写成“有效”，也没有把“选择失败”写成“模型不能证明”；但子主张表和 36 的证据叙述需要修正。结论合理性 PARTIAL。

### 报告质量: PARTIAL

**优点：**

- Defect table 完整：P01–P11、C01–C19、F01–F05，均有层、严重度、缺陷、证据、根因、影响、修复；C01–C03 是 Critical，C04/C05/C07/C10 等也给了具体代码行；P/C/F 分层清楚。
- 时间线、计数对账、角色/材料边界、成本可见性、事实/推断/未知、异常列表、H2 判定表、置信度表、E1a/E1b/E1c/E2–E6 都有；结构上足以支撑后续结论综合。
- 关键证据大多可定位：31 h1/31C、30A、28 full gate、29/31 notes、reviewer manifest、verifier ACCEPT、REPORT.html 口径、tests 结果都能按报告指针复核。
- 并发写入记录在 `:394`（异常 12）和 P11：审计开始时 HEAD=`5b32a1c`，工作树有 `standard/README.md` 修改、`standard/roadmap.md` 与实验目录未跟踪；审计期间 `docs/VERSION.md`、`docs/core-log/CURRENT.md`、`docs/core-log/README.md` 被修改，`016-v4-acceptance.md`、`03_math_acceptance.md` 出现；报告明确这些不是本 subagent 写入、不作为证据、VERSION 使用 HEAD。当前 `git status` 与 HEAD 版本核对一致，这个处理是正确的。
- 状态 `DONE_WITH_CONCERNS` 与“未重跑、未独立 gate 29/30/33/34、support/fork token 未知、并发写入”自述一致。

**质量缺口：**

1. **293 和 36 两处硬错误**（见数据完整性）。其中 293 与报告自己的 phantom 口径矛盾；36 与 `evidence.json.errors` 直接矛盾。它们会降低“事实/推断”分栏的可信度。
2. **引用错误：** `:167` 的 `report-v4-sweep.ts:843,849` 应为 `REPORT.html:843,849` 或 `report-v4-sweep.ts:329-330`；`report-v4-sweep.ts` 只有 558 行。`C19` 引用的 `i2/turns/2/reply.json` 不是错误来源；错误来源是 `i1/turns/2/reply.json`。
3. **可复现性：** 没有 10 个题名/题面哈希/archived 清单；没有一行复现 258/284/223 的命令；没有 6 个 complete submit 的逐文件表；31 h3、29 s1 t4、34 s1 t4 的完整代码没有在表中体现。第 1 轮建议的“题名/哈希”未完全吸收。
4. **选择性叙述风险：** 31 行只讲 h1，11 candidate 表又写 31:2；29/30/33/34 行只讲代表性席位，实际上 29 s1 t4、34 s1 t4 也有 check-pass 完整代码。不是错误，但读者需要额外拼接。
5. **当前验收层：** 03/016 是 Exp2 审计期间出现的后续验收层，报告正确地没有使用；但 03 的“有条件通过”和 016 的“VERDICT: PASS/433 行”并不完全一致（03 实际 437 行）。这不是 Exp2 的缺陷，但下游引用时必须区分“Exp2 的 HEAD 证据”和“03/016 的后续验收”。

**结论：** 报告结构完整、覆盖面广，但事实层有硬错误和引用错误，可复现性仍有缺口。报告质量 PARTIAL。

## 关键问题

| # | 严重度 | 问题 | 证据 | 影响 |
|---:|---|---|---|---|
| 1 | 高（数据） | 磁盘 session 293 / +14 不可复现；实际 284 / +5 | `02_experiment_report.md:61`；逐 case `02-run/native/*/*/session.json` + `forks/*/native/*/session.json`；5 个失败 turn 目录；报告 `:69` 的 9 phantom ledger 行 | P08 计数表错误；把 ledger 行与磁盘 session 混算；其余 258/279 口径不受影响 |
| 2 | 高（数据/因果） | 36 `unknown demand` 记成 i2 t2 的 PUBLISH；实际是 i1 t2 的 PLAN + 空 demand/offer | `research/36/04-output/data/evidence.json.errors`；`research/36/02-run/work/i1/turns/2/reply.json`；`i2/turns/2/reply.json`；`run-v4-case.ts:486-494`；`demand.ts:78-82` | C19/§2.7/异常 10 错误；“根因未复现”不成立；0 H 结论仍成立但证据链需重写 |
| 3 | 中（方法） | H2 子主张表把 coder/handoff、target 派生写成“部分支持（直接原因）”，与最终因果图不一致 | `:350`、`:352`、`:363`；Case 28 是 process-only，29–36 的 public target 正常 | 读者可能把非直接因素当成 0 proof 的直接原因 |
| 4 | 中（方法） | handoff 触发使用非 strict `pass`（仅编译通过），报告未说明 | `lean-audit.ts:320-322`；`research/30/02-run/work/i1/turns/2/check-1/check.json`（pass=true、solutionTypeOk=false、Audit.lean unknown solution）；`:109`、`:221` | C04 实际比报告写的更强；handoff 可建立在“没有证明 Target 的编译成功”上 |
| 5 | 低（引用） | `report-v4-sweep.ts:843,849` 引用错文件；28 h3 t2 等 ms 数有 1–6 ms 差异 | `report-v4-sweep.ts` 共 558 行，token 文案在 `:329-330`；`REPORT.html:843,849`；`turn-failure.json` | 定位成本增加；不影响结论 |
| 6 | 低（可复现） | 缺少 10 题名/哈希、6 个 complete submit 逐文件表、一行计数命令；31 h3/29 s1 t4/34 s1 t4 未在表内 | 报告 §2.3/§3.7；`research/*/02-run/selected` 与 responses | 读者难以完整复算；容易把“代表性证据”当成全集 |
| 7 | 低（外部） | 当前 03/016 是后续验收层，03 说“有条件通过”、016 写“VERDICT: PASS/433 行”；03 实际 437 行 | `docs/experiment-v4-defects/03_math_acceptance.md:310-315,377`；`docs/core-log/entries/016-v4-acceptance.md` | 不属于 Exp2 缺陷；但下游不能把 03/016 倒读成 Exp2 结论 |

## 重点主张核验（逐条）

| # | 主张 | 判定 | 证据 |
|---:|---|---|---|
| 1 | Case 31 h1 t3 的 `submit.solution` 完整 4482 B、根名 `solution`、check pass | **成立** | `research/31/02-run/responses/h1/000003.json`：`submit.solution` 字节数 4482，sha256 `8f3aee88...`；`work/h1/turns/3/check-1/check.json`：`pass=true`、`root=solution`、`type=Target`、`axioms=[propext]` |
| 2 | 31 最终 selected 是 s1 的 12 B `target_proof` | **成立** | `research/31/02-run/selected/s1-000004.lean` 12 B；`research/31/03-review/gate/check/Solution.lean` 同 sha `75017a8d...`；gate reason `Error: begin with import Problem` |
| 3 | 31C selected 与 h1-000003 sha256 相同且 kernel audit pass | **成立** | 两者 sha256 均 `8f3aee88ab157f95f6a9e8cebdfe5ffc1d9316420a1716e78a1d79d9b6158ca9`；`forks/C/gate/check/grade.json` `pass=true`、`kind=formal-check-only`、`root=Submission/solution`、`target=Problem/Target`、`axioms=[propext]`；gate Problem sha256 `db6c2d20...` = 31 public Problem |
| 4 | 31 的 0 proof 不是模型/数学失败 | **成立（强）** | 同一文件在 31C 通过 kernel gate；31 h1 在 3 turns 内完成；报告 `:313`、`:369` 的判断正确 |
| 5 | 46 selected 中只有 6 个 `submit.solution` 完整 | **成立** | 6 个 >1 KB：29 f1 1541、29 i1 1810、30 s1 3336、31 f1 6009、31 h1 4482、32 h2 11350；其余 40 个是定理名/说明/占位 |
| 6 | 只有 31 h1 是“完整 + 正确根名 + check pass”且被覆盖 | **成立（限定）** | 31 h1 唯一；29 f1/i1 根名 `steps_trans`；30 s1 根名 `target`、check fail；31 f1 根名 `target_proof`、check fail；32 h2 根名 `solution`、check fail；32 s1 是 160 B 说明；33 i2 是 25 B 占位。31 h3 check pass 但 submit 8 B，不是完整 submit |
| 7 | 29/30/33/34 的完整证明在 `lean`、`submit.solution` 8 B 占位、最终 last draft | **成立（对所列席位）** | 29 h1 1743/8，30 h1 2708/8，33 h2 7866/8，34 h3 12100/8；对应 check pass；最终 selected 分别 8/9/29/8 B。补充：29 s1 t4 3385/8、34 s1 t4 12368（PUBLISH）也 check pass，报告未列 |
| 8 | 10 case 无 V4 特有 action；H=0/demand=0 是“未尝试” | **成立（action 层）** | 207 response 的 action 只有 PLAN/PUBLISH/SUBMIT/MORE；17 个非严格 JSON 也只含这四类字符串；10 个 evidence `hs=[]`、`demand` 三项 0、claims 只有 lemma、events 只有 add。补充：36 i1 t2 的 PLAN 带空 V4 字段，是 malformed schema 使用，不是有效 DEMAND/OFFER |
| 9 | H 自接受/自动 obligation/novelty `sealed` 是 latent 缺陷，不是当前 0 的直接原因 | **成立** | `run-v4-case.ts:558-560` 允许 H 席 `ACCEPT_H` 以 verifier=null 自接受；`:537-549` 在 audit pass 后自动加 `h-statement-elaborates`；`:512-514` novelty 缺省 `archive_match:'sealed'`；`cocreate.ts:86` 只查 source_goals 席位数不查 sha；`cocreate.ts:134-139` accept 不查作者 |
| 10 | `checks[i].includes(artifactName)` 恒真；28 有 42 条 handoff、33 条空 artifact | **成立** | `run-v4-case.ts:443` 的 `artifactName` 取自当前 `checks[i]`；`evidence.json` 28:42、空 sha `162623f4...` 33 条；29:4、30:8、31:7、35:1、37:1；32/33/34/36 为 0 |
| 11 | 29/31 notes 否认 handoff 但仍被记录 | **成立** | 29 h1 t3 notes：“也查看了 materials 中 s1/h2/h3 的 artifact……未并入其证明，因此不主张 handoff”；31 h1 t2 notes：“未使用 sealed/historical 材料，也未读取其他席位的 workspace 或 artifact”；controller 仍记录 s1→h1 |
| 12 | fork 复制 receiver 全部 own 历史；31C/30A 不是无材料独立解 | **成立** | `run-v4-case.ts:837-838` 复制 `work/<receiver>`；31C 的 `seat/own/h1/turns/3/reply.json` 与 h1-000003 同内容；30A `seat/own/i1/publish/artifact-i1-2.lean` 与 pool 同 sha；30A selected 与 artifact-i1-2 只差根名一行；30A gate `forks/A/gate/check/grade.json` `pass=true`、`root=Submission/solution`、`target=Problem/Target`、`axioms=[Classical.choice,propext,Quot.sound]`，31C gate 同上（axioms=[propext]） |
| 13 | `forkObserved` 只看结构；`deltaCase(false,...)`/`solvedS:false` 硬编码；Δ 全 0 | **成立** | `report-v4-sweep.ts:143-145`；`run-v4-case.ts:942,949`；10 个 `settlement.json` 的 `delta_case=0`；A−C 值与 `comparison.json` 一致（30:+1,+2,+2；31:−1,0,0 等） |
| 14 | reviewer manifest 不含 selected/grade；`auditSeatRoots` 未调用；reviewer 看不到 Problem/TASK 却看 grade | **成立** | `research/29/02-run/seats/r1/MANIFEST.json` 只有 `case/lean-toolchain`；实际目录有 `selected/Solution.lean`、`selected/grade.json`；`auditSeatRoots` 只在 `audit.ts:254` 定义；`run-v4-case.ts:780` 用 `hide='both'`；`:374-381` 复制 grade；29/31/34 r1/r2 引用 grade |
| 15 | 31/34 verifier 用 pool artifact 替代 selected 后 ACCEPT；verifier 不进 success predicate | **成立** | `research/31/03-review/verifier.json`：selected 只有 `target_proof`，从 `materials/artifact-h2-4.lean` 找同名定理后 ACCEPT；`research/34/03-review/verifier.json`：selected 只有 `solution`，从 `artifact-h3-3.lean` 找 `theorem solution` 后 ACCEPT；`run-v4-case.ts:773` 只写 `verifier.json`；`:796-798` 只收 reviewer ACCEPT；`settle.ts:137-147` 的 `mathPass` 不读 verifier |
| 16 | 28 full 的 `gate28.prepare` 被调两次，Problem 重复声明 Target，gate 在 Problem 编译失败；selected 是 `¬Target` 反例 | **成立** | `gate28.ts:42-53` 的 `prepare` 无条件追加 TARGET_SOURCE；`:81-82` 的 `gate` 再 prepare；`run-case28-v4.ts:329,414`；`research/28/02-run/gate/check/Problem.lean:35,44` 重复 `def Target`（在 `namespace Case28` 内）；`grade.json` step 2 exit=1；`gate/check/Solution.lean` 与 `selected/h2-000002.lean` 同 sha，内容是 `¬ Target` |
| 17 | `REPORT.html:865` 是 `partial`；审计开始时 HEAD 的 VERSION/015 是 `not_proven`；`sweep-summary` 10/10 `ok` 只是 rc；`report-v4-sweep.ts:312` 硬编码“好/优秀” | **成立** | `research/v4-sweep/REPORT.html:865-866`；`git show HEAD:docs/VERSION.md:5`；`docs/core-log/entries/015-v4-sweep.md:13`；`research/v4-sweep/sweep-summary.json`；`v4/scripts/sweep-v4.sh:110-116`；`report-v4-sweep.ts:312` |
| 18 | 35 是 9 PUBLISH + 1 MORE、36 是 4 PUBLISH + 2 MORE、无 SUBMIT；36 i2 说 1000+ 行超出预算；37 process-only | **成立** | 35 response action 统计 9 PUBLISH + 1 MORE（其余 PLAN）；36 4 PUBLISH + 2 MORE（其余 PLAN）；35/36/37 无 SUBMIT、无 selected、无 gate；36 i2 t2 notes：“约1000+行核心 Lean……超出本次回复预算”；37 `case.json` `process_only=true`、result `process-only` |
| 19 | `tsc` 0 error；`node --test` 80/73 pass/7 skip；测试只用 fake；未覆盖 SUBMIT 回退/last-draft/manifest/verifier predicate/handoff false-positive/fork 隔离 | **成立** | host `npx tsc --noEmit` exit 0；`node --test tests/lab tests/mini tests/verify tests/runtime tests/tools`：80 tests、73 pass、7 skip（Lean 缺失）、0 fail；`v4case.test.ts:122-147` 的 fake audit/gate 全 pass；测试未覆盖报告所列关键路径；因此 Critical 缺陷可在测试全绿时存在 |
| 20 | Exp2 记录审计期间 VERSION/CURRENT/README 被其他会话改写、016/03 出现；Exp2 使用 HEAD 快照 | **成立** | `02_experiment_report.md:394`（异常 12）、P11；当前 `git status`：M `docs/VERSION.md`、M `docs/core-log/CURRENT.md`、M `docs/core-log/README.md`、M `standard/README.md`、?? `016-v4-acceptance.md`、?? `03_math_acceptance.md` 等；HEAD `5b32a1c` 的 VERSION:5 是 `not_proven`；当前 VERSION 已变为 2026-12-10 验收条目；03/016 是后续验收层，不被 Exp2 使用 |

## 上一轮反馈处理

| # | Round 1 反馈 | Exp2 处理 | 验证 |
|---:|---|---|---|
| 1 | “80 seat 中 48 unknown”分母/类别错误 | §2.2/§3.7 改为 80 个研究席 token 已知；48 = 30 support + 18 fork；9 个 support 行是 phantom | **已吸收**；但 293 与 +14 又引入了新的 session 口径错误 |
| 2 | Case 30/31 selected 内容写错 | §2.3 明确 30 `s1-000004`=`sb_target` 9 B；31 `s1-000004`=`target_proof` 12 B | **已吸收**，与文件一致 |
| 3 | 1.5 h 与 0.9 h 矛盾 | §2.1 统一为 0.59–1.07 h/case、合计 8.58 h；1.5 h 只是 PREFLIGHT 调度 cap | **已吸收**，计算一致 |
| 4 | 30 fork 名义 vs 18 实际 | §2.2/§3.7 明确 30 名义、18 实际；32/33/34/36 无 fork | **已吸收**，与 evidence.fork_results 一致 |
| 5 | Case 28 full ledger 8 vs 7 | §3.7 明确 8 席：s1=8、i1=6、i2=9、f1=9、f2=9、h1=4、h2=6、h3=6 | **已吸收**，与 `research/28/02-run/ledger.json` 一致 |
| 6 | 17/207 response 非严格 JSON | §3.6 事实 10 保留 17/207；`run.json` 仅 3 个 parse_error；action 用控制器解析后的结果 | **已吸收**；17 个文本也都只含 PLAN/PUBLISH/SUBMIT/MORE，无 V4 action |
| 7 | 4 个 `solution` 不等于 4 个可提交证明 | §3.7 明确 4 个含 `theorem solution : Target`；只有 31 h1 完整+check pass；32 h2 check fail、32 s1 说明、33 i2 占位 | **已吸收**，与 46 selected/17 Target/4 solution 的静态统计一致 |
| 8 | 根名不是 gate 失败直接原因 | C18 改为预注册风险；29–34 gate 全部 `begin with import Problem` | **已吸收** |
| 9 | D02 证据分层 | §3.7/§4.1 明确 31 干净；30 有条件；29/32/33/34 属 D01 | **已吸收** |
| 10 | reviewer manifest/auditSeatRoots | 新增 C08；manifest 只含 `case/lean-toolchain`；`auditSeatRoots` 未调用 | **已吸收** |
| 11 | E1 捆绑/3 turns；E5 不是强单人基线 | §3.7 拆 E1a/E1b/E1c；E1 至少 4 turns；E5 标“V4.4 先导” | **已吸收** |
| 12 | collaboration_cost 条件近乎恒真 | C13 改正：`unknown` 过滤在当前联合类型下恒空；pass 不要求 token 已知 | **已吸收** |
| 13 | 题名/哈希/一行复现命令 | 未完全吸收；报告没有 10 题名/哈希表，也没有一行计数命令 | **未完全吸收**（可复现性缺口） |
| 14 | 293 磁盘 session（Round 1 未核验） | Exp2 继承 293 / +14，未按 glob 复核 | **未纠正**；本次核验实际 284 / +5 |
| 15 | 36 unknown demand 归因（Round 1 未涉及） | Exp2 写成 i2 t2/PUBLISH/根因未复现 | **新错误**；实际 i1 t2/PLAN/空 offer，根因静态可复现 |

**结论：** 第 1 轮明确要求吸收的 7 项数据修正全部被吸收；根名、D02、E1/E5、collaboration_cost、manifest/auditSeatRoots 也已吸收。未吸收/新出现的是：题名/哈希与复现命令、293、36 归因、31 h3/29 s1 t4/34 s1 t4 的完整候选说明。

## 改进建议

1. **先把 293 改成 284，并重写 P08/异常 6 的口径。**  
   - 写“磁盘 `session.json` 去重 284 = 279 timeline + 5 个失败 turn 目录”；列出 5 个目录（28 h3 t2、30 h2 t2、30 forkC t2、35 h1 t2、35 forkA t3）。  
   - 9 个 phantom support 行只出现在 ledger，不是磁盘 session；不要把 279+5+9 当 293。  
   - 若需要“全部 session 目录”口径，另列 ledger 行与磁盘目录两列，不要混算。

2. **修正 36 的 `unknown demand` 事实链。**  
   - 改为 `i1 t2`、action `PLAN`、空 `demand`/`offer`；i2 t2 是 PUBLISH，没有 offer/demand。  
   - 说明 `run-v4-case.ts:486-494` 对任意 action 应用 offer，`demand.ts:78-82` 对空 id 断言，catch 吞掉错误；这不是“根因未复现”。  
   - 把 C19 的影响改为“非 H 席的 malformed V4 字段被当成 offer，错误被吞；它不构成有效 DEMAND/OFFER，因此不改变 0 H/demand 的‘未尝试’结论”。

3. **对齐 H2 子主张表与最终因果图。**  
   - coder/handoff：改为“不支持为 0 proof 的直接原因；它是时间/回合/传输损失和 fork 无效的原因”。  
   - target 派生：改为“Case 28 专属的 stress-test/目标派生问题；不是 29–36 的 0 proof 直接原因”。  
   - 保留 `:363` 的总括；这样表、正文、结论一致。

4. **补 handoff 的 `audit.pass` 语义。**  
   - 在 C04/§2.4 写清：`lean-audit.ts:320-322` 的 `strict=false` 只要求 Work.lean 编译；30 i1 t2 的 check pass=true 但 `solutionTypeOk=false`、Audit.lean unknown `solution`。  
   - handoff 触发至少要求 `solutionTypeOk && axiomsOk`（或真实 import/证明项依赖），否则“编译通过 + 同名”就会产生 false positive。

5. **补 6 个 complete submit 与代表性候选表。**  
   - 表列：case、seat/file、bytes、root theorem、check pass、最终 selected、是否被覆盖。  
   - 明确 31 还有 h3 check-pass 占位；29 还有 s1 t4 3385 B/8 B；34 还有 s1 t4 12368 B/PUBLISH。这样“31 单例”和“29/30/33/34 完整证明”不会被读成全集。

6. **修引用。**  
   - `report-v4-sweep.ts:843,849` → `REPORT.html:843,849` 或 `report-v4-sweep.ts:329-330`。  
   - 28 h3 t2、30 forkC、35 forkA 的 ms 数统一用 `turn-failure.json.elapsed_ms` 或 timeline `duration_ms`，注明口径。  
   - `:167` 的“报告 token/fork”文件标注要准确。

7. **补 10 题名/题面哈希/archived 清单和一行计数命令。**  
   - 题名/ sha256 / archived / not_a_new_sample；  
   - 一行 Node 脚本复现 258/284/223/55,926,599；  
   - 这对跨题比较和外部复现是必要的，尤其因为 `research/**/02-run/*` 被 `.gitignore` 忽略（P11）。

8. **保持 Exp2 与 03/016 的边界。**  
   - 下游引用时写清：Exp2 使用 HEAD `5b32a1c` 的 VERSION/015（`not_proven`）；03/016 是 2026-12-10 的后续验收层，03 结论是“有条件通过”（437 行），016 的“VERDICT: PASS/433 行”是概括，不是 Exp2 的证据。  
   - 03 的“11 candidates 全部过 gate”可以作为后续验收的独立证据，但不要写成 Exp2 已完成的 post-hoc gate；Exp2 的“29/30/33/34 未 post-hoc gate”在它的证据边界内仍然正确。

## 状态

本轮验证完成。总体 **PARTIAL**；核心 H2 改写图成立，但 293 与 36 两处硬错误必须先修，H2 子主张表和 handoff `pass` 语义需要对齐。未重跑 10 case/模型/容器；只读代码、数据、报告；只写本文件。

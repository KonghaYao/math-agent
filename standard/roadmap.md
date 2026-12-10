# Math Agents 实验架构版本路线图

- 状态：参考
- 性质：实验架构路线图，不是实际 Git 历史，也不是发布记录。
- 关联：[multi-agent-roles.md](multi-agent-roles.md)（V4 设计源，只读）、[architecture.md](architecture.md)、[experiment-lifecycle.md](experiment-lifecycle.md)、[docs/VERSION.md](../docs/VERSION.md)。

> 本文件中的 `gitGraph` 只用版本标签表示研究阶段、分支与进度，不依赖实际 Git，不使用真实 commit、tag 或 hash，也不表示代码已合并或发布。图中的 `NOW` 是时间/阶段快照，不是 commit；图中的分支先后是叙事示意；实际证据以 `research/`、`docs/VERSION.md` 与 `docs/core-log/` 为准。正文中的 `v3-research-complete` 只作为 D019 的收官口径引用，不作为图节点。

## 1. 代际与子版本示意

```mermaid
gitGraph
    commit id: "V1" type: HIGHLIGHT
    commit id: "V2"
    commit id: "V3"
    commit id: "V3.1-V3.4"
    commit id: "V3-complete" type: HIGHLIGHT
    branch V4
    checkout V4
    commit id: "V4-design" type: HIGHLIGHT
    branch V4.1
    checkout V4.1
    commit id: "V4.1-planned"
    checkout V4
    branch V4.2
    checkout V4.2
    commit id: "V4.2-sweep"
    branch V4.3
    checkout V4.3
    commit id: "V4.3-slice"
    checkout V4
    commit id: "V4-pre-acceptance"
    commit id: "NOW: V4 archived math weakened (E1 pending)" type: HIGHLIGHT
    branch V4.4
    checkout V4.4
    commit id: "V4.4-planned"
    checkout V4
    commit id: "V4-open"
```

图 1：V1→V2→V3→V4 与 V4.1–V4.4 的阶段示意。`V4.2-sweep` 与 `V4.3-slice` 表示同一轮技术 sweep 中的两段工作，不代表两次独立验收；`NOW` 标在 V4 分支的 `V4-pre-acceptance` 之后、`V4.4-planned` 之前，表示 V4 archived 数学候选条件成立但被对抗验证削弱、验收未完成（待 E1），是时间/阶段快照，不是 commit、tag 或 hash；`V4.1-planned` 与 `V4.4-planned` 表示尚未启动的设计位，不是已完成提交。

### 状态口径

| 状态 | 含义 |
|---|---|
| 历史完成 | 已被后续代际取代，保留当时记录，不作为当前标准 |
| 正式收官 | 负责人确认 Research Complete，代际门槛已冻结 |
| 设计评议 | 有设计源与方向决定，但未批准实施、未正式验收 |
| 技术 sweep / 技术切片 | 只验证过程、记录链路或局部机制，不作数学能力或架构增益裁定 |
| planned | 只有设计参数，尚无运行样本 |

## 2. 版本总览

| 版本 | 主题 | 状态 | 实验架构内容 | 进度/证据 | 边界 |
|---|---|---|---|---|---|
| V1 | 多智能体共同完成数学研究 | 历史完成 | 多智能体分工完成数学课题；宿主推理、Mini 执行、数学验证分列记录 | 核心日志“V1 收尾”口径：用户接受数学项目作为长期外部集成测试；早期多智能体 case 记录 | 只证明“能够共同完成”，不证明可信判断、自主纠错或协作净增益 |
| V2 | 多智能体能够建立可信的研究判断 | 历史完成 | 失败稿也可贡献可复用证明；看实际依赖，保留独立对照；信心由证据驱动，支持质疑、独立支持、撤销与收敛；研究者设计接口并递归组织剩余前提 | V2.1–V2.4 代际判断；Case 27 首轮未解、递归扩展后原题通过；Case 26 主轮未通过、追加分工完成原题；Case 28 的 V2.3 research 02 历史记录 | 不证明同等资源下团队净增益；“可靠性是否真的提高”仍是未决问题 |
| V3 | 多智能体能够自主组织、纠错与完成研究 | 正式收官（Research Complete，D019） | 三臂多智能体加每臂双审、Lean 机械 gate、独立选题/复核与逐席逐回合记录；允许组内撤回、重新分工与重新合成 | 9 题 / 191 agents / 282 回合；D019；`v3-research-complete`；Case 37 为最后 V3 实现：自由组撤回 52 点候选、替换为 130 点，反例通过 Lean 与双审 | V3 是最后正式代际；九题的单人对照全部完成；只支持“发生过这种协作”，不证明团队必要、最优规模、冷启动发现或成功率优势 |
| V4 | 多智能体能够通过共同创造，扩大集体的数学研究能力边界 | V4 archived 数学候选被对抗验证削弱（post-hoc kernel-complete；未验收完毕）；设计评议稿；未 V4.4 正式验收 | 8 项能力：独立探索空间、研究需求表达、局部成果发现、跨表示证明、中间命题共同修订、证据依赖维护、协作成本控制、反事实验证；S/I/F/H 对照与 Δ | [multi-agent-roles.md](multi-agent-roles.md) 设计源；D020 确认方向；015 首批技术 sweep 只验证过程；016、017 / [03_math_acceptance.md](../docs/experiment-v4-defects/03_math_acceptance.md)：10 个 case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of；单次 selected 0/10）；29–34 6/6、positive 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection，0 strict proof 未测；28 full 为 derived-target counterexample（V4 sweep 的 28 是 process-only）；35/36 无 SUBMIT、37 process-only；Round 2 的 Exp2/verifier 2/conclusion/adversarial 已完成（工程诊断）；V4.1/V4.4 未开始 | 设计评议不是正式代际；6/10 是 post-hoc best-of，不是单次运行完成率；0 strict proof 未测；target 是 public，不是 sealed 原题；prior knowledge 未控；35 原因未分离；V4 架构的 H/demand/bridge 未触发；V4.4 新密封题另列；不得把设计示例或正确路线灌入种子 |
| V4.1 | 单人边界：单人能力的边界在哪里？ | planned；未开始 | 强单人基线：长时间持续、自主重启、与多智能体相同的证明工具、保存和检索全部成果、串行模拟不同研究角色；首轮设计为 4 个新题族、每题 21 席 | 仅有设计参数（[multi-agent-roles.md](multi-agent-roles.md)）；无运行样本 | 必须使用新题族/新样本；不得用 archived 28–37 充当；人数与预算未冻结，不能把设计当结果 |
| V4.2 | 共同创造：合作能否产生新的数学命题？ | 技术 sweep 28–37 已完成；数学候选 6/10 best-of（positive 6/8）；对抗验证 weakened；非正式验收 | 独立输入加公共池、demand/supply、H 共创与 H gate、跨表示 bridge；H 需有作用域、独立核验和回到原题的证明；不强制协作，可拒绝、退出或继续独研 | 10 case/258 sessions/284 turns/223 checks/harness 0 strict proof/H；Round 1 缺陷审计 = PARTIAL；Round 2 已完成（Exp2/verifier 2/conclusion/adversarial）；016/017：archived 候选 6/10 best-of（单次 0/10）、positive 6/8、0 strict proof 未测 | archived 28–37 是技术复验，不是新数学样本；6/10 是 post-hoc best-of，不等于单次完成率或 strict proof；0 strict proof 未测；public target、prior knowledge、35 原因均未控；核心机制是否被触发、是否产生因果收益均未确认；不能冒充 V4.4 |
| V4.3 | 受控分叉：一次合作究竟产生了多少价值？ | 技术切片完成；数学候选 6/10 best-of（positive 6/8）；对抗验证 weakened；非正式验收 | 从一次真实交接前的冻结状态分三支：A 立即获得完整材料，B 延迟获得，C 不获得；在相同剩余预算下比较结果与资源消耗，并观察错误传播、过早交流与不必要合作的损失 | 10 case/258 sessions/284 turns/223 checks/harness 0 strict proof/H；Round 1 缺陷审计 = PARTIAL；Round 2 已完成（Exp2/verifier 2/conclusion/adversarial）；016/017：archived 候选 6/10 best-of（单次 0/10）、positive 6/8、0 strict proof 未测 | fork 是技术切片，不代表交接因果收益；6/10 是 post-hoc best-of，不等于单次完成率或 strict proof；0 strict proof 未测；需要新题、预注册与更完整记录才能作 V4.3 结论；工程诊断不改变 kernel-complete 事实 |
| V4.4 | S/I/F/H 集体验收：集体能否稳定突破单人能力边界？ | planned；未开始 | S=1 强单人、I=7 完全独立多次尝试、F=7 V3 自由协作、H=7 V4 新架构；每题 22 名研究者加 8 名独立审查，共 30 个名义席位；四组相同总资源上限；分别验收 H>S、H>I、H>F | 仅有设计参数；无密封新题、无正式运行样本 | 必须使用密封新题/新样本；archived 28–37 不能冒充；V4.4 未开始，不得预写结果 |

### 当前位置（NOW）

> 快照口径：截至 2026-12-10，V4 archived 数学候选在对抗验证后为“条件成立但被削弱、未验收完毕”；V4 缺陷审计 Round 2（Exp2/verifier 2/conclusion/adversarial）已完成。`NOW` 是时间/阶段快照，不是 commit、tag 或 hash，也不表示 V4.4 正式验收完成。

- **代际**：V3 是最后正式代际（Research Complete，D019）；V4 仍是设计评议稿，未进入 V4.1 或 V4.4。
- **阶段**：V4.2/V4.3 技术 sweep 28–37 已完成（10 case/258 sessions/284 turns/223 checks；harness 0 strict proof/H）。V4 archived 数学候选（016/017）为 10 个 case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of；单次 selected 0/10）；29–34 6/6、positive 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection，0 strict proof 未测；28 full 为 derived-target counterexample（V4 sweep 的 28 是 process-only）；35/36 无 SUBMIT、37 process-only。
- **验收口径**：V4 archived 数学候选条件成立但被对抗验证削弱，未验收完毕；证据为 [03_math_acceptance.md](../docs/experiment-v4-defects/03_math_acceptance.md)、[016-v4-acceptance.md](../docs/core-log/entries/016-v4-acceptance.md)、[017-v4-acceptance-correction.md](../docs/core-log/entries/017-v4-acceptance-correction.md) 与 [adversarial_review.md](../docs/experiment-v4-defects/adversarial_review.md)。6/10 是 post-hoc best-of，不是单次运行完成率；单次 selected 0/10；0 strict proof 未测；target 是 public；35/36 无 SUBMIT；V4.4 新密封题与正式验收另列。
- **与涌现验收的区分**：V4.2/V4.3 sweep 的 H/demand/bridge/证据依赖未触发，涌现仍 `not_proven`（015 与缺陷审计）；数学候选条件成立但被削弱不等于 V4.4 涌现验收，也不证明 V4 架构增益。
- **未开始**：V4.1 强单人基线、V4.4 S/I/F/H 正式验收。archived 28–37 是技术复验，不能冒充 V4.1 基线或 V4.4 正式样本。
- **下一步**：先做 E1（selection/protocol：修 SUBMIT、顶层 `lean`、last-draft 覆盖，至少 2 个 case，双审加 clean replay）；再按 E2（显式 H/demand）、E4（bridge/撤回）、E5（V4.4 密封新题 S/I/F/H）推进；archived 28–37 不能冒充 V4.4。
- **证据指针**：[00_plan.md](../docs/experiment-v4-defects/00_plan.md)、[01_experiment_report.md](../docs/experiment-v4-defects/01_experiment_report.md)、[01_verification.md](../docs/experiment-v4-defects/01_verification.md)、[02_experiment_report.md](../docs/experiment-v4-defects/02_experiment_report.md)、[02_verification.md](../docs/experiment-v4-defects/02_verification.md)、[conclusion.md](../docs/experiment-v4-defects/conclusion.md)、[03_math_acceptance.md](../docs/experiment-v4-defects/03_math_acceptance.md)、[adversarial_review.md](../docs/experiment-v4-defects/adversarial_review.md)；[REPORT.html](../research/v4-sweep/REPORT.html)；[015-v4-sweep.md](../docs/core-log/entries/015-v4-sweep.md)、[016-v4-acceptance.md](../docs/core-log/entries/016-v4-acceptance.md)、[017-v4-acceptance-correction.md](../docs/core-log/entries/017-v4-acceptance-correction.md)。
- **待修正**：015 的 `not_proven` 数学依据已由 016 显式纠正，016 的 headline 又由 017 削弱；`REPORT.html` 的 `partial` 是 per-case 聚合，不作为整体 verdict；016 的 `VERDICT: PASS` 是误引，02_verification 的 433 应为 437；“6 complete submit”是文件大小/根名统计。上述修正不改变“归档中存在 kernel-complete 候选”的事实。

## 3. 代际段落

### V1：共同完成

V1 确立了研究对象：多个 Agent 能否一起完成一道数学课题。它把宿主推理、Mini 执行与数学验证分开记录，避免把一次运行成功直接当成数学成功。V1 的贡献是建立可运行的多智能体研究流程，不包含对研究判断可信度的检验。

### V2：可信判断

V2 把“完成”推进到“判断是否可信”。失败稿不再只被丢弃，而是可以贡献可复用证明；团队需要看实际依赖，保留独立对照；信心状态要能支持、质疑、撤销和恢复。V2.3 还要求研究者自己设计接口并交代如何合成，V2.4 则把低估正确成果和高估错误成果都列为需要对抗的偏差。V2 留下了“可靠性是否真的提高”这一未决问题，没有把它登记为已证。

### V3：自主组织与纠错

V3 是最后一个正式收官代际。9 道题、191 个累计实验 Agent、282 次研究与审查回合，由 D019 冻结为 Research Complete。Case 37 是最后 V3 实现：自由组一名研究者公布 52 点候选，另一名据此调整工作；主持复算发现异号但未反馈；原作者撤回并替换为 130 点，同伴公开回应并保留通用工作；最终反例通过 Lean 与双审。这里能支持的是“研究者犯错、传播错误、自行纠正并继续利用已有成果”确实在同题发生过；不能据此推断团队必要、最优规模、冷启动发现或成功率优势。

### V4：共同创造

V4 的主题不是“更多人做更多题”，而是集体能否通过改变彼此的问题理解，扩大可解范围。设计源是 [multi-agent-roles.md](multi-agent-roles.md)，方向由 D020 确认；它仍是设计评议稿，尚未 V4.4 正式验收。

#### 8 项能力

| 能力 | 设计作用 |
|---|---|
| 独立探索空间 | 避免过早形成共同偏见，让不同数学表示长期存在 |
| 研究需求表达 | 允许研究者公开自己真正需要的结果，而不是被统一总结压平 |
| 局部成果发现 | 让失败中的有效成果被其他研究者发现和复用 |
| 跨表示证明 | 验证不同数学表示之间的连接，而不只做局部编译 |
| 中间命题共同修订 | 允许供给者和需求者共同改变研究目标 |
| 证据依赖维护 | 精确撤回错误影响，同时保留替代证明 |
| 协作成本控制 | 允许拒绝合作、主动退出和继续独研 |
| 反事实验证 | 检查一次交接究竟有没有改变研究结果 |

这些是设计承诺，不是已经验收的能力清单。V4.2/V4.3 技术 sweep 与 archived 数学验收提供了过程记录和 kernel-complete 候选，但没有验证 H/demand/bridge 或架构增益，不能把“设计完整”读成“能力已证”。

#### 独立表示、需求与 H

V4 不要求所有人过早接收同一份总结。不同研究者可以保留不同的问题理解、表示与先验；过早共享总结容易让所有人收敛到相同前提、相同表示和相同错误。

研究者需要能表达 demand：我真正需要的结果是什么、我能提供什么、我是否拒绝合作。需求表达不等于强制配对；研究者也可以保留私有探索、主动退出或继续独研。

H 共创是 V4 最重要的设计假设：A 发现自己不需要完整的 P，可以放宽要求；B 发现自己的 Q 在某些条件下可以加强；双方共同创造一个新的中间命题 H。H 可能从未出现在任何研究者原有的研究计划中。要让 H 成为可用的数学成果，必须有明确作用域、独立核验、从 H 回到原目标的 bridge，并最终进入 Lean 完整证明；核验失败则回到研究材料，而不是把 H 当成已证。

#### 失败转能力

V4 把失败当作研究材料，而不是只当作负结果：一条路线的反例可以成为另一条路线的必要条件；一个失败的证明可以暴露此前没人意识到的数学结构；一项无法完成的研究可以改变其他研究者对问题的定义；两个分别失败的方向也可能合成一个成功方向。首稿、失败与撤回都要保留，不能覆盖；对照结果不得回流到其他实验臂或活跃盲组。

#### Δ 与 S/I/F/H

V4 的核心指标是新增可解题目的净比例：

$$
\Delta = \frac{N_{\text{仅团队解决}} - N_{\text{仅单人解决}}}{N_{\text{全部题目}}}
$$

团队额外解决的题要减去团队因错误传播、资源浪费或组织失败而丢失的题。单题可以给描述性 Δ，但不能把多个单题描述直接当成跨题结论；只有在足够多的独立题族上稳定成立，才有资格说协作扩大了可解范围。

V4.4 设计四组同题对照：S 为 1 名强单人，I 为 7 名完全独立研究者，F 为 7 名 V3 自由协作研究者，H 为 7 名 V4 新架构研究者；每题 22 名研究者另加 8 名独立审查席，共 30 个名义席位，四组采用相同总资源上限。三个比较分别验收：H 超过 S 支持集体能力超过登记的单人策略；H 超过 I 支持协作带来额外价值；H 超过 F 支持 V4 架构相对 V3 的增益。三项不能合并成一个“V4 成功”结论。V4.4 未开始，且必须使用密封新题。

#### V4.2/V4.3 技术 sweep 与 archived 数学验收的实际状态

截至 2026-12-10 的归档状态，V4.2/V4.3 的技术 sweep 与数学候选登记为：

> 10 case/258 sessions/284 turns/223 checks；harness 0 strict proof/H；archived 数学候选 6/10 best-of（单次 selected 0/10），positive 29–36 为 6/8；0 kernel proof 在 29–34 主要是 selection，0 strict proof 未测；28 full 为 derived-target counterexample（V4 sweep 的 28 是 process-only）、35/36 无 SUBMIT、37 process-only；Round 1 缺陷审计 = PARTIAL；Round 2（Exp2/verifier 2/conclusion/adversarial）已完成并裁定 CONCLUSION_WEAKENED。

这组记录区分过程聚合、数学候选质量与架构裁定。6/10 是 post-hoc best-of，只到 kernel-complete，不是单次运行完成率、不是 strict proof，也未重跑双审/replay；不构成 H 共创、交接因果收益或 V4 架构增益的裁定。Round 1 审计报告自身标注 `DONE_WITH_CONCERNS`；独立 verifier 1 判定为 PARTIAL（7 项方法修正；关键问题 12 项）。Round 2（Exp2/verifier 2/conclusion/adversarial）已完成，对抗验证裁定 `CONCLUSION_WEAKENED`，属于工程诊断，不改变本次 kernel-complete 事实；V4.4 未开始。

### V4.1–V4.4 的进度

- **V4.1 单人边界（planned）**：只有设计参数，没有运行样本。首轮设计为 4 个新题族、每题 21 个实验席位；强单人允许长时间持续、自主重启、使用相同证明工具、保存和检索全部成果、串行模拟不同研究角色。必须换新题，不能用 archived 28–37 补基线。
- **V4.2 共同创造（技术 sweep 已跑）**：28–37 已跑，但属于 archived 技术复验，不是新数学样本；技术 sweep 与数学验收的实际状态见上。不能把 sweep 的机制记录当成共同创造已发生；后续若要继续 V4.2，应是 focused V4.2，而不是继续堆同口径 case。
- **V4.3 受控分叉（技术切片）**：A/B/C 三支已在 sweep 内生成，但这只是分叉与记录链路的技术切片，不是“交接产生多少价值”的因果结论。需要冻结真实交接前状态、等剩余预算、预注册比较口径，并补齐材料与成本记录。
- **V4.4 S/I/F/H 集体验收（planned）**：未开始。必须使用密封新题与新样本；archived 28–37 只能作技术复验，不能冒充 V4.4。V4.1 的强单人基线、V4.2 的 H 机制、V4.3 的交接收益与 V4.4 的整代验收必须分别成立，不能互相替代。

## 4. 边界与读法

- V3 是最后一个正式收官代际；V4 仍是设计评议稿，archived 数学候选条件成立但被对抗验证削弱、未验收完毕。任何把 6/10 写成单次完成率、V4.4 已验收、V4 架构已证明或 strict proof 已完成的表述，都超出当前证据。
- Case 28 是技术复验：public 无 `Target`；归档 h1 对派生 target 给出 Lean 反例，记为 counterexample to derived target。不能据此声称原题被否证，也不能把它与 29–36 的 positive `Target` 混写。
- V4.1 与 V4.4 必须使用新题族、密封新题或新样本。archived 28–37 只能作技术复验，不能补 V4.1 的单人基线，也不能冒充 V4.4 的正式验收。
- V4.2/V4.3 的 H 未触发，不自动等于架构失败，也不自动等于架构胜利；它说明当前任务、预算、模型、实现与测量条件下没有观察到目标机制。harness 的 0 kernel proof 在 29–34 主要是 selection 假阴性；0 strict proof 未测（双审/replay 未跑），35–37 仍真实不完整；数学候选条件成立但被削弱不等于 H/涌现或交接因果收益已证。Round 1 缺陷审计 = PARTIAL，Round 2 已完成，对抗验证裁定 `CONCLUSION_WEAKENED`。
- 成功谓词仍是完整原命题：Lean 内核检查、机械 gate、每臂双审与干净重放都通过才算解题成功；kernel-complete 候选或部分引理通过不等于 strict proof 或整题成功。
- 本路线图不提供真实 Git 历史、commit、tag 或 hash；所有分支与进度均为研究阶段示意。实际版本状态以 [docs/VERSION.md](../docs/VERSION.md) 与核心日志为准。
- 跨版本比较按相同口径：计划与实际、累计与峰值、求解与支持角色、原生会话与宿主上下文分开记录；缺测写未知，不补造数字。

## 5. 证据索引

| 主题 | 证据 |
|---|---|
| V3 收官与代际判断 | [D019](../docs/core-log/decisions/D019-close.md)、[013](../docs/core-log/entries/013-depth.md)、[docs/VERSION.md](../docs/VERSION.md) |
| V4 方向与设计边界 | [D020](../docs/core-log/decisions/D020-v4.md)、[014](../docs/core-log/entries/014-frontier.md)、[multi-agent-roles.md](multi-agent-roles.md) |
| V4.2/V4.3 技术 sweep | [015](../docs/core-log/entries/015-v4-sweep.md)、[REPORT.html](../research/v4-sweep/REPORT.html)、[sweep-summary.json](../research/v4-sweep/sweep-summary.json)、[PREFLIGHT.md](../research/v4-sweep/PREFLIGHT.md) |
| V4 archived 数学候选（对抗验证后） | [016](../docs/core-log/entries/016-v4-acceptance.md)、[017](../docs/core-log/entries/017-v4-acceptance-correction.md)、[03_math_acceptance.md](../docs/experiment-v4-defects/03_math_acceptance.md)、[adversarial_review.md](../docs/experiment-v4-defects/adversarial_review.md)、[conclusion.md](../docs/experiment-v4-defects/conclusion.md)、[docs/VERSION.md](../docs/VERSION.md) |
| Round 1 缺陷审计与验证 | [00_plan.md](../docs/experiment-v4-defects/00_plan.md)、[01_experiment_report.md](../docs/experiment-v4-defects/01_experiment_report.md)、[01_verification.md](../docs/experiment-v4-defects/01_verification.md) |

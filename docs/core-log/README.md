# Math Agents 核心日志

**V3 已由负责人正式确认研究收官。V4 首批技术 sweep 已完成（2026-12-09，Cases 28–37）：过程跑通；核心 H/demand/bridge/证据依赖未触发，涌现 not_proven。详见 015。V4 archived 数学候选在对抗验证后为条件成立但被削弱、未验收完毕（2026-12-10）：10 个 case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of；单次 selected 0/10）；29–34 6/6、positive 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection，0 strict proof 未测；35/36 无 SUBMIT、37 process-only；public Target，不是 sealed 原题。详见 016、017。**

2026-12-10 夜：v4 剪枝为 V4.x 代码本体（删除 152 个 tracked 文件，保留通用 28–37 控制器）；Case 30 clean 4-turn 数学通过（kernel gate + verifier ACCEPT + 双 review + replay；mechanism 未过、review 独立性不足）；Case 37 clean 4-turn 为 incomplete（35 turns/13 checks/4 个 `no final_answer assistant` 失败）。见 12、D021、D022。

Case 37 三臂均通过。自由组发生组内撤回并完成重新合成。研究结论和局限见 013。

先读 D022、D021、D020、017、016、015、014、D019、013、D018、D017、D016、011、012 和项目 versions/v3/RESULTS.md。再按需追溯 D014、D015、007–010。

## 代际主线

| 代际 | 哪个判断发生了变化 | 下一代继承什么 |
|---|---|---|
| V1 收尾 | 用户接受数学项目作为长期外部集成测试 | 分开记录宿主推理、Mini 执行、数学验证 |
| V2.1 → V2.2 | 失败稿也能贡献可复用证明 | 看实际依赖，保留独立对照 |
| V2.2 → V2.3 | 扩员后可能仍集中在同一瓶颈 | 让研究者设计接口，交代如何合成 |
| V2.3 研究 01 | 首层合成可能只得到一个新的难题 | 对剩余前提递归组织研究，允许反例推翻设计 |
| V2.3 研究 02 | 团队明确发现了正确方向，自由推论者选择了另一个成果 | 分开追踪识别、覆盖、证明与交付 |
| V2.4 方向 | 低估正确成果和高估错误成果都值得对抗 | 证据驱动可信状态，质疑、独立支持、撤销和收敛都要可复核 |
| V3 设计 | 主持的研究选择可能影响结果，集中编排与自治的优劣未知 | 分离数学选择、证据裁决与密封验收，独立检验跨方向合作权 |
| V3 首批 | 五人模块被共同采用，另一题六人均主动提前选交，单人八题也全部成功 | 分开验收行为、依赖和因果收益。保留集中参照，暂不扩大默认规模 |
| V3 收官 | 真实纠错、复用与选交已在同题出现，九题的单人也全部完成 | 下一代研究同资源净增益。对称记录团队救回与团队丢失的题 |
| V4 方向 | 负责人认可研究同等资源下新增的可解范围 | 检验共同改写中间命题的收益，分别对照强单人、隔离多试和 V3 自由协作 |
| V4 首批技术 sweep | 10 case/258 sessions/0 proof；独立输入/成本/反事实可跑，H/demand/bridge/证据依赖 0 | 修 H/demand/证据依赖，做 focused V4.2；不把 not_proven 当架构胜利 |
| V4 archived 数学验收（016 首稿） | 6/10 complete（核心 29–34 6/6）；1 counterexample；2 partial；1 process-only；0 proof 为 selection 假阴性 | V4 archived technical acceptance 条件通过；35/36/37 与 V4.4 新题另列 |
| V4 archived 数学验收（017 纠正） | 6/10 是 post-hoc best-of；positive 29–36 为 6/8；单次 selected 0/10；0 kernel proof 主要是 selection，0 strict proof 未测 | V4 archived 数学候选条件成立但被削弱、未验收完毕；E1 复核后再定；V4.4 另列 |

**可靠性方面的未决问题**是可靠性是否真的提高。必须同时观察能否放弃错误、守住正确、识别被低估的成果，以及在目标闭合时停止。Case 28 没有证明研究者缺乏信心，V2.4 也尚未完成正式验证。

## 负责人和助手共同形成的关键判断

- **研究对象**。负责人纠正了助手最早的方向。核心问题是多个 Agent 如何一起做研究。见 D001。
- **方法转折**。负责人分别提出反转协作顺序和反方向证明。助手将后者具体化为一次故意指定错误逆命题的压力测试。见 D007、D008。
- **主持者也属于实验条件**。预算倾斜可能传递方向信息。谁做了这个选择必须留下记录。见 D009。
- **信心的依据**。负责人提出信心问题，双方将其发展为可以支持、质疑、撤销和恢复的证据机制。见 D010。
- **项目记忆**。决策如何形成、谁纠正了什么、哪些部分尚未确认，都与实验结论同样值得保留。见 D011。

## 代际认识

| 编号与转折 | 阶段与性质 | 关系 |
|---|---|---|
| [001 · 先明确研究对象和平台边界](entries/001-scope.md) | V1 至 V2 · 决策 | 起点 |
| [002 · 失败稿也能成为下一位研究者的材料](entries/002-transfer.md) | V2.1 → V2.2 · 观察 | 承接 [001](entries/001-scope.md) |
| [003 · 从传递答案片段转向共同设计证明接口](entries/003-interfaces.md) | V2.2 · 观察 | 承接 [002](entries/002-transfer.md) |
| [004 · 未闭合的前提可以成为下一轮完整研究任务](entries/004-recursion.md) | V2.3 研究 01 · 观察 | 承接 [003](entries/003-interfaces.md) |
| [005 · 收窄对 Mini 会话恢复的怀疑](entries/005-recovery.md) | V2.3 研究 01 · 纠正 | 承接 [003](entries/003-interfaces.md) |
| [006 · 错误任务也可以产生更强的研究问题](entries/006-direction.md) | V2.3 研究 02 · 观察 | 承接 [004](entries/004-recursion.md) |
| [007 · 纠正把未选作交付解释为未发现](entries/007-recognition.md) | V2.3 研究 02 · 纠正 | 纠正 [006](entries/006-direction.md) |
| [008 · 采纳信心对抗架构](entries/008-confidence.md) | V2.4 研究方向 · 决策 | 承接 [004](entries/004-recursion.md)、[005](entries/005-recovery.md)、[007](entries/007-recognition.md) · 关联 [D010](decisions/D010-confidence.md) |
| [009 · 用对称压力检验信心是否与证据匹配](entries/009-tests.md) | V2.4 研究方向 · 假设 | 承接 [008](entries/008-confidence.md) |
| [010 · 谁决定下一步研究什么](entries/010-autonomy.md) | V3 设计 · 假设 | 承接 [007](entries/007-recognition.md)、[008](entries/008-confidence.md)、[009](entries/009-tests.md) · 关联 [D014](decisions/D014-design.md) |
| [011 · 能够自主合作、这份证明依赖合作、合作提高成功率需要分开判断](entries/011-cooperation.md) | V3 首批 · 观察 | 承接 [007](entries/007-recognition.md)、[008](entries/008-confidence.md)、[010](entries/010-autonomy.md) · 关联 [D016](decisions/D016-execute.md) |
| [012 · 当所有对照都通过，保留基线并修正下一次试验](entries/012-pressure.md) | V3 首批 · 观察 | 承接 [008](entries/008-confidence.md)、[009](entries/009-tests.md)、[011](entries/011-cooperation.md) · 关联 [D016](decisions/D016-execute.md) |
| [013 · 一次回合内部也会发生撤回和重新分工](entries/013-depth.md) | V3 压力 · 观察 | 承接 [011](entries/011-cooperation.md)、[012](entries/012-pressure.md) · 关联 [D018](decisions/D018-challenge.md) |
| [014 · 把同等资源下的新增可解范围作为 V4 主问题](entries/014-frontier.md) | V4 设计 · 决策 | 承接 [013](entries/013-depth.md) · 关联 [D020](decisions/D020-v4.md) |
| [015 · V4 首批技术 sweep：过程跑通，涌现未证](entries/015-v4-sweep.md) | V4 首批技术 sweep · 观察 | 承接 [014](entries/014-frontier.md) · 关联 [D020](decisions/D020-v4.md) |
| [016 · V4 archived 数学验收：核心 6/6、整体 6/10、条件通过（结论被 017 削弱）](entries/016-v4-acceptance.md) | V4 验收 · 决策 | 承接 [015](entries/015-v4-sweep.md) · 关联 [D020](decisions/D020-v4.md) |
| [017 · V4 archived 数学验收被对抗验证削弱](entries/017-v4-acceptance-correction.md) | V4 验收 · 纠正 | 纠正 [016](entries/016-v4-acceptance.md) |

## 共同决策

| 编号与主题 | 决定归属 | 关系 |
|---|---|---|
| [D001 · 研究的主体是谁](decisions/D001-mission.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[003](entries/003-interfaces.md)、[004](entries/004-recursion.md) |
| [D002 · 给确定终点，隐藏解法](decisions/D002-proof.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[002](entries/002-transfer.md)、[006](entries/006-direction.md) |
| [D003 · Cogentic 的权威范围与对抗审查](decisions/D003-cogentic.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[008](entries/008-confidence.md) |
| [D004 · 纠正“不改动 Peri Swarm”的执行含义](decisions/D004-platform.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[005](entries/005-recovery.md) |
| [D005 · V1 收尾与后续责任](decisions/D005-release.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[005](entries/005-recovery.md) |
| [D006 · 历史失败必须能改变下一轮行为](decisions/D006-observation.md) | 负责人明确 | 关联 [002](entries/002-transfer.md)、[003](entries/003-interfaces.md)、[005](entries/005-recovery.md)、[007](entries/007-recognition.md) |
| [D007 · 负责人提出反转协作顺序](decisions/D007-invert.md) | 研究提议 | 关联 [003](entries/003-interfaces.md)、[004](entries/004-recursion.md) |
| [D008 · 反向压力与每次换题](decisions/D008-pressure.md) | 负责人明确 | 关联 [006](entries/006-direction.md)、[007](entries/007-recognition.md) |
| [D009 · 把主持者的选择记入实验条件](decisions/D009-steering.md) | 助手执行选择 | 关联 [006](entries/006-direction.md)、[007](entries/007-recognition.md)、[009](entries/009-tests.md) |
| [D010 · 从“是否有信心”转向可质疑的证据结构](decisions/D010-confidence.md) | 共同采纳 | 关联 [007](entries/007-recognition.md)、[008](entries/008-confidence.md)、[009](entries/009-tests.md) |
| [D011 · 把共同决策本身视为长期研究成果](decisions/D011-memory.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[007](entries/007-recognition.md)、[008](entries/008-confidence.md) |
| [D012 · 用规模和难度施压，失败后先解释发生了什么](decisions/D012-scale.md) | 负责人明确 | 关联 [002](entries/002-transfer.md)、[003](entries/003-interfaces.md)、[004](entries/004-recursion.md)、[009](entries/009-tests.md) |
| [D013 · 用版本定义约束长期探索](decisions/D013-roadmap.md) | 负责人明确 | 关联 [001](entries/001-scope.md)、[002](entries/002-transfer.md)、[008](entries/008-confidence.md)、[009](entries/009-tests.md) |
| [D014 · 启动 V3 的整体架构设计](decisions/D014-design.md) | 负责人明确 | 关联 [008](entries/008-confidence.md)、[009](entries/009-tests.md)、[010](entries/010-autonomy.md) |
| [D015 · 将自主行为、实际收益和规模边界分开验收](decisions/D015-roadmap.md) | 研究提议 | 关联 [009](entries/009-tests.md)、[010](entries/010-autonomy.md) |
| [D016 · 定义数学基准并实际执行四个子版本](decisions/D016-execute.md) | 负责人明确 | 关联 [010](entries/010-autonomy.md)、[011](entries/011-cooperation.md) |
| [D017 · 确认首轮验证完成，下一步关注协作深度](decisions/D017-depth.md) | 负责人明确 | 关联 [011](entries/011-cooperation.md)、[012](entries/012-pressure.md) |
| [D018 · 直接挑战双层图](decisions/D018-challenge.md) | 负责人明确 | 关联 [011](entries/011-cooperation.md)、[012](entries/012-pressure.md) |
| [D019 · V3 正式收官，V4 研究同等资源下的能力增益](decisions/D019-close.md) | 负责人明确 | 关联 [012](entries/012-pressure.md)、[013](entries/013-depth.md) |
| [D020 · 确认 V4 研究方向，分别交接并行工作](decisions/D020-v4.md) | 负责人明确 | 关联 [013](entries/013-depth.md)、[014](entries/014-frontier.md) · 确认 [D019](decisions/D019-close.md) |
| [D021 · 异常先派独立 subagent 对抗，再行动](decisions/D021-adversarial-first.md) | 负责人明确 | 关联 [017](entries/017-v4-acceptance-correction.md) |
| [D022 · v4 剪枝为 V4.x 版本化代码本体](decisions/D022-v4-prune.md) | 负责人明确 | 关联 [015](entries/015-v4-sweep.md)、[016](entries/016-v4-acceptance.md)、[017](entries/017-v4-acceptance-correction.md) |

## 纠正与后续裁决

- [005 · 收窄对 Mini 会话恢复的怀疑](entries/005-recovery.md)，承接 [003](entries/003-interfaces.md)。具体作用范围见原文。
- [007 · 纠正把未选作交付解释为未发现](entries/007-recognition.md)，纠正 [006](entries/006-direction.md)。具体作用范围见原文。
- [017 · V4 archived 数学验收被对抗验证削弱](entries/017-v4-acceptance-correction.md)，纠正 [016](entries/016-v4-acceptance.md)。具体作用范围见原文。
- [D020 · 确认 V4 研究方向，分别交接并行工作](decisions/D020-v4.md)，关联 [013](entries/013-depth.md)、[014](entries/014-frontier.md) · 确认 [D019](decisions/D019-close.md)。具体作用范围见原文。

## 反向索引 · 哪些记录引用了它

- [001](entries/001-scope.md) → [002](entries/002-transfer.md)、[D001](decisions/D001-mission.md)、[D002](decisions/D002-proof.md)、[D003](decisions/D003-cogentic.md)、[D004](decisions/D004-platform.md)、[D005](decisions/D005-release.md)、[D011](decisions/D011-memory.md)、[D013](decisions/D013-roadmap.md)
- [002](entries/002-transfer.md) → [003](entries/003-interfaces.md)、[D002](decisions/D002-proof.md)、[D006](decisions/D006-observation.md)、[D012](decisions/D012-scale.md)、[D013](decisions/D013-roadmap.md)
- [003](entries/003-interfaces.md) → [004](entries/004-recursion.md)、[005](entries/005-recovery.md)、[D001](decisions/D001-mission.md)、[D006](decisions/D006-observation.md)、[D007](decisions/D007-invert.md)、[D012](decisions/D012-scale.md)
- [004](entries/004-recursion.md) → [006](entries/006-direction.md)、[008](entries/008-confidence.md)、[D001](decisions/D001-mission.md)、[D007](decisions/D007-invert.md)、[D012](decisions/D012-scale.md)
- [006](entries/006-direction.md) → [007](entries/007-recognition.md)、[D002](decisions/D002-proof.md)、[D008](decisions/D008-pressure.md)、[D009](decisions/D009-steering.md)
- [005](entries/005-recovery.md) → [008](entries/008-confidence.md)、[D004](decisions/D004-platform.md)、[D005](decisions/D005-release.md)、[D006](decisions/D006-observation.md)
- [007](entries/007-recognition.md) → [008](entries/008-confidence.md)、[010](entries/010-autonomy.md)、[011](entries/011-cooperation.md)、[D006](decisions/D006-observation.md)、[D008](decisions/D008-pressure.md)、[D009](decisions/D009-steering.md)、[D010](decisions/D010-confidence.md)、[D011](decisions/D011-memory.md)
- [D010](decisions/D010-confidence.md) → [008](entries/008-confidence.md)
- [008](entries/008-confidence.md) → [009](entries/009-tests.md)、[010](entries/010-autonomy.md)、[011](entries/011-cooperation.md)、[012](entries/012-pressure.md)、[D003](decisions/D003-cogentic.md)、[D010](decisions/D010-confidence.md)、[D011](decisions/D011-memory.md)、[D013](decisions/D013-roadmap.md)、[D014](decisions/D014-design.md)
- [009](entries/009-tests.md) → [010](entries/010-autonomy.md)、[012](entries/012-pressure.md)、[D009](decisions/D009-steering.md)、[D010](decisions/D010-confidence.md)、[D012](decisions/D012-scale.md)、[D013](decisions/D013-roadmap.md)、[D014](decisions/D014-design.md)、[D015](decisions/D015-roadmap.md)
- [D014](decisions/D014-design.md) → [010](entries/010-autonomy.md)
- [010](entries/010-autonomy.md) → [011](entries/011-cooperation.md)、[D014](decisions/D014-design.md)、[D015](decisions/D015-roadmap.md)、[D016](decisions/D016-execute.md)
- [D016](decisions/D016-execute.md) → [011](entries/011-cooperation.md)、[012](entries/012-pressure.md)
- [011](entries/011-cooperation.md) → [012](entries/012-pressure.md)、[013](entries/013-depth.md)、[D016](decisions/D016-execute.md)、[D017](decisions/D017-depth.md)、[D018](decisions/D018-challenge.md)
- [012](entries/012-pressure.md) → [013](entries/013-depth.md)、[D017](decisions/D017-depth.md)、[D018](decisions/D018-challenge.md)、[D019](decisions/D019-close.md)
- [D018](decisions/D018-challenge.md) → [013](entries/013-depth.md)
- [013](entries/013-depth.md) → [014](entries/014-frontier.md)、[D019](decisions/D019-close.md)、[D020](decisions/D020-v4.md)
- [D020](decisions/D020-v4.md) → [014](entries/014-frontier.md)、[015](entries/015-v4-sweep.md)、[016](entries/016-v4-acceptance.md)
- [014](entries/014-frontier.md) → [015](entries/015-v4-sweep.md)、[D020](decisions/D020-v4.md)
- [015](entries/015-v4-sweep.md) → [016](entries/016-v4-acceptance.md)、[D022](decisions/D022-v4-prune.md)
- [016](entries/016-v4-acceptance.md) → [017](entries/017-v4-acceptance-correction.md)、[D022](decisions/D022-v4-prune.md)
- [D019](decisions/D019-close.md) → [D020](decisions/D020-v4.md)
- [017](entries/017-v4-acceptance-correction.md) → [D021](decisions/D021-adversarial-first.md)、[D022](decisions/D022-v4-prune.md)

## 维护

阅读 [记录规范](CHARTER.md)，按 [代际模板](TEMPLATE.md) 或 [决策模板](DECISION-TEMPLATE.md) 追加。更新 CURRENT.md，再从项目根目录运行 `node v4/src/tools/core-log.ts build` 和 `node v4/src/tools/core-log.ts check`。本索引自动生成。

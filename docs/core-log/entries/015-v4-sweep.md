# 015 · V4 首批技术 sweep：过程跑通，涌现未证

V4 首批技术 sweep · 观察 · 承接 014 · 关联 D020

## 原判断

V3 收官后，V4 的方向是检验多个能力相近的研究者能否通过独立数学表示、互相改写中间命题、共同创造 H、失败转能力，扩大可解范围。V4 架构在设计与边界上被判断为完整；第一批技术 sweep 的预期是先验证这些机制能否被触发，而不是直接证明数学能力。

## 关键证据

2026-12-09，V4.2+V4.3 技术 sweep 覆盖 Case 28–37：单容器/case，仅 public，`deepseek-flash`，顺序 MCP，峰值 6。10/10 case 都产生 `run.json`；累计 258 原生会话、284 turns、223 Lean checks；0 proof，8 incomplete，2 process-only（28 与 37 process-only，29–36 的 `Target` 均为 incomplete）。

能力矩阵：`independent_inputs`、`collaboration_cost`、`counterfactual`、`delta` 通过；`demand_channel`、`H_cocreation`、`cross_representation`、`evidence_dependency` 为 false；H 0、demand 0、bridge 0、撤回 0。报告判定涌现 `not_proven`，同时把 V4 架构设计质量评为好/优秀。

Case 28 full 的 `run.json` 为 `mechanism:false, mathematics:false, incomplete:true`；h1 的 `¬ Case28.Target` 反例（`m=9, x=(3,0,0,0)`，仅 `propext`）保留。public 派生 positive target 为假，full 是 stress test，不是成功证明。

限制：archived 技术复验，不是 V4.4 正式验收；结果 correctness 不要求；镜像为 patch 层，非 clean build；原始会话留在本地 `research/28..37`，报告自包含。

## 代际决定

V4 架构保留，不因 `not_proven` 被推翻；V4.2/V4.3 的基础设施（独立输入、成本、反事实、Δ）已经跑通。下一步不继续用 sweep 堆量，而是修核心机制：H/demand 的提示与门槛、H 预算、更强模型或更长回合、跨表示 bridge 与证据依赖的真实记录；先做一个 focused V4.2 案例，再谈 V4.4。

Case 28 的 public 派生目标为假，应按反例/否定任务处理，不把 positive full 当证明。V4.4 正式验收仍需密封新题，不能用 archived case 冒充。

## 未决问题

H 能否在更大预算或更强模型下被触发；H 的识别、归因与 run-local novelty；demand/supply 如何保持不强制；跨表示 bridge 与证据依赖如何真实记录；Δ 的单题描述与跨题样本；V4.4 的新题族与强单人基线；clean build 与模型一致性；0 proof 究竟来自机制未触发、任务限制还是模型能力。

## 来源

- [V4 sweep report](../../../research/v4-sweep/REPORT.html)、[sweep summary](../../../research/v4-sweep/sweep-summary.json)、[preflight](../../../research/v4-sweep/PREFLIGHT.md)、[sweep log](../../../research/v4-sweep/sweep.log)。
- [Case 28 full run.json](../../../research/28/02-run/run.json)、[Case 28 V4 run.json](../../../research/28/v4-sweep/run.json)、[29 run.json](../../../research/29/run.json)、[30](../../../research/30/run.json)、[31](../../../research/31/run.json)、[32](../../../research/32/run.json)、[33](../../../research/33/run.json)、[34](../../../research/34/run.json)、[35](../../../research/35/run.json)、[36](../../../research/36/run.json)、[37](../../../research/37/run.json)。

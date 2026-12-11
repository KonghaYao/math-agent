# V4 缺陷与问题审计 · 实验规划

- 日期：2026-12-10
- 主题：V4 架构，以及 Case 26/27/28 + V4 sweep 28–37 任务过程中的缺陷与问题
- 依据：`standard/multi-agent-roles.md`（V4 标准/设计源）、`docs/core-log/entries/015-v4-sweep.md`、`research/v4-sweep/REPORT.html` 与各 case 产物、代码与运行日志。

## 研究问题

1. **RQ1 V4 架构**：角色/权限/材料、独立表示、demand、H 共创、跨表示、证据依赖/撤回、协作成本、反事实、Δ、V4.1–V4.4、成功谓词与盲边界，有哪些设计可操作化/测量/治理缺陷？
2. **RQ2 任务过程**：Case 26 dogfood、Case 27 V3 runner、Case 28 full、V4 sweep 28–37 的调度、预算、模型、工具、handoff、构建、报告、Git 与协作过程，有哪些缺陷与可复现问题？
3. **RQ3 代码/框架**：`v4/src/lab/coop`、`run-v4-case`、`run-case28-v4`、`seat-mcp`、`gate28`、`case-gate`、`target-case`、`sweep-v4.sh`、`report-v4-sweep`、tests 的实现缺口、桩、假测试与真实运行差异。
4. **RQ4 科学证据/涌现**：本轮 `not_proven` 是否为有效结论？0 proof、H/demand/bridge/evidence 0 是机制失败、实现失败、预算/模型限制，还是任务/目标问题？什么实验能证明或否定“智能涌现”？

## 成功标准

- 每个 finding 有证据（文件:行、运行数据、日志、报告章节）、严重度、根因、影响、建议修复/实验。
- 区分事实、推断、未知；不把 `not_proven` 或架构“优秀”当成已证结论。
- 独立 verifier 给出 PASS/PARTIAL/FAIL；对抗 verifier 尝试推翻综合结论。
- 结论含置信度表与可证伪条件。

## 变量与证据边界

- 证据：V4 标准、core-log 015、V4 sweep 报告/摘要、各 case `run.json`/`REPORT.md`/`04-output/data`、原始 turn/check 日志（`research/*/02-run` 本地）、代码、测试、`.peri` 约束/复盘（只读）。
- 控制：不改代码、不跑新模型/容器、不 commit；只读审计与既有数据。
- 禁止：`.archive/*/private`、REPORT/FINDINGS/board/packets、密钥/凭据；不把私有答案写进报告。
- 限制：Case 28/29–37 是 archived 技术复验，不是 V4.4 正式样本；结果 correctness 不作为成功标准。

## 轮次与假设

### Round 1 — V4 架构与科学证据

- 假设 H1：`not_proven` 是设计可操作化、测量、实现、预算/模型、任务目标多因素混合；V4 核心未被证伪，但当前证据不足以支撑“涌现”。
- 方法：V4 claims 清单 → 证据映射 → 缺陷分类（设计/测量/治理/评估）→ 反事实/混杂分析 → 可证伪实验。
- 输出：`01_experiment_report.md`。

### Round 2 — 过程与代码/框架

- 假设 H2：任务过程中的 coder/handoff、并行 MCP、target 派生、verifier/reviewer/fork 骨架、patch build、预算/模型、报告/Git 与代码桩，是 0 proof/H 的直接原因之一。
- 前序：Round 1 验证反馈。
- 方法：读取运行日志/代码/测试，复现关键失败；区分模型能力、任务设计、框架缺陷、操作失误。
- 输出：`02_experiment_report.md`。

## 验证与对抗

- 每轮实验后派发独立 verifier（数据完整性、方法、结论、报告质量），输出 `0N_verification.md`。
- 两轮后主会话综合 `conclusion.md`（含置信度表、局限、下一步实验）。
- 最后派发 adversarial verifier，尝试推翻结论，输出 `adversarial_review.md`。

## 预期产物

`docs/experiment-v4-defects/`：`00_plan.md`、`01_experiment_report.md`、`01_verification.md`、`02_experiment_report.md`、`02_verification.md`、`conclusion.md`、`adversarial_review.md`。

## 约束

- 只读；不修改代码/标准/V4 docs；不 commit；不跑 Docker/模型。
- 实验 subagent 不并行；验证/对抗可独立。
- 报告区分事实/推断/未知，保留反例与失败，不选择性报告。

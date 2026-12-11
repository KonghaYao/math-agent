# 016 · V4 archived 数学验收：核心 6/6、整体 6/10、条件通过（结论被 017 削弱）

V4 验收 · 决策 · 承接 015 · 关联 D020

## 原判断

015 依据 V4.2/V4.3 技术 sweep 的 0 strict proof/H 和 `not_proven` 判断 V4 尚未得到数学支持；但 015 没有区分 harness 的 selected/0 proof 与实际候选，可能把 selection 假阴性当成模型不能证明。

## 关键证据

`03_math_acceptance.md`（437 行，独立 verification；逐项 check PASS，overall 为“有条件通过”，03 全文没有 `VERDICT: PASS` 这一行）在干净 Lean 4.24.0 下恢复并编译实际候选：

- 29–34 六个 positive case 全部有 kernel-complete 候选；11 个 `solutionTypeOk=true, axiomsOk=true` 候选全部通过完整 gate；加 30A/31C，共 13 次 gate-pass、12 份不同证明文本。
- Case 29 完整证明在 `work/h1/turns/3/check-1/Work.lean` 与 `work/s1/turns/4/check-1/Work.lean`；最终 selected 的 `s1-000004.lean` 只是 `solution` 占位。
- Case 30 h1/fork A、Case 31 h1/h3、Case 32/33/34 均恢复出完整 `solution : Target`，公理在白名单；Case 28 h1 反例 `m=9, x=(3,0,0,0)` 证明 `¬ Case28.Target`（仅 `propext`）。
- 35 仅 r=1 特化；36 仅 n=0 特化 + `exists_best`；37 仅 `T≡false` 边界，f1 反例编译失败；无有效 Claim/Counterexample。
- 汇总：6/10 complete、1/10 counterexample、2/10 partial、1/10 process-only；核心 29–34 为 6/6 complete。
- 0 strict proof 是 selection 假阴性（只读 `submit.solution`、只 gate 最后一个 draft），不是模型不能证明；35–37 的 incomplete 是真实不完整。
- 限制：只到 kernel-complete；未重跑双审/replay；35/36 使用 `/tmp` 语法归一化；37 无有效决定；未读 sealed/private。V4.4 新密封题另列。

## 代际决定

- **V4 archived technical acceptance：条件通过**。核心 29–34 6/6 complete；整体 6/10 complete；Case 28 为 derived-target counterexample；35/36 partial；37 process-only；V4.4 新密封题正式验收另列。
- 修正 015 的 `not_proven` 数学依据：0 strict proof 是 harness selection 假阴性，不能作为“V4 数学失败”的证据；V4.4 的 H/demand/bridge 未触发仍是独立未决问题。
- 不把本次 archived 技术验收冒充 10/10、strict proof 或 V4.4 正式验收；首稿 015 保留，由本条目显式纠正数学口径。

## 未决问题

35/36 的特化边界、37 的有效 Claim/Counterexample；双审与 clean replay 未重跑；V4.4 新密封题、S/I/F/H 与 Δ 的正式样本；V4 架构的 H/demand/bridge 仍未在合格新题上实测；exp2/defect audit 的 process/code 结论是工程诊断，不改变本次数学候选的 kernel-complete 事实。

**2026-12-10 补记（不覆盖首稿）**：`adversarial_review.md` 裁定 `CONCLUSION_WEAKENED`，本条目 headline 已由 [017](017-v4-acceptance-correction.md) 显式纠正。有效口径是：6/10 为 post-hoc best-of（单次 selected 0/10）；29–34 六题 6/6、positive 集 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection，0 strict proof 未测；28 来自 28 full；target 是 public；35/36 无 SUBMIT；V4 archived 数学候选条件成立但被削弱、未验收完毕。

## 来源

- [数学验收报告](../../experiment-v4-defects/03_math_acceptance.md)
- [实验 1 报告](../../experiment-v4-defects/01_experiment_report.md)、[验证 1](../../experiment-v4-defects/01_verification.md)
- [V4 sweep 报告](../../../research/v4-sweep/REPORT.html)、[015](015-v4-sweep.md)

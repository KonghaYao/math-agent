# 017 · V4 archived 数学验收被对抗验证削弱

V4 验收 · 纠正 · 纠正 016

## 原判断

016 依据 `03_math_acceptance.md` 把 archived 28–37 的数学候选记为“6/10 complete（核心 29–34 6/6），0 strict proof 主要是 selection 假阴性”，并给出“V4 archived technical acceptance 条件通过”。该判断区分了 harness 的 selected 与实际候选，方向成立；但它把 post-hoc 恢复的分母、后验子集和 kernel-complete 当成了过强的验收口径。

## 关键证据

`adversarial_review.md`（2026-12-10，只读复核 03/016、两轮实验与 29–37 的 public/work/selected/forks，未跑 Docker、模型、双审或 replay）逐项攻击后给出 `CONCLUSION_WEAKENED`。事实主干仍成立：29–34 的 11 个 `solutionTypeOk=true, axiomsOk=true` 候选在干净 Lean 4.24.0 下 gate pass，30A/31C 另有两份 fork gate pass；31 h1 t3 的 4482 B `submit.solution` 与 31C 的 `Solution.lean` 同一文件、同一 public Problem、sha256 一致，31 的最终 selected 却是 s1 的 12 B `target_proof`。三处 headline 需要降级：

- **6/10 是 post-hoc best-of**：03 在 46 个 selected、多个 fork、work 与 response 中按 case 取最好一份；单次运行 selected 仍是 0/10。6/10 只能读作“归档中每个 case 至少有一份 kernel-complete 候选”。
- **核心 6/6 是后验子集**：V4 sweep 的 positive Target 是 29–36，35/36 也是 root `Target`；29–34 恰好是有完整候选的六题。按 positive 集应报 6/8，整体 6/10；“核心”未在 `00_plan` 或 PREFLIGHT 预注册。
- **0 strict proof 未测**：0 kernel proof 在 29–34 主要是 selection/protocol 假阴性（31/31C 最强）；strict proof 还需两名独立审查 ACCEPT 加 clean replay。archived review 评的是 selected 占位文件，reviewer 没有 Problem/TASK，verifier 不进 success predicate，replay 未跑。因此只能写“0 kernel proof 主要是 selection；0 strict proof 未测”。

其余样本与证据链修正：Case 28 的 counterexample 来自 `research/28/02-run`（28 full），V4 sweep 的 28 是 process-only，整体 6/10 是“28 full + 29–37 sweep”的混合样本，不能把 28 算作同一 sweep 的 1/10；29–34 的 target 是 public `Problem.lean` 的 Target，sealed 原题未读；29/30 被模型识别为 Newman/CBS，prior knowledge 未控；35/36 均无 SUBMIT（36 明确 1000+ 行预算，35 原因未分离），不是 selection；02_verification 的“6 complete submit”是文件大小/根名统计，只有 31 h1 同时完整且 check/gate pass，selection 证据应改用 11 candidates/13 gate-pass；016 的 `VERDICT: PASS` 是误引，03 的实际结论是“有条件通过”；02_verification 的 433 应为 437。

## 代际决定

- **维持事实判断，降级验收口径**：archived 28–37 中确实存在 kernel-complete 候选；但 V4 archived 数学验收只能记为“条件成立、被对抗验证削弱、待 E1 复核”，不得记为“V4 验收完毕”。
- **有效表述**：10 个 case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of）；单次运行 selected 0/10；29–34 六题 6/6、positive 集 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection/protocol 假阴性，0 strict proof 未测；target 是 public，不是 sealed 原题；35/36 无 SUBMIT，不是 selection；35 原因未分离。
- **不改变的部分**：31 h1/31C 的同一文件、同一 public Problem、sha256 一致，仍是本轮最强的 selection 证据；29–34 的 11 个 candidate checks 与 13 次 gate-pass 仍是候选质量证据；015 的 `not_proven` 与 V4.4 未开始不变。
- **文档处理**：016 保留首稿原意，由本条目显式纠正其 headline；016 的 `VERDICT: PASS` 只保留“逐项 check PASS”的含义，overall 以 03 的“有条件通过”为准。`VERSION.md`、`CURRENT.md`、`roadmap.md` 同步改为 weakened 口径。

## 未决问题

- E1（selection/protocol）：修 SUBMIT、顶层 `lean` 与 last-draft 覆盖后，至少 2 个 case 判定 selection 假阴性的完整幅度；在双审加 clean replay 下能否得到 strict proof。
- 29–34 的 sealed target 与 public Target 是否一致；28 的 derived-target 问题是否在 29–34 复现。
- 29/30 的 prior knowledge 贡献；35 的真实原因（难度、预算或任务）；35/36 的特化边界。
- E2（显式 H/demand）、E4（bridge/撤回）、E5（V4.4 密封新题 S/I/F/H）均未开始；V4 架构增益未测。
- 什么会推翻本纠正：若 E1 在双审加 replay 下得到 strict proof，可回到较强结论；若 sealed target 不一致或 29–34 复现 derived-target 问题，则进一步削弱。

## 来源

- [对抗验证报告](../../experiment-v4-defects/adversarial_review.md)
- [综合结论](../../experiment-v4-defects/conclusion.md)
- [数学验收报告](../../experiment-v4-defects/03_math_acceptance.md)
- [016](016-v4-acceptance.md)、[015](015-v4-sweep.md)
- [V4 sweep 报告](../../../research/v4-sweep/REPORT.html)

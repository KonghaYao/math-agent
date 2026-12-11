# E1 · V4 selection/protocol 2-case replay

> **状态（2026-12-10）**：暂缓。用户改为先做 Case 37 decision loop；本计划的 31/29 replay 未执行，未产生代码/产物。当前主线见 `docs/experiment-v4-37/00_advisor.md`。

V4 技术复验 · 预定分支 · 不是新数学样本

## 研究问题

V4 的 `0 proof` 是否主要是 selection/protocol 假阴性？具体：修好“只读 `submit.solution`、忽略顶层 `lean`、只 gate 最后一个 draft、后交的不完整稿覆盖前稿”后，Cases 31 与 29 的归档候选能否被正确选中，并通过 clean gate 与双审？

## 范围与边界

- 不是新数学样本；是 V4 技术复验的预定分支。使用 archived 31/29 的 public `Problem.lean` 与既有候选。
- 不重跑模型；只做 counterfactual replay：把归档 `responses` / `work` 作为输入，应用新的选择规则。模型随机性不在 E1 范围内。
- 不改 `03_math_acceptance.md` / `016` 首稿；E1 结果写入新目录，必要时由 018 纠正。
- 双审 reviewer 只看 `Problem.lean`、`TASK.md` 与候选证明；不看 grade、03 报告、归档 review 或另一名 reviewer 的结论。
- 成功谓词仍高于 E1：E1 的 “2/2 gate + 2/2 ACCEPT” 只说明 selection 假阴性在这两题成立，不等于 strict proof 或整题解题成功。

## 假设

- **H1（Case 31）**：h1 t3 的 4482 B `submit.solution` 是完整 `solution : Target`；旧控制器因 s1 后交的 12 B `target_proof` 占位而选错。修好后应选 31 h1。
- **H2（Case 29）**：完整证明在 h1 t3 / s1 t4 的 `work/.../check-1/Work.lean`；旧控制器只读 8 B `submit.solution` 并取 last draft。修好后应选完整候选。
- **H0**：若修好后仍不能通过 clean gate 或双审，则 `0 proof` 不只是 selection。

## 选择规则（修复）

1. 候选来源：`submit.solution`、顶层 `lean`、`work/*/turns/*/check-*/Work.lean`。
2. 完整性预筛：含顶层 `theorem solution : Target`，无 `sorry` / `admit` / `axiom`。
3. 优先完整候选；完整者中优先 `submit.solution` / 顶层 `lean`，再按最早 turn（首稿保留）。
4. 完整候选不得被后续不完整 draft 覆盖。
5. 最终 gate 只 gate 最佳完整候选；无完整候选时才 gate last draft 作诊断。

## 运行

- **Case 31**：候选 31 h1-000003（4482 B）vs s1-000004（12 B）。
- **Case 29**：候选 29 h1 t3 / s1 t4 `Work.lean` vs s1-000004（8 B）。
- **干净 gate**：fresh `math-exp:v4-sweep` 容器；`Problem.lean` 不变；候选写入 `Submission.lean`；`AuditCase.lean` 检查 `solution : Target` 与 axiom whitelist。
- **双审**：两名独立 reviewer，各自 ACCEPT/REJECT；不得看 grade / 03 / 归档 review。
- **成功**：2/2 clean gate PASS + 2/2 reviewer ACCEPT。
- **失败**：记录 gate/reviewer 的具体拒绝理由，判定 H1/H2 是否成立。

## 产物

- `docs/experiment-v4-e1/00_plan.md`（本文件）
- `v4/src/lab/coop/selection.ts` + tests（若采用独立模块）
- `v4/scripts/replay-e1.ts`
- `docs/experiment-v4-e1/01_replay_report.md`
- `docs/experiment-v4-e1/01_reviewer_1.md`、`01_reviewer_2.md`
- `docs/experiment-v4-e1/conclusion.md`

## 缺测/未知

- 模型是否会再次产生同样的证明（E1 不重跑模型）。
- sealed 原题 fidelity；prior knowledge；V4.4；H/demand/bridge。
- 35/36/37 不在 E1 范围；它们仍按真实不完整/process-only 记录。

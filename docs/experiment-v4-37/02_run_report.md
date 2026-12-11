# 02 · Case 37 decision run 报告（partial，已停止）

- 运行：`research/37-decision-20261210T034722Z`（不覆盖 `research/37`）
- 镜像：`math-exp:v4-decision37`；模型：raw `deepseek-v4-pro`（**绕过 config profiles**；`sonnet` active = `deepseek-v4-flash` / effort max；下一轮用 `sonnet`）
- 预算：focus `S12/I6/F6/H6`（54 研究回合；`verify:1`、`review:2`）
- 目标：`decision: Claim | Counterexample`；`target_mode:'decision'`、`process_only:false`
- 开始：2026-12-10T03:47:22Z（11:47 CST）；停止：约 14:18 CST（运行约 2h31m）
- 停止原因：模型 `deepseek-v4-pro` 延迟/超时严重，2.5h 仅 8 个成功 response；用户选择先停止并分析已有响应

## 实际产出

| 项 | 数量/状态 |
|---|---:|
| prompts | 每席约 6 个；最新 14:15（h2/h3 turn 6） |
| responses | 8（f1×2、f2×1、h2×1、h3×2、i1×1、s1×1） |
| 最后成功 response | 12:36（f1/000003） |
| per-turn checks | 4（h3 t2、s1 t2 c1–c3） |
| SUBMIT | 1（`f1-000003`；branch=counterexample；submit-gate pass:false: `native_decide`） |
| selected | 1（`02-run/selected/f1-000003.lean`，3214 B；submit-gate 拒绝） |
| reviews / replay | 未启动 |
| `run.json` | 未生成（进程在完成前被停止） |

## 已经验证有效的部分

1. **decision target 生效**：prompt 的 `target_mode` 为 `decision: prove exactly one of Claim or Counterexample`；`deliverable` 明确要求 `theorem solution : Claim` 或 `: Counterexample`，并禁止 lemma/总量/析取/`¬ Counterexample`/`sorry`/新 axiom/`native_decide`。
2. **branch 被记录**：h3、i1 等 response 带 `branch:"counterexample"`；h3 t2 转为一般的 `Claim` 搜索。
3. **check 语义变化可见**：s1/h3 的 Lean fragment 被 `screen` 以 `unsupported quotation, directive or control` 拒绝；`check.json` 记录 `hasSolution:false`、`solutionTypeOk:false`、`pass:false`，不再把 `import Problem` 误标为 target pass。
4. **没有把 37 写成 process-only**：即使未完成，目标/字段是 decision；最终应写 `incomplete`，不是 `process-only`。

## 失败/限制

- 没有完成一次有效运行：1 个 SUBMIT（`f1-000003`，被 screen 拒绝）、1 个 selected 文件；0 review/replay；无 `run.json`；不能作为验收结果。
- `deepseek-v4-pro` 的延迟使 54 回合预算不可行；多数后续回合只有 prompt、没有 response。
- 本报告只记录 partial pilot；不能据此说“37 不可解”或“decision 架构失败”。
- 未跑双审/clean replay；未做独立的 f2 形式化；f2 只是 PLAN，不是 Lean 证明。

## 证据

- 输出目录：`research/37-decision-20261210T034722Z`（`02-run/prompts`、`02-run/responses`、`02-run/work`）
- 容器日志：`research/37-decision-20261210T034722Z.log`
- 架构与镜像：`docs/experiment-v4-37/01_architecture.md`
- 响应分析：`docs/experiment-v4-37/03_analysis.md`

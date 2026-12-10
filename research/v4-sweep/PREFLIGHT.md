# V4 sweep · 执行前飞行记录（Preflight）

- 日期：2026-12-09
- 性质：V4.2 + V4.3 技术 sweep 的实现、dry-run 与 29 单题 smoke 记录。不是 30–37 全量运行，不是 V4.4 正式验收。
- 只读 public：`.archive/<NN>/public`；未读 `.archive/<NN>/private`、REPORT/FINDINGS/board/packets，未 commit。
- 标准：`standard/multi-agent-roles.md`（只读）。

## 运行底座与镜像

| 项 | 值 |
|---|---|
| 基础镜像 | `math-exp:case28-v4` = `13ea36bcf548`（Stage 1.5 p7，patch layer，不是 clean build） |
| 最终 sweep 镜像 | `math-exp:v4-sweep` = `01496cf3c640`（基于基础镜像的 V4 源码/脚本 patch layer） |
| 构建命令 | `docker build --platform linux/amd64 -f v4/experiment/Dockerfile.sweep -t math-exp:v4-sweep .` |
| 模型 | `deepseek-flash`（gateway projection 实测） |
| 运行方式 | host 串行 `docker run`，单容器/case；Mini gateway/MCP/Lean 全在容器内 loopback |

镜像链上的中间 ID 也在本次会话中出现：`5ff21e6e3b1d`（初始）、`76cc2779b10c`、`3e7e992a3218`、`e7ceca09b5db`、`cb783cd6d4ab`、`3c2146cd0184`、`1c8ffcae9cc9`、`01496cf3c640`（最终）。最终镜像上验证了 case 29 dry-run 和合成 positive gate。

## 新增/修改代码

| 文件 | 作用 |
|---|---|
| `v4/scripts/run-v4-case.ts` | case-agnostic 串行 V4 runner；8 研究席 + V1 + R2 + fork A/B/C，峰值 6，deepseek-flash，顺序 MCP |
| `v4/scripts/target-case.ts` | 只从 public `Problem.lean` 探测 `Case<NN>.Target` / root `Target` / `Claim` / `Counterexample` |
| `v4/scripts/case-gate.ts` | 公开目标 prepare、generic `AuditCase.lean` gate、bad axiom/local lemma 负门、process-only compile |
| `v4/src/verify/AuditCase.lean` | 可替换目标名的 kernel audit（被 `case-gate.ts` 生成到检查目录） |
| `v4/src/verify/common.ts` | 增加 `auditSource` 参数；保留原 `auditModule` 路径 |
| `v4/src/lab/coop/seats.ts` | `SWEEP_CONFIG`（S1×4、I2×2、F2×2、H3×3；balanced=false）；caseId 26..37 |
| `v4/src/lab/coop/audit.ts` | technical-sweep 的不等预算声明；generic `targetCheck` |
| `v4/src/mini/src/transport.ts` | 可选 `deadlineMs`（默认仍 30 min） |
| `v4/scripts/sweep-v4.sh` | host 串行 28→37；每 case 新卷；失败继续；调用报告生成器 |
| `v4/scripts/report-v4-sweep.ts` | self-contained HTML 报告；Gantt；9 项能力；涌现操作化判定；`--fixture` |
| `v4/experiment/entrypoint.sh` | 29–37 full/smoke、`EXPERIMENT_V4_SWEEP=1`、`EXPERIMENT_V4_SMOKE=1`、TARGET 自动、输出 guard |
| `v4/experiment/Dockerfile.sweep` | patch layer 构建 |
| `v4/tests/tools/v4case.test.ts` | target/dry-run/fake transport 9/9 能力矩阵/负门测试 |

## Dry-run（host，无模型、无 MCP）

| case | target | 结果 | 关键文件 |
|---|---|---|---|
| 29 | `Target` | positive → incomplete | `01-intake/public/Problem.lean`、`02-run/seats/h1/MANIFEST.json`、`04-output/data/{ledger,timeline,capability,settlement}.json`、`REPORT.md` |
| 30 | `Target` | positive → incomplete | 同上 |
| 37 | 无 `Target`；public `Claim` / `Counterexample` | process-only | `case.json.target.process_only=true`、`claim=Claim`、`counterexample=Counterexample` |
| 28 | 无 `Target` | process-only + prior counterexample | `01-intake/prior-counterexample/{Work.lean,result.json,check.log,source.json}` |

命令示例：

```sh
node v4/scripts/run-v4-case.ts --mode dry-run --case-id 29 \
  --case .archive/29/public --out /tmp/v4dry/29 --no-mcp --turns 1
```

## 29 单题 smoke（真实模型、顺序 MCP、小预算）

容器：`math-exp-29-smoke6`；镜像 `01496cf3c640`；卷 `math-exp-home-29`；挂载 `.archive/29/public` 只读、`research/29` 读写。

| 证据 | 结果 |
|---|---|
| 标准 a1 smoke | `research/29/smoke/exp29-smoke-20261209T144108Z/summary.json`：`ok=true`、`mcpOk=true`、`badRejected=true`（`smoke_bad` axiom 被拒） |
| V4 h1 plan turn | `research/29/smoke-v4/exp29-smoke-20261209T144108Z/`：1 native session、1 turn、`parse_errors=0`、`turn_failures=0`、`model_actual=deepseek-flash` |
| 读取 | `02-run/seats/h1.read-log.jsonl`：只读 `/workspace/case/TASK.md`；Problem.lean 本轮未挂载 |
| 计划 | `02-run/work/h1/turns/1/reply.json`：`action=PLAN`，含 `plan.statement` 与 `plan.representation` |
| 负门 | `03-review/negative.json`：`pass=true`、`badAxiomRejected=true`、`localLemmaRejected=true` |

### 已知失败（保留，不覆盖）

1. `research/29/smoke-v4/exp29-smoke-20261209T142352Z/stall.json`：第一次 V4 smoke，模型在同一 assistant 消息里发出两个 `case_files` 读取（TASK.md + Problem.lean），gateway 在 tool_result 后不再发起 model call；`model_calls=2`、`output_tokens=125`、`lastItemSeq=7`、`error=null`，人工停止容器。
2. `research/29/smoke-v4/exp29-smoke-20261209T142813Z/`：同一会话在 JSON 末尾少了一个 `}`，`parse_errors=1`；该回复本身完整，后续 `parse` 增加“仅补全未闭合括号/字符串”的修复。
3. 修复：turn 1 采用最小 PLAN profile，只挂载 TASK.md；turn 2+ 只挂载 Problem.lean（TASK.md 卸下）；plan profile 明确“one case_files call per assistant message”。29 smoke 在修复后连续通过。

### 正/负 gate 验证

- 在容器内用合成 `Problem.lean`（`def Target : Prop := True`）与 `theorem solution : Target := trivial` 跑 `prepareV4Case` + `gateV4Case`：`pass=true`、`kind=kernel`、`target=Target`。
- 在 case 29 的真实 public `Problem.lean` 上跑 generic `AuditCase.lean`：
  - `axiom bad : Target; theorem solution : Target := bad` → `forbidden axiom bad`（拒绝）；
  - `theorem solution : True := trivial` → `solution does not prove the frozen Target`（拒绝）。
- `negativeGateV4` 在 29 smoke 中两项均拒绝。

## 报告 fixture

`node v4/scripts/report-v4-sweep.ts --fixture --out research/v4-sweep/REPORT.fixture.html`

- 21,242 bytes；1 个 fixture case；15 条 timeline；`proof=1`；涌现判定 `observed`（仅 fixture 渲染测试，非实测结论）。
- 报告内联 CSS/SVG/JS；无外部 URL；含执行摘要、逐题、汇总/Gantt、V4 论证、涌现判定、限制。

## 夜间运行

```sh
cd /Users/konghayao/code/math
bash v4/scripts/sweep-v4.sh
```

- 默认 `V4_CASES="28 29 30 31 32 33 34 35 36 37"`；串行；28 写 `research/28/v4-sweep`，29–37 写 `research/<NN>`。
- 每 case：`docker run --rm --name math-exp-<NN>-v4 --platform linux/amd64`，`DOGFOOD_OUT=/research/<NN>`，`EXPERIMENT_CASE=<NN>`，`EXPERIMENT_FULL=1`，`EXPERIMENT_V4_SWEEP=1`，`MINI_MODEL=deepseek-flash`，挂载 `.archive/<NN>/public` 只读、`research/<NN>` 读写、settings 只读、`math-exp-home-<NN>` 卷。
- 失败不中断下一个；日志 `research/v4-sweep/sweep.log`、`case-<NN>.log`、`sweep-summary.json`。
- 结束后自动 `node v4/scripts/report-v4-sweep.ts --root research --cases 28-37 --out research/v4-sweep/REPORT.html`。

单独生成报告：

```sh
node v4/scripts/report-v4-sweep.ts --root research --cases 28-37 --out research/v4-sweep/REPORT.html
```

## 未完成 / 风险

1. **未跑 30–37 全量**：按任务边界，夜间由主会话启动 `sweep-v4.sh`；本记录不声称已有 30–37 实测。
2. **29 只是 smoke**：1 个 h1 plan turn；没有 29 全量四组、H、fork 或数学结果。
3. **不是 clean build**：`math-exp:v4-sweep` 是 `math-exp:case28-v4` 上的 patch layer；基础镜像本身也是 Stage 1.5 的 patch layer。
4. **gateway 多工具调用 stall 仍可能存在**：runner 通过“每轮只挂载一个 public 文件 + plan profile”规避；H turn 仍可能读取多个池/需求文件，若模型在一条消息里发多个调用，可能 stall 到 15 min 单回合超时。失败会记录，不伪造。
5. **1.5h cap 是研究调度上限**：research 到 deadline 后停止排新回合；verifier/review/fork/gate 仍会收尾，可能略超。
6. **token 成本**：ledger 从 `proof.json` gateway usage 回填；缺测为 `unknown`，不补造；fork 分支的 token 目前未回填。
7. **H 数学义务**：H gate 检查作者/修订/run-local/checked obligation/bridge；runner 增加了 H 陈述的 Lean elaboration 检查，但不证明 H 本身。
8. **Case 28**：public 无 Target；process-only；先验 h1 反例只作 intake 记录，不注入提示词；不与 29–36 的 positive Target 混淆。
9. **Case 37**：public 无 Target；process-only；报告记录公开 `Claim` / `Counterexample`，不伪造目标。
10. **未 commit**；未改 `standard/`、`v4/docs/`。

# Case 28 V4 · Stage 1 执行报告

- 日期：2026-12-09
- 角色：执行（代码逻辑调整到 V4 standard，Stage 1）
- 范围：V4.2 共同创造 + V4.3 反事实切片的技术复验骨架；不运行真实 h2/h3/fork/全量，不 commit。
- 底座：Peri Swarm Mini 公开镜像 `ghcr.io/konghayao/peri-swarm-mini:5.7.1`（单容器；pgx/PostgreSQL 18 + loopback gateway + 只读 MCP + Lean 4.24.0 + Node 24.22.3）。未接 Cluster，未改上游 Mini，未使用 Codex 直跑。
- 规模：配置 8 个研究席（S 1 + I 2 + F 2 + H 3）+ 1 核验 + 2 审查；fork 3 分支另计。Stage 1 实际只启动 1 个 smoke 回合（`a1` 文件读取）和 1 个 `h1` 单回合；峰值 2 个原生会话。

## 实际对象（C15/C16）

| 对象 | 值 |
|---|---|
| 完整 Dockerfile 构建镜像 | `math-exp:case28-v4-basebuild` = `e8e50e5e6c3b` |
| 最终运行镜像 | `math-exp:case28-v4` = `22ed0d424102`（基于前者的补丁层；补 `run-case28-v4.ts`/`gate28.ts`/`audit.ts`/V 席 H 视图） |
| 容器 smoke build | `exp28-smoke-20261209T111349Z` |
| smoke session | `math-409813f2-0fab-4689-b997-ff5be86af412` |
| smoke target | `Case28.Target`（由 public 定义派生；归档 target sealed/unknown） |
| h1 session #1 | `math-354070fa-7cef-4555-a07d-c31fffeb8afe` |
| h1 session #2 | `math-c79f0bfe-371e-4405-92f2-59e6f29028c4` |
| 模型（实际 gateway projection） | `deepseek-v4-pro` |
| smoke 结论 | `ok:true`、`mcpOk:true`、`badRejected:true`（坏 axiom 被拒） |
| 镜像内 gate 负测试 | `badAxiomRejected:true`、`localTargetRejected:true` |

## 验证

- `cd v4 && npx tsc --noEmit`：通过，零错误。
- `node --test tests/mini tests/lab tests/verify tests/tools`：68 项，62 pass，0 fail，6 skip（本机无 Lean 4.24.0；全部为原有 Lean 依赖测试 + 新增 gate 测试）。
- 镜像内新增测试（含真实 Lean gate）：`claims/cocreate/fork/visibility/audit28/case28` 共 24 项，24 pass，0 fail。
- 镜像内 `gate28.ts selftest`：坏 axiom 与局部 lemma 均被拒。
- `run-case28-v4.ts --mode dry-run --no-mcp` 可离线生成 8 席根、manifest、9 行能力矩阵与 7 个负测试；矩阵在无真实回合时诚实全部 false（`delta` 除外），负测试全部 true。
- smoke：全局 MCP 读取 `/workspace/case/TASK.md` 首行成功；`Case28.Target` 坏解（`axiom smoke_bad`）被 Lean 拒绝。
- h1 单回合：per-seat MCP 成功读取 `/workspace/case/Problem.lean` 与 `TASK.md`（READ_LOG 有 2 条真实记录），但两次尝试的 gateway turn 均在约 116–118 output tokens 后停在 `in_progress`，未返回最终 JSON；已主动停止容器，记录 `gateway-turn-incomplete.json` 与 `items-incomplete.json`。`output_tokens=118`、`total_tokens=14764`、`model_calls=1`、`error=null`。未伪造结果。

## V4 能力矩阵实现

九行：`independent_inputs / demand_channel / local_discovery / cross_representation / H_cocreation / evidence_dependency / collaboration_cost / counterfactual / delta`，每行输出证据指针。

负测试全部 fail-closed：

1. `.archive/28/private` 路径；
2. `..` 与绝对路径；
3. H 材料进入 F 席；
4. prompt 固定路线/候选 `x1–x4`；
5. 局部 lemma 冒充 target；
6. fork 预算/模型/状态不一致；
7. 撤回后下游仍保持 local/kernel。

## 与计划的差异 / 未完成

1. `Case28.Target` 是 public 定义派生的 `∀ m x, Domain m x → (A m x ↔ B m x)`；归档 sealed target 未读取，不能声称相等。smoke/gate 只验证该派生目标。
2. Stage 1 未实现 verifier/review 席的实际回合；target evidence 的 `reviews`/`replay` 保持空/false，因此数学成功恒为 `incomplete`。
3. fork 只实现冻结、A/B/C 三分支与比较逻辑；未跑分支回合，`forkResults` 为空，矩阵 `counterfactual` 在真实运行中会 false。
4. `run-case28-v4.ts` full 模式骨架存在且要求 `--confirm-full`，但未执行；review/verifier 调度仍是缺口。
5. 镜像的完整 Dockerfile 重建因 PostgreSQL prewarm 网络重试被取消；最终运行镜像是在完整构建上叠加源码补丁层，镜像 ID 已如实记录。
6. h1 真实单回合受上游 stall 阻塞；没有 h1 session 最终答案，也没有 h1 partial Lean check（未产生 Work.lean）。
7. 未生成看板/截图；只有 JSON/日志/提示词与 smoke 归档。

## 改动文件

- 新增 `v4/src/lab/coop/{seats,materials,demand,claims,cocreate,fork,settle,audit}.ts`
- 新增 `v4/scripts/{run-case28-v4,seat-mcp,gate28}.ts`、`v4/src/verify/Audit28.lean`
- 修改 `v4/src/verify/common.ts`（target/root/auditModule 参数化；Lean PATH fallback）
- 修改 `v4/src/lab/{graph,guard,impact}.ts`（claim 级撤回/可见性/下游）
- 修改 `v4/experiment/entrypoint.sh`（CASE 28 smoke/full/h1；27/26 保留）
- 修改 `v4/scripts/case27-mcp.ts` 为 `seat-mcp.ts` 兼容包装
- 新增 `research/28/01-intake/registration.md`、本报告
- 新增测试 `v4/tests/lab/{claims,cocreate,fork,visibility}.test.ts`、`v4/tests/verify/audit28.test.ts`、`v4/tests/tools/case28.test.ts`

未改 `standard/`、`v4/docs/`、`.archive/`、`research/27/`、`research/28` 之外 research。

## Stage 1.5 追加（2026-12-09）

- h1 stall 根因、修复、完成回合、模型对照与派生目标的反例 Lean 检查见 `h1-fix-report.md`。
- 本报告“未完成”第 6 条（h1 受上游 stall 阻塞）由 Stage 1.5 取代：h1 PLAN 回合已在 `deepseek-flash` 下完成；原记录保留，不覆盖。
- V4 运行模型显式 fallback 为 `deepseek-flash`（入口脚本记录）；full 因派生 `Case28.Target` 被 Lean 反例否证而暂停，等待目标决策。

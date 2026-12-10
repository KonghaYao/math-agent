# Case 28 V4 · Stage 1.5 h1 turn stall 修复报告

- 日期：2026-12-09
- 角色：执行（修复 h1 回合 stall；不运行 h2/h3/fork/全量，不 commit）
- 性质：归档 Case 28 的 V4.2/V4.3 技术复验，Stage 1.5；不是新数学样本，不是 V4.1 基线，不是 V4.4 验收。
- 权威标准：`standard/multi-agent-roles.md`；登记见 `research/28/01-intake/registration.md`。
- 运行底座：Peri Swarm Mini 公开镜像 `ghcr.io/konghayao/peri-swarm-mini:5.7.1`，单容器（pgx/PostgreSQL 18 + loopback gateway + 只读 MCP + Lean 4.24.0 + Node 24.22.3）。未接 Cluster，未改上游 Mini，未使用 Codex 直跑。
- Swarm 规模：配置 8 个研究席（S 1 + I 2 + F 2 + H 3）+ 1 核验 + 2 审查，fork 3 分支另计；full 峰值 6。Stage 1.5 实际只跑 h1 单席探针，**峰值 1 个原生会话**；无人类参与者，执行 1 个 agent，h1 求解席每轮 1 个。
- 协作模式：控制器脚本单席顺序探针；本阶段无 H 共同创造、demand、fork 或双审回合。h1 的 PLAN 由模型独立产生；flash/pro 对照不回流到任何研究席上下文。

## 结论（先看）

1. **stall 根因是 gateway 在“一条 assistant 消息携带两个并行 MCP 工具调用”后不再发起下一次 model call**，不是模型/提供商长回合、不是 prompt 过长、不是 `turn` 轮询或 30 分钟超时。`deepseek-flash` 与 `deepseek-v4-pro` 在并行读取时都停在同一形态；改成“一条消息最多一个 `read_text_file`，先 TASK.md、后 Problem.lean”后，两者都完成。
2. **h1 真实 PLAN 回合已完成**：`deepseek-flash`，session `math-21c36a69-9fbb-4179-ba12-05ad6105b125`，turn `turn_input_e2cd234a-0b7f-4a4a-8be5-487ea15ad458`，`completed`，60.4 秒，3 次 model call，11,914 output tokens，read log 两条顺序读取；控制器写入 `plan.json`。
3. **模型对照**：同一最小 prompt 下，`deepseek-v4-pro` 也完成（50.3 秒、2,038 output tokens、3 次 model call），但漏掉必填的 `plan` 对象；`deepseek-flash` 返回了完整 PLAN + plan。V4 运行改用 `deepseek-flash`，入口脚本显式记录 fallback，不静默换。
4. **重大阻断**：h1 的 PLAN 断言 `Case28.Target` 为假，给出反例 `m = 9, x = (3,0,0,0)`。控制器侧 Lean 4.24.0 检查已独立复算并通过 `¬ Case28.Target`（仅依赖 `propext`）。这否证的是**本次由 public 定义派生的技术目标**，不是归档 sealed target（sealed 未读，不能声称相等）。**full 不得以此目标启动**；目标文本必须由负责人/不参与求解的独立复核者决定。

## 实际运行与证据

### 旧回合（Stage 1 已归档，未被覆盖）

| # | session | turn | 模型 | 终态 | output | model_calls | items | read log |
|---|---|---|---|---|---:|---:|---:|---|
| 1 | `math-354070fa-7cef-4555-a07d-c31fffeb8afe` | `turn_input_52f6c8d5-a0de-4fcc-8792-249860fabcdd` | `deepseek-v4-pro` | `in_progress` | 116 | 2（request_ids 仅 1，coverage partial） | 6 | Problem 10:52:38.390、TASK 10:52:38.396（并行，间隔 6 ms） |
| 2 | `math-c79f0bfe-371e-4405-92f2-59e6f29028c4` | `turn_input_1aefe7b8-4aa6-42e7-a3c4-352b3fe8e696` | `deepseek-v4-pro` | `in_progress` | 118 | 1（request_ids 1，coverage complete） | 6 | Problem 11:14:18.215、TASK 11:14:18.220（并行，间隔 5 ms） |

- 两次都在约 116–118 output tokens 后停住；这恰好是第一次 model call 产生两个工具调用的 token 量，之后没有第三次推进。
- `error:null`；`items-incomplete.json` 中 seq 1 输入、seq 2/3/4/5/6 工具调用与结果；之后无新 item。
- 墙钟时长未记录（人工停止）；标记未知。

### Stage 1.5 三次新探针（p4 基线 `22ed0d424102` 的 p5/p6 patch 层）

| # | 用途 | 模型 | 提示词 | 终态 | 墙钟 | output | model_calls | items | read log |
|---|---|---|---|---:|---:|---:|---:|---:|---|
| A | 并行读取对照（p5） | `deepseek-flash` | 最小 PLAN，要求读 TASK.md + Problem.lean | `in_progress`（观察 58 s 无推进后停止） | 58 s（停止） | 95 | 1 | 6 | Problem 11:23:14.376、TASK 11:23:14.384（间隔 8 ms） |
| B | 顺序读取（p6） | `deepseek-flash` | 最小 PLAN，一条消息最多一个调用，先 TASK 后 Problem | **`completed`** | **60.368 s** | **11,914** | **3** | **11** | TASK 11:26:18.818、Problem 11:26:23.234（间隔 4.42 s） |
| C | 顺序读取（p6） | `deepseek-v4-pro` | 同 B | **`completed`** | **50.253 s** | **2,038** | **3** | **11** | TASK 11:28:38.066、Problem 11:28:43.582（间隔 5.52 s） |

- A 的 session `math-f153070b-9c59-4249-aab8-0a6a48e37a45`，turn `turn_input_ced2e009-c5c6-4378-b98b-71ea634ed2b6`；`input_tokens=5970`、`total=14513`、`coverage=complete`、`error=null`。11:23:15 至 11:24:09 的 `lastItemSeq` 恒为 6，`model_calls` 恒为 1。
- B 的 session `math-21c36a69-9fbb-4179-ba12-05ad6105b125`，turn `turn_input_e2cd234a-0b7f-4a4a-8be5-487ea15ad458`；`input_tokens=6771`、`cache_read=37632`、`total=56317`、`calls=3`、`model_calls=3`、`request_ids` 3 条、`coverage=complete`。
- C 的 session `math-2bb9f0ce-d43e-4027-af82-4f26ad9a828a`，turn `turn_input_a2ced88c-5ddc-4b2c-990e-36f2d619bde1`；`input_tokens=6653`、`cache_read=38016`、`total=46707`、`calls=3`、`model_calls=3`、`request_ids` 3 条、`coverage=complete`。

### 逐项诊断

| 候选 | 证据 | 判断 |
|---|---|---|
| 模型/提供商长回合 | 并行时 flash 与 pro 都在第一次工具调用后停住（95/118 output）；顺序时两者都在 50–60 s 内完成，输出 2k–12k | 否。不是模型本身的生成时长 |
| prompt/schema 过长 | 并行失败使用的是最小 prompt；顺序成功仍是同一最小 prompt | 否。长 action 枚举不是必要条件 |
| gateway 流未终态 | 并行后 turn 一直 `in_progress`、`error:null`、`model_calls` 不再增长；顺序时 `model_calls` 1→2→3 并 `completed` | 是。直接原因 |
| MCP 工具结果后循环 | 没有循环：items 停在 6，`lastItemSeq` 不增长；不是反复调用工具 | 否。是“结果之后不再发起下一次 model call” |
| `turn` 超时/轮询 | 控制器每 2 s 采样，turn 端点在并行和顺序时都能返回；未到 30 分钟 poll deadline；旧回合是被人工停止，不是轮询报错 | 否。轮询正常 |

**机制解释（限定在观察范围）**：并行探针的 assistant 消息含两个不同 call id 的 `read_text_file`；gateway 写入两个 `tool_result` 后不再发起下一次模型请求。顺序探针每次只含一个 call id，gateway 能连续发起 3 次 model call。不能从现有日志断定上游内部实现细节；可确定的是触发条件是“同一条消息里的并行 MCP 调用”，修复是提示词层面的“一次一个调用”。未声称并行情况会永久挂起；只记录观察到 ≥58 s 无推进，而顺序对照 60 s 完成。

## 修复

### 代码

- `v4/scripts/run-case28-v4.ts`
  - 新增 `Profile = 'full' | 'plan'` 与 `--profile plan`；h1 plan profile 的 prompt 只有 `action/notes/plan{statement,representation{name,definitions}}`，不再带长 action 枚举和多字段可选 schema。
  - plan profile 明确要求：**Use at most one case_files tool call per assistant message. Read TASK.md first; after its result, read Problem.lean; then reply.**
  - full profile 的 instruction 也加入同一条“一次一个调用”约束（gateway 兼容约束，不含数学路线）。
  - 新增回合进度采样：每 2 s 读取 gateway session/turn 的 `status / lastItemSeq / model_calls / output_tokens`，写入 `native/<seat>/<n>/progress.jsonl`；成功写 `timing.json`，失败写 `turn-failure.json`。采样路径修正为 `steps/<key>/request.json`。
  - 回合结束后保留 seat 的 read log（即使 turn 失败也记录）。
  - `--model` 可覆盖模型；`deployment.json` 记录 `profile`、`model_requested`、`model_actual`。
- `v4/experiment/entrypoint.sh`
  - h1 分支支持 `CASE28_PROFILE=plan`，显式传 `--profile`。
  - Case 28 默认模型改为 `deepseek-flash`，并打印 `case 28 model: ... (Stage 1.5 fallback evidence ...)`；这是显式 fallback，不是静默替换。`MINI_MODEL=deepseek-v4-pro` 仍可手动覆盖。
- 未改 `v4/src/mini/src/transport.ts`、`v4/scripts/seat-mcp.ts`、`v4/mcp-filesystem/server.mjs`；未改 `standard/`、`v4/docs/`、`.archive/`、`research/27/`。

### 镜像

- 基线链：`ghcr.io/konghayao/peri-swarm-mini:5.7.1` → `math-exp:case28-v4-basebuild` = `e8e50e5e6c3b` → `math-exp:case28-v4`（p4）= `22ed0d424102`。
- 证据运行镜像：`math-exp:case28-v4-p6` = `17201cf41041`（FROM p4，补 Stage 1.5 控制器和 entrypoint）。
- 最终源码镜像：`math-exp:case28-v4-p7` = `13ea36bcf548`（补进度采样路径修正、full instruction、默认 flash），已重打 `math-exp:case28-v4` 标签。旧 p4 仍保留 `math-exp:case28-v4-p4`。
- p5 = `42ab5e2dbc8d`（并行提示词探针，已废弃）；p6 是 h1 证据镜像；p7 未再跑模型回合，仅镜像内 dry-run 验证（9 行能力矩阵、7 个负测试全部 true）。
- **不是 clean build**：p5/p6/p7 都是在 p4 上叠加的 patch 层；完整 Dockerfile 重建仍未重跑。

## 完成的 h1 证据（run B）

- 目录：`research/28/smoke-h1/exp28-h1-flash-seq-20261209T112545Z/`
- prompt：`prompts/h1/000001.txt`（plan profile；`promptLeak` 返回 null）
- 原生会话：`native/h1/000001/{session,created,steps/000001/{request,ack,proof},progress.jsonl,timing.json}`
- read log：`seats/h1.read-log.jsonl`（TASK 11:26:18.818，Problem 11:26:23.234；两条均真实 MCP 读取）
- 响应：`responses/h1/000001.json`（PLAN + notes + plan）
- 计划：`work/h1/plan.json`（statement_sha `e2de813a510b56064b2a8e0cf093a850bb7f3ba2d3785c4a54b9a93747663a87`）
- ledger：`turns=1`、`checks=0`、`tokens.source=unknown`（控制器未回填 gateway usage，见“未完成”）；`run.json` 记 `model=deepseek-flash`、`model_actual=deepseek-flash`、`incomplete=true`。
- 终态：turn `completed`；`items=11`；`model_calls=3`；`coverage=complete`；`error=null`。
- 说明：h1 的 PLAN 不是对整个目标的证明；本轮只验证真实链路。`mathematics=false`、`incomplete=true` 如实保留。

## 反例与目标阻断

h1 的 PLAN（原文见响应 JSON）主张：

> `Case28.Target` 为假：反例 `m=9, x=(3,0,0,0)` 满足 `Domain 9 x` 与 `A 9 x`，但不满足 `B 9 x`。

控制器侧 Lean 4.24.0 复算（**不是**独立审查，也不是对 sealed target 的否证）：

- 目录：`research/28/smoke-h1/exp28-h1-flash-seq-20261209T112545Z/work/h1/turns/1/counterexample/`
- 文件：`Problem.lean`（sha256 `c1fe29b0...`，与 `deployment.json` 的 `frozen_problem_sha256` 一致）、`Work.lean`（sha256 `1370c897...`）、`check.log`、`result.json`
- 命令：`lean -o Problem.olean Problem.lean && lean Work.lean`
- 结果：`EXIT=0`；`Case28.not_target` 依赖公理 `[propext]`。
- `Work.lean` 证明：`Domain 9 x0`、`A 9 x0`（取 `y=x0`）、`¬ B 9 x0`（取 `t=3`），从而 `¬ Target`。

**边界**：这只证明“由 public 定义派生的 `∀ m x, Domain m x → (A m x ↔ B m x)`”为假。归档 sealed target 未读，可能带额外假设或不同方向；不能据此声称归档 Case 28 命题为假。V4 技术复验当前冻结的目标必须修改，full 暂停。

## 未完成项与阻塞

1. **目标决策（硬阻塞）**：需要负责人/不参与求解的独立复核者决定：保留派生目标并改做否证任务、改为 `B → A` 或其他修正陈述、或提供 sealed target 的准确文本。执行侧不自行改目标。
2. h2/h3/fork 真实回合未跑；verifier/reviewer 真实回合未跑；full 峰值 6 调度未验证。
3. 完整 Dockerfile clean build 未重跑；当前为 p4 上的 p7 patch 层。
4. 控制器 ledger 未回填 gateway usage（tokens/wall clock 仍为 unknown）；gateway 实际 usage 已保存在 `proof.json` 和本报告。旧两次 h1 的墙钟时长未记录（未知）。
5. 未生成看板/截图；只有 JSON、日志、prompt、progress、timing 与反例检查材料。
6. 未 commit。

## 可重放材料

- `research/28/smoke-h1/exp28-smoke-20261209T105207Z/`（旧 h1 #1）
- `research/28/smoke-h1/exp28-smoke-20261209T111349Z/`（旧 h1 #2）
- `research/28/smoke-h1/exp28-h1-flash-20261209T112248Z/`（并行 flash 对照）
- `research/28/smoke-h1/exp28-h1-flash-seq-20261209T112545Z/`（完成的 h1 + 反例 Lean 检查）
- `research/28/smoke-h1/exp28-h1-pro-seq-20261209T112758Z/`（pro 顺序对照）
- `research/28/smoke/exp28-h1-flash-20261209T112248Z/`（a1 `ok:true`）、`research/28/smoke/exp28-h1-flash-seq-20261209T112545Z/`（a1 `mcpOk=false`，h1 本身不受影响）、`research/28/smoke/exp28-h1-pro-seq-20261209T112758Z/`（a1 `ok:true`）

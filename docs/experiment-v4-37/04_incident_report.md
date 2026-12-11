# 04 · Case 37 decision run 异常报告（2026-12-10）

## 一句话结论

直接原因分两层：**客户端 raw `MINI_MODEL=deepseek-v4-pro` 绕过 config profiles**（`sonnet` active = `deepseek-v4-flash` / effort `max`；raw v4-pro 无 effort）；Mini turn 接受但未 `completed`/phase timing 是第二层。不是 agent shell、OpenAI SDK 或客户端 poll 设计。2.5h 是多个 15 分钟等待的累加，不是一次调用。

## 最关键的 3 点

1. **直接原因（两层）**：客户端 raw `MINI_MODEL=deepseek-v4-pro` 绕过 config profiles（`sonnet` active = `deepseek-v4-flash` / effort `max`；raw v4-pro 无 effort）→ 模型请求慢；Mini 的 turn 接受 `202 + lastItemSeq:1` 但未 `completed` / phase timing 是第二层。本 run **没有 agent shell**（`environment:none`、`sandboxAbsent:true`、`toolCount:1`，只有只读 `case_files`）。
2. **poll 是什么**：`transport.ts:229-237` 的客户端循环；OpenAI SDK 只是 HTTP 客户端，不是 `chat.completions`，也不是 SDK 在 poll。
3. **直接修复**：客户端 focus 用 profile alias `sonnet`，focus CLI 拒绝 raw model，记录 `model_actual`；`turnTimeout` 15min → 20–30min 或按 profile/effort 校准；abort 写 `run.json`。然后查 Mini turn/model request/worker/queue 的 phase timing；不改 SDK/poll。

## 30 秒证据

| 项 | 值 |
|---|---|
| 输入接受 | `h2/000002/ack.json`：`202`、`accepted`、`inserted`、`lastItemSeq:1` |
| turn 未完成 | `turn-failure.json`：`swarm: poll timeout, resume the same key`，`902s` |
| 成功对照 | `h3/000002/timing.json`：`711s` 完成；同一 gateway/model |
| 会话 | `created.json`：`201`、`idle`、`lastItemSeq:0`；无 429/5xx |
| 客户端 poll | `v4/src/mini/src/transport.ts:229-237`：500ms 一次，15min deadline |
| 厂商/SDK | 8 个 response；SDK 只是 `post/get` 的 HTTP 客户端；poll 是客户端代码 |

结论：不是厂商、不是 SDK、不是 poll 设计；是 **turn 被接受但没完成**。具体在 gateway 的 worker/queue/工具循环，需要 Mini 的 turn 状态/日志定位。

## 客户端问题（比 Mini 更直接）

- V4 harness 传 raw `MINI_MODEL=deepseek-v4-pro`；settings profiles（`fable/opus/sonnet/haiku`）没有被使用；`sonnet` active 是 `deepseek-v4-flash` / effort `max`；raw v4-pro 无 effort。
- `turnTimeout` 15min；`h3/000002` 711s 成功只剩 3min 余量；`h2/000002` 902s 超时。
- 停止前没有 `model_actual`/`model_source` 落盘；没有 abort `run.json`；只有客户端 poll。
- 已改：`FOCUS_CONFIG.model='sonnet'`；entrypoint Case 37 默认 `sonnet`；focus CLI 拒绝 raw model；`01_architecture` 的真实命令改为 `MINI_MODEL=sonnet`。

## 运行事实

- 输出：`research/37-decision-20261210T034722Z`（不覆盖 `research/37`）
- 镜像/模型：`math-exp:v4-decision37` / raw `deepseek-v4-pro`（绕过 profiles；下一轮用 `sonnet`）
- 预算：focus `S12/I6/F6/H6`（54 研究回合）；峰值 6；turn timeout 15min
- 结果：8 个 response、4 个 check、1 SUBMIT（`f1-000003`，counterexample，被 screen 拒绝）、1 个 selected 文件；0 review/replay；无 `run.json`
- 时间：11:47 启动；12:36 最后成功 response；14:15 仍在写第 6 回合 prompt；14:18 停止（2h31m）

## 时间线（CST）

| 时间 | 事件 |
|---|---|
| 11:47 | 容器启动；decision target 生效 |
| 11:50–11:55 | 第一波 6 个 response |
| 12:14–12:36 | 第二波 3 个 response；12:36 最后成功 |
| 13:30 / 14:00 / 14:15 | 第 5–6 回合 prompt；无新 response |
| 14:18 | 用户停止；输出保留 |

## 不作为 Mini 根因的放大因素（客户端配置/参数见上）

以下不作为 **Mini** 根因；客户端的 model config/参数问题是第一层，见上。preflight、15min timeout、54 回合预算、熔断、实时遥测、模型回退、wave 独立超时、plan-first、运行中告警、模型选择，只解释“为什么等了 2.5h”，不解释“为什么 turn 没完成”。Mini 的直接症状仍是 turn 未 completed。

## 哪些做对了

- decision target/prompt/check 语义生效：`target_mode:'decision'`、`process_only:false`、`branch`、`last_check`、`screen` 拒绝都可见。
- 8 个 response 保留了数学信号：f2 的投影引理成立，但注入步骤被 `05_formalization.md` 的 Lean 碰撞否定；h2/h3/i1 的假反例被端点计数 7/7、9/9、12/12 排除；唯一一次 SUBMIT（`f1-000003`）被 screen 以 `native_decide` 正确拒绝，候选自身 Count 2/2（首稿漏记 0 SUBMIT，已更正）。
- 没有把这次 partial 写成 `process-only`；按 `aborted_timeout`/pilot 处理。

## 附录：证据路径与复现

- 运行事实：`docs/experiment-v4-37/02_run_report.md`
- 8 个 response 的数学分析：`docs/experiment-v4-37/03_analysis.md`
- 给 Mini 的完整改进建议：`docs/Mini-feedback-20261210-turn-stall.md`
- 证据：`research/37-decision-20261210T034722Z/02-run/native/h2/000002/{ack.json,turn-failure.json}`、`.../h3/000002/timing.json`、`.../transport.ts`
- 受控 probe：同一 input，1 会话 vs 6 并发；v4-pro vs flash；单次读取 vs 并行读取；分别指向 gateway turn worker、并发/限流、工具循环。

## 一句话经验

直接原因第一层是客户端 raw `MINI_MODEL=deepseek-v4-pro` 绕过 config profiles；第二层是 Mini turn 接受但未 completed/phase timing；不是 agent shell。这次 2.5h 空转可以避免——先把客户端的 model/config/timeout 修好，再要求 Mini 暴露 turn 状态/失败原因/队列/工具超时/phase timing。

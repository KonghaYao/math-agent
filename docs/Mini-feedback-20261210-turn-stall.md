# Peri Swarm Mini turn stall：反馈与改进建议（2026-12-10）

## 一句话结论

Mini gateway 接受了 turn（`202 + lastItemSeq:1`），但 15 分钟内没有 `completed`；但更大的问题在 **Math Agents 的调用方式**：V4 harness 传 raw `MINI_MODEL=deepseek-v4-pro`，绕过 config profiles（`sonnet` active = `deepseek-v4-flash` / effort `max`；raw v4-pro 无 effort）。Mini 的 turn/phase timing 是第二层；不是 agent shell。

## Math Agents 自己先改（比 Mini 更直接）

1. 不要传 raw `MINI_MODEL=deepseek-v4-pro`；用 config profile alias（active `sonnet` / `fable` / `opus` / `haiku`），让 effort 生效。
2. `sonnet` = `deepseek-v4-flash` / effort `max`（旧 sweep 的快速模型）；raw v4-pro 不是 profile，effort 未定义。
3. focus CLI 拒绝 raw model；`model_actual`/`model_source` 写进 `case.json`。
4. `turnTimeout` 15min 对 711s 成功回合只剩 3min；至少给 20–30min 或按 profile/effort 校准。
5. abort 时写 `run.json`；保持一次读取 prompt；`lastItemSeq`/status 监控。

## 最关键的 3 件事

1. **turn 必须有显式终态和失败原因**：`queued / in_progress / completed / failed`；worker 没启动、worker 死了、provider 拒绝时尽快 `failed`，不要 `in_progress` 到客户端超时。
2. **队列/限流要可见**：provider/queue 饱和时返回 `429/503 + Retry-After + queue_ms/queue_position`，不要静默保持 `in_progress`。
3. **工具/resume 要有边界**：per-tool/per-step timeout；`resume the same key` 返回当前状态/队列位置，并保证不重复调用模型。

## 证据（30 秒版）

| 项 | 值 |
|---|---|
| 输入接受 | `h2/000002/ack.json`：`202`、`accepted`、`inserted`、`lastItemSeq:1` |
| turn 未完成 | `turn-failure.json`：`swarm: poll timeout, resume the same key`，`902s` |
| 成功对照 | `h3/000002/timing.json`：`711s` 完成；同一 gateway/model |
| 客户端 poll | `v4/src/mini/src/transport.ts:229-237`：500ms 一次，15min deadline |
| 厂商/SDK | 8 个 response；无 429/5xx；SDK 只是 HTTP 客户端；poll 是客户端代码 |

结论：不是 agent shell，不是 SDK，不是 poll 设计；是 **turn 被接受但没完成**。长回合是 agent turn/model request：`h3/000002` 711s 成功，`h2/000002` 902s 超时；`case_files` 读取是秒级。具体是模型请求还是 gateway worker/queue，需要 phase timing。

### 不是 agent shell

- 本 run 没有 shell 工具/沙箱：`environment:none`、`sandboxAbsent:true`、`toolCount:1`（只读 `case_files` MCP）；V4 prompt 明确模型不能运行 Lean/shell。
- `read-log` 的 `case_files` 读取是秒级；没有 shell 命令。
- 长回合是 agent turn/model request：`h3/000002` 711s 成功，`h2/000002` 902s 超时；`case_files` 读取是秒级。raw v4-pro 没有 profile effort，是模型请求慢的首要变量；`model_ms`/`queue_ms` 目前未记录。

## P0（必须先做）

- turn 显式状态 + phase timing：`queued_at / started_at / last_heartbeat_at / completed_at / error / model / provider / retry_count / queue_ms / model_ms / tool_ms / worker_ms`。
- 不要 idle 到超时：worker 未启动/死亡/provider 拒绝 → 尽快 `failed` + reason。
- 队列/限流：`429/503 + Retry-After + queue_ms/queue_position`。
- per-tool/per-step timeout：工具错误写进 turn 的 `error`/event，不要让 turn 停在 `in_progress`。
- `resume the same key`：返回状态/队列位置，幂等，不重复模型调用。

## P1（诊断/可观测）

- per-turn event：`turn.created / started / model.request / tool.call / tool.result / completed / failed`，带 `request_id`、`provider`、耗时。
- 暴露实际 `model_actual`、provider/route、是否被限流；不要把 provider 错误折叠成 idle。
- 文档：最小 async turn 生命周期（create → events → poll → completed/failed）和错误码。
- chaos 测试：worker 挂起、工具慢、provider 429、断线 resume；要求 fail fast。

## P2（文档/体验）

- typed status schema；客户端不必靠 404 推断“还没开始”。
- 明确 `OpenAI-Beta: agents=v1` 是 agent-session contract，不是 `chat.completions`。
- `queue_ms / model_ms / tool_ms / retries / tokens` 指标，便于区分排队、模型慢、工具卡住。

## 附：条件与复现

- 条件：`math-exp:v4-decision37`（base `peri-swarm-mini:5.7.1`）、`deepseek-v4-pro`、8 研究席/峰值 6、focus `S12/I6/F6/H6`；只读 `.archive/37/public`；未改上游、未读 private/sealed。
- 复现 probe：同一 input，1 会话 vs 6 并发；`v4-pro` vs `flash`；单次读取 vs 并行读取。三种结果分别指向 gateway turn worker、并发/限流、工具循环。
- 本轮只作为外部测试反馈；是否修复由 Mini 维护方决定。

## 附：Peri Swarm 的四个 model profile

| alias | provider | model | effort | max_tokens | context_1m |
|---|---|---|---|---|---|
| fable | pucoding | gpt-6-astra | —（未显式设置） | — | true |
| opus | pucoding | gpt-6.1-sol | high | — | — |
| sonnet（active） | deepseek | deepseek-v4-flash | max | 64000 | true |
| haiku | deepseek | deepseek-v4-flash | low | — | — |

注：本次 Case 37 run 用的是 raw `MINI_MODEL=deepseek-v4-pro`，**不是这四个 alias 之一**，因此它的 effort 没有 profile 定义；旧 sweep 的 `deepseek-flash` 也是 raw model 名，不是 alias。`sonnet`（active）的 model 是 `deepseek-v4-flash`，effort `max`。V4 harness 已改为 focus 默认 `sonnet`，并在 focus CLI 拒绝 raw model。

## 一句话

如果 Mini 能暴露 turn 状态/失败原因/队列/工具超时/phase timing，客户端就不需要盲等 15 分钟；这次 2.5h 空转可以避免。

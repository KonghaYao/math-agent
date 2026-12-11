# 11 · Case 37 short probe：`sonnet` alias 快速失败

## 结论（先看）

- 1 回合、8 席、`MINI_MODEL=sonnet` 的 short probe **没有复现 15min poll stall**；它在 **~6 秒内 8/8 turn 失败**，0 response、0 check。
- 错误：`swarm: terminal failure or approval required`（`transport.ts:233` 的 turn 状态检查）。
- `model_seats` 全部 `requested:"sonnet"`、`actual:"sonnet"`；gateway 接受了 session，但 turn 终端失败。
- **`sonnet` 是 host profile alias，不是 Mini model**。`sonnet` profile 的 model 是 `deepseek-v4-flash`（旧 raw `deepseek-flash` 曾 30 turns/64min 正常）。`08` 把 alias 当 `MINI_MODEL`，是客户端 config 错误。
- 下一步：`FOCUS_CONFIG`/entrypoint/CLI 改用 profile 的 **model** `deepseek-v4-flash`（不是 alias），transport 记录 resolved；再用 `deepseek-v4-flash` 重跑 1 回合 probe。

## 证据

运行：`research/37-probe-20261210T082637Z`；镜像 `math-exp:v4-decision37-sonnet`。

`run.json`：

```json
{
  "model": "sonnet",
  "model_source": "gateway_projection",
  "model_seats": [{"seat":"s1","requested":"sonnet","actual":"sonnet"}, "..."],
  "status": "completed",
  "result": "incomplete",
  "target_mode": "decision",
  "counts": {"research_seats":8,"turns":8,"turn_failures":8,"native_sessions":0,"checks":0},
  "budgets": {"S":12,"I":12,"F":12,"H":18}
}
```

`turn-failure.json`（h2/000001 示例）：

```json
{"at":"2026-12-10T08:27:13.000Z","elapsed_ms":6023,"error":"swarm: terminal failure or approval required"}
```

`session.json`：`model:"sonnet"`、`base:"http://127.0.0.1:8080/v1"`。运行 08:26:49–08:27:49（60s）。

## 原因判断

- 不是 15min poll timeout：8 个 turn 都在 ~6s 返回终端失败；`turn-failure` 不是 `poll timeout`。
- 不是 raw `deepseek-v4-pro` 的慢模型问题；这是 **alias 不是 Mini model** 的快速失败。
- `sonnet`/`haiku` 的 profile model 是 `deepseek-v4-flash`；`fable` 是 `gpt-6-astra`；`opus` 是 `gpt-6.1-sol`。Mini 的 `agent.model` 需要 **model**，不是 host profile alias；gateway 接受 alias 的 session，但 provider turn 失败。
- `transport.ts:233` 把非 `queued`/`in_progress`/`completed` 的 turn 状态压成通用 `terminal failure or approval required`；具体 provider/status 没落盘（A/B2 的 P1）。

## 第二次 attempt：`deepseek-v4-flash` 被 entrypoint 拒绝

- 2026-12-10T08:32Z，`research/37-probe-flash-20261210T083233Z`；镜像 `...sonnet`；`MINI_MODEL=deepseek-v4-flash`、`EXPERIMENT_V4_FOCUS=0`、`EXPERIMENT_V4_TURNS=1`。
- entrypoint 在启动前直接拒绝：
  `Case 37 requires MINI_MODEL=fable|opus|sonnet|haiku (config profile alias), got deepseek-v4-flash; raw models are not accepted`
- 没有 `run.json`，没有 turn；不是模型/网关失败，是 **client preflight 太窄**：只允许 host profile alias，但 alias 在 Mini 里不是 model（`sonnet` 8/8 terminal）；正确模型是 profile 的 `model`（`deepseek-v4-flash`）。
- 修复：`FOCUS_CONFIG.model='deepseek-v4-flash'`；entrypoint + focus CLI 允许 profile 的 **model 名**（`deepseek-v4-flash`、`gpt-6-astra`、`gpt-6.1-sol`）或先把 alias 解析成 model 再发；`transport` 记录 resolved；改完重跑 `deepseek-v4-flash` probe。

## flash3/flash4/flash5：不是宿主暂停；新 08 runtime 无 response

- **更正**：之前把 `docker ps Up 9s/36s` 读成重启/宿主暂停，是错的。`docker inspect` 显示 flash5 `Paused=false`、`Running=true`、`RestartCount=0`、`StartedAt=08:39`；`pmset sleep 0`。
- flash5 文件：`native_sessions 7`、`turns 7`、**`responses 7`**、`checks 0`、`turn_failures 0`；8h。
- **0 checks 是 1-turn probe 的预期**：7 responses = 3 PLAN + 5 undefined action，没有 `lean`/`check`/`submit`；旧 sweep 的 30 turns/25 checks 是 4 turns + 9 H。拿 1-turn 的 0 checks 比 25 是口径错误，不是 `applyDecision` 回归。
- 8h 仍是 host pause（`docker inspect` 现在 `Paused=false` 只说明此刻）；probe 本身不构成 clean 证据。clean 需要多回合/多 H，不是 1-turn。
- flash3/flash4 检查时 `Up 36s`，已 stop，结果无效；它们不能作为宿主的反证。
- 下一步：停 probe，比较 old sweep vs 08 runtime 的 `transport`/`run-v4-case`/entrypoint；C coder/`10`/full 是另一条线。

## 下一步

1. 修 `FOCUS_CONFIG.model='deepseek-v4-flash'`（`sonnet` profile 的 model；不要用 alias），entrypoint/CLI 同步；`transport` 记录 resolved。
2. 用 `MINI_MODEL=deepseek-v4-flash` 重跑 1 回合 probe（同 08 §4 命令，只改 model）。
3. 若 `deepseek-v4-flash` 正常：alias 是直接原因；full clean 用该 model。
4. 若仍 `terminal failure`：查 Mini provider/route；若 15min poll timeout 复现：查 phase timing/queue。
5. `08_runtime_fix.md` 的 `sonnet` 默认需要按本报告更正；`C controller P1` coder 仍在跑，完成后做这个小 model fix，避免编辑冲突。

## 边界

- 1 回合 probe；8 席；7 responses/0 check；不是 proof run，也不是 Claim 结论。
- 未读 secrets/private；未改代码/`research/37`；未 commit。

# Case 28 V4 full · 执行时间线（原始观测）

- 记录者：执行 agent（非 controller 输出；controller 的 JSON 未生成）
- 容器：`math-exp-28-full-flash-20261209T140220Z` / `a5167c9ca61a`
- 模式：`EXPERIMENT_CASE=28`, `EXPERIMENT_FULL=1`, `MINI_MODEL=deepseek-flash`, `--fork`
- 目标：positive `Case28.Target`（public 派生，未改 gate）

| UTC | 事件 | 证据 |
|---|---|---|
| 14:02:20 | 容器启动 | `docker inspect .State.StartedAt` |
| 14:02:23 | pgx/PostgreSQL 启动；gateway 进入 bootstrap | `mini-entrypoint.log` |
| 14:02:28 | gateway 监听 127.0.0.1:8080 | 同上 |
| 14:02:43.5 | s1 session 创建；controller 开始首回合 | `native/s1/000001/created.json`, `session.json` |
| 14:02:47.423 | s1 读取 `/workspace/case/TASK.md`（895 B） | `seats/s1.read-log.jsonl` |
| 14:02:49.790 | s1 读取 `/workspace/case/Problem.lean`（1083 B）；顺序读取，间隔 2.367 s | 同上 |
| 14:02:50 前后 | 两次读取完成；items seq 7；`model_calls=2`, `output_tokens=105` | `progress.jsonl`, `items-observed.json` |
| 14:04:39.981 | gateway：模型流中断（`stream_interrupted`；peer closed without TLS close_notify） | `mini-entrypoint.log` |
| 14:04:40 | 第三次 model call 计数出现；`request_ids` 仍为 2 | `progress.jsonl` |
| 14:04:45.221 | retry attempt 1（delay 1140 ms；TLS handshake eof） | `mini-entrypoint.log` |
| 14:04:51.374 | retry attempt 2（delay 2354 ms） | 同上 |
| 14:04:59.010 | retry attempt 3（delay 4962 ms） | 同上 |
| 14:05:08.985 | retry attempt 4（delay 9763 ms）；之后日志无新行 | 同上 |
| 14:05:18 起 | attempt 5 挂起（无完成/失败日志） | 日志 mtime 停在 14:05:08 |
| 14:07:59 | 仍 `in_progress`；`model_calls=3`, `output_tokens=105`, `request_ids=2`；容器 running | `progress.jsonl`, `turn-observed.json` |
| 14:07 前后 | 容器内 TLS 连通性测试 `https://api.deepseek.com/`：http=401, tls≈4.38 s | 执行侧诊断，未写入 controller |
| 14:32:43（预计） | transport 30 分钟 poll deadline（自 14:02:43 起算） | `v4/src/mini/src/transport.ts` deadline |

## 已落盘证据

- `native/s1/000001/progress.jsonl`：2 s 采样（含 model_calls/output_tokens/last_item_seq）
- `native/s1/000001/items-observed.json`：gateway items 快照（7 条；两次工具调用与结果）
- `native/s1/000001/turn-observed.json`：turn 状态与 usage 快照
- `native/s1/000001/gateway-log-snapshot.txt`：gateway 日志快照（截至 14:05:08）
- `seats/s1.read-log.jsonl`：两次顺序读取
- `prompts/s1/000001.txt`：prompt sha256 `e3be06b0882585af74f498b13f47695269c996ef08ceb9cdfe99292d681f7775`
- `case/target.json`：public/frozen/target-source hashes
- `executor-environment.json`：镜像/容器/挂载/模型/scope

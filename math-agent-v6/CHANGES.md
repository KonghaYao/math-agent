# 本地改动（相对 `original/math-v4-fusion-rebuilt.patch`）

## 1. 缺失 `final_answer` 时有界重读

文件：`code/src/lab/fusion/mini.ts`

- turn `completed` 后拉 items；若角色不满足“1 user + ≥1 assistant + 恰好 1 条 `final_answer`”，等待 5 秒后重读，最多 5 次（约 25 秒）。
- 不重发 `/events`、不换 session/key、不新建 turn。
- 每次重读向该 turn 的 `reread.jsonl` 追加 `{at, attempt, roles, finalCount, itemCount}`。
- 5 次仍失败抛 `Mini turn completed without a final_answer assistant message after 5 rereads (...)`。

## 2. 接受 commentary + final_answer

文件：`code/src/lab/fusion/mini.ts`

- 原实现要求消息角色恰为 `["user","assistant"]`，把合法的 commentary + final_answer 误判为缺 assistant。
- 现在要求：恰好 1 条 user、至少 1 条 assistant、恰好 1 条 `phase === "final_answer"`；答案只取 final_answer 的 `output_text`。
- 与老 harness 的契约一致。

## 3. 测试

文件：`code/tests/fusion/mini.test.ts`

- 新增投影延迟、commentary+final、只有 commentary、缺 final 等用例。
- 当前：82 tests / 69 pass / 13 skip / 0 fail（宿主无 Lean，13 项 skip）。

## 4. 容器运行 shim

文件：`code/scripts/fusion-entrypoint.sh`

- 从 `v4/experiment/entrypoint.sh` 复制，仅把最后一行旧的 `run-v4-case.ts` 调用替换为 `run-v4-fusion.ts`，参数由 `FUSION_*` 环境变量控制。
- 用于在 `math-exp:v4-pruned3` 镜像里复用 Mini/PostgreSQL/Lean 环境直接跑融合控制器。

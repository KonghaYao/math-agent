# D022 · v4 剪枝为 V4.x 版本化代码本体

负责人明确 · 关联 015、016、017

## 对话转折

2026-12-10。负责人：“我们先进入一个阶段，清理 v4 文件夹里面的多余代码，clean 模式，我只要最新，不要残留，大幅度剪枝”。被问及保留边界时，负责人：“v4 应该是 v4.x 版本化的，而非是实验版本，这个需要处理”；本地依赖选择“保留”，历史材料选择“直接删除”。

## 决定与理由

`v4/` 只保留 V4.x 代码本体与通用 Case 28–37 控制器；删除实验期遗留：Case 26/27/28 专用 runner、零引用 `lab`/`mini`/`runtime`/`tools` 模块、对应测试、`fixtures`、`v4/docs` 历史设计稿。保留 `.exp`（本地 settings/secrets）、两个 `node_modules`、`mcp-filesystem` 的 7 个 tracked 文件。

理由：v4 是版本化代码库，不应按实验批次堆叠死路径。放弃“保留旧 runner 作为兼容层”的方案，因为旧入口会继续制造误用与验收歧义。

## 影响与复议

- 删除 152 个 tracked 文件；`entrypoint.sh` 移除 26/27/28 分支；full 必须带 `EXPERIMENT_V4_SWEEP=1`；Case 28 变 process-only；29–36 仍为 `Target`；37 为 `Claim`。
- 失去：Case 26/27 旧 runner 与 smoke、Case 28 专用 `gate28` target gate、runtime replay/recovery、mini cli/score/replay、tools check/record/replay。git `e4380ae` 与 `/tmp` 备份可恢复。
- 验收：`typecheck` 通过；`npm test` 74/70/0/4（4 skip 因宿主无 Lean）；镜像 `math-exp:v4-pruned3` = `sha256:76ee7e6d…`；独立验收曾 FAIL 三处并已修复复验 PASS。
- 未决：4 个 clean-path 必需文件未跟踪（`AuditDecision.lean`、`decision37.test.ts`、`finite-check.ts`、`finite-check.test.ts`）；`git add -u` 会漏掉，需负责人决定是否入库。
- 若需复跑 26/27/28 旧协议，从 git 历史或备份恢复；本决定不删除 git 历史。

## 依据

- 负责人原话（2026-12-10，本会话）。
- [12_infra_sweep.md](../../experiment-v4-37/12_infra_sweep.md)。
- `/tmp/v4-prune-status-before.txt`、`/tmp/v4-prune-uncommitted.patch`、`/tmp/v4-prune-backup-20261210T100116Z.tar.gz`。
- 镜像 `math-exp:v4-pruned3` = `sha256:76ee7e6dd1c6838071c18419f35e88fc71b5334eb6bebae7b46d269219266746`。

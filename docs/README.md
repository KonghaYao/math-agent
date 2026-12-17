# Math Agents · 项目入口

> **归档说明**：旧课题 `research/26`–`37`、旧 `platform/` 与 `versions/` 已移到本地 `.archive/`（gitignored，不随 Git 分发）；`mini-readiness.md` 已归档到 `.archive/docs/`（本地，gitignored）。当前源码工程在 [`v4/`](../v4/README.md)。

## 当前入口

- [接手基线摘要](../AGENTS.md)
- [架构总览](../standard/architecture.md)
- [目录标准](../standard/project-layout/index.md)
- [V4 工程入口](../v4/README.md)
- [V4 路线](../standard/roadmap.md)

## 当前状态

- V3 已正式收官，负责人决定见 [D019](core-log/decisions/D019-close.md)；相关历史材料在 `.archive/versions/v3`（本地归档）。
- V4 方向已确认（[D020](core-log/decisions/D020-v4.md)），源码工程在 `v4/`，尚未启动 V4 求解。

## 证据与版本

- [版本状态](VERSION.md)
- [核心日志索引](core-log/README.md)
- [history.md](history.md) 与 [Mini-feedback.md](Mini-feedback.md) 作为历史证据保留；引用它们的 core-log 条目见 [002-transfer](core-log/entries/002-transfer.md) 与 [005-recovery](core-log/entries/005-recovery.md)。

## 评估

- [Peri Swarm 与 V4 技术基础评估](v4-foundation-review-20261210.md)

## 验证

在仓库根运行：

```sh
bash v4/src/tools/check-all.sh
```

该脚本离线运行，覆盖核心日志检查、`npm run typecheck` 与 `npm test`。它不运行仓库级链接检查，历史链接可能仍失效；新增或更新的链接需人工确认目标存在。

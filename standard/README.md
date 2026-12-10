# 项目标准

本目录保存项目的权威标准，供维护者和实现者查阅。标准写要求，`v4/`、`research/`、`docs/` 与 `.archive/` 记录实际发生的事，两边分开，不互相替代。

## 现行标准

| 文件 | 内容 | 状态 |
|---|---|---|
| [architecture.md](architecture.md) | 多智能体数学课题架构与 Docker 配合 | 参考 |
| [multi-agent-roles.md](multi-agent-roles.md) | V4 共同创造设计参考：设计问题、架构、子版本、指标与边界 | 参考 |
| [roadmap.md](roadmap.md) | Math Agents 实验架构版本路线图：V1→V4 与 V4.1–V4.4 的示意分支、状态与边界 | 参考 |
| [project-layout/index.md](project-layout/index.md) | 目录标准入口：通用约定、分文件索引、当前状态 | 生效 |

## 草案

| 文件 | 内容 | 状态 |
|---|---|---|
| [experiment-lifecycle.md](experiment-lifecycle.md) | 实验生命周期：干净环境 → 脚本 → swarm 完成 → 关闭 → 迁移到 `research/`；含 Docker 环境与 `.exp` 迁移 | 草案 |

`architecture.md` 写多智能体数学课题架构与 Docker 的配合，不定义目录标准。交付文件夹结构见 [delivery-layout.md](project-layout/delivery-layout.md)，目录约束以 [project-layout/index.md](project-layout/index.md) 为准。

`project-layout/` 当前分文件：

| 文件 | 覆盖范围 |
|---|---|
| [index.md](project-layout/index.md) | 入口与通用约定 |
| [delivery-layout.md](project-layout/delivery-layout.md) | 新 case 交付文件夹结构（v2） |
| [docs.md](project-layout/docs.md) | `docs/` |
| [platform.md](project-layout/platform.md) | `platform/`（归档参考） |
| [research.md](project-layout/research.md) | `research/` |
| [v4.md](project-layout/v4.md) | `v4/` 标准单工程 |
| [versions.md](project-layout/versions.md) | `versions/`（归档参考） |
| [workspace.md](project-layout/workspace.md) | `workspace/` |

根级当前没有 `platform/` 和 `versions/`，两者的原文在 `.archive/platform` 和 `.archive/versions`（本地，gitignored），对应分文件只描述旧布局，当前源码工程见 [v4.md](project-layout/v4.md)。需要旧布局时从这两处取原文。

只有需要单独展开的顶层目录才建分文件，未列出的目录由入口的通用约定覆盖。

## 维护规则

- 修改标准前先读 [`AGENTS.md`](../AGENTS.md) 与相关实验记录，确认没有与交接基线冲突。
- 标准变更要同步更新 `.claude/skills/clean-up-folder` 的引用和审计器规则，两边保持同一套规则。
- 修改后至少运行：

  ```sh
  node .claude/skills/clean-up-folder/scripts/audit-layout.ts --strict
  node v4/src/tools/check-links.ts
  ```

- 标准描述目录与流程，不包含题目答案、私有参考、凭据或未脱敏系统消息。
- 标准不能替代 `AGENTS.md` 的换题、盲测、成本与归因要求。

## 本目录不放的内容

- 不放实验档案、原始回合、判分结果或看板产物。
- 不放一次性脚本，可执行工具放在 `v4/` 或 case 的 `tools/`。
- 不记录单次实验结论，结论留在对应的 `research/<NN>/REPORT.md`。

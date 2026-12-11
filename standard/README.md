# 项目标准

本目录保存项目的权威标准，供维护者和实现者查阅。标准写要求，`v4/`、`research/`、`docs/` 与 `.archive/` 记录实际发生的事，两边分开，不互相替代。

## 现行标准

| 文件 | 内容 | 状态 |
|---|---|---|
| [architecture.md](architecture.md) | 多智能体数学课题架构与 Docker 配合 | 参考 |
| [multi-agent-roles.md](multi-agent-roles.md) | V4 共同创造设计参考：设计问题、架构、子版本、指标与边界 | 参考 |
| [roadmap.md](roadmap.md) | Math Agents 实验架构版本路线图：V1→V4 与 V4.1–V4.4 的示意分支、状态与边界 | 参考 |
| [project-layout/index.md](project-layout/index.md) | 完整目录树与文件夹用途 | 生效 |

## 草案

| 文件 | 内容 | 状态 |
|---|---|---|
| [experiment-lifecycle.md](experiment-lifecycle.md) | 实验生命周期：干净环境 → 脚本 → swarm 完成 → 关闭 → 迁移到 `research/`；含 Docker 环境与 `.exp` 迁移 | 草案 |

`architecture.md` 写多智能体数学课题架构与 Docker 的配合，不定义目录标准。完整目录结构与交付位置以 [project-layout/index.md](project-layout/index.md) 为准。

`project-layout/` 只维护 `index.md`，仓库、源码、案例档案和本地工作区统一放在一棵目录树中，避免分文件重复定义。

## 维护规则

- 修改标准前先读 [`AGENTS.md`](../AGENTS.md) 与相关实验记录，确认没有与交接基线冲突。
- 修改后运行：

  ```sh
  bash v4/src/tools/check-all.sh
  ```

- 标准描述目录与流程，不包含题目答案、私有参考、凭据或未脱敏系统消息。
- 标准不能替代 `AGENTS.md` 的换题、盲测、成本与归因要求。

## 本目录不放的内容

- 不放实验档案、原始回合、判分结果或看板产物。
- 不放一次性脚本，可执行工具放在 `v4/` 或 case 的 `tools/`。
- 不记录单次实验结论，结论留在对应的 `research/<NN>/REPORT.md`。

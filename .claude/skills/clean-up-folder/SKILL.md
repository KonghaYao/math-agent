---
name: clean-up-folder
description: 整理并规范化本项目的目录结构，重点是 research 编号目录的实验档案：审计根级白名单、tools/data/artifacts/logs 分区、命名、冻结清单与缺失契约；生成可回滚的清理计划；创建合规的新 case 骨架。只要用户提到 research 目录乱、目录规范、整理文件夹、清理 junk 或空目录、新建实验目录、迁移脚本或生成 JSON、命名规范化，就应使用本 skill，即使没有明确说“目录规范”。
---

# Clean Up Folder

把目录整理当成一次可审计变更：先只读审计，再生成计划，经确认后执行，最后留下 manifest 与迁移记录。`research/` 是证据档案，最贵的错误不是没整理干净，而是破坏封存文件、原始回执或复验路径。

## 先读

1. 项目标准 [`standard/project-layout/index.md`](../../../standard/project-layout/index.md)：入口与通用约定；按顶层目录的分文件在同一目录下（`research.md`、`versions.md` 等）。
2. 仓库根 [`AGENTS.md`](../../../AGENTS.md)：换题、盲测、成本与汇报规则。目录规范不替代这些判据。

## 核心原则

- **证据层只追加**：`runs/`、`selected/`、`audit/`、`shared/`、`public/`、`private/` 不改写、不重命名、不“整理内容”。
- **根级只放契约与入口**：其余文件进 `data/`、`artifacts/`、`logs/`、`tools/`、`archive/`。
- **派生层可重建**：`reports/`、`data/`、`artifacts/`、`logs/` 由脚本生成，但生成脚本和输入必须可追溯。
- **冻结优先**：`freeze.json` / `freeze.sha256` 覆盖的文件不移动。确需迁移时，同步更新清单、README、脚本与报告，并写迁移记录。
- **默认 dry-run**：`cleanup.ts apply/undo` 与 `new-research-case.ts` 只有加 `--yes` 才写入。
- **不改写历史**：`26`–`28` 是只读历史例外；`29`–`36` 已补 README；`37` 已按本规范迁移。
- **不自动提交**：不执行 `git add`、`git commit`、`git push`。迁移后让负责人检查 `git status`。

## 命令

从仓库根运行。审计与新 case 生成器不依赖第三方包，Node 22+ 可直接运行 TypeScript。

```sh
# 规范审计（只读）
node .claude/skills/clean-up-folder/scripts/audit-layout.ts
node .claude/skills/clean-up-folder/scripts/audit-layout.ts --case 37
node .claude/skills/clean-up-folder/scripts/audit-layout.ts --json
node .claude/skills/clean-up-folder/scripts/audit-layout.ts --strict

# 新 case 骨架（默认 dry-run）
node .claude/skills/clean-up-folder/scripts/new-research-case.ts 38 --title "题目简称"
node .claude/skills/clean-up-folder/scripts/new-research-case.ts 38 --title "题目简称" --yes

# 通用清理：扫描 → 计划 → 执行 → 回滚
node .claude/skills/clean-up-folder/scripts/cleanup.ts scan .
node .claude/skills/clean-up-folder/scripts/cleanup.ts plan . --print
node .claude/skills/clean-up-folder/scripts/cleanup.ts apply .cleanup/plans/<stamp>.json --yes
node .claude/skills/clean-up-folder/scripts/cleanup.ts undo .cleanup/manifests/<stamp>.json --yes
node .claude/skills/clean-up-folder/scripts/cleanup.ts verify .cleanup/manifests/<stamp>.json
```

`cleanup.ts` 的默认安全策略：

- `.DS_Store`、编辑器交换文件、`*.bak`、`*.tmp` 等 junk 与明确的未跟踪副本移入 `.cleanup/trash/`，不删除。
- 未跟踪文件的命名规范化；tracked 文件默认只报告，`--include-tracked` 才改名。
- 代码与配置文件不改名，避免破坏导入。
- 重复内容默认只报告，`--dedupe` 才清理未跟踪重复组。
- 空目录计划删除，执行前在计划里逐项可见。
- 不跟随符号链接，不进入 `.git`、`node_modules`、`.cleanup` 等受保护目录。

`research/` 有大量 tracked 证据文件。对 `research` 运行时先用 `scan`/`plan`，确认 tracked 文件只在报告里，不会被移动；`apply --yes` 前仍需负责人确认计划。

## 工作流

### 1. 审计

运行 `audit-layout.ts`。它会区分：

- `ok`：根级只在白名单内，必需契约与目录齐全。
- `fail`：非历史案例有缺失或错位。`--strict` 时退出码为 1。
- `legacy`：`26`–`28`，只报告不强制。

向负责人报告时，按 case 列出偏差、建议目标目录，以及是否被 freeze 覆盖。不要直接开始移动。

### 2. 制定计划

- 规范偏差：`audit-layout.ts` 已给出建议路径；迁移动作需要人工写成清单。
- 文件级清理：运行 `cleanup.ts plan <dir> --print`，检查 `actions`、`review`、`skipped`。
- 计划必须说明每个动作的“为什么”和“是否可回滚”。不要为了整齐而移动证据。

### 3. 确认

执行前把以下内容展示给负责人：

- 将移动或改名的文件，按 `kind` 分组；
- 需要人工决定的 `review` 项；
- 被跳过或保护的文件；
- 对 `freeze`、README、脚本导入、报告链接的影响；
- 回滚命令。

负责人明确同意后才加 `--yes`。

### 4. 执行

优先使用脚本和 manifest；手工迁移时同步写迁移记录。不要删除文件：junk 与副本进 `.cleanup/trash/` 或 `archive/`。

### 5. 验证

- 重跑 `audit-layout.ts --strict`。
- 运行迁移涉及的轻量脚本（如 `tools/board.ts`、`tools/settle.ts`、`tools/credit.ts`），比较输出是否只包含预期的路径变化。
- 有 `freeze.sha256` 时运行 `shasum -a 256 -c <case>/freeze.sha256`（在 `research/` 目录运行，保持清单中的相对路径）。
- 运行 `git status`，确认只有预期文件变化；不要自动提交。
- 对会重建 `reports/`、`data/ledger.json`、`data/lineage.json` 的脚本（`ledger.ts`、`lineage.ts`、全局 `recheck.ts`）保持谨慎：它们可能改写证据派生层，除非在副本中验证，否则不要在原档案运行。

### 6. 记录

- 清理：`.cleanup/manifests/<stamp>.json`（脚本生成）。
- 迁移：`research/<NN>/data/migration-<YYYY-MM-DD>.json`，列出移动前后路径、脚本编辑、引用更新、freeze 变更与验证结果。
- 最终报告：说明改动、验证、剩余风险与未执行项。

## 迁移 case 的边界

迁移只对负责人明确授权的 case 执行。默认顺序：

1. `git status` 确认工作树干净或改动可辨认。
2. 记录迁移前状态（文件清单、关键脚本哈希）。
3. 移动：脚本 → `tools/`，机器可读 JSON → `data/`，日志 → `logs/`。不移动 `public/`、`private/`、`runs/`、`reports/`、`grades/`、`mini/`、`audit/`、`shared/`、`selected/`。
4. 改脚本：`process.chdir(path.resolve(import.meta.dirname, '..'))`；读写 `data/`；修正导入深度。
5. 改 README、REPORT 中的命令与数据路径。
6. 更新 `freeze.sha256` 中受影响条目的路径与哈希。
7. 写迁移记录。
8. 验证并报告。

不要在迁移中“顺便”重写证明、报告或研究结论。目录迁移只改位置与路径引用。

## 规则速查

| 项 | 规则 |
|---|---|
| 根级文件 | 白名单：README、REPORT、PLAN、protocol、topic-review、CHAIN、milestones、review-decision、novelty、registration、freeze、findings、diagnosis、attribution、discrimination、choice |
| 根级目录 | public、private、runs、reports、grades、mini、first、audit、shared、selected、data、tools、artifacts、logs、archive，以及实验特有的 recovery、assemblies、removal、diagnostic、feedback |
| 生成 JSON | `data/`；展示 HTML/PNG/PDF/截图 `artifacts/`；日志 `logs/`；脚本 `tools/` |
| 命名 | 小写 kebab-case；入口文档 README/REPORT/PLAN/CHAIN 大写；回合两位数字 |
| 证据 | runs/selected/audit/shared 只追加；public 不含答案；private 含答案 |
| 冻结 | 结算后 freeze 覆盖文件不移动；迁移必须更新清单并记录 |

## 报告结构

给负责人的报告至少包含：

1. 运行底座与环境（Node、Git、是否在副本中）。
2. 审计范围与结果：ok / fail / legacy 计数，逐 case 偏差。
3. 计划与实际执行：移动、改名、删除空目录、复核项、跳过项。
4. 引用更新：README、REPORT、脚本导入、freeze 清单。
5. 验证命令与结果；未执行的验证及原因。
6. 回滚方式与 manifest / 迁移记录路径。
7. 剩余风险与需要负责人决定的事项。

## 边界

- 不判断研究结论、不评价证明正确性、不修改评分。
- 不把历史例外当作新实验可以复制的先例。
- 不替代 `AGENTS.md` 的换题、盲测、成本与归因要求。
- 不自动提交，不重写历史提交。
- 不删除证据文件；确需清理时只进 trash 或 archive，并保留 manifest。

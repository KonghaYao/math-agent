# Math Agents

Peri Swarm Mini 承载会话、投递与多 Agent 任务的数学研究项目。正式底座限 Mini，使用 TypeScript 与 Lean。当前仓库是 2026-12-08 交接基线的主题化整理版。

## 当前状态

- **V3 已正式收官**：9 道题、191 个实验上下文、282 个核对回合；隔离单人同样 9/9 完成。结论是架构能容纳犯错、传播、自纠与复用，不能据此宣称多人有稳定净增益。见 [V3 收官](versions/v3/CLOSE.md)。
- **V4 方向已确认、参数未冻结**：主问题是在同模型、同工具、同总资源上限下，协作能否稳定多解出强单人未解的题。四个子版本仍是建议，未启动 V4 求解或付费任务。见 [D020](docs/core-log/decisions/D020-v4.md) 与 [014](docs/core-log/entries/014-frontier.md)。
- **V4 源码工程在 `v4/`**：根级标准单工程已就位；`platform/`、`versions/` 已归档到 `.archive/`（本地、不入 Git）。见 [v4/README.md](v4/README.md)。
- **Case 37 是最值得复盘的案例**：自由组撤回 52 点候选，130 点反例经 Lean 与双审通过。见 [Case 37 报告](research/37/REPORT.md) 与 [过程审计](research/37/audit/process.md)。

## 目录树

```text
math/
|-- README.md                    # 项目入口与本目录树
|-- AGENTS.md                    # 实验规则、接手基线摘要与运行边界
|-- standard/                    # 项目标准与当前架构总览
|   |-- architecture.md          # 多智能体数学课题架构与交付/Docker 约定
|   |-- README.md                # 标准维护规则
|   `-- project-layout/          # 目录标准入口 project-layout/index.md
|-- v4/                          # V4 标准单工程源码
|   |-- README.md                # 工程入口、依赖与命令
|   |-- src/                     # lab / mini / verify / runtime / tools / ui
|   |-- tests/                   # lab / mini / verify / runtime / tools
|   |-- docs/                    # V4 设计与路线
|   |-- experiment/              # 单容器实验环境
|   |-- fixtures/                # 回放与测试夹具
|   |-- scripts/                 # 预留薄入口
|   |-- package.json             # npm 脚本与依赖
|   `-- tsconfig.json            # typecheck 配置
|-- research/                    # 新实验；旧课题 26–37 已归档到 .archive（本地，gitignored）
|-- docs/                        # 项目文档
|   |-- README.md                # 项目入口、当前状态与验证
|   |-- VERSION.md               # 各代际版本状态
|   |-- history.md               # 历史证据（core-log 引用）
|   |-- Mini-feedback.md         # 历史证据（core-log 引用）
|   `-- core-log/                # 核心日志与共同决策
|       |-- README.md            # 自动生成的索引与单文件阅读版
|       |-- CHARTER.md           # 记录规范
|       |-- CURRENT.md           # 当前结论摘要
|       |-- TEMPLATE.md          # 代际条目模板
|       |-- DECISION-TEMPLATE.md # 共同决策模板
|       |-- decisions/           # D001–D020 负责人决定与共同决策
|       `-- entries/             # 001–014 代际认识
|-- workspace/                   # 新研究线工作区（目标与授权由负责人指定）
|   |-- README.md                # 工作区约定
|   |-- notes/                   # 研究笔记
|   `-- runs/                    # 新运行产物
`-- .claude/                     # 清理与目录审计技能
    `-- skills/
        `-- clean-up-folder/     # 目录标准审计与 case 骨架生成
```

案例公共子目录：`public/` 只放可投递题面，`private/` 放含答案材料，`runs/` 保存逐席回合与回执，`reviews/` 保存审查原文，`reports/` 保存逐阶段与逐席报告，`audit/` 保存不回流的主持复算，`selected/` 保存正式交卷。并非每个案例都有全部子目录。完整目录标准见 [standard/project-layout/index.md](standard/project-layout/index.md)。

## 验证

在仓库根执行：

```sh
bash v4/src/tools/check-all.sh
```

该脚本离线运行，覆盖核心日志检查、`npm run typecheck` 与 `npm test`。当前基线 32 项通过、5 项跳过（缺 Lean）、0 项失败；不触发新模型推理或 Lean 编译。Lean 单向复验需另装 Lean 4.24.0。仓库级 `check-links.ts` 仍可能因旧课题与旧代码已归档而失败；新增或更新的链接必须人工确认目标存在。

## 基线

- 交接基线提交：`a80f27196791abe0abac08813f85643c15fb5b68`
- 交接标签：`v4-direction-handoff-01`
- 原始分支：`v23-research`；归档分支：`archive/master`
- 主题化整理提交在 `handoff/local` 上，父提交为上述基线。标签仍指向原基线，可在 `git worktree` 或单独克隆中恢复重构前布局。
- `research/previous`（23–25 完整档案与旧工具快照）已从当前树移除；需要时从基线 `a80f271` 恢复。交接包内容已并入 [AGENTS.md](AGENTS.md)，原始 zip 在桌面，Git 历史提交 `c1815b0` 保留便读副本。

## 边界

- V4 源码工程在 `v4/`；`platform/`、`versions/` 已归档到 `.archive/`（本地、不入 Git）。
- 这是历史研究仓，**不要在本仓启动 Mini manager**；实跑需按 [V3 运行说明](versions/v3/runtime/README.md) 新建独立运行目录。
- 旧题只允许回放或技术复验，不能作为新盲测样本；不得向盲组泄露历史证明、参考来源或评分目标。
- 仓内不含账户密钥、模型、Mini 二进制或 Lean 安装包；不继承旧费用与外发授权。
- 历史文档中的命令与路径若仍按重构前布局书写，以交接标签中的版本为准；导航链接已按新布局更新。

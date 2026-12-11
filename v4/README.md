# math-v4 · 源码工程（第二阶段）

这是 V4.x 的标准单工程：只保留最新 V4.x 代码本体与通用 Case 28–37 控制器。旧目录整体归档到 `.archive/`；relay、Codex 宿主派发与 Case 37 研究数据不在 v4 核心。本轮不提交 Git。

- 归档源：`.archive/platform/`、`.archive/versions/v3/`、`.archive/versions/v4/`
- 根级 `platform/` 与 `versions/` 已移除
- `.archive/` 由根目录 `.gitignore` 忽略

## 结构

```text
v4/
├── src/
│   ├── lab/coop/  V4 协作流程（席位、材料、主张、共创、分叉、结算、审计）
│   ├── mini/src/  Mini 传输客户端
│   ├── verify/    Lean 4.24.0 审计与公共检查
│   └── tools/     核心日志与自检脚本
├── tests/         lab / mini / tools
├── tools/         有限性检查工具
├── experiment/    单容器实验环境（Dockerfile、entrypoint、smoke）
└── scripts/       Case 28–37 通用控制器与薄入口
```

## 前置

- **Node.js 22+**。工程使用 TypeScript 源码直接运行；建议 Node 22.18+，以启用默认类型剥离。
- **Lean 4.24.0（可选）**。检查器默认查找仓库根下的 `tmp/lean-4.24.0-linux/bin/lean`，也可用 `LEAN` 指向绝对路径。缺少 Lean 时，真实编译用例会跳过，其余静态检查仍运行。
- **npm**。仅用于安装 `openai` 与可选的 typecheck 依赖。

## 命令

```sh
cd v4
npm install                 # 安装 openai 7.71.0；生成 package-lock.json
npm test                    # node --test tests/lab tests/mini tests/tools
npm run typecheck           # 可选：tsc --noEmit
npm run check               # 核心日志索引检查
bash src/tools/check-all.sh # v4 自检：仓库根 core-log check + typecheck + test
```

`bash src/tools/check-all.sh` 不读取 `research/37`、`versions/v3` 或归档数据；它从仓库根运行 `node v4/src/tools/core-log.ts check`，再在 `v4/` 内运行 `npm run typecheck && npm test`。

## 依赖

运行时依赖只有 `openai@7.71.0`，通过 npm 安装，不复制 `node_modules` 或 `vendor`。`src/mini/src/transport.ts` 保留原 OpenAI SDK 实现及既有 headers、状态码/契约头检查、超时与错误语义。

`devDependencies` 只有 `typescript` 与 `@types/node`，用于可选的 typecheck。`node_modules/` 已被 `v4/.gitignore` 忽略。

## 已移植

- `lab/coop`：`audit.ts claims.ts cocreate.ts demand.ts fork.ts materials.ts seats.ts settle.ts`
- `mini`：`src/transport.ts`
- `verify`：`Audit.lean AuditCase.lean AuditDecision.lean common.ts`
- `tools`：`check-all.sh core-log.ts`
- `scripts`：`run-v4-case.ts`（Case 28–37 通用控制器）、`case-gate.ts`、`lean-audit.ts`、`report-v4-sweep.ts`、`seat-mcp.ts`、`target-case.ts`、`sweep-v4.sh`
- `experiment`：`Dockerfile`、`Dockerfile.sweep`、`entrypoint.sh`、`smoke.ts`、`README.md`（单容器正式路径）

`scripts/run-v4-case.ts` 是 Case 28–37 唯一的 full 控制器；entrypoint 的 full 模式要求 `EXPERIMENT_V4_SWEEP=1`，smoke 模式保留单轮文件读取与可选的通用 V4 h1 轮。

## 未移植/遗留

### 已删除的 relay/历史入口

源文件仍保留在 `.archive/`，未复制回 v4：

- `lab`：`client.sh`、`launch.sh`、`run.ts`、`receipt.ts`、`fault.ts`、`worker.md`
- `runtime`：`manager.ts`、`worker.ts`、`server.sh`、`test-restart.sh`
- `tools`：`native.ts`、`recover.ts`、`replay.md`、`flow.ts`、`summary.ts`、`evidence.ts`
- `mini`：`pack.ts`

### 已删除的看板管线

看板管线已删除，不在当前核心；源文件仍保留在 `.archive/`，未复制回 v4：

- `platform/ui/build.ts`、`versions/v4/review.template.html`：看板构建与审查模板
- `platform/tools/report.ts`：dashboard snapshot 生成
- `platform/lab/report.ts`：看板/阶段报告生成管线（含 `story.json`、`overview.json` 与 ui 构建调用）

### 其他未移植

- `platform/mini/install-offline.ts`、`node_modules`、`vendor`、原 `package.json`/`package-lock.json`
- 27/28 历史脚本（归档）：`audit28`、`blind28`、`classification28`、`direction28`、`dispatch28`、`feedback28`、`gate28`、`impact28`、`lineage28`、`negation28`、`outcomes28`、`overview27`、`overview28`、`proof28`、`run28`、`sign27`、`strong28`、`summary28`、`types28`、`reviews28.sh`、`launch28.sh`、`goal28.txt`
- `platform/tools` 的 `Audit28.lean`、`Direction28.lean`、`check28.ts`、`brief.ts`、`paths.ts`（归档）
- `platform/ui/screens.ts`（依赖 playwright / pdf-lib，归档）
- `versions/v4/build.ts`（依赖 pandoc 与 V3/37 数据，归档）

## 路径修正

- `tools/core-log.ts`：仓库根/`tmp` 解析按 `v4/src/tools` 深度改为 `../../..`；对本地证据链接增加 `.archive/` 回退解析。
- `Dockerfile` 与 experiment README 的入口路径改为 `v4/experiment/entrypoint.sh`。

## 测试结果

`npm test`：74 项，70 通过，4 跳过，0 失败。缺少 Lean 4.24.0 时，`tests/tools/decision37.test.ts` 的 3 个 Lean 用例与 `tests/tools/v4case.test.ts` 的 1 个真实编译用例按 `skip` 处理；其余静态与 fake-transport 用例仍运行。安装 Lean 后这些跳过用例会执行。

`npm run typecheck`、`npm run check`、`bash src/tools/check-all.sh` 通过。测试目录保留 9 个测试文件；剪枝删除 11 个 legacy case/模块测试（case27/case28/check/verify/runtime/lab/mini），未伪造结果。

## 与标准的关系

本工程是运行与复验实现，不替代项目标准：

- 架构标准：`standard/architecture.md`
- 目录与交付布局：`standard/project-layout/index.md`

历史设计稿已随本轮剪枝删除；项目标准见上。

## Experiment 环境

`v4/experiment/` 是单容器正式路径，基于官方 Mini 镜像；构建与启动方式见 [v4/experiment/README.md](experiment/README.md)。

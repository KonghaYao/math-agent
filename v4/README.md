# math-v4 · 源码工程（第二阶段）

这是 V4 的标准单工程：只保留核心复验、离线回放与工具源码。旧目录整体归档到 `.archive/`；relay、Codex 宿主派发与 Case 37 研究数据不在 v4 核心。本轮不提交 Git。

- 归档源：`.archive/platform/`、`.archive/versions/v3/`、`.archive/versions/v4/`
- 根级 `platform/` 与 `versions/` 已移除
- `.archive/` 由根目录 `.gitignore` 忽略

## 结构

```text
v4/
├── src/
│   ├── lab/       研究流程、准入、审计、反馈、图与预检（不含 relay 派发）
│   ├── mini/      Mini 客户端、评分与离线复算
│   ├── verify/    Lean 4.24.0 检查器、评分与审计
│   ├── runtime/   离线回放与恢复纯函数
│   └── tools/     核心日志、检查、记录与回放工具
├── tests/         lab / mini / verify / runtime / tools
├── fixtures/      runtime 重放与 restart 证据；mini 测试题面
├── experiment/    单容器实验环境（Dockerfile、entrypoint、smoke）
├── docs/          V4 设计、路线图与调查材料（历史文档）
└── scripts/       预留薄入口
```

## 前置

- **Node.js 22+**。工程使用 TypeScript 源码直接运行；建议 Node 22.18+，以启用默认类型剥离。
- **Lean 4.24.0（可选）**。检查器默认查找仓库根下的 `tmp/lean-4.24.0-linux/bin/lean`，也可用 `LEAN` 指向绝对路径。缺少 Lean 时，真实编译用例会跳过，其余静态检查仍运行。
- **npm**。仅用于安装 `openai` 与可选的 typecheck 依赖。

## 命令

```sh
cd v4
npm install                 # 安装 openai 7.71.0；生成 package-lock.json
node src/index.ts           # 打印工程入口信息
npm test                    # node --test tests/lab tests/mini tests/verify tests/runtime tests/tools
npm run typecheck           # 可选：tsc --noEmit
npm run check               # 核心日志索引检查
bash src/tools/check-all.sh # v4 自检：仓库根 core-log check + typecheck + test
```

`bash src/tools/check-all.sh` 不读取 `research/37`、`versions/v3` 或归档数据；它从仓库根运行 `node v4/src/tools/core-log.ts check`，再在 `v4/` 内运行 `npm run typecheck && npm test`。它不运行 `check-links.ts`；仓库级旧链接仍有失效，不能据此声称链接检查通过。

## 依赖

运行时依赖只有 `openai@7.71.0`，通过 npm 安装，不复制 `node_modules` 或 `vendor`。`src/mini/src/live.ts` 与 `src/mini/src/transport.ts` 保留原 OpenAI SDK 实现及既有 headers、状态码/契约头检查、超时与错误语义。

`devDependencies` 只有 `typescript` 与 `@types/node`，用于可选的 typecheck。`node_modules/` 已被 `v4/.gitignore` 忽略。

## 已移植

- `lab`：`admit.ts audit.ts feedback.ts fresh.ts graph.ts guard.ts impact.ts interfaces.ts preflight.ts prepare.ts snapshots.ts wave.ts`
- `mini`：`cli.ts replay.ts score.ts src/live.ts src/transport.ts`
- `verify`：`Audit.lean check.ts common.ts grade.ts README.md`
- `runtime`：`recovery.ts replay.ts README.md`
- `tools`：`check-all.sh check-links.ts check.ts core-log.ts record.ts replay.ts`
- `experiment`：`Dockerfile`、`entrypoint.sh`、`smoke.ts`、`README.md`（单容器正式路径）

direct Mini runner 尚未实现；当前核心是 Mini 客户端、离线回放、验收检查与工具。`lab/prepare.ts`、`lab/wave.ts` 保留为历史编排源码，但其 pack 派发入口随 `lab/run.ts` 归档，运行时会显式报错，不会恢复 relay。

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

- `tools/check.ts`、`tools/check-links.ts`、`tools/core-log.ts`、`tools/replay.ts`：仓库根/`tmp` 解析按 `v4/src/tools` 深度改为 `../../..`。`core-log.ts` 对本地证据链接增加 `.archive/` 回退解析。
- `tools/check.ts` 的 `Audit.lean` 改从 `../verify/Audit.lean` 读取。
- mini 的测试题面路径改为 `v4/fixtures/mini/26/public`；测试导入按 `tests/<area>` 深度调整。
- `Dockerfile` 与 experiment README 的入口路径改为 `v4/experiment/entrypoint.sh`。
- `lab/prepare.ts`、`lab/wave.ts` 的 pack 子进程入口改为显式归档提示，避免调用已删除的 `lab/run.ts`。

## 测试结果

`npm test`：37 项，32 通过，5 跳过，0 失败。缺少 Lean 4.24.0 时，`tests/verify/verify.test.ts` 的 4 个真实编译用例和 `tests/tools/check.test.ts` 的 1 个回归用例按 `skip` 处理；纯语法筛选与静态 fail-closed 用例仍运行。安装 Lean 后这些跳过用例会执行。

`npm run typecheck`、`npm run check`、`bash src/tools/check-all.sh` 通过。未删除测试，未伪造结果。

## 与标准的关系

本工程是运行与复验实现，不替代项目标准：

- 架构标准：`standard/architecture.md`
- 交付布局：`standard/project-layout/delivery-layout.md`
- 目录规范：`standard/project-layout/`

`v4/docs/` 保留 V4 设计稿、路线图与调查材料；其顶部说明已注明以标准目录为准。

## Experiment 环境

`v4/experiment/` 是单容器正式路径，基于官方 Mini 镜像；构建与启动方式见 [v4/experiment/README.md](experiment/README.md)。

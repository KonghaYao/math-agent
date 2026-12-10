# 实验生命周期

- 状态：草案
- 版本：0.1
- 日期：2026-12-09
- 关联：[architecture.md](architecture.md)、[research/ 规范](project-layout/research.md)、[v4/experiment](../v4/experiment/README.md)

本文写一轮实验从初始化干净环境到迁移证据的完整生命周期，供项目维护者和操作者使用。

## 定义

**一轮实验包括初始化干净环境、执行 Exp 脚本、Swarm agents 完成和关闭环境。** 一轮实验只对应一个 `.exp/<exp-id>/` 本地目录。

原始产物只写本地 `.exp/<exp-id>/`（gitignored），必要证据和报告按 layout v2 迁移到 `research/<NN>/` 的阶段目录，`REPORT.md` 留在 `research/<NN>/` 根级。迁移只复制必要证据，原始产物留在本地。

```mermaid
flowchart LR
  A[初始化干净环境] --> B[执行 Exp 脚本]
  B --> C[Swarm agents 完成]
  C --> D[关闭环境]
  D --> E[迁移必要文件/报告]
  E --> F[research/&lt;NN&gt;/]
  A -.-> L[".exp/&lt;exp-id&gt;/（本地，不入 Git）"]
  B -.-> L
  C -.-> L
  D -.-> L
```

## 阶段与门

| 阶段 | 做什么 | 完成条件 | 产物 |
|---|---|---|---|
| init | 新建 `.exp/<id>/`；启动 `v4/experiment/`；新容器/新数据库/新工作区 | 容器健康、pgboxdb 与 Mini ready；无上轮残留 | `.exp/<id>/meta.json`、`.exp/<id>/run.sh`（本地） |
| run | 执行 Exp 脚本，派发 swarm 任务 | 脚本退出 0；所有 seat/task 有终态回执 | `.exp/<id>/runs/`、`.exp/<id>/logs/`（本地目录，不是 `research/` 根级路径） |
| complete | 收集回执、候选与产物 | 无 pending；记录结束时间与状态 | `.exp/<id>/artifacts/`（本地） |
| close | 停 Mini/pgboxdb，删容器 | 无监听、无残留进程；`meta.json` 标记 closed | `.exp/<id>/` |
| migrate | 按 layout v2 迁移证据层、契约层与报告 | 迁移记录、人工核对与链接检查通过；v2 审计自动化待适配 | `research/<NN>/`（layout v2） |

run 阶段必须在派发前冻结臂配置（席位、回合/检查/墙钟预算、选择者、检查执行位置、材料拓扑与 tie-break），写入 `meta.json`/`PLAN.md`，派发后不得改动，需要变更时停止本轮并重新登记。

执行完成不等于数学成功，只有完整原命题通过 Lean、机械 gate 和每臂两票语义审查才算解题成功。完整验收口径见 [architecture.md](architecture.md)。

## 本地目录

```mermaid
flowchart TB
  subgraph L[".exp/&lt;exp-id&gt;/（本地，gitignored）"]
    M[meta.json]
    S[run.sh]
    REP[REPORT.md]
    RE[reports/]
    R[runs/]
    SE[selected/]
    AU[audit/]
    SH[shared/]
    G[logs/]
    W[work/]
    P[artifacts/]
    D[postgres/ 可选]
  end
  subgraph A["research/&lt;NN&gt;/（入库，layout v2）"]
    RP[REPORT.md]
    RO[04-output/reports/]
    RR[02-run/runs/]
    RSE[03-review/selected/]
    RA[03-review/audit/]
    RSH[02-run/shared/]
    RCT[04-output/artifacts/]
    RD[04-output/data/migration-*.json]
  end
  M -.->|摘要| RD
  REP --> RP
  RE --> RO
  R --> RR
  SE --> RSE
  AU --> RA
  SH --> RSH
  P -.->|按需| RCT
  G -.->|不迁移| X[不迁移]
  W -.->|不迁移| X
  D -.->|不迁移| X
```

`meta.json` 至少记录：commit、镜像 tag/digest、`run.sh` 哈希、开始/结束时间、case 编号、预算和实际用量、结束状态。`run.sh` 启动后不可改，密钥只从环境变量或本地 secret 注入，不写入 `.exp/` 和 `research/`。

## 迁移规则

| 从 `.exp/<id>/` | 到 `research/<NN>/` | 说明 |
|---|---|---|
| `REPORT.md` | 根级 `REPORT.md` | 最终报告留在根级 |
| `reports/` | `04-output/reports/` | 逐席报告与人读索引 |
| `runs/` | `02-run/runs/` | 原始回执、回答、wire；只追加不改写 |
| `selected/` | `03-review/selected/` | 选交、gate 与审查绑定 |
| `audit/` | `03-review/audit/` | 独立复算与审查证据；不回流研究分支 |
| `shared/` | `02-run/shared/` | 组内授权共享材料 |
| `meta.json` 摘要 | `04-output/data/migration-<YYYY-MM-DD>.json` | 记录迁移范围、来源、commit、哈希 |
| `artifacts/` | `04-output/artifacts/` | 按需；展示产物是派生，不作为证据 |
| `logs/`、`work/`、`postgres/`、缓存 | 不迁移 | 本地回放材料；需要时留在 `.exp` |

迁移后按 [delivery-layout.md](project-layout/delivery-layout.md) 的人工核对清单检查根级白名单和阶段目录，并更新 `freeze.sha256` 和引用。当前 `audit-layout.ts` 只支持 v1 根级布局，v2 审计规则尚未实现，不要声称 v2 case 已通过 `--strict`，待 v2 审计适配后再补自动化。

```sh
node v4/src/tools/check-links.ts
bash v4/src/tools/check-all.sh
```

`check-all.sh` 覆盖核心日志检查、typecheck 和测试，不替代 v2 布局的人工核对。仓库级链接检查仍可能因归档材料失败，新增或更新的链接必须人工确认目标存在。`.exp/<id>/` 可以删除，删除前确认迁移已完成，并核对 `research/<NN>/` 的新增引用。

## 顺序

```mermaid
sequenceDiagram
  actor O as 操作员
  participant E as 干净环境
  participant S as Swarm agents
  participant L as .exp/&lt;id&gt;/
  participant R as research/&lt;NN&gt;/
  O->>E: 初始化（新容器/新卷）
  O->>E: 执行 run.sh
  E->>S: 派发任务
  S-->>L: 回执/日志/产物
  O->>E: 关闭环境
  O->>R: 按 layout v2 迁移证据与报告
```

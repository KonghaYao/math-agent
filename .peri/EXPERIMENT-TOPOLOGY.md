# Experiment Topology

- 状态：生效（2026-12-09）
- 约束来源：C13 / C14
- 目标：一个 Case 实验 = 一个 Docker 容器；容器内 Swarm、MCP、Lean、控制器全部自包含。宿主只负责挂载卷、启动/停止容器和读取产物。

## 单容器拓扑

```text
Host macOS
└── Docker container: math-exp-26
    ├── entrypoint: 启动 pgx/PostgreSQL 18
    ├── Peri Swarm Mini gateway (127.0.0.1:8080)
    ├── Mirage MCP file server (127.0.0.1:18081/mcp)
    ├── Lean 4.24.0 (/opt/lean)
    ├── controller: research/26 Case 26 33-role runner
    ├── case input: /workspace/case  (ro bind)
    ├── research output: /research/26 (rw bind)
    └── settings: /run/secrets/swarm_settings (ro)
```

## 宿主挂载

| 宿主 | 容器 | 模式 |
|---|---|---|
| `.archive/26/public` | `/workspace/case` | ro |
| `research/26` | `/research/26` | rw |
| `v4/.exp/dogfood-settings.json` | `/run/secrets/swarm_settings` | ro |
| `.archive/26`（controller 材料） | `/app/.archive/26` | ro |

## 容器内进程

1. `pgx` 启动 PostgreSQL 18，创建 `peri_session` 与 `peri_swarm_state`。
2. `node server.mjs` 启动 Mirage MCP，`FILES_ROOT=/workspace`，只读。
3. `peri-swarm --mini` 启动网关，`PERI_SWARM_BIND=127.0.0.1:8080`。
4. `node v4/scripts/dogfood-case26.ts` 启动控制器：
   - `PERI_SWARM_BASE_URL=http://127.0.0.1:8080/v1`
   - `PERI_MCP_FILES_URL=http://127.0.0.1:18081/mcp`
   - `MINI_FILE_MODE=1`
   - `DOGFOOD_OUT=/research/26`
5. 控制器完成后，entrypoint 停网关与 pgx，容器退出。

## 禁止

- 宿主控制器直接连网关。
- 独立 MCP 容器。
- `host.docker.internal` 跨容器访问 MCP。
- peri-sandbox / hosted environment。
- `.exp` 临时镜像作为实验运行环境。
- 宿主 Lean 作为 agent 环境。

## 产物

- 会话/items：容器内 PostgreSQL（临时；需要时由控制器归档）。
- `research/26/02-run/runs/`：控制器写的原始归档。
- `research/26/01-intake/`、`REPORT.md`、`case.json`、`freeze.sha256`：控制器/汇总生成。

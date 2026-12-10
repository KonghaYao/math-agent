# Active Constraints

用途：跨 compaction 的约束账本。每次会话恢复、每轮开始、每次派发或启动长任务前先读本文件；新增/撤销约束必须显式改这里，不能只留在对话里。

最后更新：2026-12-09

## 约束

| ID | 约束 | 来源/状态 |
|---|---|---|
| C01 | 优先使用项目已有规范与标准路径；禁止另建 `.exp` 临时镜像、临时 sandbox 或旁路实现。环境阻塞时停下报告，不自行发明基础设施。 | 用户多次纠正；生效 |
| C02 | 不引入 `peri-sandbox`，除非用户明确要求。文件读取不走 hosted sandbox。 | 用户明确质问；生效 |
| C03 | 文件系统优先：题面/材料放在 Docker 挂载卷，Mini agent 从卷读题；prompt 不内嵌完整题面。 | 用户设计决定；生效 |
| C04 | 文件 MCP 使用 `@struktoai/mirage-node` + 官方 `@modelcontextprotocol/sdk`，独立放在 `v4/mcp-filesystem`。不要退回裸 `fs` 实现。 | 用户指定；生效 |
| C05 | Case 26 完整流程含 recovery 全量：14 主求解 + 6 brief + R1 3 + R2 5 + 5 审查；产物写 `research/26/`。 | 用户选择；生效 |
| C06 | Lean 4.24.0 必须在 agent 的 Docker 环境内，不用宿主机 Lean 冒充。 | 用户明确；生效 |
| C07 | 底层镜像使用在线 `ghcr.io/konghayao/peri-swarm`，按 digest 锁定（当前 `sha256:4506c6fcca2bfc41ae39fb0b143161e15c095d3abbca8c566aadf48111602080`）；不要换成可变的 `:main`。 | 用户要求；生效 |
| C08 | 未明确要求不提交 Git；不 push；不改写已提交历史。 | 长期规则；生效 |
| C09 | 构建/测试成功必须以实际对象为准（镜像存在、`lean --version`、容器健康、文件落盘），不能把 `cmd \| tail` 的退出码当成功。 | 本次多次误报；生效 |
| C10 | 同一资源同一时间只允许一个 writer；后台任务未结算前不启动依赖它的写操作；不重复派发同一任务。 | multitask 资源规则；生效 |
| C11 | 全量 33 角色 run 只有在 MCP 文件读题链路验证通过、网关镜像/入口确认后才启动。 | 当前决策；生效 |
| C12 | compaction 后、每轮开始、每次派发前必须重读本文件；发现约束丢失时先记录并纠正，再继续。 | 用户要求；生效 |
| C13 | 一个实验对应一个 Docker 容器；Swarm 网关、MCP、Lean、控制器、实验数据与输出都在该容器内自行运行。宿主只负责挂载卷、启动/停止容器和查看结果。 | 用户明确纠正；生效 |
| C14 | 不再使用“网关容器 + 独立 MCP 容器 + 宿主控制器”的双容器拓扑；不再通过 `host.docker.internal` 跨容器访问 MCP。 | 用户明确纠正；生效 |
| C15 | 任务完成谓词 = 实际产物存在且验证通过（镜像 inspect、容器 healthy、`lean --version`、文件/测试）；`exit_code=0`、receipt、`tail` 输出不算完成。 | 独立审计；生效 |
| C16 | 禁止用 `cmd \| tail`/`cmd \| grep` 的退出码判断成功；使用 `bash -o pipefail` 或显式检查 `PIPESTATUS[0]`，并检查对象。 | 独立审计；生效 |
| C17 | 同一资源同一时间只允许一个 writer；派发前登记镜像 tag、容器名、端口、目录、模型会话与 pending task；bounded wait 后未结算不得启动依赖写操作。 | 独立审计；生效 |
| C18 | 派发 brief 固定包含 C01–C17 与 write set；写文件前重读既有规范文件，不用“就近可用路径”替代标准路径。 | 独立审计；生效 |
| C19 | 用户新指令与既有规范冲突时，先列出冲突与代价并让用户确认；不得用“能跑”静默覆盖 pinned digest/标准路径。 | 独立审计；生效 |

## Compact 事件记录

- 2026-12-09：独立审计确认本会话 **0 次 full compact**；3 次 micro 仅截断工具结果，用户/助手消息未丢。行为偏移主因是执行/流程，不是 compact。
- 旧反馈中的“compact 摘要丢失活动约束”判断已修正：`.peri/feedback/peri-compact-constraints.md`
- 处理：保留 C12；新增 C15–C19；后续以本文件为恢复源，不依赖对话记忆。

## 当前任务状态

- 旧双容器全量 run 已停止；`research/26` partial 归档到 `.archive/26-dogfood-partial/20261209-144337`。
- `math-lean-gateway`、`math-mcp-files` 已停止；不再使用双容器 + 宿主 controller。
- `bg-01a2598b`：fresh coder 正在实现单容器 `v4/experiment`（pgx + gateway + Mirage MCP + Lean + controller + smoke）。
- 单容器拓扑定义：`.peri/EXPERIMENT-TOPOLOGY.md`。
- `v4/mcp-filesystem`：Mirage + 官方 MCP SDK，12/12 通过；E2E 证据保留。
- `standard/project-layout/`：用户确认保持删除，不恢复。
- `math-env`：Lean 4.24.0 在 Docker 内；作为单容器基础镜像。
- 全量 33 角色 run：暂停，等单容器 smoke 通过后再决定。

## 恢复协议

1. compaction 后先读本文件，再读当前 Todo/任务回执。
2. 每次派发前核对：C01–C11 是否被新指令改变；write set 是否冲突。
3. 每次启动后台任务前记录：task id、owner、资源（端口/镜像/容器/volume/目录）。
4. 每次收到完成回执先验证实际对象，再标记完成。
5. 新约束或撤销约束必须更新本文件，不能只口头说。

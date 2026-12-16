# Math Agent v7 · 三层证明循环

本版在累计目录中新增一个入口。它沿用 v6 的三个有序证明模块、合并器和 Lean 检查器，复用仓库根目录的 v4 Mini 传输代码。原有实验、入口和评分保持原样。

## 证明失败后谁来改

```mermaid
flowchart TD
    P["冻结原题与预算"] --> S["隔离单席 S 和 S2 各自封卷"]
    S --> D["设计并检查三项义务"]
    D --> A["作者独立写稿"]
    A --> K{"局部试检"}
    K -->|"自修"| A
    K -->|"交稿"| B["封批、逐稿审查与合审"]
    B -->|"缺口与移交授权"| H{"新作者接单"}
    H -->|"接受"| A
    H -->|"拒绝"| X["保留证据并停止"]
    B -->|"接口异议"| R["提案、盲反审与独立批准"]
    R -->|"新图通过类型检查"| I["重开失效节点并复核留用稿"]
    I --> A
    R -->|"否决或有可行替代"| X
    B -->|"局部均通过"| M["合并、删参检查与整稿双审"]
    M -->|"整稿异议"| R
    M -->|"合格"| L["锁卷"]
    L --> F["独立编译、重放与三人终审"]
```

| 循环 | 触发和限制 | 必须保留的证据 |
| --- | --- | --- |
| 自修 | 试检失败后，作者请求 SELF。同次分派最多修改 selfRepairs 次。跨轮续写另计轮次和探针 | 原稿、诊断、新稿和同一声明摘要 |
| 接力 | 整轮提交后，原作者请求 TRANSFER。下一轮接收者先表态，接受后才收到上次稿件 | 两位作者、接单回执、声明闭包和替换稿。拒绝或仅改空白与行注释时停止 |
| 重规划 | REPLAN 或整稿异议触发提案。反审者先提交独立路线，再看报告。存在未试的可行替代时停下 | 提案摘要、反审、独立批准、类型检查、旧图和新图、失效范围 |

同一轮先独立写作，再统一封批。流程建议席只能调整下一轮的检查重点。已双审通过的模块保留源码，下一轮仍须试检和重审。改变依赖时按新旧图的传递下游取并集，共享定义改变时三项全重开。最终目标恒为 `Claim`。合并异常暂停查账，终审拒绝后不能回流修稿。

## 先离线复验

在仓库根目录执行。使用 Node 24（复验为 24.24.0）、Linux 和 Lean 4.24.0 官方 Release，提交号以 797c613 开头。将 LEAN 设置为实际可执行文件的绝对路径。TypeScript 与 Mini 的依赖沿用 v4 锁文件。下列测试无需模型密钥。

```bash
npm ci --prefix v4 --ignore-scripts --no-audit --no-fund
export LEAN=/opt/lean-4.24.0-linux/bin/lean
"$LEAN" --version
node math-agent-v6/code/scripts/fusion-v7.ts base
v4/node_modules/.bin/tsc -p math-agent-v6/v7/tsconfig.json
node --test --test-concurrency=2 math-agent-v6/v7/test/*.test.ts
node math-agent-v6/v7/test/cli-smoke.ts revise
node math-agent-v6/v7/test/cli-smoke.ts handoff
```

未设置 LEAN 时部分测试会跳过。最后两条命令各建一个临时目录并打印路径，使用本机回环地址模拟 Mini 响应，实际运行传输代码、Lean 和 CLI。停服后重新读取收据、重算证明并比较完整结果。演示中的等式、单席失败和评审答复均为预设数据。第一条路线接单后改图，最终接力贡献应为空。第二条保留原图，接手的 v6b 应计入贡献。演示目录由操作者保留或清理。

`base` 核对父清单、原进度前缀、累计源码、新文件和 v4 传输及锁文件的摘要。GitHub 检出会列出缺少的原始包和盲包。两份归档若存在则严格比对。要求验证完整发行材料时用 `base --strict`。本次交付是 Git 补丁，未重建缺失的 ZIP。

## 运行协议

以下命令供完成授权与环境验收后的实验使用。一个实验使用一个全新隔离容器。固定官方 Mini 镜像摘要，模型、Lean、调度和只读文件服务均在容器内。由部署方验证网络、工具、记忆隔离、材料权限和无跨席泄漏。每次派发使用新的根会话。同一作者靠逻辑身份和许可历史续写。根会话不同不能证明模型独立。

1. 冻结新题、人工授权、实验编号、审查和预算，在 PLAN.md 记录方案。同步冻结机器配置 [PLAN.example.json](PLAN.example.json) 为 CASE/PLAN.json。样例使用已过期的 Unix 毫秒时间，防止误启动。替换模型、编号、服务地址和各项预算后再冻结。程序检查机器配置，人工授权材料另行核验。
2. CASE/public 只包含 TASK.md、Problem.lean、lean-toolchain 三个普通文件。Problem.lean 定义命题 Claim。工具链文件写入 `leanprover/lean4:v4.24.0`。只读 MCP 只能访问公开题面，禁止暴露运行目录、旧稿、参考答案或其他组信息。RUN 必须是与 CASE 分离的新目录，其父目录须存在。
3. 提供环境变量 LEAN、PERI_SWARM_BASE_URL、PERI_SWARM_API_KEY。Mini 地址形如 `http://127.0.0.1:7351/v1`。filesUrl 指向同容器回环地址的只读 MCP。凭据只由环境注入。运行记录包含答案，保存在私有位置。

```bash
entry=math-agent-v6/code/scripts/fusion-v7.ts
node "$entry" start "$CASE" "$RUN"
node "$entry" status "$RUN"
node "$entry" replay "$CASE" "$RUN"
```

每臂独立扣减 requests、probes、systemChecks。终审另有一次机械检查和三名评审的额度。armMs 从该臂首次预留起算，reviewMs 从锁卷起算。每次请求或检查还受 requestMs 与总截止 stopAt 限制。rounds 限制研究轮，handoffs 限制接力，replans 限制改图。并发席位受 concurrency 限制。上限按任务和检查收取，不能折算为同等 token 或算力。收据保留模型用量与覆盖情况，缺测为未知。同步 Lean 检查可能晚于时限退出，逾期结果不得计分。

运行目录中的 journal-v7.sqlite 是数学侧追加日志，mini/ 保存 v4 的会话证据。status 提供摘要、预留和待查账项。中断后由调查者与独立反证者核对相同实例、原始输入和副作用。只有核对确认且获准恢复时，才使用以下命令。

```bash
node "$entry" resume "$CASE" "$RUN" "$INCIDENT"
```

INCIDENT 为 JSON 文件，含 investigation 和 challenge 两项。每项均含 status 的 head、独立人员标识 actor、具体证据说明 reason 和布尔值 sameKey。两人须分别确认同键恢复。程序只核对记录和绑定，身份真实性由外部审计。原有用量、收据和截止不重置，无法确认的请求不补发新键。锁卷后不重开研究，封存后只能离线重放。保持归档、代码与工具链一致。摘要链用于查错，不能抵御整个存储被替换。

## 怎样读结果

| 字段 | 含义 |
| --- | --- |
| team | 完整原题经 Lean、干净重编译及 V、R1、R2 三票同意 |
| cooperative | 从根证明沿有参数使用、删除失败和三人用途说明的有效边回溯，覆盖至少两位作者 |
| strict | 同时满足协作条件，两次隔离单席均确实尝试原目标、给出 PARTIAL 与缺口，且没有完整编译稿 |
| counts.acceptedHandoffs | 新作者同意接手的次数 |
| handoffs | 接手作者与替换稿摘要仍在最终有效路径上的模块。缺席或失败时不据此记贡献 |
| controls、charges、counts | 两个单席的观察、各臂扣账与研究循环次数 |

`strict` 仅刻画该次有预算限制的观测，无法证明任一单席永远做不到。真实实验还须独立核对题面、缺口质量、材料隔离和用量。技术故障须查账，不能充当单席失败。研究未完成时查看日志中最后一次 commit、limit 或 declined 记录。

## 实现与设计的边界

[设计规范](docs/LOOP-SPEC.md) 和 [独立设计校验记录](docs/DESIGN-REVIEW.md) 保留设计阶段的版本与证据。设计所据的旧提交与本补丁父提交的累计子树相同。本版实现一个三模块、有界、每轮每项只有一份候选的协议。尚未实现并行备选图、从被拒稿件中单独提取引理、对不同循环作自动消融实验或部署容器。既有 v4 H 蓝图的所有权与旧格式沿用原入口。

本次在真实 Lean 下复验了累计 Fusion、v6 内核及历史证明。仓库根 v4 旧检查仍依赖缺失的 .archive 资料。没在真实 Mini 镜像上做隔离验收，没有新题成功率或模型比较结果。摘要和复验计数见 [版本记录](../history/2026-12-16-v7.json)。

# Math V4 融合控制器

本目录提供可单独运行的重建实现。以保留下来的 V4 协作设计为依据，默认 B，保留对照 A。旧提交 1b15b1c 的源码未能取得，故采用新增入口、独立依赖目录及独立测试目录。未改动旧入口。原目录已有同名路径时先在新目录验补丁。请勿把实测包或设计文档挂到求解席。

## 安装与本地检查

在仓库根目录对新增文件补丁先做 git apply --check，然后 git apply。源码压缩包已包含相同文件。从 v4 目录执行以下命令。使用 Linux x86-64、非 root 账户、Node 24.12+、npm、精确的 Lean 4.24.0 可执行文件。需要可写、可执行的临时目录。自行将 LEAN 设为绝对路径，使用 elan 时要确保换 HOME 后仍能找到工具链。未设置 LEAN 时部分真实 Lean 测试会跳过。

```bash
cd v4
export LEAN="$(command -v lean)"
"$LEAN" --version
npm ci --prefix src/lab/fusion --ignore-scripts --no-audit --no-fund
npm run check --prefix src/lab/fusion
npm test --prefix src/lab/fusion
```

单元及集成测试用合成决策验证规则。部分会真正运行 Lean。测试不消耗模型服务。旧仓库模块制式未知，若父目录强制 CommonJS，推荐在独立空目录使用本包。

## 复核已完成运行

解压实测包，将 E 指向含 smoke、graphA、graphB 的目录。离线重放在临时目录重新构造权限视图、核实 Mini 请求与回复、重跑 Lean 并比对检查结果及整题结论。不会调用模型。报告命令重新生成 reports 下的文件。上下文数量由操作者另行核实，不能从会话数推定。

```bash
node scripts/fusion-replay.ts "$E/smoke" fixtures/fusion-smoke/public
for run in graphA graphB; do
  node scripts/fusion-replay.ts "$E/$run" fixtures/fusion-connectivity/public
  node scripts/fusion-report.ts "$E/$run" --contexts 4
done
```

## 从零启动本地 Mini

启动器只支持单机 Mini 5.7.1。需要 GNU coreutils、Bash、tar、gzip、curl、jq、openssl、Python 3 和 glibc。预留至少 400 MiB 临时空间，释放回环端口 25737、25738、25740。默认下载并校验固定 OCI 清单、组件和 PostgreSQL 包。离线运行在脚本的双横线前加 --cache DIR，目录需含 peri-swarm、pgx 和 postgres.tar.gz，摘要见脚本。每次启动重建临时 HOME、独立数据库与随机凭据，退出清理这些临时状态。输出目录应位于外面。没有 Cluster 连接、群消息或付费 API 配置。

以下命令先启动真实会话，随后等候操作员将真实请求交给各自独立的本机模型。示例为小题，需准备 s1、v1、r1、r2 四席。中继本身不会生成答案。仓库没有捆绑模型、账户、原有的 Mini 数据或 Lean 二进制。

```bash
export OUT="$PWD/run-smoke-01"
bash scripts/fusion-local-mini.sh -- node scripts/run-v4-fusion.ts \
  --local-only --relay --arm B --seats s1 --turns 2 --fork 0 \
  --case fixtures/fusion-smoke/public --out "$OUT"
```

使用受信本地推理程序时，在另一个终端用相同的 OUT，从 v4 为每席启动一个适配器。LOCAL_AGENT 为你实际本地程序的绝对路径，必须在本地独立处理每个输入，不得共享其他席位的记忆。需要独立模型服务时，在该程序外配置隔离。适配器每轮启动新进程，给空工作目录和裁剪后的环境，只向标准输入写一行 JSON，程序须在标准输出返回一个 JSON 对象。上限为 1 MiB、15 分钟，同时受整次截止时间限制。不要将模型生成的文本作为 shell 命令。使用此方式时，进程数、模型上下文数需分别统计。

```bash
export OUT="$PWD/run-smoke-01"
for seat in s1 v1 r1 r2; do
  node scripts/fusion-worker.ts "$OUT" "$seat" -- "$LOCAL_AGENT" &
done
wait
node scripts/fusion-report.ts "$OUT"
```

也可在操作员端将真实生成的 mailbox/席位/轮次/request.json 逐份转交专用的独立 Codex 上下文，将其单个 JSON 对象写入同目录临时文件后原子改名为 reply.json。本次实测采用此方式。同一席位多轮复用上下文，不跨角色或运行复用。禁止代答、提前生成回复、给求解席开放整个目录。每次运行需全新的 OUT。B 组若出现重大决策，按实际请求另配 blind-N 和 judge-N，前者两轮，后者一轮。交接分支另配 x1 至 x3。

## 实验设置与边界

- 样例图论夹具在 fixtures/fusion-connectivity/public。它根据公开描述重建，题面哈希与原始 Case 37 不同。缩小的比较将小题命令的 --case 换为这个目录，每组新开独立实例，分别用 --arm A 与 --arm B，均指定 --seats s1,f1,h1,h2 --turns 3 --concurrency 3 --fork 0。真实运行及测试只允许公开题面。严禁把操作员日志当作求解材料。
- 新题目录只读取 TASK.md、Problem.lean、lean-toolchain 三个普通文件。精确工具链为 leanprover/lean4:v4.24.0。目标必须提供 Claim 和 Counterexample 两个 Prop。可用 --pin 指定 Problem.lean 的 SHA-256。默认 8 席，每席 4 轮，主组并发上限 3，首次查实交接后 3 个新接收席各 4 轮。--fork 0 关闭分支。--budget 为原生调用额度，默认主组加三支再留 6 次。--minutes 默认 90。建议另行给所有进程设置系统资源限制。
- 只面向操作者信任的题包和本地后端。回环、受限 Lean 语法、无工具 Mini 会话和按席投递无法代替操作系统 sandbox。文件权限按操作者身份管理，同一系统账号下的恶意进程仍可能越权。独立上下文身份由操作者保证。模型别名 sonnet 只用于 Mini 路由，推理提供者需另记。自备网关时 --local-only 是操作者确认，还须自行保证网关仅接本地模型。
- A、B 共享首轮计划封存、独立席隔离、权限池、检查、候选和复核。B 增加 H 版控蓝图、阻塞记录、盲反审与审批。每轮只读取上一轮提交的视图。S/I 不收同伴材料，H 计划未齐时不放行。公开、组内、个人范围分别写 public、H、private。pool 等未知范围拒绝。授权配对按完整权限名册，真实接收按实际输入，受检复用要求原文字节匹配且新声明的 Lean 证明项直接引用。语义近似、间接引用、同名与单纯复制均不自动计入。交接冻结后做首轮释放、第 3 轮释放、从不释放对照。未知来源取保守隔离策略。
- B 的重大决策以受影响路线为单位。冻结预算，不开放跨组追加。提出挂起时列出已收到的材料 ID。同作者、同范围、同一条单行 theorem 声明的后续通过稿可重开等待路线，复杂多声明依赖需另行核实。开放问题状态和反向蕴含没有独立凭据时不批准以此结案。现有接口不提供外部检索或自动弱化求解。
- 正式候选只允许 import Problem，顶层 theorem solution : Claim 或 theorem solution : Counterexample。限制为简明定义和定理，源码筛查刻意保守，包括拒绝 namespace、abbrev、private。草稿占位仅限蓝图隔离检查。正式验收检查冻结字节、编译、目标类型和公理依赖，再进行 V、R1、R2 与最终重放。分支候选单列，不代替主组整题验收。
- journal.sqlite 以摘要链记录租约、检查点、预算、交接和候选。进程意外退出时，在同一仍可用的 Mini 实例、同一路径和参数下加 --resume，原截止时间和额度不变。一次性启动器退出后数据库已销毁，重新启动的实例无法恢复旧服务状态。未结算请求无可靠证据时停止恢复。重放已保存的完整运行用 fusion-replay.ts。签名信任根、模型内部推理并发及令牌需要外部证据。

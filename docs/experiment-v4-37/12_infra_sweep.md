# 12 · Infra sweep：无 host freeze、deadline 修复、Case 30/37 与 v4 剪枝
- 日期：2026-12-10（CST）；撰写者记录，不改 `research/`，不 commit。
- 范围：37 与 30 各一次 clean 4-turn；37-decision 复盘；宿主 freeze 复核；v4 剪枝。
- 目标口径：只有完整原命题通过 Lean 和终审才算解题成功。**30 满足数学口径（带 provenance 限制）；37 不满足。**

## 0. 运行底座、Swarm 规模、人数、协作模式
| 项 | 值 |
|---|---|
| 宿主 | macOS 26.5.1 arm64；OrbStack Docker；镜像 `linux/amd64` |
| 镜像链 | `math-exp:case28-v4`（基础）→ `math-exp:v4-decision37-flash2`（37 用）→ 剪枝后 `math-exp:v4-pruned3`（30 用） |
| 模型 | `deepseek-flash`；`requested=actual`，来源 `gateway_projection` |
| 入口 | Peri Swarm Mini 公开入口 + 单容器；未接 Cluster，未改上游 |
| Swarm 规模 | 8 研究席（s1,i1,i2,f1,f2,h1,h2,h3）+ 3 支持（v1,r1,r2）+ 3 fork 名义 = 14 名义；实际执行 11 席 |
| 人数 | 1 名负责人 + 主会话协调者 + 11 个模型席位；fork 未触发（`fork_turns=0`） |
| 协作模式 | 单容器多席位；主会话协调，subagent 分探索/实现/验证角色执行 |
| 性质 | 技术 sweep/复验；**不是 V4.4 正式验收**，也不是新数学样本 |

### 0.1 计划 vs 实际、累计 vs 峰值、求解 vs 支持
| 运行 | 计划研究回合 | 实际研究回合 | 总 turns | native_sessions | 峰值/配置 | 失败 | 结果 |
|---|---:|---:|---:|---:|---:|---:|---|
| 37-decision（旧） | 54 | 48 attempts；10 个无 failure session | 48 sessions | 未知（无 `run.json`） | 6/6 | 38 | partial，已停止 |
| 37 clean 4-turn | 54 | 32 | 35 | 28 | 6/6 | 4 + 1 parse | `completed/incomplete` |
| 30 clean 4-turn | 21 | 21 | 24 | 21 | 6/6 | 0 | `completed/proof` |

- 37 的计划是 focus 每席 `S12/I6/F6/H6`（研究回合 54）；`run.json.budgets` 记组总量 `S12/I12/F12/H18`，两者不矛盾。30 是不等预算 sweep：每席 `S4/I2/F2/H3`，`run.json.budgets` 为 `S4/I4/F4/H9`。
- 累计是 37 的 32 个研究回合、30 的 21 个；峰值都是 6/6（observed/configured）。37-decision 的“48”是 attempts/sessions，不是成功回合。求解角色 8 席；支持角色 v1（verifier）、r1/r2（review）只审不求解。37 的支持席位确实运行了 1 回合，30 同样；fork 0 回合。
- 原生会话以 `run.json.counts.native_sessions` 为准（37 clean=28；30 clean=21），不是宿主主会话的上下文窗口；宿主上下文只承载编排、复盘和写作。

## 1. Freeze 复盘：没有 host freeze
**结论：本轮没有任何分钟级或小时级的宿主冻结。** 旧说法中的“8h host pause”是 UTC/CST 时区误算；“15 分钟 turn 空转”是客户端 poll deadline 截断，不是宿主睡眠。

### 1.1 宿主睡眠日志
| 指标 | 值 |
|---|---|
| `pmset -g log` 可读窗口 | 2026-12-03 20:06 → 12-10（17:31–20:06 无事件；简报的 17:31 起点早于本机首条事件） |
| `Entering Sleep` 总数 | 5 条，全部在 12-10 16:35:08–16:36:10（CST） |
| 类型 | 1 条 Clamshell + 4 条 Maintenance |
| 实际睡眠 | 3+12+6+4+3 = **28 秒** |
| 首次入睡 → FullWake | 16:35:08 → 16:36:10 = **62 秒** |
| 7 天窗口内其它 Sleep/DarkWake | 无 |

### 1.2 progress 空档
| 指标 | 值 |
|---|---|
| 语料 | 除 30-clean 与 37-clean-094033 之外的全部归档：**461 个 `progress.jsonl`** |
| 行数 | 审计时 76,085；本次复核 76,363（多 278 行，未逐行归属） |
| per-turn 最大空档 | **38.086s**（`research/28/v4-sweep/02-run/native/h1/000002`） |
| 次大空档 | **36.094s**（同 run 的 `h2/000002`） |
| >60s 空档 | **0 个** |

空档期间其它 seat 的 progress 仍按约 2s 节拍写入；审计记录中 `check.json`/`publish` 也有写入。这说明 controller 在同步 Lean 上阻塞，不是进程或宿主冻结。38s 的空档不足以解释分钟级停摆。

### 1.3 runningboardd 与虚拟化
- `runningboardd` 的 `Ignoring suspend ... not lifecycle managed` 确实包含 `dev.kdrag0n.MacVirt`；同段日志的 calculated state 是 `running-active`，未见 `suspended:1` 状态。
- `com.apple.Virtualization` 在 12h 查询中无事件。
- **“Ignoring suspend”是 runningboardd 不管该进程的生命周期，不等于该进程被挂起**；这是日志主语误读。

### 1.4 四个测量错误（保留为历史）
| # | 旧判断 | 证据与更正 |
|---|---|---|
| 1 | “8h 是 host pause” | `started_at=2026-12-10T08:39:50Z` 被当成当地 08:39，再与当地 16:52:50 相减，得到 8h13m；UTC 08:39:50Z = CST 16:39:50，实际 **13 分钟** |
| 2 | `docker ps` 的 `Up 9s` 被当成重启 | `docker inspect`：`RestartCount=0`、`Paused=false`、`Running=true`、`StartedAt=08:39` |
| 3 | `run.json.updated_at` 的 30s 间隔离被当成停更 | 这是 controller 的 30s 心跳，不是进程退出 |
| 4 | “runningboardd Ignoring suspend”被当成挂起 | 状态为 `running-active`；“Ignoring”不等于被挂起 |

### 1.5 真实宿主事件与重叠
12-10 16:35:08 合盖睡眠，实睡 28s，16:36:10 FullWake；`37-probe-flash3` 的 6 个 seat（f1,f2,i1,i2,s1,h1 的 000001）各有一段 **18.06s** 空写，窗口 16:35:54–16:36:12，与睡眠尾部重叠。它只能解释这 18s，不能解释任何分钟级/小时级停摆。简报记 5 个 seat，本次逐文件复核为 6 个。

`11_probe_report.md` 与 README 旧句保留“8h 是 host pause”作为首稿历史，本节是显式更正，不覆盖原文。

## 2. turn 层真实失败与 deadline 修复
### 2.1 37-decision：15 分钟 deadline 截断重尾
| 指标 | 值 |
|---|---|
| 时间 | 2026-12-10T03:47:22Z → 06:21:01Z（最后写入），**2h33m39s** |
| attempts / failures / 无 failure session | **48 / 38 / 10** |
| 可用 response | 8（f1×2、f2×1、h2×1、h3×2、i1×1、s1×1） |
| poll timeout | **37** 次在本目录，`900.53–902.145s` |
| 其它失败 | 1 次 `swarm: unexpected tool, origin, truncation or recovered item` |
| 成功重尾对照 | h3/000002 = **711.636s** 成功（同 gateway） |
| SUBMIT | f1-000003，counterexample，被 screen 以 `native_decide` 拒绝 |
| `run.json` | 未生成（停止前未收尾） |

### 2.2 失败分类：51 与 59 两个口径
| 语料 | poll | terminal | no-final | unexpected | 合计 |
|---|---:|---:|---:|---:|---:|
| 51：28/30/35/37-decision/probe（clean 37 之前） | 40 | 8 | 2 | 1 | **51** |
| 加入 09:03 中止 run + 09:40 clean run | 44 | 8 | 6 | 1 | **59** |

- 51 口径中 40 次 poll timeout = 37-decision 37 + 30 的 2 + 35 的 1；8 次 terminal 全部来自 08:26 的 `sonnet` alias probe；2 次 no-final 来自 28/35。
- 当前全库 59 个 `turn-failure.json`：44 poll + 8 terminal + 6 no-final + 1 unexpected。09:03 中止 run 贡献 4 个 poll，09:40 clean 贡献 4 个 no-final。

### 2.3 clean 37 的 4 个失败
- h3/000002：969.684s，`expected one user and one final_answer assistant; got user=1 assistant=0 final=0`
- h3/000003：951.707s，同上
- i2/000004：937.661s，同上
- f1/000004：938.140s，同上

这 4 个都**不是 deadline**（若仍是 900s 会在更早被截断），也**不是 host**；它们是 gateway 回合完整性失败。修 deadline 不会消除这一类失败。

### 2.4 修复与实证
- 旧默认：`turnTimeout = 15 * 60 * 1000`（`v4/scripts/run-v4-case.ts:1230`）。
- CLI 已有 `--turn-timeout-ms`；entrypoint 新增 `EXPERIMENT_V4_TURN_TIMEOUT_MS`，只接受 60000–7200000，非法值在启动前失败（`v4/experiment/entrypoint.sh:344-356`）。
- 新 run 配置 1800s（`EXPERIMENT_V4_TURN_TIMEOUT_MS=1800000`；归档未记录该 env，但 1252s turn 成功已反证 >900s）。

成功 turn 中超过 900s 的共 11 个：f2/000003=1252、i1/000002=1159、h2/000004=1077、h3/000004=1064、f2/000004=1023、s1/000004=1003、i2/000002=972、s1/000003=948、h2/000002=941、i1/000004=935、h2/000003=921。简报点名的 6 个（i1/000002=1159、i2/000002=972、s1/000003=948、h2/000002=941、i2/000003=863、h1/000003=816）中 4 个 >900s；旧 900s 会把上面 11 个全部截断，“至少 4 个”是保守说法。

### 2.5 首稿失败历史（不覆盖）
- f2 的注入 `φ(A,B)=(A∪B,A)` 不是单射；Lean 碰撞 `E=[(0,1)]`、`T≡true`、`u=0,v=1`、`p=(E,[])`、`q=(E,E)`。投影引理成立，但注入/计数步骤失败；**这不是 Claim 的反例**。
- h2/h3/i1 的手算“反例”均错：正确计数 7/7、9/9、12/12；旧 f1/i1 的 C4/K4−uv 为 126/126、558/558。
- 37-decision 的 f1-000003 是假反例，被 `native_decide` screen 正确拒绝；首稿的“0 SUBMIT”也已更正为 1 SUBMIT。以上均保留。

## 3. Case 37 clean 4-turn（09:40:45Z–11:19:48Z）
| 字段 | 值 |
|---|---|
| 状态 | `completed` / `result=incomplete` / `incomplete=true` |
| 计数 | 35 turns / 32 研究 / 13 checks / 4 failures / 1 parse_error / peak 6 / native 28 |
| 判定 | `mathematics=false`、`mechanism=false` |
| 预算 | 组总量 S12/I12/F12/H18（每席 S12/I6/F6/H6） |
| 输出 | 独立目录 `research/37-clean-20261210T094033Z`；`research/37` 未被覆盖 |

4 席各有 1 次 SUBMIT，全部被 decision gate 拒绝；“h1 唯一 SUBMIT”与归档不符：

| seat | path | sha256（前 12） | declared_branch | gate | 拒绝原因（摘要） |
|---|---|---|---|---|---|
| h1 | `h1-000004.lean` | `cc79a5c1b79a` | claim | fail | `Submission.lean:5:0 unexpected identifier`；`:39` 类型不匹配 |
| s1 | `s1-000004.lean` | `192f805eab98` | claim | fail | `AuditDecision.lean:22 Unknown constant solution` |
| f2 | `f2-000004.lean` | `cd4bbba72632` | claim | fail | 占位符未合成；`Count true ≤ Count false` 未解 |
| h2 | `h2-000004.lean` | `2ddec54ac520` | 无 | fail | `unsupported token: sorry` |

选择器最终落在 h2-000004（含 `sorry` 的草稿）；r1/r2 均 REJECT，v1 也 REJECT（指出 `sorry` 与 `sum_map_le` 的逐点不等式为假）。因此没有通过的 selected，`mathematics=false`。37 的失败是数学与网关两层，不是宿主。

## 4. Case 30 clean 4-turn（11:19:59Z–11:55:06Z）：数学成功
| 字段 | 值 |
|---|---|
| 启动 / 结束 | 目录 11:19:59Z；`run.json.started_at=11:20:11.975Z`；结束 11:55:06.660Z |
| 状态 | `completed` / `result=proof` / `mathematics=true` / `incomplete=false` / `mechanism=false` |
| 计数 | 24 turns / 21 研究 / 2 checks / 0 failures / peak 6 / native 21 |
| 提交 | 13 SUBMIT；8 次 gate pass；5 个不同 sha 的通过工件（3 次重复提交） |
| 预算 | 每席 S4/I2/F2/H3；组总量 S4/I4/F4/H9（不等预算） |

### 4.1 选中证明与独立复核
- 选中：`02-run/selected/s1-000004.lean`，97 行，sha256 `1c6718344399fa0fc9ff819e509b54bf65565da6f45b19e9095bd819532606f5`；仅 `import Problem`，无 `sorry`/`axiom`/`native_decide`。
- 题面：`.archive/30/public/Problem.lean` = `2b118d8254ebfd2e430d9aac99ae120725b22e9df7965e9b58a62ecc0f9d80a1`，与 intake、i1 work、replay 的 Problem 完全一致。
- 干净容器 Lean 4.24.0 从零编译 exit 0；replay `grade.json` 四条 step 全 exit 0；`#print axioms solution` = `propext`、`Classical.choice`、`Quot.sound`。
- `AuditCase.lean` 检查 root=`Submission/solution`、target=`Problem/Target`、defeq、公理白名单；负门 `badAxiomRejected=true`、`localLemmaRejected=true`（37 的负门另有 5 个 decision probe，亦 pass）。
- 语义：Schröder–Bernstein 最小闭包构造（C 为包含 A∖range(g)、对 g∘f 封闭的最小集合）；逐段无缺口；空类型真空成立。

### 4.2 provenance 问题（必须与数学结论分开）
| 问题 | 证据 |
|---|---|
| 三次“独立”grade 是同一字节 | v1、r1、r2 与 select check 的 `grade.json` 均为 `0da2333995a693c5e582983e0f4cfff0749c2f0c2a7202f2373a6b212c771e87` |
| r1/r2 没有 Lean | 两份 review 的 notes 自述“此评审环境没有 Lean 工具链，结论基于静态审查” |
| v1 的 grade 早于其 decision | grade `at=11:44:42.103Z`，v1 decision `11:46:29.848Z`；实际是复制的 select check grade |
| `recordGrade` 静默失败 | `recordGrade` 写 `result.out` 后 `catch {}`；copy 的 check 目录为 `dr-xr-xr-x`（0555），写失败被吞，座位 grade 停在 11:44 |
| `proved` 与 `delivered` 是不同工件 | `propositions.proved` 指向 i1 的 check（11:26:11，sha `f5f22f0b…`，独立编译通过）；`delivered` 指向 s1-000004（sha `1c671834…`） |
| s1-000003/000004 是同一证明 | 两者字节相同，sha 都是 `1c671834…`；不是两个独立证明 |
| mechanism 未过 | `mechanism=false`；这是协作机制审计，不影响 `mathPass` |

按 `mathPass = targetKernelPass && reviews>=2 && replay && verifier ACCEPT`，30 算“完整原命题通过 Lean 和终审”。但 review 独立性不足、`mechanism=false`，**不得**写成 V4.4 正式验收或机制验收。

## 5. v4 剪枝（同一天）
| 项 | 值 |
|---|---|
| 删除 | v4 内 **152** 个 tracked 文件：28 src、11 tests、105 `fixtures`、3 `v4/docs`、5 scripts；同一 working tree 另有 3 个 `workspace` 模板，总计 155 |
| entrypoint | 删除 26/27/28 专用分支；full 必须 `EXPERIMENT_V4_SWEEP=1`；28 为 process-only、`TARGET` 为空；29–36 `Target`；37 `Claim` |
| 镜像 | `math-exp:v4-pruned3` = `sha256:76ee7e6dd1c6838071c18419f35e88fc71b5334eb6bebae7b46d269219266746`（created 2026-12-10T18:25:08+08:00） |
| 镜像内容 | 无 legacy scripts/fixtures/runtime；`/research` 可写；无 `/research/26` |
| 验收 | `npx tsc --noEmit` 通过；`npm test` **74/70/0/4**（4 skip 因宿主无 Lean）；镜像内 `decision37` 11/11 + `v4case` 14/14 = **25/25**（Lean 可用；需挂载 tests 与 `.archive`） |
| 失败-修复 | 独立验收曾 FAIL 三处：Case 28 smoke、镜像 `package.json` 陈旧、README 失实；已修并由独立验证复跑 PASS（记录见 D022，原始失败日志本次未复现） |
| 备份 | `/tmp/v4-prune-status-before.txt`（686 B）、`/tmp/v4-prune-uncommitted.patch`（220,532 B）、`/tmp/v4-prune-backup-20261210T100116Z.tar.gz`（298,646 B） |

失去的能力：Case 26/27 runner、Case 28 专用 target gate 与旧 smoke、runtime replay/recovery、mini cli/score/replay、tools check/record/replay；由通用 28–37 控制器替代。

## 6. 角色、输入边界与证据
### 6.1 输入边界（两次 clean 相同）
| 组 | 席位 | 输入边界 |
|---|---|---|
| S | s1 | `/workspace/case` + own，无 pool |
| I | i1,i2 | case + own，互不可见 |
| F | f1,f2 | case + own + pool |
| H | h1,h2,h3 | case + own + pool + demand + H |
| V | v1 | H 陈述/证明 + pool；不求解 |
| R | r1,r2 | 只看选交（selected） |
| fork | A,B,C | 冻结快照；`fork_turns=0`，未触发 |

### 6.2 37 clean（8 研究 + 3 支持）
| 席位/组 | 实际材料（read-log/提交/检查） | 轮次 | 失败 | 修复/审查 | 证明依赖 | 成本可见 | 可重放 |
|---|---|---|---:|---|---|---|---|
| S s1 | read 13；SUBMIT 1（`192f…`）；check 2 | 4 | 0 | gate 报 `Unknown constant solution`；无修复 | 无有效证明 | 2.38M tok（mini_summary） | `run.json`、`02-run/native/s1`、work、select |
| I i1,i2 | i1 read 4，PUBLISH 1，parse_error t4；i2 read 5，SUBMIT 1（`cd4b…`），check 1 | 4+4 | i2 1 | 无修复；i2 gate 占位符失败 | 无 | 1.62M + 1.04M tok | native/work/responses |
| F f1,f2 | f1 read 4，check 2；f2 read 30，SUBMIT 1，check 4 | 4+4 | f1 1 | f1 no-final；无修复 | 无 | 1.00M + 5.16M tok | native/work/selected |
| H h1,h2,h3 | h1 read 4，SUBMIT 1，check 2；h2 read 16，SUBMIT 1，check 2；h3 read 5，PUBLISH 1，check 0 | 4+4+4 | h3 2 | h1 语法、h2 sorry；均未修；r1/r2/v1 全 REJECT | h2 草稿含 sorry；无有效依赖 | 1.05M + 2.86M + 1.07M tok | native/work/select/03-review |
| V v1 | read 13；REJECT | 1 | 0 | 审查记录在 `03-review/verifier.json` | 只审 h2 草稿 | 0.42M tok；wall 0 | verifier/reviews |
| R r1,r2 | read 4/3；REJECT | 1+1 | 0 | 与 v1 共用同一 grade 字节 | 只审 selected | 87k + 72k tok；wall 0 | reviews |
| fork | 0 | 0 | 0 | 未触发 | 未识别 | 未触发 | `forks/` 空 |

### 6.3 30 clean（8 研究 + 3 支持）
| 席位/组 | 实际材料（read-log/提交/检查） | 轮次 | 失败 | 修复/审查 | 证明依赖 | 成本可见 | 可重放 |
|---|---|---|---:|---|---|---|---|
| S s1 | read 13；3 SUBMIT（2 pass：`1c671834…` 两次；1 fail：`04cf…`）；check 0 | 4 | 1 | s1-000002 失败后 000003/000004 重试成功（同一证明） | 仅 `import Problem` + Lean core | 0.84M tok | `run.json`、native/work/select/replay |
| I i1,i2 | i1 read 2，1 SUBMIT pass（`f5f22f0b…`），check 1；i2 read 2，1 fail | 2+2 | 1 | i1 首次通过；i2 无重试 | i1 独立于 s1 | 0.21M + 0.23M tok | native/work/select |
| F f1,f2 | f1 read 2，1 pass（`7fb6…`），check 1；f2 read 2，1 fail | 2+2 | 1 | f1 通过；f2 无重试 | f1 独立 | 0.22M + 0.21M tok | native/work |
| H h1,h2,h3 | h1 read 10，2 pass（同一 `f751…`）；h2 read 7，2 pass（同一 `c6f3…`）；h3 read 3，2 fail | 3+3+3 | 2 | h1/h2 重复提交；h3 无重试 | 均独立，未采用 | 0.66M + 0.47M + 0.39M tok | native/work |
| V v1 | read 8；ACCEPT | 1 | 0 | 与 select 共用 grade；早于 decision | 审 s1 selected | 0.22M tok；wall 0 | verifier/reviews |
| R r1,r2 | read 4/3；ACCEPT | 1+1 | 0 | 无 Lean；与 v1 共用 grade | 审 s1 selected | 0.32M + 0.13M tok；wall 0 | reviews |
| fork | 0 | 0 | 0 | 未触发 | 未识别 | 未触发 | `forks/` 空 |

成本可见范围：`settlement.costs` 有 11 席，token 来源均为 `mini_summary`；v1/r1/r2 的 `wall_clock_ms=0`（未记录），因此支持席位的墙钟成本是**未知**，不能补零。fork 未触发，无 fork 成本。token 总数可见，但未经独立计量审计。

可重放材料：`run.json`、`02-run/native/*`、`02-run/work/*`、`03-review/{select,replay,negative,reviews,verifier}`、`04-output/data`。37 无 replay（无通过证明）；30 有完整 replay。

## 7. 独立贡献、共同采用、必要性、因果收益
| 维度 | 37 clean | 30 clean |
|---|---|---|
| 独立贡献 | 4 席各有 SUBMIT，全部 fail；i1/h3 的 materials 只有 `import Problem`；**无通过的独立数学贡献** | i1（`f5f2…`）与 s1（`1c67…`）是不同 sha 的通过证明；f1/h1/h2 另有 3 个不同 sha 的通过工件，共 5 个不同通过工件。S/I 无 pool，i1 与 s1 可视为独立构造 |
| 共同采用 | 无；r1/r2/v1 全 REJECT，未形成采用 | 选交 s1-000004；r1/r2/v1 均 ACCEPT，记录为采用。但三者 grade 字节相同、r1/r2 无 Lean，**独立验证未建立** |
| 必要性 | fork 0、counterfactual false；**未识别** | fork 0、counterfactual false；**未识别**（没有移除席位/替代路径的反事实） |
| 因果收益 | `delta_case=0`，未选中；**未识别** | `delta_case=1`（N_team_only=1、N_solo_only=0），但这是单案例描述，`non_v4_delta=true`；**不能当 V4 Δ 或机制因果** |

37 与 30 是不同题；Δ_case 只在单案例内有描述意义，**不得合并成 V4 Δ**，也不得把 30 的数学通过回流成 37 或机制结论。

## 8. 未决与下一步
1. **gateway `no final_answer assistant`**：clean 37 的 4 个失败在 937–969s 出现（`user=1 assistant=0 final=0`），15–16 分钟附近仍会出现；需要 Mini 侧排查 turn 完整性与重试/resume。
2. **review 独立性**：r1/r2/v1 是同一份 grade 复制，且 r1/r2 无 Lean；需要真正独立的 kernel 复核，或强制不同环境/不同 grade 生成路径。
3. **`recordGrade` chmod 0555 静默失败**：写失败被 `catch {}` 吞掉，需要修（至少记录错误并 fail closed）。
4. **4 个未跟踪但 clean-path 必需的文件**：`v4/src/verify/AuditDecision.lean`、`v4/tests/tools/decision37.test.ts`、`v4/tools/finite-check.ts`、`v4/tests/tools/finite-check.test.ts`；`git add -u` 会漏掉。
5. **37 是否继续、30 是否扩到更多回合/换模型**：待定；本轮不把 30 的数学通过写成 V4.4 验收。

## 9. 复核差异（简报 vs 归档）
| 项 | 简报口径 | 归档复核 |
|---|---|---|
| 30 的 gate pass | 13 submissions（7 pass） | `run.json` 逐条为 **8 pass**；5 个不同 sha；3 次重复提交 |
| 37 的 SUBMIT | “h1 唯一 SUBMIT” | 4 席各有 1 次 SUBMIT（h1/s1/f2/h2）；h1 不是唯一 |
| 37 的 selected | “无 selected” | 选择器落在 h2-000004（sorry），但 gate/verifier 拒绝，**无通过的 selected** |
| flash3 空写 seat 数 | 5 | 6（f1,f2,i1,i2,s1,h1） |
| 461 progress 行数 | 76,085 | 76,363（多 278 行，未逐行归属） |

## 10. 边界
- 37 与 30 都是归档题的技术复验，不是新数学样本；不覆盖 `research/37`，不读 private/REPORT/FINDINGS/board/packets。
- 30 的数学成功按 `mathPass` 口径成立，但 review 独立性不足、`mechanism=false`；37 未通过完整原命题。
- 本报告不 commit、不 `git add`；README 只做索引追加和显式更正。

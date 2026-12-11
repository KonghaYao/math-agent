# 05 · Case 37：f2 形式化阻塞与干净 gate 记录

运行底座：Peri 宿主 coder 会话，Lean 编译与 decision gate 使用 `math-exp:v4-decision37`、`linux/amd64`、Lean 4.24.0。Swarm 计划/实际规模均为 0；本次支持角色为 1 个 coder 上下文，累计/峰值均为 1，新增数学求解角色为 0。未创建 Mini 原生会话，不计为 Mini 实测；coder 使用宿主上下文，不是无继承上下文的 blind researcher。未调用真实模型/API。

## 结论

**未得到完整 `theorem solution : Claim`，干净 decision gate 未通过。** 这不是 `Choices.Nodup` 或 Lean 计数 API 的阻塞，而是 f2 的核心单射断言不成立。

已完成并通过 Lean 编译：

1. 对任意包含 A、B 全部边的 C，将 `Linked T A B` 路径投影到 `Linked T C D` 的 false 层；竖直边折叠为同一点。
2. 在满足完整 `Valid E` 的公开题面实例中，证明规范并集映射 `φ(A,B)=(A∪B,A)` 在 `S1` 内存在碰撞。

因此没有添加带隐含额外假设的 `solution`，没有加入占位符，也没有把其他数学路线冒充 f2 的形式化结果。**碰撞反驳的是 f2 的单射步骤，不是 `Claim` 本身；本次没有判定 `Claim` 的真假。**

## 输入、权限与计划/实际

获准数学来源仅为本轮任务给出的 f2 方案、`03_analysis.md` 和 `.archive/37/public/{Problem.lean,TASK.md,lean-toolchain}`。另外读取了指定 verifier 源码，以及项目要求的 `docs/core-log/README.md`、`CHARTER.md`、`docs/VERSION.md`。未沿分析文件里的路径读取原 response 或旧证明。

- public Problem SHA-256：`fb4e73952eee67b34c4b8bc1a939339f25f1be4907cfc18abac0a2aacf70b4e2`，与任务要求一致；gate 同时使用 `PROBLEM_SHA256` pin。
- 未读取 `.archive/*/private`、REPORT/FINDINGS/board/packets、密钥、`research/37/02-run/work` 或 `selected`。
- 未改 `.archive`、`research/37`、gate 或 verifier 源码；无 commit。仓库起始已有其他工作区改动，未撤销或覆盖。
- 计划：投影、φ 单射、计数、完整 Claim gate。
- 实际：投影完成；单射被 kernel 检查的碰撞见证否定；计数与 Claim 未实现；运行一次干净 decision gate并保留其拒绝结果。
- 本次是既有 Case 37 的形式化技术复验，不是新题抽样，不新增数学研究样本。

## 证明结构与数学阻塞

### 投影引理：已完成

`artifacts/solution_claim.lean:4` 的 `project_path` 对公开 `Path` 归纳：

- 起点由 `Path.here` 处理。
- 同层边由 `hA/hB` 纳入 C，在 false 层构造一个 `Path.step`。
- 竖直边的两个端点具有相同第一坐标，投影后直接沿用归纳假设。

`artifacts/solution_claim.lean:25` 的 `project_union_path` 将 C 实例化为 `A ++ B`；该列表具有集合并的全部边，但不声称它就是 `Choices E` 中的规范子列表。通用 `project_path` 同样适用于具有相应包含关系的规范并集。

### φ 单射：不成立

公开定义的 `Choices E × Choices E` 允许 A、B 重叠。一般只能恢复 `B \ A`，不能由 `(A∪B,A)` 恢复 `A∩B`。

Lean 见证位于 `artifacts/f2_obstruction.lean`：

```text
n = 2
E = [(0,1)]
T = fun _ => true
u = 0, v = 1
p = (E, [])
q = (E, E)
```

- `sample_valid`（第 21 行）：E 满足 Nodup、端点严格次序和全图连通三个 `Valid` 条件。
- `sample_choices`（第 40 行）：E 和 [] 都属于 `Choices E`。
- `sample_path`（第 11 行）：任意 B 下，均可先沿 layer 0 的唯一边，再沿顶点 1 的竖直边，到达 `(1,true)`。所以 p、q 均在 `S1`。
- `sample_distinct`（第 45 行）：p ≠ q。
- `canonicalUnion`（第 50 行）：按 E 的顺序 filter，确实使用规范的集合并语义，避免把 List 拼接或去重顺序误当成并集。
- `sample_collision`（第 56 行）：φ(p)=φ(q)=(E,E)。
- `sample_recovery_fails`（第 60 行）：B=E 时，原草图的恢复公式不成立。
- `restricted_injectivity_fails`（第 68 行）：即使把输入限制到本实例的 `Choices × Choices` 和 `S1`，映射仍不单射。

### 计数：未完成

没有证明 `Choices E` 的 Nodup、`Count_eq_card` 或基数不等式。这些步骤即使补齐，也不能修复上述 φ 的碰撞；不得增加 A、B 互斥的假设，因为那会改变原 `Count` 的样本空间。

继续工作需要新的、适用于独立子集的数学注入或其他完整证明方案。候选方向只能作为待研究选项；本次未授权或实施数学路线重设计，也未搜索外部证明。

## 文件、行数与 SHA-256

| 文件 | 行数 | SHA-256 |
|---|---:|---|
| `artifacts/solution_claim.lean` | 30 | `f5c1757242a4e0f2aeb4c0f1c526ddf8d40b1d04317e62a68791a075d90a0d56` |
| `artifacts/f2_obstruction.lean` | 76 | `4850f75997e958390db332fd74d4087d9706812b28409e857a38ac39d247dbf1` |
| `artifacts/formalization-evidence.json` | 不作 Lean 行数统计 | `d20a0ca8cd85f95f592607d39c2c979dff843c4cf211db3ef429b7187c7554a8` |

`solution_claim.lean` 虽沿用指定文件名，**仅为已编译的辅助引理文件，不是完整解答**。没有顶层 `solution`，没有声明第二个 `solution` 或 `Counterexample`。

`formalization-evidence.json` 是本次归档总索引与可重放材料：保存三次局部编译的完整源文件快照、全部 stdout/stderr、退出码、耗时、gate 结果、grade、最终编译脚本与 gate 脚本。前两次失败稿没有被后续稿覆盖。原始运行目录另保留在宿主 `/tmp/formal37/`。

## 干净 decision gate

容器 image ID：`sha256:fd62e9dee127edcca5a5619eda4ac5b35eb1582e986d42d037b93655b878c686`。

运行命令：

```bash
docker run --rm --platform linux/amd64 --entrypoint node \
  -v /Users/konghayao/code/math:/repo:ro \
  -v /tmp/formal37:/out:rw \
  -w /repo math-exp:v4-decision37 /out/gate.ts
```

脚本通过公开接口执行：

```ts
const prepared = prepareV4Case('/repo/.archive/37/public', '/out/prepared', 37)
process.env.PROBLEM_SHA256 = expected
const r = gateV4Case(prepared,
  '/repo/docs/experiment-v4-37/artifacts/solution_claim.lean', '/out/gate-01')
```

实际 JSON（reason 尾随空格原样保留）：

```json
{"kind":"decision","pass":false,"branch":null,"target":null,"axioms":[],"reason":"decision audit did not report a consistent branch/target: Error: -j1 -t0 AuditDecision.lean failed "}
```

最终 Lean 错误：

```text
AuditDecision.lean:22:0: error(lean.unknownIdentifier): Unknown constant `solution`
```

- Lean 版本检查、冻结 Problem 编译、Submission 编译均 exit 0；`AuditDecision` exit 1。
- 期望通过时应为 `branch:'claim'`、`target:'Problem/Claim'`；本次二者都是 null，不能填成通过值。
- 返回 `axioms:[]` 是没有审计回执时的默认值，不代表已证实 `solution` 不依赖公理；本次没有 `solution` 的公理证书。
- 没有使用 `sorry`、`admit`、`native_decide`、新 axiom、额外 import、`unsafe`、`partial` 或 `meta`。
- gate 内核流程耗时 10,734 ms；含 prepare/脚本外围的结果耗时 10,749 ms。gate 时间为 2026-12-10T06:48:33.027Z 至 06:48:43.760Z（以实际 grade 记录为准）。

## 编译轮次、失败与修复

1. 初次按默认 entrypoint 启动时，容器在 Lean 运行前因缺少模型配置而退出；完整 stderr 为 `math-exp: model settings not readable at /run/secrets/swarm_settings`。没有读取该路径，没有挂载密钥或调用模型。改用 `--entrypoint node` 只执行本地脚本；该次失败的耗时未知。
2. compile-01：core 不识别 `lemma` 命令，报 `Submission.lean:4:0: error: unexpected identifier; expected command`；改成 core 支持的 `theorem`。Lean 子进程累计 5,388 ms。
3. compile-02：投影引理成功；碰撞文件的 `decide` 目标尚含自由变量 B，以及 `Fin.elim0` 的依赖函数形状不匹配。显式 `change Joins sampleGraph 0 1` 消去无关 B，并将 `Fin.elim0` eta 展开。该轮完整错误保存在 evidence；Lean 子进程累计 7,764 ms。
4. compile-03：Problem、投影文件、碰撞文件全部 exit 0；Lean 子进程累计 7,554 ms。归档的碰撞文件与成功编译的 `/tmp/formal37/blocker.lean` SHA-256 相同。
5. gate-01：辅助文件编译成功，完整解答审计按预期拒绝缺少 `solution`。未反复运行相同失败，也未运行负向探针以冒充 Claim 验收。

三轮局部 Lean 子进程累计 20,706 ms；加正式 gate 的 10,734 ms，共 31,440 ms（不是本次会话总耗时，不包含 Docker 启动、阅读和编辑）。token、计费和宿主全程成本未知。无双审、无 replay、无 UI 看板或阶段截图；本次仅为证明/gate/报告技术任务。

## 贡献、依赖与事件边界

f2 的计划来自本轮 V4 run，coder 仅承担形式化支持，没有把证明或碰撞见证注入 blind seat/prompt/materials，也没有回流到对照组。

| 维度 | 本次证据与边界 |
|---|---|
| 独立贡献 | f2 提出并集投影与单射计划的归属沿用获准 `03_analysis.md`，本次不读取原 response。coder 完成投影形式化并发现、形式化单射碰撞；不能将 f2 计划记为完整证明。 |
| 共同采用 | 只有本次事后 coder 复验采用该计划作为检验对象，不是原 run 的组内采用；没有新增 blind 研究者。 |
| 必要性 | 投影成立不等于该注入充分；具体 φ 已被反驳，不能声称它是成功 Claim 证明的必要依赖。 |
| 因果收益 | 没有对照支持协作收益；本次支持的是错误证明步骤可被形式化发现，不支持数学成功率提高。 |

四个事件分别记录：Claim 首次提出沿用 `03_analysis.md` 中 f2/000001 的记录；本次没有被更强完整定理覆盖；没有完整明确证明；没有作为完整解答选交。新增明确证明的是投影与 φ 的碰撞，不是 Claim，也不是 Counterexample。

本报告明确纠正本次所依赖 `03_analysis.md` 第 10、45、54、91、105 行附近“正确/充分注入证明”的判断；原分析保持不改，失败记录保留。本次不更改项目版本或长期核心决定。

## 交接阻塞

已完成的引理无未解 goal；最后错误是审计找不到 `solution`。未完成的数学义务是提供一个真正成立的单射/计数论证，不能把已被否定的单射断言作为接口假设塞进 `solution : Claim`。在这一核心语义问题解决前，本次停止于上述可编译部分和失败 gate，不宣称解题成功。

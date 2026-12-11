# 09 · Case 37：双实现精确计数与有限游标搜索

运行底座：Peri 宿主 coder 上下文，本地 TypeScript/Node。Swarm 计划/实际规模 0/0，Mini 原生会话 0；本轮计划/实际人数 1/1，累计/峰值 1/1，均为实现和计算支持角色，新增独立数学求解角色 0。协作模式为接收指定非盲材料后实现确定性工具，未派发其他 agent；不是 Mini 实测，也不是 Codex 直跑实测。此前实验累计人数、成本与峰值未知。未调用模型/API。

## 结论

- **C1 一致**：全部 `1≤n≤4` 连通标号简单图，共 44 图、646 个 `(E,T)`、10,034 个有序端点 case，直接枚举 BFS 与 partition-DP 逐项一致。`n=0` 无端点，Count 实例范围为空；工具的独立 Valid 检查也接受空域空图。
- 五个指定回归均恢复正确计数：7/7、9/9、12/12、126/126、558/558。
- **C2 部分完成，无严格负差**：25,000 个 `(E,T)` 组、253,048 个 `u<v` case。完整覆盖 n=4、n=5；n=6 只到下述游标，不是整个首批有限域全覆盖。
- **C3 部分完成，无加权严格负差，也没有原题 witness**：完成 n=4 的全部 16 个三边连通骨架，以及第一个四边骨架；每个骨架全部 T、u<v、固定参数中最多两条替换边。36,368 组、218,208 个 case。其余骨架没有覆盖。
- **只对完成范围阴性，不是 Claim 证明。** 没有 Lean Counterexample，没有完整 Claim 的 Lean 验收，没有解题成功声明。

## 输入与边界

按任务读取 `06_advisor_round2.md` 的计数和搜索方案、`05_formalization.md` 的 f2 诊断、`artifacts/f2_obstruction.lean`、只读 `.archive/37/public/Problem.lean`，以及 `03_analysis.md` 内指定精确计数；另读取项目要求的 core-log README、CHARTER 和 VERSION 及 TypeScript 工程约定。不沿材料中的历史链接读取答案或运行产物。

未读取密钥、sealed/private、REPORT/FINDINGS/board/packets；未改 `research/37`、runtime/controller/gate/verify。未 commit。起始工作树已有其他修改，本轮不接管、不回滚。此为 Case 37 已安排分支的技术复验，不是新数学样本，不重新登记选题。没有形成长期方向变更，故不新增核心决策、不改 VERSION 或核心索引。

独立输入边界：两套算法由同一个宿主 coder 实现；算法独立不等于独立作者/独立盲审。共享的仅是输入、结果容器、端点提取和范围检查；BFS 不调用 DP 的连通状态、merge、转移或 gadget 权重。独立终审未执行。

## 实现

新增 `v4/tools/finite-check.ts`，无第三方依赖：

1. **直接枚举**：分别枚举 A、B 的全部边子集，包括交叠的 11 状态；实际构建 2n 顶点邻接表，加入全部 T 竖边，从每个 false 层源点 BFS。事件同时成立时两边同时加一。计数使用 bigint；总质量为 `4^m`。
2. **partition-DP**：2n 个顶点的连通分区使用 canonical labels；初始合并 T 的两层副本，每条边四种转移权重均为 1。每步合并相同分区并检查前缀质量，终态按端点连通汇总。全部质量和比较使用 bigint，没有浮点概率。
3. **独立 Valid**：检查端点范围、严格方向、无重复和单层 BFS 连通；T、u、v 另做范围检查。
4. **输出**：所有 case 含完整 n、E、T、u、v、`countFalse/countTrue/delta/total`、valid、witness；大整数序列化为十进制字符串，负差不会被 Nat.sub 截断。
5. **搜索**：稳定顺序 `(n,m,edgeMask,assignment,t,u,v)`，edgeMask 相对于按 x、y 递增排列的完全图边。按完整 `(E,T,assignment)` 组停预算，next 是尚未处理的首个组，恢复含该组。无同构约简。
6. **剪枝**：首版不实际剪掉任何 T 或端点 case。归档仅标记 `endpoint`、`emptyT` 或 `none` 的可剪枝理由，并仍计算两个计数；全部 `|T|=1` 保留。`u<v` 使用任务指定搜索域，C1 另校验全部有序端点（含 u=v）。
7. **命中守卫**：出现负差立即停止扩域；先以独占文件保存 first-witness，再在严格负差及 Valid 守卫下尝试删除边、删除非端点顶点、减少 T、压缩非 T 二度内部点。不是全局最小化保证。展开图先另算普通 DP；≤12 边使用独立 BFS 复算，否则明确阻塞为未独立复核，不能认可为原题反例。Lean 材料记录公开 Counterexample 所需实例、计数和待证明桥接；本轮未触发此路径，未把未运行的命中流程当成通过验证。

## C1：逐项一致性及回归

`finite-c1-001.jsonl` 保存 10,034 条逐 case 双实现回执；summary 保存范围、已知实例与七种 gadget 的单层 fiber 回执。每个 case 检查计数、差和总质量，不只检查符号。任一不一致会抛错并阻止搜索；每次 search 都先重新运行全部 C1。

> 体积说明（2026-12-10 提交时）：五个逐 case 原始 JSONL（c1 2.3M、c2 69M、c3 4.6M+70M+9.3M）已移到 `.archive/experiment-v4-37/artifacts/`（本地，gitignored）；docs 目录只保留 summary 与 Lean 材料。上方 `--out ../docs/.../artifacts/...` 是生成时的原始命令，复跑时可把输出改到 `.archive/experiment-v4-37/artifacts/` 以避免仓库膨胀。

| 实例 | E / T / u,v | false / true | Δ |
|---|---|---:|---:|
| path-3 | `01,12 / {0,2} / 0,2` | 7 / 7 | 0 |
| path-3 | `01,12 / {0,1,2} / 0,2` | 9 / 9 | 0 |
| path-3 | `01,12 / {0,1} / 0,1` | 12 / 12 | 0 |
| C4 | `01,03,12,23 / {1,3} / 0,2` | 126 / 126 | 0 |
| K4−uv | `02,03,12,13,23 / {2,3} / 0,1` | 558 / 558 | 0 |

f2 碰撞只否定规范并集映射的单射步骤，不否定 Claim。工具保留 A∩B，没有采用失效单射或互斥 A、B 的替代样本空间。上述一致性只是该范围上的算法交叉检查，不是计算器与 Lean Count 的形式化等价证明。

## C2：完成范围与恢复游标

计划域：`4≤n≤6, m≤10` 全部连通标号简单图、全部 T、u<v。

实际归档：`artifacts/finite-c2-001.{jsonl,summary.json}`。

- 25,000 组；253,048 case；访问 784 图（包含最后一张只处理部分 T 的图）。
- n=4：全部 38 图，608 组，3,648 case，完整。
- n=5：全部 728 图，23,296 组，232,960 case，完整；此处 m≤10 已包含全部简单图。
- n=6：1,096 组，16,440 case；完整处理前 17 张五边连通标号图的全部 64 个 T，随后第 18 图只处理 `t=0..7`。
- 最后已完成组：`{"n":6,"m":5,"edgeMask":242,"assignment":0,"t":7}`。
- **下一待处理组**：`{"n":6,"m":5,"edgeMask":242,"assignment":0,"t":8}`。
- 最后图明确为 `E=[(0,2),(0,5),(1,2),(1,3),(1,4)]`；T 按位串对应顶点集合。
- 实际停止原因是 25,000 组预算，用时 10,919 ms，不是超时。记录 `endpoint` 189,750 case、`emptyT` 7,778、`none` 55,520，均未真正剪枝。

未完成：该游标及其后的 n=6 所有合法组，尤其其余五边图和所有六至十边图；n=6 十条边以上不在本批域内。不能由 n≤5 的阴性声称一般反例顶点下界。

C2 首次执行的工具 SHA-256 为 `85cd2b8560f7b886a59443472607f15742f9f227505254e7969ec8e7417ba7ff`，保留原始归档不覆盖。之后新增了 n=0 的 Valid 处理、C1 回执导出、命中候选展开复算和二度点缩减；没有改变 C2 的正域枚举/计数逻辑。最终工具摘要见 C1/C3 summary：`3bdf5a50439371c5ed682a0437e045ccc0d6cd874bade2d259350f43c3904e4e`。仓库工具可重放 C2，但未另存旧版完整源码快照，此为原始版本逐字节重放材料的缺口。

## C3：参数、实现性校验及完成范围

固定 `G={(1,1),(1,2),(1,3),(2,2),(2,3),(3,2),(3,3)}`，不允许平行直接边。每层内部边数 q=rℓ，d=2^q，b=(2^ℓ−1)^r，a=d−b；四状态精确权重为 `b²,ab,ab,a²`。每次展开分配互异的新内部顶点，不把这些顶点放入 T。检查展开 Valid 及 DP 总质量 `4^M`。

七种 gadget 均以单层显式子集+BFS 检验 a/b；测试另对七种 gadget 各自完整两层展开图比较 BFS Count 与加权 DP，包括最大 `(3,3)` 的 9 边图。C4 上部分单替换和双替换也比较完整展开 BFS、普通 DP、加权 DP。搜索时，对展开边数≤6 的全部组再做完整展开 BFS，实际 5,104 组通过全部 terminal 端点的 Count 对比。

一般展开等价依据：内部顶点没有竖边且无 gadget 外邻居，路径只能从该 gadget 两个 terminal 出入；每层所有内部配置按端点是否连接划分为 a/b 两个 fiber，两层独立给出四状态乘积权重。此为算法依据及局部穷举验证，**没有 Lean G1/G2 证明，也没有对每个大展开图完整双实现复算**；不能冒称全部 218,208 case 均经过展开独立复核。工具对负差候选强制展开普通 DP，并要求独立复算后才认可 witness；本轮没有负差可接受。

| 分片 | 骨架/参数范围 | 组 | case | 小展开 BFS 组 | 耗时 ms |
|---|---|---:|---:|---:|---:|
| finite-c3-001 | n=4,m=3,mask=7，全部 127 assignment×16 T | 2,032 | 12,192 | 304 | 1,029 |
| finite-c3-002 | 其余 15 张 n=4,m=3 图，全部参数及 T | 30,480 | 182,880 | 4,560 | 15,632 |
| finite-c3-003 | n=4,m=4,mask=15，全部 241 assignment×16 T | 3,856 | 23,136 | 240 | 1,366 |
| 合计 | 17 张骨架 | 36,368 | 218,208 | 5,104 | 18,027 |

三分片相邻，无重叠：001 的 next 为 `(4,3,13,0,0)`，002 从该游标开始，next 为 `(4,4,15,0,0)`，003 接续。最后骨架是 `E=[(0,1),(0,2),(0,3),(1,2)]`，即三角加悬挂边，不是 C4。

- 最后已完成组：`{"n":4,"m":4,"edgeMask":15,"assignment":240,"t":15}`。
- **下一待处理组**：`{"n":4,"m":4,"edgeMask":23,"assignment":0,"t":0}`。
- 三次均因预设完整组预算停止；没有全域完成声明。
- 未完成：n=4 其余四边及所有五/六边骨架；n=5..7 所有骨架及参数。稳定顺序优先完成前缀，本轮未实现 advisor 建议的非对称启发式重排，也不以已测树族代表其他骨架。

## 测试、命令与重放

在 `v4/` 运行，最终检查全部退出码 0：

```sh
node --test tests/tools/finite-check.test.ts
npx tsc --noEmit
npx tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --allowImportingTsExtensions --skipLibCheck tools/finite-check.ts tests/tools/finite-check.test.ts
```

13 tests passed，0 failed/skipped。v4 tsconfig 的 include 只列 src 和 tests；新测试 import 会带入 tools，另加定向 tsc 避免范围歧义。测试包含一致性、回归、Valid 拒绝样例、T 单点/空集/同端点、固定参数、展开 Count、分片恢复及独占输出不覆盖。没有跑真实模型、API、Lean 或全仓库测试。

实际搜索命令（`--out` 指向已存在档案时会拒绝覆盖；重放应使用新 basename）：

```sh
node tools/finite-check.ts validate --out ../docs/experiment-v4-37/artifacts/finite-c1-001
node tools/finite-check.ts search --mode simple --min-n 4 --max-n 6 --max-edges 10 --ms 90000 --max-groups 25000 --out ../docs/experiment-v4-37/artifacts/finite-c2-001
node tools/finite-check.ts search --mode gadget --min-n 4 --max-n 7 --max-edges 10 --ms 90000 --max-groups 2032 --out ../docs/experiment-v4-37/artifacts/finite-c3-001
node tools/finite-check.ts search --mode gadget --min-n 4 --max-n 7 --max-edges 10 --ms 90000 --max-groups 30480 --start '{"n":4,"m":3,"edgeMask":13,"assignment":0,"t":0}' --out ../docs/experiment-v4-37/artifacts/finite-c3-002
node tools/finite-check.ts search --mode gadget --min-n 4 --max-n 7 --max-edges 10 --ms 90000 --max-groups 3856 --start '{"n":4,"m":4,"edgeMask":15,"assignment":0,"t":0}' --out ../docs/experiment-v4-37/artifacts/finite-c3-003
```

续跑使用上述 next，out 换新 basename。计时预算只在完整组之间检查，单组可能超出预算；不是硬实时限制。12 边以上直接 BFS 会明确拒绝，不能把未执行复核标成成功。

## 归档索引、成本与证据口径

本报告为独立轮次报告和本轮总索引；不修改并发维护的总报告：

- `v4/tools/finite-check.ts`：实现与 CLI。
- `v4/tests/tools/finite-check.test.ts`：13 项测试。
- `artifacts/finite-c1-001.jsonl`：10,034 条双实现回执；同名 summary 保存回归及 fiber。
- `artifacts/finite-c2-001.jsonl`：253,048 条简单图 case；同名 summary 保存预算、游标、摘要。
- `artifacts/finite-c3-001.jsonl`、`finite-c3-002.jsonl`、`finite-c3-003.jsonl`：218,208 条 gadget case，保存明确展开 E；同名 summary 保存分片和展开校验计数。

全部是新文件，不覆盖失败稿。本轮首次测试即通过；一次工具目录列举返回目录不存在，随后通过 Write 创建新工具及父目录；这是定位结果，不是计数失败。中间加测最大 gadget 后，测试从 12 项扩为 13 项，再次全通过。独立审查者、外部复核、Lean 桥接和终审未执行。没有新数学命题的首次提出/更强覆盖/Lean 证明/实际交付事件；实际交付是计算工具与有限阴性证据。

可见成本为本地搜索耗时、测试耗时及归档规模（JSONL 合计约 162 MB）；模型 token、货币成本、CPU 峰值和内存峰值未知。没有证据证明该工具是后续证明的必要依赖、已被共同采用或产生因果收益；仅有本轮实现、回归和有限搜索的直接执行证据。无对照组或对照回流。

无答案题面保留在只读 public Problem，本轮未改写。单窗状态以本报告结论/游标表和每份 summary 为准；没有新增图形看板或阶段截图，没有把未生成的截图列作档案。后续若要求图形归档，尚需补齐。

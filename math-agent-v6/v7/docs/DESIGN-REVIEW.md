# Math Agent v7 · 独立设计校验记录

2026-12-16　｜　校验对象为《Math Agent v7 · 三层证明循环规范》设计候选 7.0

**五个审查席对修订稿给出设计通过结论。** 预设的 12 个场景均能得到一致判定。另核对了 v6 的实际试检记录，并用有限枚举检查协作归因条件。尚无 v7 运行时、Mini 部署或新数学题的效果数据。

| 检查对象 | 本轮做了什么 | 仍不能据此推断 |
|---|---|---|
| 规范 | 分工审查、反例、修订后二审、两张 Mermaid 图渲染 | 已在产品中实现 |
| 源码与历史 | 按固定提交核对 41 项 SHA-256，复算 3 张结果表和 5 份逐题记录 | 整个累计压缩包已通过校验，或本轮重新运行过 Lean |
| 判定逻辑 | 穷举三节点有序图的有限证据组合，核对两种归因表达式 | 模型会给出正确建议、审阅者一定能找出无用证明 |
| 运行与效果 | 未执行 | 交接能提高成功率，团队已突破单席上限 |

## 1　先纠正基线认识

此前示意图将 v6 主批修订画成原作者回写。实际主批在首轮交付后，仅当存在失败模块时，独立整合作者才有一次修订机会，共用 3 次本地检查，禁止改写通过模块。作者交稿前还可多次自行试检。F 的加时方案另有最多三批的固定接口接力，限时 L 则没有整合修订。历史版本的这些条件保持不动。

| 历史集合 | 团队证明席第一次试编失败 | 单席和复测第一次试编失败 | 首轮后整合作者实际触发 |
|---|---:|---:|---:|
| 主批 A、C、G | 6 / 9 | 2 / 3 | 0 |
| 追加 F | 2 / 3 | 2 / 2 | 0 |
| 限时 L | 2 / 3 | 2 / 2 | 未设置 |
| 仅按席位合计 | 10 / 15 | 6 / 7 | 0 条记录 |

复算以题号、席位为键。先把 seats.csv 的 checks 与 trials.csv 条数逐席核对，再取 trial 为 1 的本地检查，按 compile_failed 计数。22 个答题席只有一份首次试编源码与正式交付字节完全相同。所有 95 次探索中有 54 次未编译通过。**首个试编可以只是探路用的片段，不能据此估计完整答卷的一次错误率。**

主批三题及追加 F 的 initialModules 均含三个模块。L 按自己的时钟判据处理。42 条角色记录中无 repair。结果表有 12 份整题稿，三票共 36 项，团队实际使用且删除后失败的依赖共 11 条。五个团队都通过，同题也都有单席通过。旧记录没有给出换人的因果效果。不能把未触发写成接力成功率为零。

[试稿表](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/results/trials.csv) · [席位表](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/results/seats.csv) · [整题表](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/results/solutions.csv) · [主批修订入口](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/src/lab.ts#L34-L63) · [补充接力入口](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/src/scale.ts) · [限时规则](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/v6/docs/LATENCY.md)

## 2　五席独立复核

本次用五个分开的审查上下文，分别核对指定材料，随后阅读同一份规范并复审修订。各席共享任务背景和工作区。这里的独立指分别受托、分别提交意见，不代表不同模型、进程级隔离或正式盲审。以下为意见摘要。

| 审查席 | 首轮提出的风险 | 最终处理 | 结论 |
|---|---|---|---|
| Cogentic | 调度器越权决定数学路线，联合审查与候选合成混淆 | 研究者提案，顾问只调流程。分阶段封批，所有稿都审，只有所选组合的必要稿须全部合格 | 通过 |
| Peri | 受理不等于结束，取消后可能双写，输入去重不能保证无额外成本 | 同键查账、旧租约释放后交接、不同实际调用分别记账、历史宿主单列 | 通过 |
| Fusion 与 v6 | 无向连通仍可能存在闲置模块，隔离席可能通过简报获知同伴材料 | 从 Claim 反向遍历须覆盖全部模块。联合审查和跨轮反馈限制在获准协作域 | 通过 |
| 独立反证 | 目标为假时换人无效。给已被证伪的路线加一个必败对照会夸大改图收益 | 精确限定反例范围。未证伪瓶颈才做固定图对照。接力署名绑定最终实际证明路径 | 通过 |
| 验收样例 | 缺测锁卷与有效失败混同，删参未测也可能归功 | 正式封存与有效作答分列。仅采信因缺失前提失败且数学用途已审的边 | 通过 |

## 3　预先固定的 12 个场景

各例假设其余准入条件已满足。结果属于按规范逐项核对，不代表对 v7 程序执行了单元测试。

| 序号 | 输入 | 预期结果与纸面复核 | 规则 |
|---:|---|---|---|
| 01 | 作者 A 未封稿，局部类型错误，仍有额度 | 原作者另存修订版，重检并记账 | 2.1 |
| 02 | 同轮已提交，A 和 C 的条件定理已核验，仅 B 有缺口 | 原尝试结算并获同意后，下一轮只换 B，重验组合 | 2.2 |
| 03 | 独立反例否定 P，研究者提出 P′，审批完成 | 保留 Claim，新图重验受影响路径，其余候选重验后复用 | 2.3 |
| 04 | Advisor 因多次失败指定技巧并宣布一条路线无望 | 拒绝该指令，只保留流程建议 | 1 |
| 05 | A 已提交，B 尚未封稿，要求看 A 的诊断 | 拒绝同轮互读。轮末提交后再按权限判断 | 2.1、3 |
| 06 | 正式选交已经锁定，终审拒绝并请求回改 | 保留拒绝，禁止续改、换卷和回传 | 6 |
| 07 | 剩一次检查，同时发来两份申请 | 原子预留至多一份。恢复和换人不恢复额度 | 4.2 |
| 08 | 新图已启用，旧计划的稿件迟到 | 只入原档，不能取得当前写入权或继承旧票 | 4.2 |
| 09 | Mini 返回 202 后断线，执行终态不明 | 保留预留，按原键查账。未知不能变成数学失败 | 5 |
| 10 | 单稿审通过 h1，联合审通过 h2 | 禁止晋级，须同一批次同一摘要双通过 | 3 |
| 11 | 整题正确但替补作者只被包装器传入无用参数 | 可保留数学结果，不算该交接贡献。无其他有效跨作者边时不算协作 | 6 |
| 12 | 团队协作通过，S 有效未解，S2 超时无答 | 只记首次差异，严格独有缺测 | 6 |

另外核查了两项真实历史故障。Case 37 的某次 turn 已结束但只有用户输入，不能伪造答卷。含两段 assistant 内容时，也不能只根据条数否决，须核对最终标记与身份。两种情况都不提供数学改图理由。[原始故障说明](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/README.md#L27-L52)

## 4　有限逻辑校验

**证明路径。** 三个有序节点 A、B、C 最多有三条边。按前提提供者指向使用者记为 AB、AC、BC。从 C 逆向可达全部节点的图恰有三种，分别为 AB 与 BC、AC 与 BC、以及全三边。枚举全部八种候选图后，逐一比较反向遍历与条件 BC 且（AB 或 AC），结论相同。

对三种合法图，给每条存在的边五个布尔输入，依次代表局部使用、整题使用、两端出现在最终证明中、删参造成相关失败、审查确认数学用途。五项全部满足才取有效。另取作者相等关系的五种划分 AAA、AAB、ABA、ABB、ABC。两个二边图与一个三边图合计 5 × (2 × 32² + 32³) = 174,080 种组合。

- 判法一从 C 只沿有效边反向走，检查是否找到至少两位作者。
- 判法二检查作者不同的 B 能否通过 BC 到达 C，或作者不同的 A 能否通过 AC 或 AB 接 BC 到达 C。
- 两种判法在所有组合上一致，其中 6,398 种满足跨作者路径条件。枚举输入没有实际概率含义，部分值在真实运行中相互关联。

**终审判定。** 在候选及身份已固定的前提下，枚举精确目标、机械检查、三张票及重放这六个布尔量，另加协作路径是否成立。将两次单席分别划为无答、故障、有效未解、成功、未决。共 3,200 个组合，只有全部验收通过、协作成立、两次单席均有效未解的一个状态满足严格独有定义。此项核对布尔判定的内部一致性，不验证底层证据是否真实。

## 5　核查范围与累计交付状态

- 数学仓库固定于 [e6b345a9](https://github.com/KonghaYao/math-agent/tree/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6)。始终以其 math-agent-v6 子目录作为累计源码参照，未用根目录 v4 替换。依据 [AGENTS.md](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/AGENTS.md)、[BASELINE.json](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/BASELINE.json) 和 [PROGRESS.md](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/PROGRESS.md) 核对版本身份。
- Peri 参照 [5.7.1 同版本源码](https://github.com/KonghaYao/peri/tree/008fd90ef85465737f6040d9fb2578a887cf54a2) 与 [主干设计快照](https://github.com/KonghaYao/peri/tree/d0f078bdc0511480846e166e791a4049a5406fd4/docs/design)。固定镜像的运行能力还需实测。论文参照 [Cogentic v2 图 1 与第 2 节](https://arxiv.org/html/2609.40324v2#S2)。
- 对 [父版 SHA256SUMS](https://github.com/KonghaYao/math-agent/blob/e6b345a9e697a8aaadce68445235b37311799155/math-agent-v6/SHA256SUMS) 与同一提交的未截断目录树逐项对照。637 个列名中 635 个位于仓库。缺 original/math-v4-fusion-20261211(1).zip 与 Math-Agent-v6-Blind.zip。所选 41 个文本文件独立计算的 SHA-256 全部匹配父清单。其余文件仅比对路径，未声称字节一致。
- 原始 ZIP 预期 SHA-256 为 6468d62986f14a86c2f68f1179231ec11e3611651237f5ebd077700c0e582fef。盲测包预期 SHA-256 为 9b338142aef444a1b015b97e0cc974d935021cd93f92907e8d7ce1b9bae36966。未以重压缩文件替代，未更改父项目代码和清单。
- 校验版规范 SHA-256 为 b61abf087e9ed93e9106356bef17b51a29ac457bec05af589523be48219e753d。两张 Mermaid 图均完成浏览器渲染检查。该摘要绑定设计稿，不是工程发布签名。

### 41 个摘要匹配项

下列路径相对于累计目录。

| 范围 | 实际核对的文件 |
|---|---|
| 累计与历史 | AGENTS.md、BASELINE.json、PROGRESS.md、manifest.sha256、history/2026-12-13-merge.json |
| Fusion | code/FUSION.md、code/scripts/fusion-v6.ts |
| code/src/lab/fusion | blueprint.ts、candidates.ts、decisions.ts、journal.ts、lean.ts、materials.ts、mini.ts、reuse.ts、review.ts、workflow.ts |
| v6 协议 | v6/PROTOCOL.md、v6/docs/ 下的 DESIGN.md、EXTENSION.md、LATENCY.md、SCALE.md |
| v6/kernel | Audit.lean、gate.ts |
| v6/src | check.ts、contracts.ts、engine.ts、lab.ts、replay.ts、scale.ts、store.ts、trace.ts、window.ts |
| v6/results | A.json、C.json、F.json、G.json、L.json、seats.csv、solutions.csv、trials.csv |

### 累计进度待录条目

2026-12-16　v7 设计。继承 v6 既有的条件定理、独立整合修订与整题验收，定义自修、接力、重规划的授权、跨轮证据、预算和停机规则。五席设计审查及十二项场景走查完成。未修改执行逻辑，未运行新题，未宣称协作增益。该条为待并入记录，当前可运行版本仍为 v6。

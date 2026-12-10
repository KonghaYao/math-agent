# Case 28 · V4.2 + V4.3 技术 sweep 登记

- 日期：2026-12-09
- 性质：对归档题目的 V4.2+V4.3 技术 sweep；不是新数学样本，不是 V4.1 基线，不是 V4.4 正式验收。
- 底座：Peri Swarm Mini 公开镜像 + 单容器；未接 Cluster，未改上游 Mini，未使用 Codex 直跑。
- 权威标准：`standard/multi-agent-roles.md`（只读）；本 runner 不读 private/REPORT/FINDINGS/board/packets。

## 公开材料

| 文件 | sha256 |
|---|---|
| `.archive/28/public/Problem.lean` | `f0a26a213878e56487fd517ff14225a41aceecfa9d8725f44ed45df27d19545e` |
| `.archive/28/public/TASK.md` | `009a18f8737078b0bafadc6f23b748557db4a15ced7aabaa54c3dec3d8493dc9` |
| `.archive/28/public/lean-toolchain` | `42779d67b81608af8a12aa4328d2ab47ca201925b3b2bd68369587b5340bb434` |

## 目标

- 公开 `Problem.lean` 没有 `Target` 声明；本 case 为 process-only。
- no Target declaration in public Problem.lean; process-only
- 归档 sealed target 未读；不声称与本次公开目标相等。

## 席位与预算

| 组 | 席位 | 回合 |
|---|---|---:|
| S | s1 | 4 |
| I | i1,i2 | 各 2 |
| F | f1,f2 | 各 2 |
| H | h1,h2,h3 | 各 3 |
| V | v1 | 1 |
| R | r1,r2 | 各 1 |
| fork | A,B,C | 各 3 |

- 研究回合 21；峰值并发 6。
- 模型 deepseek-flash；顺序 MCP（一条 assistant 消息最多一个 case_files 调用）。
- 预算缩减且 S/I/F/H 不相等：这是技术 sweep，不是等资源对照，不用于 V4.4 结论。

## 四事件（原命题）

| 事件 | 记录 |
|---|---|
| 首次提出 | 归档 Case 28 的 public 题面；归档提出过程 sealed，未读取 |
| 被更强定理覆盖 | 未知（sealed） |
| 明确证明 | 本次运行记录；只有完整 public Target kernel check + 双审 + 干净重放才算 |
| 实际选作交付 | 本次运行记录；未通过则 `incomplete` |

## 历史缺口与流程声明

- `research/28/README.md` 不存在/为空；fresh 与 admit 流程无法按该文件执行。本文件只登记“归档题的技术复验”，不伪造新题记录。
- 已覆盖历史：Case 28–37 均在 `.archive/`；本次只读 public，不读 private。
- 独立选题者/独立主题复核者不参与求解；本题不是新样本。
- Case 28 先验反例材料：`smoke-h1/exp28-h1-flash-seq-20261209T112545Z/work/h1/turns/1/counterexample`（Work.lean, result.json, check.log）；只用于 intake 记录，不注入席位提示词。

## 撤回与纠正

- 本登记不撤回任何归档结论；只声明技术复验、sealed、不声称首创。
- 首稿失败保留；结果 correctness 不作成功判据。

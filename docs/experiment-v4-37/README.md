# Case 37 decision loop · 总索引

- 性质：V4 技术复验/架构循环，不是新数学样本；不覆盖 `research/37`，只读 `.archive/37/public`。
- 目标：产出完整 `theorem solution : Claim` 或 `theorem solution : Counterexample`，通过干净 kernel gate；若没有，记 `incomplete`，不记 `process-only`。
- 循环：advisor 分析 → coder 改架构 → 执行一次干净任务 → 分析 → 必要时下一轮。

## 轮次

| 文件 | 内容 | 状态 |
|---|---|---|
| [00_advisor.md](00_advisor.md) | 旧 run 诊断、P0/P1/P2 修改清单、干净运行协议、验收标准 | 完成（2026-12-10） |
| [01_architecture.md](01_architecture.md) | coder 实施的 decision target / 双根 audit / prompt / check / selection / focus 配置 | 完成（2026-12-10） |
| [02_run_report.md](02_run_report.md) | 干净 Case 37 decision run（partial，已停止；不覆盖归档） | 完成：`research/37-decision-20261210T034722Z`（`deepseek-v4-pro`，8 responses，1 SUBMIT rejected） |
| [03_analysis.md](03_analysis.md) | 8 个 response 的数学分析；f2 投影引理、单射被 05 否定、假反例、贡献/因果 | 完成（2026-12-10） |
| [04_incident_report.md](04_incident_report.md) | 2.5h 空转异常报告：时间线、原因、避免措施、plan-first 经验 | 完成（2026-12-10） |
| [05_formalization.md](05_formalization.md) | coder 形式化 f2 的投影引理 + Lean 碰撞；干净 gate 未通过；无完整 `solution` | 完成（2026-12-10） |
| [06_advisor_round2.md](06_advisor_round2.md) | advisor round 2：Claim 未决；精确计数搜索 + gadget；`|T|=1` 纸面论证 | 完成（2026-12-10） |
| [07_scripts_audit.md](07_scripts_audit.md) | 并发 verifier 对运行脚本的对抗检查；A/D/C/B2 完成（FAIL；B2/C P0=0） | 完成；runtime fix 见 08 |
| [08_runtime_fix.md](08_runtime_fix.md) | runtime/config/abort/model/negative-gate 修复、测试、镜像 digest、short probe 命令 | 完成；probe: `sonnet` alias 失败，见 11 |
| [09_count_search.md](09_count_search.md) | C1 双实现计数、C2/C3 精确搜索；完成范围无 witness | 完成（有界阴性，不是 Claim 证明） |
| [11_probe_report.md](11_probe_report.md) | short probe：`sonnet` 8/8 terminal failure ~6s；alias 不是 Mini model；改用 `deepseek-v4-flash` | 完成（2026-12-10） |
| [12_infra_sweep.md](12_infra_sweep.md) | freeze 复盘（无 host freeze）、deadline 900→1800s、37/30 clean 对照、v4 剪枝 | 完成（2026-12-10）；30 数学通过带 provenance 限制，37 未解 |
| [../Mini-feedback-20261210-turn-stall.md](../Mini-feedback-20261210-turn-stall.md) | 给 Peri Swarm Mini 的 turn stall 外部测试记录与改进建议 | 完成（2026-12-10） |

## 当前信号

- **f2 的投影引理成立，但注入步骤被 05 否定**：`φ(A,B)=(A∪B,A)` 不是单射；Lean 碰撞 `E=[(0,1)]`、`T≡true`、`u=0,v=1`、`p=(E,[])`、`q=(E,E)`；`φ(p)=φ(q)=(E,E)`。因此 f2 的 `#cross≤#same` 不成立；**这不是 Claim 的反例**。下一步需要新的注入/计数/coupling 方案，不是形式化 f2。
- **h2/h3/i1 的“反例”均错**：正确 7/7、9/9、12/12；旧 f1/i1 的 C4/K4−uv 也是 126/126、558/558。notes 里的计数不能替代 Lean。
- **运行层异常**：raw `deepseek-v4-pro` 绕过 config profiles（`sonnet` active = `deepseek-v4-flash` / effort max），2.5h 仅 8 个 response；已停止；客户端已改 focus 默认 `sonnet`，focus CLI 拒绝 raw model；Mini turn/phase timing 是第二层。
- **math search（09）**：C1 n≤4 双实现全一致；C2 253,048 cases（n=4/5 全、n=6 部分）、C3 218,208 cases 无 witness；只对完成范围阴性，不是 `Claim` 证明；下一游标已记录。
- **runtime fix（08）**：`sonnet` 镜像/entrypoint/CLI raw 拒绝/abort run.json/negative gate 已修；host `tests/tools` 43/38/5、容器 decision37 11/11；short `sonnet` probe 与 C P1 coder 进行中。
- **short probe（11）**：`sonnet` 8/8 terminal ~6s；`deepseek-v4-flash` 被 entrypoint raw 拒绝；flash5 `deepseek-flash` 在 08 runtime 下 7 turns/**7 responses（3 PLAN + 5 undefined）**/**0 checks**；0 checks 是 1-turn 预期，不是 applyDecision 回归；8h 是 host pause（更正：8h 是 UTC/CST 时区误算，见 12；宿主睡眠窗口 62s/实睡 28s）。clean 需要多回合。
- **infra sweep（12）**：没有 host freeze；37 clean 的 4 个失败是 gateway `no final_answer assistant`（937–969s），deadline 已从 900s 提到 1800s；30 clean 以 `s1-000004` 通过 kernel/verifier/replay（review 独立性不足、`mechanism=false`，不是 V4.4 验收）；v4 剪枝 152 文件、镜像 `v4-pruned3`。

## 边界

- 旧 `research/37` 只读；新输出根 `research/37-decision-<UTC>`。
- 不把 f1/i1 的手算反例当答案：独立复核为 126/126 与 558/558（非反例）；新 run 必须用 Lean 证明计数，不能只写 notes。
- 不把“对 u,v 求和”的总量恒等式当成逐点 `Claim`；reviewer 必须检查 quantifier。
- 不把 `solution : Claim` 的 decision pass 写成 V4.4/架构验收；本轮只解决 37 的完整证明问题。

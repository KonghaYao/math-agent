# 版本状态

版本状态为历史记录；旧 `versions/v3`、`v4` 源码在 `.archive/versions`（本地），当前 V4 源码工程在 `v4/`。

2026-12-10 夜 · **v4 剪枝为 V4.x 代码本体；Case 30 数学通过（带 provenance 限制），Case 37 clean 4-turn 未解。** v4 删除 152 个 tracked 文件，保留通用 28–37 控制器；Case 30 的 `solution : Target` 通过 kernel gate、verifier ACCEPT、双 review 与 replay，但 review 独立性不足、mechanism 未过；Case 37 在 35 turns/13 checks 后仍 incomplete，4 个失败均为 `no final_answer assistant`。见 [12](experiment-v4-37/12_infra_sweep.md)、[D021](core-log/decisions/D021-adversarial-first.md)、[D022](core-log/decisions/D022-v4-prune.md)。

2026-12-10 · **V4 archived 数学候选：条件成立，但被对抗验证削弱，未验收完毕。** 10 个 archived case 中 6 个至少有一份 kernel-complete 候选（post-hoc best-of；单次运行 selected 仍 0/10）；29–34 6/6、positive 29–36 为 6/8、整体 6/10；0 kernel proof 在 29–34 主要是 selection/protocol 假阴性，0 strict proof 未测；35/36 无 SUBMIT、37 process-only；target 是 public，不是 sealed 原题。V4.4 新密封题另列；E1 复核后再定验收。核心日志 016、017。

2026-12-09 · **V4 首批技术 sweep 完成。** Cases 28–37，10/10 跑通，258 原生会话/284 turns/223 checks，0 proof，8 incomplete/2 process-only；H/demand/bridge/证据依赖 0，涌现 not_proven。核心日志 015。

2026-12-08 · **V4 方向已确认，实施参数待冻结。** 见 [D020](core-log/decisions/D020-v4.md)、[014](core-log/entries/014-frontier.md)和[接手基线摘要](../AGENTS.md)。当前最新正式收官代际为 V3。下方按时间倒序保留各阶段当时的状态。

2026-12-08 · [V4 设计评议 01](../v4/docs/README.md) 与[路线](../v4/docs/ROADMAP.md)供负责人审阅，未批准实施。

2026-12-08 · [V3 正式研究收官](../versions/v3/CLOSE.md)，负责人决定见 [D019](core-log/decisions/D019-close.md)。标记 v3-research-complete。下方为当时记录。

2026-12-08 · [Case 37](../research/37/REPORT.md) 记录双层图压力测试。三种协作条件均已通过。见核心日志 013。本题不改变正式版本判据。

2026-12-08 · 负责人确认 V3.1–V3.4 首轮验证完成，保留对协作深度的质疑。见 [D017](core-log/decisions/D017-depth.md)。下列门槛判断继续有效，未宣布正式版发布。

2026-12-08 · [V3.1–V3.4 首批研究结算](../versions/v3/RESULTS.md)。四项均已完成首轮试运行。V3.1 受控样例通过，效果未定。V3.2 在固定流程内完成自主合作，另题提前提请停机。V3.3 保留集中参照。V3.4 未触发扩至 40 人，最优规模与动态策略未定。V2.4 信心方向的证据单列。此前完成基线为 V2.3 research 02。见 [路线](../versions/v3/ROADMAP.md)、[基准](../versions/v3/CATALOG.md)和[验收材料](../versions/v3/REPRODUCE.md)。

V2.3 research 02 · 2026-12-08 · Case 28。逆向错误任务、主动识别、完整分类、自选推论和明示提取分别验收。研究版本。

V2.3 research 01 · 2026-12-08 · Case 27。首轮未解，递归扩展后原题通过，双审接受。研究版本。

V2.2 research 02 · 2026-12-08 · Case 26。主轮未通过。追加分工完成原题。Mini 实机局部集成通过。未升级至 V2.3。

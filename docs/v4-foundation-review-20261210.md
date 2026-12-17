# Peri Swarm 与 V4 技术基础评估

- 日期：2026-12-10
- 状态：评估报告
- 快照：HEAD `2db6768`，工作区含未提交的 controller 修复
- 范围：Peri Swarm Mini 集成、V4 控制器、验收与测量管线
- 来源：`v4/` 代码、`standard/` 文档、`docs/Mini-feedback.md`、`docs/Mini-feedback-20261210-turn-stall.md`、`docs/experiment-v4-defects/`、`docs/experiment-v4-37/`

证据等级：1 观察（代码或数据直接可见）；2 推断（由代码路径或文档推出，未在容器内复现）；3 假设（待测）。

## 结论

当前系统是可运行的研究原型，还没到可验收的 harness。传输与校验层比运行时层成熟，Lean gate 比验收与测量层成熟。设计描述的是 V4.1/V4.4 的研究平台，实现是 archived case 的 sweep 控制器加合成端到端测试，中间缺一层受控实验和一层真实成功路径验证。

## 1. 运行时

(1) turn 只有 `completed` 和隐式失败。`404`、`queued`、`in_progress` 都按未完成重试，其他状态统一抛 `terminal failure or approval required`，`failed` 和 `error` 不进入客户端可消费的状态（`v4/src/mini/src/transport.ts:237-240`）。`202 + lastItemSeq:1` 只证明输入落库，不证明 worker 启动（`transport.ts:96-99`）。

(1) 没有队列位置、`429/Retry-After`、per-tool timeout。heartbeat 只证明宿主进程活着，phase timing 只到 seat 级；15 分钟空转只能记成 poll timeout（`transport.ts:234-244`）。

(1) 每个 turn 新建 session，run 级 `--resume` 被拒绝。宿主异常退出时，已接受的 turn 可能永久 `in_progress`，代码里没有 cancel。(2) tini 加前台子进程可能延迟 TERM trap，abort 记录可能不写；这一条未在容器内实测。

(1) profile 映射不一致。入口脚本把 `sonnet`、`haiku`、`deepseek-flash` 都折成 `deepseek-flash`（`v4/experiment/entrypoint.sh:57-62`），传输层却按 `sonnet → deepseek-v4-flash` 校验（`transport.ts:20-21`）。`sonnet` 与 `haiku` 实际不可区分，`model_actual` 只取每个 seat 第一 turn 的实际模型，缺 provider 和 effort（`v4/scripts/run-v4-case.ts:2057`）。

(1) 运行状态不反映结果。所有 turn 失败时，`run.json` 仍写 `status: 'completed'`，`result` 为 `incomplete`，CLI 退出码仍为 0（`run-v4-case.ts:1978`、`:2022`、`:2308`）。

## 2. 独立审查

(1) 审查席根目录含 `selected/grade.json`，`audit.ts:331` 还要求 reviewer 必须有这份 grade 记录；29 的审查直接引用 gate 的 `pass:false`。这与 `standard/architecture.md` 的“审查不读 gate 结论”冲突。

(1) 31/34 的 verifier 用池内 artifact 替代 selected 后 ACCEPT。当前把 verifier 加进成功谓词（`v4/src/lab/coop/settle.ts:218`），但 ACCEPT 仍未绑定 selected 的 sha；verifier 还可以基于 pool artifact 接受（`run-v4-case.ts:1631-1660`）。

(1) 代码里的“每臂两票”是一份 selected 上的两票，没有 arm 维度。归档记录里 29–34 的 14 张 reviewer 票全 REJECT，没有一次真实双 ACCEPT。

## 3. 选交与成功谓词

(1) 28–37 的 0/10 selected 来自旧控制器。29–34 的 `submit.solution` 多为 8–12 B 占位，完整证明留在 `lean` 或 passing check 里；旧控制器只把 `submit.solution` 写成 draft，顶层 `lean` 只用于 check。当前控制器改成每次 SUBMIT 都 gate、所有 draft 参与选择，但仍只把 `s.solution` 写成 draft（`run-v4-case.ts:1190`），顶层 `lean` 不进入 draft（`:1018`、`:1051`），passing check 也不提升为 draft。

(1) 6/10 是事后 best-of。10 个 case 中 6 个至少有一份 kernel-complete 候选；单次 selected 仍 0/10；0 strict proof 未测；35/36 无 SUBMIT；37 process-only。

(1) 干净重放没有真实跑过。28–37 为 0；当前 replay 是同容器新目录重编译，不是独立干净环境（`run-v4-case.ts:1715-1724`）。fallback 选到另一个 draft 后清空审查并把 verifier 置 REJECT，没有对 fallback 重跑 replay（`:1719-1745`），这条路径不能产生 proof。

(2) Case 28 full 的 `gate28.prepare` 调用两次，`Problem.lean` 重复声明 `Case28.Target`，selected 是 `¬ Target` 反例；这一条只影响 28 full，不是 29–37 的通用 gate 缺陷。

## 4. 测量与报告

(1) Δ 用 `deltaCase(false, mathPass)`、`solvedS:false`（`run-v4-case.ts:1936`、`:1968`），结构上只能产生 0 或 1，28–37 全为 0。31 的 C 支解出、A 支未解出，A−C 为负仍被结构性记为反事实已观察。

(1) HEAD 的 handoff 用 check 文本里的声明名做匹配，当前 check 自己就能命中；28 有 42 条 handoff，33 条指向 15 B 空文件。当前改成同名同签名重声明，仍是语法绑定，不是 import 依赖图。

(1) 报告固定写“V4 架构的设计质量：好/优秀”（`v4/scripts/report-v4-sweep.ts:323`），015 曾把它当观察复述。08/10 只有实施者自报，没有独立验收。

## 5. 机制与证据

(1) 28–37 里 H、demand、bridge、撤回、干净重放都是 0。合成测试能用 `∀ m, m = m`、`0 < 1` 点亮 H/bridge，这证明调用链能走通，不证明数学语义。

(1) V4.1/V4.4 没有实现：没有强单人基线、没有 7/7/7/7 等预算、没有密封新题、没有统计检验。28–37 早于 08/10 修复，当前 `SUBMIT → gate → V → 双审 → replay` 的成功路径没有真实模型跑通。

## 6. 能支持与不能支持

能支持：

- 10 个 archived case 能跑完；Lean gate 对错误证明 fail-closed；07 的独立审计对核心 `AuditDecision` 给出 P0=0。
- 28–37 的机制触发情况是明确的阴性证据；0/10 的直接原因是选交，模型能证明的候选仍在归档里。

不能支持：

- H/demand/bridge 在真实模型里可工作；双审独立；干净重放已验证；Δ、W−L、V4.4 或架构增益。
- 28–37 验证了当前代码；`sonnet` 和 profile 声明。

最准确的说法：机制结构已落地，错误输入能 fail-closed；机制在真实运行中是否成立，还没有测到。

## 7. 优先修复

1. 只保留一条可执行验收链：selected sha → kernel → gate → 两名独立审查（移除 grade，挂 Problem/TASK）→ verifier 绑定 selected → 独立容器重放。任一步缺失就 fail。
2. 运行状态反映实际结果：全部 turn 失败时 `run.json` 不能写 `completed`，退出码非 0；SIGTERM 写 abort；turn 有 typed failed/error、队列位置、`Retry-After`、per-tool timeout。
3. 模型路径只留一套映射：请求 alias、实际模型、provider、effort 全记录；拒绝 raw model；坏 profile 在创建 session 前失败；`sonnet` 和 `haiku` 不能折叠。
4. 测量层重做：Δ 需要真实 solo 臂；fork 看方向；handoff 用 import 依赖；H/bridge 要有语义 gate；manifest 审计要扫额外文件。
5. 测试与文档同步：一个最小真实端到端 run，chaos 测试（worker 挂起、工具慢、429、断线），README、测试数、模块表对齐。

## 8. 局限

- 审计文档的快照是 1204 行控制器、`gate28` 在；当前工作树是 2310 行控制器、`gate28` 已删，部分缺陷已修。顶层 `lean`、grade 泄露、Δ 硬编码、报告文案仍在。
- `tini`、session idle、`toolCount:0` 是代码推断，未在容器内实测。
- Mini feedback 是外部测试记录，不是上游审计；turn stall 的首要变量是 harness 传了 raw model，Mini 的 turn 时序是第二层。
- 缺陷审计的原始结论已被 `adversarial_review.md` 裁定为 `CONCLUSION_WEAKENED`；本报告使用修正后的口径，不把 6/10 写成单次完成率。

## 9. 主要证据

- `docs/experiment-v4-defects/conclusion.md`
- `docs/experiment-v4-defects/03_math_acceptance.md`
- `docs/experiment-v4-defects/adversarial_review.md`
- `docs/Mini-feedback-20261210-turn-stall.md`
- `docs/experiment-v4-37/04_incident_report.md`、`07_scripts_audit.md`、`08_runtime_fix.md`、`10_controller_fix.md`
- `v4/src/mini/src/transport.ts`
- `v4/scripts/run-v4-case.ts`
- `v4/src/lab/coop/settle.ts`、`v4/src/lab/coop/audit.ts`
- `v4/scripts/report-v4-sweep.ts`
- `v4/experiment/entrypoint.sh`

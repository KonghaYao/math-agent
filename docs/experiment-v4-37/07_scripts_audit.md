# 07 · 并发对抗检查：运行实验脚本

- 日期：2026-12-10
- 方式：4 个只读 verifier 并发；不跑真实模型/API，不改代码/不 commit
- 状态：**A = FAIL；D = FAIL；C = FAIL（P0=0，P1×12）；B2 = FAIL（P0=0，negative gate P1）**；advisor round 2 仍在跑
- A 完整报告：`.peri/plans/verification-report.md`（本地、ignored）；本文件是结论先行摘要

## 一句话结论

客户端脚本确实有问题，且比 Mini 更直接：**当前运行镜像 `math-exp:v4-decision37` 不包含最新的 `sonnet` 配置修复**；abort 不写 `run.json`/timeline/`model_actual`；focus 标志与 sweep 仍能绕过 raw model 限制。host 源码的 `sonnet`/raw 拒绝是对的，但 runtime 不是。

## P0（必须先修）

### P0-1 stale image：`sonnet` 修复没有进入 runtime

- 镜像构建：`2026-12-10T11:44:19+08:00`；源码 model 修复在之后。
- 镜像内 `entrypoint.sh` 仍是 `MINI_MODEL=deepseek-v4-pro`；`seats.ts` 的 `FOCUS_CONFIG.model` 仍是 `'deepseek-v4-pro'`；镜像 CLI 没有 raw 拒绝。
- 无模型 dry-run 用 `MINI_MODEL=deepseek-v4-pro --focus` 在旧镜像上成功写 `run.json`，`model=deepseek-v4-pro`、focus 预算。
- §6 命令显式传 `MINI_MODEL=sonnet` 时模型名正确，但省略/拼错/复用 sweep 会静默回到 raw。
- **D 也确认**：容器内 `decision37.test.ts` 实际 `7 pass / 1 fail / 2 skip`（文档 `01_architecture.md:142` 写 `8/0/2`）；失败点就是 `FOCUS_CONFIG.model`（镜像 `deepseek-v4-pro`，源码 `sonnet`）。
- **影响**：下一次 run 可以精确复现 2026-12-10 的模型配置；必须重建镜像并记录 digest。

### P0-2 abort 不写 run.json/timeline/model_actual；同目录 resume 不可用

- `run.json`/`timeline.json`/`case.json` 只在流程末尾写（`run-v4-case.ts:1277,1308-1317`）；真实 abort 目录没有这些文件。
- 同一目录重跑被 prompt `flag:'wx'` 挡住（`EEXIST .../prompts/s1/000001.txt`）；entrypoint 也因输出非空拒绝 Case 37 重入。
- `transport.ts` 的 “resume the same key” 在 transport 层成立，但 CLI/entrypoint 层没有恢复路径。
- **影响**：这次 2.5h 之后只能从 38 个 `turn-failure.json` 手工推断；feedback 的“abort 写 run.json”没有实现。

## P1（重要，先修 P0 后处理）

- **focus 标志可绕过**：`EXPERIMENT_V4_FOCUS=0/true` 时 entrypoint 不传 `--focus`，CLI `focus=false`，Case 37 用 `SWEEP_CONFIG`（S4/I2/F2/H3），raw model 被接受。shell `${VAR:-1}` 与 CLI `=== '1'` 语义不一致。
- **sweep 默认 raw + 旧镜像**：`sweep-v4.sh` 默认 `MODEL=deepseek-flash`、`IMAGE=math-exp:v4-sweep`；对 28–37 全部传入；Case 37 默认 skip/`FORCE=1` 才跑；报告硬编码 `deepseek-flash`/15min。
- **报告与归档不符（D，P1）**：归档有 **1 个 SUBMIT**（`f1/000003`，branch=counterexample，`selected/f1-000003.lean` 3214 B），submit-gate 被 `screen` 以 `native_decide` 拒绝；候选自身 Count 2/2，不是 2<3。`02/03/04/README` 的“0 SUBMIT/0 selected”是错的，已更正。
- **f2 plan 可见性（D，P1）**：H/V 的 `visible.plans` 包含 f2 计划（h2/h1/h3 prompt 可见）；S/I/F 没有；没有证据 H 采用/引用。`03` 的“没有写进任何 prompt/其他 seat 没看到”是错的，已更正为“可见但未采用”。
- **negative gate 证据被高估（D，P1）**：`negativeGateV4` 的 4/5 decision probes 含 `axiom smoke_bad`，在 `screen` 阶段就被拒绝，没进入 `AuditDecision`；`badAxiomRejected:false` 但 `pass:true`；`01_architecture.md` 的“都走真实 AuditDecision”不成立。
- **`model_actual` 不是证据**：只回显第一个 research seat 的 `created.json.agent.model`；找不到就 `unknown`；source 固定 `unknown`；无法证明 `sonnet` → `deepseek-v4-flash`/effort max。
- **transport 严格 model 等值**：`transport.ts:85` 要求 `v.agent.model === s.model`；若 gateway 对 alias `sonnet` 返回 resolved `deepseek-v4-flash`，session 201 后会因 `session configuration drift` 失败。未用真实 API 验证；需要最小 alias probe。
- **15min turn timeout**：`h3/000002` 711s 成功只剩 189s；`h2/000002` 902s 超时。feedback 建议 20–30min 或按 profile 校准。
- **poll 状态/429 丢失**：`transport.ts:35-43` 丢弃 response body/`Retry-After`/`x-request-id`；`turn-failure.json` 只有 `elapsed_ms/error`；无法区分 queued/worker/model/tool。
- **默认 `DOGFOOD_OUT=/research/37`**：与旧 `research/37/run.json` 冲突；sweep 会 skip；必须用 fresh `37-decision-*`。

## C（controller/selection/prompt/R-V/fork，FAIL；P0=0）

- **P0=0**：没有发现最终 `AuditCase`/`AuditDecision` 错误接受非目标证明的路径；exact-type/axiom/screen 仍成立。这是好消息：最终数学门本身没被推翻。
- **P1-1 V 不进入 success**：verifier REJECT 仍 `proof`；V 只是装饰，`mathPass` 只数 R。
- **P1-2 fork C 看到 handoff/plans/claims**：freeze 写最终 state；C 声明 `materials:"never"` 仍知道 handoff/plan/claim；A/B/C 不是同一冻结状态的反事实。
- **P1-3 branch 只看最后一稿**：A 第 1 轮 good、第 2 轮 bad → `solved:false`；A−C 低估。
- **P1-4 handoff 仍由字符串 mention 触发**：`used_in_check:true` 不查 artifact 是否真的被 import/使用；trivial 注释即可触发 fork。
- **P1-5 H/bridge 可被 trivial `True` + 自报 obligation 点亮**：H statement 编译失败，`hGatePass:true`/`crossRepresentation.pass:true`。
- **P1-6 R/V selected/grade 不在 MANIFEST**；`auditSeatRoots` 从不运行；输入边界无法从 manifest 验证。
- **P1-7 prompt 泄露**：H/V 看到所有 seat 的 plan/claims；S/I 看到 pool 摘要；R 还看 grade；`promptLeak` 只查 research prompt。
- **P1-8 submit gate 瞬时失败**：好稿被永久排除，后续坏稿被选中，`result:incomplete`。
- **P1-9 dry-run 非 hermetic**：V/R/fork 无 responses 时直接调 `realTurn`；`--mode dry-run` 仍可能真实 API。
- **P1-10 Δ/fork/cost 膨胀**：incomplete 仍 `delta_case:1`；全 0 fork 仍 pass；unknown token 仍 pass。
- **P1-11 四事件未实现**：`settle.ts` 的 track/first/superseded/proved/delivered 是死代码。
- **P1-12 `collaborationCost` unknown 过滤反向**：全 unknown 时 `unknown.length===0`，仍 pass。

C 的 P2 还有：abort 无 run.json、V/R session 未记录、run.json/case.json 字段缺失、negative gate 不进 mathPass、publish/claim 未绑定、R/V branch 缺失、report/registration 固定 seats、`promptLeak` 不查 V/R/fork、`model_actual` 只读 research 等。完整记录见本轮 verifier 输出；`.peri/plans/verification-report.md` 被多个 verifier 共用，可能不是 A 的原文。

## B2（gate/AuditDecision，FAIL；P0=0）

- **P0=0**：核心 decision proof path PASS；valid Claim/Counterexample、defeq body、namespaced、经典 axiom proof 都通过；`True`、`Claim ∨ Counterexample`、`¬ Counterexample`、axiom、`sorry`、`native_decide`、额外 import、错误 root 都拒绝；镜像 decision37 10/10；未发现 wrong-proof bypass。
- **P1-1 negativeGateV4 decision 的 `pass` 不等于 AuditDecision 执行**：4/5 probes 含 `axiom`，在 `screen` 阶段被拒绝；`local_true` 是编译失败；`badAxiomRejected:false` 但 `pass:true`；删除 `Problem.lean`（ENOENT）仍 `pass:true`；测试只断言 `pass/probes`，未断言 reason/badAxiomRejected。
- **P2-1 `common.run` receipt**：`a.branch` 缺失或 branch/target 错配仍 pass；`a.graph` 非数组也 pass；生产 `gateV4Case` 有二次检查，当前不 bypass，但直接 `run(...,{targets})` 风险。
- **P2-2 AuditDecision 单跑接受额外 import**：端到端 `screen` 会拒绝；策略/深度防御缺口，不是 soundness。
- **P2-3 prepared Problem digest 未 pin**：`gateV4Case` 不检查 `frozenProblem`；只有 env `PROBLEM_SHA256` 存在时比较；`prepared.dir` 漂移会验证错题。
- **P2-4 `Target` + `Claim`/`Counterexample` 并存时 positive 优先**，不 fail closed；Case 37 当前不触发。
- **P2-5 final gate reason 丢 Lean 诊断**：类型错误/编译错误/timeout 都成通用 `AuditDecision.lean failed`；细节只在 step 文件。

## P2（后续）

- `loadConfig(focus=true)`/`runV4Case` API 仍接受 raw model；`--focus` 不限制 `caseId===37`。
- `toolCount:1` 只验证数量，不验证工具身份是只读 MCP。
- `report-v4-sweep.ts` 硬编码 `deepseek-flash`/15min；`deployment.json` 不记录 image digest；只扫 `research/<n>`，不发现 `research/37-decision-*`；filter/统计没有 `counterexample`。
- entrypoint 无 profile/alias preflight；Case 37 启动日志没有 model。
- 测试没有覆盖 CLI/entrypoint/sweep/stale image 的模型路径。
- `01_architecture.md` §6 没有 `PROBLEM_SHA256` pin；`common.ts` 只在 env 存在时比较 digest。
- `03_analysis.md` 的小图穷举没有归档脚本/输出；`04_incident_report.md` 的 `ack` 路径应为 `h2/000002/steps/000001/ack.json`。

## PASS 区域

- host 源码：`FOCUS_CONFIG.model='sonnet'`；host CLI 拒绝 raw、接受 `sonnet`；`tsc` 通过，`npm test` 80 pass/10 skip（宿主无 Lean）。
- `FOCUS_CONFIG` 预算/角色：S12/I6/F6/H6；verify 1、review 2；测试通过。
- transport 的 ack/`lastItemSeq`/分页/幂等、loopback-only、redaction、无 sandbox/只读 MCP 请求侧成立。
- 镜像/源码 diff 集中在 `seats.ts`、`entrypoint.sh`、`run-v4-case.ts` 的 model 相关行；其他 gate/Lean/transport 与源码一致。

## 下一步

1. 修 A/D/C/B2 的 P0/P1，重建镜像并记录 digest；先不启动真实 run。
2. 优先修 C 的 V-in-success、fork 冻结/own、branch 全 draft、H/bridge、R/V manifest、prompt leak、submit gate fallback、dry-run hermetic、Δ/cost、四事件；B2 的 negative gate 语义；再修 A/D 的 model/stale/abort。
3. 等 advisor round 2 结果，合并到本文件；再决定是否重跑 Case 37。B2 已完成：最终 decision gate P0=0，核心 proof path 是可靠的。
4. D 已完成，02/03/04/README 的“0 SUBMIT/0 selected”已更正为 1 SUBMIT（f1-000003）/1 selected（被 screen 拒绝）。
5. 不 commit；不把这次审计当成 Case 37 数学结论。

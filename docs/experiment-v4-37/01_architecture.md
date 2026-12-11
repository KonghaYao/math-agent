# Case 37 · V4 decision 架构实现记录

- 角色：代码实现（不做独立验收，不跑真实模型/API，不 commit）
- 日期：2026-12-09（session 01a25df1；镜像构建 2026-12-10T11:33+08:00）
- 依据：`docs/experiment-v4-37/00_advisor.md` 的 P0-1..P0-6、P1-1/P1-3/P1-4/P1-5
- 只读边界：未改 `research/37`，未读 `.archive/*/private`、REPORT/FINDINGS/board/packets、密钥
- 范围：`v4/` 实现 + 单元测试 + 无模型 dry-run + 镜像构建；**没有运行真实模型/API**

## 0. 结论

Case 37 现在会被识别为 `kind:'decision'`，`process_only:false`。`theorem solution : Claim` 与 `theorem solution : Counterexample` 都走 `AuditDecision.lean` 的双根审计；错误类型、added axiom、`sorry`、`native_decide`、额外 import 全部拒绝。每次 SUBMIT 立即 gate，研究结束从所有通过的提交中选择；R/V 都挂载 public `Problem.lean`/`TASK.md`，R 只看 `state.selected`。未完成时结果为 `incomplete`，不再写 `process-only`。

## 1. P0 实施清单

### P0-1 decision target adapter

文件：`v4/scripts/target-case.ts`、`v4/scripts/case-gate.ts`

- `TargetInfo` 新增 `kind: 'positive'|'decision'|'process-only'` 与 `reason`。
- `detectTarget`：
  - `target = Case<NN>.Target ?? root Target`；
  - `decision = Boolean(Claim && Counterexample)`；
  - 只有 `Claim` 或只有 `Counterexample` 时 fail closed 为 `process-only`，reason 含 `incomplete decision pair`；
  - `processOnly = kind === 'process-only'`。
- `PreparedV4` 新增 `kind`、`claim`、`counterexample`、`targets: string[]`。
- `prepareV4Case` 对 decision 返回 `kind:'decision'`、`target:null`、`receipt:null`、`targets:['Claim','Counterexample']`；`target.json` 写全 `kind/target/targets/claim/counterexample/receipt/reason`。
- 37 的最终 `run.json`/`case.json` 为 `target_mode:'decision'`、`process_only:false`；真正无 Target/decision 的 Case 28 仍为 `process-only`。

### P0-2 双根 audit

文件：`v4/src/verify/AuditDecision.lean`（新增）、`v4/src/verify/common.ts`、`v4/scripts/case-gate.ts`、`v4/scripts/lean-audit.ts`

- `AuditDecision.lean` 检查：
  - `Claim`、`Counterexample` 均来自 `Problem`，均为 `defnInfo`，均无 universe params，type 均为 Prop；
  - `solution` 来自 `Submission`，为 `thmInfo`；
  - `proof.type` 用 `Kernel.isDefEq` 对 `Claim`、`Counterexample` 分别判断，**恰好一个** defeq；两者都 defeq 报 `ambiguous decision type`，都不 defeq 报 `solution must prove exactly Claim or Counterexample`；
  - 公理白名单 `propext`/`Classical.choice`/`Quot.sound`；
  - `audit.json` 写 `target`（`Problem/Claim` 或 `Problem/Counterexample`）、`branch`（`claim`/`counterexample`）、`root`、`axioms`、`graph`，`graph[0].name` 仍为 `solution`。
- `common.ts`：`RunOptions.targets?: string[]`；receipt 检查改为 `targets.includes(a.target)`；若 receipt 有 `branch` 则只允许 `claim|counterexample`；`root`/`graph[0]` 检查保留。
- `case-gate.ts`：新增 `decisionAuditSourceText(claim, counterexample)`，两个标识符均过 `^[A-Za-z_][\w'.]*$` 白名单；`gateV4Case` 增加 decision 分支，校验 `audit.branch` 与 `audit.target` 一致；`V4GateResult` 增加 `branch` 与 `kind:'decision'`（同时保留 `kernel` 用于 positive）。
- `negativeGateV4` 对 decision 生成并全部要求拒绝：
  - added-axiom `Claim`；
  - added-axiom `Counterexample`；
  - `solution : True`；
  - `solution : Claim ∨ Counterexample`；
  - `solution : ¬ Counterexample`。
- `lean-audit.ts` 的 `Problem/Target` 硬编码仅用于 legacy positive kernel path；decision 只走 `verifyRun` + `AuditDecision`。

### P0-3 prompt / 交卷 / 反馈

文件：`v4/scripts/run-v4-case.ts`

- `promptFor` 的 `target_mode` 为 `decision: prove exactly one of Claim or Counterexample`；`target` 为 `{claim:'Claim', counterexample:'Counterexample'}`（或 public 实际名字）；不再出现 process-only 文案。
- 每轮包含 `deliverable`：完整文件以 `import Problem` 开头；exactly one top-level `theorem solution : Claim` 或 `: Counterexample`；Counterexample 必须给 witness + Lean 严格不等式；lemma/总量/析取/`¬ Counterexample`/`sorry`/新 axiom/`native_decide` 不接受。
- `reply.submit` 写明 `{solution, notes, branch:'claim'|'counterexample'}`，`solution` 必须以 `import Problem` 开头且根名 `solution`。
- 每轮带 `last_check`：该 seat 最后一条 check 的 `pass/status/compiled/has_solution/target/branch/target_pass/axioms/diagnostics`（diagnostics 截断 800 字符，经 `safeText`）。
- 每轮带 `last_submit`：上一次 SUBMIT 的 gate 结果（pass/kind/target/branch/reason）。
- SUBMIT 时立即 gate；失败的提交保留在 `state.drafts`，不覆盖已通过候选；下一轮 prompt 能看到 gate 原因。
- V/R prompt 不再复用 process-only 文案；要求审 exact statement/branch/witness，明确拒绝 text-only、总量/聚合、只有对称性引理的结果。

### P0-4 check 语义

文件：`v4/scripts/run-v4-case.ts`、`v4/src/verify/common.ts`

- 新增 `CheckStatus`：`compiled-only`、`target-checked`、`solution-type-ok`、`solution-type-mismatch`、`compile-failed`、`process-only-compile`、`dry-run`。
- `CheckRow` 增加 `status`、`hasSolution`、`targetPass`、`branch`、`diagnostics`。
- 每轮 check 先跑与 final gate 一致的 `screen(source, true)`：拒绝 `native_decide`/`sorry`/`axiom`/额外 import；`by decide` 放行。
- fragment 有顶层 `theorem solution`/`lemma solution` 时才做 strict target check：
  - positive：`#check (solution : Target)`；
  - decision：对 `Claim` 与 `Counterexample` 各跑一次，二者都通过时按 final gate 的 `ambiguous decision type` fail closed；只通过一个才标 `solution-type-ok` 并记录 branch；
  - 没有 `solution` 的片段标 `compiled-only`（或 `process-only-compile`），`targetPass:false`，compilation pass 不再等于 target pass。
- `04-output/data/checks.json` 现在可区分 `pass` 与 `targetPass`。

### P0-5 gate 所有 draft + selection + review

文件：`v4/scripts/run-v4-case.ts`、`v4/src/lab/coop/settle.ts`

- `state.drafts` 每条记录 `{seat, at, path, sha256, gate, branch}`；首次草稿不覆盖。
- 选择：从所有 `gate.pass && kind in {kernel, decision}` 的 draft 中选最新；若存在声明的 `branch` 与 gate branch 一致者，优先从一致者中选。全部失败时选最后一条用于诊断，`selected.target.pass:false`，结果 `incomplete`。
- `buildSeatRoot` 对 R 使用 `state.selected.path`（不再 `drafts.at(-1)`）；V/R 都以 `hide='none'` 挂载 public `Problem.lean`/`TASK.md`。
- `settleRun` 的 `targetKernelPass` 对 Claim/Counterexample 都算 true（decision 还要求 `branch != null`）；结果分支：
  - `process-only`：仅真正无 Target/无完整 decision pair；
  - `proof`：Claim 或 positive target 通过 + 2 reviews + replay；
  - `counterexample`：Counterexample 通过 + 2 reviews + replay；
  - 否则 `incomplete`。
- replay：`state.selected` 的同一 bytes 在 fresh `03-review/replay` 目录重跑。

### P0-6 结果/报告字段

- `run.json`/`case.json` 增加 `target_mode`、`branch`、`submissions`、`gate_failures`、`decision_attempted`。
- `settlement.mathematics.reason` 区分 `no decision attempt`、`decision attempted, no passing submission`、`decision gate failed: ...`、`decision kernel check passed; ...`、`full target kernel check ...`。
- `report-v4-sweep.ts` 最小改动：decision 目标行写 `decision: Claim | Counterexample` + branch；`counterexample` 结果标为 ok；`checks.json` 的 `status` 已由 runner 写入（报告脚本目前只汇总 checks 数量，未逐行展示）。

## 2. P1 低成本项

- **P1-1**：turn 1 的 PLAN 要求 `statement_lean`（精确 Lean 目标）与 `claim_relation: exact|weaker|stronger|unknown`；`recordPlan` 保存 `statement_sha`、`statement_lean`、`claim_relation`。V/R prompt 明确拒绝“总量/聚合”当 Claim。
- **P1-3**：prompt `technical` 字段加入中性提示：`Count` 是 `noncomputable`，`native_decide`/直接 `decide` 不行；如需有限见证，定义可计算 `PathB`，证明 `Path ↔ PathB = true`，定义 `CountB`，证明 `Count = CountB`，再用 `decide`/算术。提示不暗示 Claim 或 Counterexample 哪个为真。
- **P1-4**：新增 `FOCUS_CONFIG`（`v4/src/lab/coop/seats.ts`）：`S12/I6/F6/H6`、`verify:1`、`review:2`、`balanced:false`、`scope:'technical-rerun'`；按组研究回合为 `S12/I12/F12/H18`（54）。CLI 新增 `--focus`（或 `EXPERIMENT_V4_FOCUS=1`），模型取 `MINI_MODEL`，**必须是 config profile alias（fable/opus/sonnet/haiku）**；默认 `sonnet`（active，`deepseek-v4-flash` / effort `max`）；raw model 被 focus CLI 拒绝。entrypoint 仅对 Case 37 自动传 `--focus`，28–36 仍用 `SWEEP_CONFIG`。
- **P1-5**：V/R prompt 要求只有文字陈述、总量、或只有对称性引理的 claim 标为 draft/local evidence 之外的弱证据；代码层未改 `addClaim`（该项只做 prompt 约束）。

## 3. 关键文件

| 文件 | 改动 |
|---|---|
| `v4/scripts/target-case.ts` | `kind`、decision 检测、incomplete pair fail closed |
| `v4/scripts/case-gate.ts` | `PreparedV4` 决策字段、`AuditDecision` gate、五类 negative probes |
| `v4/src/verify/AuditDecision.lean` | 双根审计模板（新增） |
| `v4/src/verify/common.ts` | `targets` receipt、branch/graph 校验、强制题面 pin、negative probe `skipScreen`、`stripComments` 导出 |
| `v4/src/mini/src/transport.ts` | profile alias 到 resolved model 的显式映射 |
| `v4/scripts/run-v4-case.ts` | prompt/deliverable/last_check/last_submit、check 语义、gate-all-drafts、selection、R/V 挂载、结果字段、`--focus`、增量 run.json、SIGTERM/SIGINT、fresh-out/resume 错误 |
| `v4/src/lab/coop/settle.ts` | draft gate 摘要、decision settlement reason |
| `v4/src/lab/coop/seats.ts` | `FOCUS_CONFIG`、`loadConfig(..., focus)`、Case 37 alias 校验 |
| `v4/src/lab/coop/audit.ts` | `TargetEvidence.branch`、声明式不等预算 |
| `v4/src/lab/coop/cocreate.ts` | `InitialPlan.statement_lean/claim_relation` |
| `v4/experiment/entrypoint.sh` | Case 37 focus/model/`--focus`、alias preflight、fresh 默认输出、`EXPERIMENT_V4_TURNS` |
| `v4/scripts/sweep-v4.sh` | Case 37 decision image/model/fresh `37-decision-*` |
| `v4/scripts/gate28.ts` | frozen problem pin |
| `v4/scripts/report-v4-sweep.ts` | decision 目标行、counterexample 结果样式、发现 `37-decision-*` |
| `v4/tests/tools/decision37.test.ts` | 新增 decision 测试 |
| `v4/tests/tools/v4case.test.ts` | 37 断言从 process-only 改为 decision |

## 4. 验证

### 4.1 host（无 Lean）

```bash
cd v4
npx tsc --noEmit
node --test tests/tools tests/lab tests/mini tests/runtime tests/verify
```

结果：`tests 105 / pass 95 / fail 0 / skipped 10`（10 个跳过均因宿主没有 Lean 4.24.0）；`tsc` 通过。`tests/tools` 单跑为 `43 / 38 / 0 / 5`。

### 4.2 容器内 real-Lean decision 测试

镜像 `math-exp:v4-decision37-sonnet`，测试目录和 public 归档只读挂载：

```bash
docker run --rm --platform linux/amd64 \
  -v /Users/konghayao/code/math/v4/tests:/app/v4/tests:ro \
  -v /Users/konghayao/code/math/.archive/37/public:/app/.archive/37/public:ro \
  -v /Users/konghayao/code/math/.archive/28/public:/app/.archive/28/public:ro \
  -w /app/v4 --entrypoint node math-exp:v4-decision37-sonnet \
  --test --test-reporter=spec tests/tools/decision37.test.ts
```

结果：`tests 11 / pass 11 / fail 0 / skipped 0`（2026-12-10 复跑，Lean 4.24.0），包括：

- `AuditDecision` 接受 `Claim` 与 `Counterexample` 两个 branch；
- 拒绝 `solution : True`、`Claim ∨ Counterexample`、`¬ Counterexample`、added axiom、`sorry`；
- negative gate 五个 probes 全部进入真实 `AuditDecision`：两个 added-axiom probe 报 `forbidden axiom smoke_bad`，`True`/disjunction/negation 报 `solution must prove exactly Claim or Counterexample`；`badAxiomRejected:true`、`localLemmaRejected:true`；
- `screen` 接受 `by decide`，拒绝 `native_decide`/`sorry`/`axiom`/额外 import；
- scripted bad→good SUBMIT：选好文件、R root 是 selected、`last_check`/`last_submit` 带入下一轮；
- model-free dry-run 用真实 Lean 完成 decision gate → selection → V/R → replay；
- focus CLI 拒绝 raw model 和非 37 的 `--focus`；Case 37 decision config 使用 `sonnet` alias。

### 4.3 真实 public 37 的 prepare + negative gate

```bash
docker run --rm --platform linux/amd64 \
  -v /Users/konghayao/code/math/.archive/37/public:/workspace/case:ro \
  -w /app/v4 --entrypoint node math-exp:v4-decision37-sonnet --input-type=module -e '
import path from "node:path";
import {prepareV4Case, negativeGateV4} from "./scripts/case-gate.ts";
const p = prepareV4Case("/workspace/case", "/tmp/neg37/case", 37);
console.log(JSON.stringify({kind:p.kind,target:p.target,targets:p.targets,claim:p.claim,counterexample:p.counterexample,receipt:p.receipt,reason:p.reason}));
const n = negativeGateV4(p, "/tmp/neg37/neg");
console.log(JSON.stringify({applicable:n.applicable,pass:n.pass,badAxiomRejected:n.badAxiomRejected,localLemmaRejected:n.localLemmaRejected,probes:n.probes,detail:n.detail}));
'
```

输出：

```json
{"kind":"decision","target":null,"targets":["Claim","Counterexample"],"claim":"Claim","counterexample":"Counterexample","receipt":null,"reason":"public decision pair Claim / Counterexample used unchanged"}
{"applicable":true,"pass":true,"badAxiomRejected":true,"localLemmaRejected":true,"probes":{"bad_axiom_claim":true,"bad_axiom_counterexample":true,"local_true":true,"disjunction":true,"negation":true},"detail":"five probes reached AuditDecision and were rejected: added-axiom branches report `forbidden axiom smoke_bad`; True, disjunction and negation report `solution must prove exactly Claim or Counterexample`"}
```

`badAxiomRejected` 不再只看 probe 被拒绝：它要求 `AuditDecision` 真的报告 `forbidden axiom smoke_bad`。negative probe 由控制器生成，`gateV4Case(..., {skipScreen:true})` 只跳过 source screen，仍会跑完整 `AuditDecision`；普通提交始终先过 screen。

### 4.4 focus 配置 dry-run（无模型）

在同一个容器内运行：

```bash
docker run --rm --platform linux/amd64 \
  -e MINI_MODEL=sonnet \
  -v "$PWD/.archive/37/public:/workspace/case:ro" \
  -v "$OUT:/out:rw" \
  -w /app/v4 --entrypoint node math-exp:v4-decision37-sonnet \
  scripts/run-v4-case.ts --mode dry-run --case-id 37 \
    --case /workspace/case --out /out --focus --turns 1 --no-mcp
```

结果：`status:'completed'`、`result:'incomplete'`、`target_mode:'decision'`、`process_only:false`、`decision_attempted:false`、`model:'sonnet'`、`model_actual:'unknown'`（无模型调用）、研究回合预算 `{S:12,I:12,F:12,H:18}`。`run.json` 从运行开始即存在，并在每个回合/验证/审查/fork 后增量刷新 timeline/checks/ledger；SIGTERM/SIGINT 会写 `status:'aborted'`、`result:'aborted'` 和 `aborted_signal`。同目录重跑和 `--resume` 都以明确错误拒绝（V4 run 不恢复部分 prompts）。

## 5. 镜像

- tag：`math-exp:v4-decision37-sonnet`
- image id：`sha256:6a7d54d9dec908769a0bf34c7c003214bfed75061967950e72afd7775416b545`
- 构建时间：2026-12-10（runtime fix 后重建；前一镜像 `v4-decision37` 已 stale）
- base：`math-exp:case28-v4`（`13ea36bcf548`，patch layer，不是 clean build）
- 构建命令：

```bash
cd /Users/konghayao/code/math
docker build --platform linux/amd64 \
  -f v4/experiment/Dockerfile.sweep \
  -t math-exp:v4-decision37-sonnet .
```

镜像内核对（2026-12-10）：

- `v4/src/lab/coop/seats.ts` 的 `FOCUS_CONFIG.model='sonnet'`；
- `entrypoint.sh` 对 Case 37 默认 `MINI_MODEL=sonnet`，并在启动 controller 前拒绝 raw model；
- `run-v4-case.ts` 对 Case 37 始终要求 profile alias，`--focus` 只允许 Case 37；
- `EXPERIMENT_V4_FOCUS` 的 shell/TS 语义一致（仅 `0/false/no/off` 关闭，未知值报错）；
- 容器内 `decision37.test.ts` 11/11 通过（见 §4.2）。

## 6. 真实干净运行命令（未执行）

在新的空输出目录运行；不要写 `research/37`。该命令仿照 `v4/scripts/sweep-v4.sh` 的单容器模式，key 从环境变量或现有 sidecar 读取，绝不打印：

```bash
cd /Users/konghayao/code/math
OUT="$PWD/research/37-decision-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
# 只从环境或既有 sidecar 取 key；不要 echo 或写进报告。
if [ -z "${PERI_SWARM_API_KEY:-}" ] && [ -r v4/.exp/dogfood-api-key ]; then
  PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"; export PERI_SWARM_API_KEY
fi

docker run --rm --name math-exp-37-decision --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=sonnet \
  -e EXPERIMENT_CASE=37 \
  -e EXPERIMENT_FULL=1 \
  -e EXPERIMENT_V4_SWEEP=1 \
  -e EXPERIMENT_V4_FOCUS=1 \
  -e DOGFOOD_OUT="/research/$(basename "$OUT")" \
  -e MATH_EXP_IMAGE=math-exp:v4-decision37-sonnet \
  -v "$PWD/.archive/37/public:/workspace/case:ro" \
  -v "$OUT:/research/$(basename "$OUT"):rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home-37-decision:/var/lib/peri-swarm-mini \
  math-exp:v4-decision37-sonnet
```

Short probe（1–2 回合，真实模型；不是完整 run）：

```bash
OUT="$PWD/research/37-probe-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
docker run --rm --name math-exp-37-probe --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=sonnet \
  -e EXPERIMENT_CASE=37 \
  -e EXPERIMENT_FULL=1 \
  -e EXPERIMENT_V4_SWEEP=1 \
  -e EXPERIMENT_V4_FOCUS=1 \
  -e EXPERIMENT_V4_TURNS=1 \
  -e DOGFOOD_OUT="/research/$(basename "$OUT")" \
  -e MATH_EXP_IMAGE=math-exp:v4-decision37-sonnet \
  -v "$PWD/.archive/37/public:/workspace/case:ro" \
  -v "$OUT:/research/$(basename "$OUT"):rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home-37-probe:/var/lib/peri-swarm-mini \
  math-exp:v4-decision37-sonnet
```

运行后核对：

- `run.json`：`target_mode:'decision'`、`result` 为 `proof|counterexample|incomplete`、`process_only:false`、`branch`、`submissions`、`gate_failures`、`decision_attempted`；
- `03-review/gate/check/audit.json`：`target`/`branch`/`root`/`axioms`/`graph`；
- `03-review/reviews/r1.json`、`r2.json` 的 `ACCEPT`；
- `03-review/replay/check/grade.json` 的 `pass`；
- `04-output/data/checks.json` 的 `status`/`hasSolution`/`branch`/`targetPass`。

`gateV4Case` 把 `prepared.frozenProblem` 作为 `problemSha256` 传给 `common.run`；final gate 缺少 pin 或与挂载的 `Problem.lean` 不一致都会拒绝（`deployment.json` 记录 `problem_pin`/`frozen_problem_sha256`）。`run.json` 从启动即写入，并在每个回合后增量更新；SIGTERM/SIGINT 写 `status:'aborted'`。同目录重跑和 `--resume` 都会以明确错误退出，必须用新的 `OUT`。

`MINI_MODEL` 必须是 config profile alias（`fable/opus/sonnet/haiku`），不要用 raw `deepseek-v4-pro`/`deepseek-flash`；`sonnet` 是 active profile（`deepseek-v4-flash` / effort `max`）。Case 37 在 `runV4Case` 和 entrypoint 两处都拒绝 raw model，`--focus` 只允许 Case 37。若 settings 拒绝 `sonnet`，换 `fable/opus/haiku` 并在报告写实际 `case.json.model_actual`（`model_source:'gateway_projection'` 时来自 `created.json`，并附 `model_seats` 的 requested/actual）。

## 7. 验收点映射

- 提交类型精确为 `Claim` 或 `Counterexample`：`AuditDecision` 的 `Kernel.isDefEq` 双分支。
- `Claim ∨ Counterexample`、`¬ Counterexample`、`True`：negative probes + 合成测试均拒绝。
- added axiom / `sorryAx` / `native_decide`：source screen + 公理白名单。
- 每次 SUBMIT gate、首稿保留、选 best：`state.drafts` + `chooseDraft` + `state.selected`。
- 未完成写 `incomplete`：`settleRun` + result 分支。
- R/V 看 public `Problem.lean`/`TASK.md` 和 selected：`buildSeatRoot(..., 'none')` + R 用 `state.selected`。
- replay 同 bytes：`03-review/replay` 重跑。

## 8. 已知限制 / 本轮未做

1. **没有跑真实 37 full run、没有调用模型/API。** 真实命令见 §6。
2. **没有改 `research/37`、没有 commit。**
3. **P1-2 小规模 checker 未做**；未进入 seats/materials/prompt。
4. **synthetic fixture 的 Claim 不是 `True`。** 任务示例写 `def Claim : Prop := True` / `def Counterexample : Prop := False`；但 `Claim=True` 会让 `solution : True` 与 `Claim` defeq，无法测试“`solution : True` 必须拒绝”。测试改用 `Claim := ∀ n, n = n`、`Counterexample := ∃ n, n = n`；另有 `Counterexample := False` 的 fixture 测试 `¬ Counterexample`。这保持了 advisor 要求的 exactness 语义。
5. **`CountB`/`PathB` 的 `decide` 规模未测。** 容器测试只验证 `screen` 允许 `decide`、拒绝 `native_decide`；没有对 37 的真实 `Count` 做可计算化。`screen` 仍会替换 `set_option maxRecDepth`，`common.ts` 未加 `-DmaxRecDepth`。
6. **focus 预算是 54 研究回合**（S12/I12/F12/H18），不是 `DEFAULT_CONFIG` 的 72；满足“至少 S12/I6/F6/H6”。
7. **fork 仍是材料 schedule 三支**，不是 proof/disproof 策略臂；decision run 若触发 fork，不把 fork 结果当作数学交付。
8. **`report-v4-sweep.ts` 只做最小改动**；`checks.json` 的新 `status` 已写入，但 HTML 目前没有逐行展示。
9. **V/R 的 ACCEPT 不改变 kernel 结论**：即使 reviewer 接受失败候选，`target.pass:false` 仍使 result 为 `incomplete`。
10. **模型默认值**：entrypoint 对 Case 37 默认 `sonnet` profile（active，`deepseek-v4-flash` / effort `max`）；Case 37 的 raw model 在 CLI/`runV4Case`/entrypoint 三处都被拒绝。本轮没有验证真实 profile 可用性（没有调用模型/API）。
11. **abort 写状态但不支持 resume**：SIGTERM/SIGINT 会增量写 `run.json`/`timeline.json`/`checks.json`/`ledger.json` 和 `model_actual`；同目录重跑/`--resume` 会明确拒绝。transport 的 same-key 恢复只在同一进程内有效。
12. **negative probe 的 screen 例外**：只有控制器生成的 probe 使用 `skipScreen:true` 进入 `AuditDecision`；模型提交始终先过 source screen。

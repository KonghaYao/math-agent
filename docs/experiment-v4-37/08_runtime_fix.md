# 08 · Runtime/config/abort/model/negative-gate 修复

- 日期：2026-12-10
- 角色：代码实现（单会话；不做独立验收，不跑真实模型/API，不 commit）
- 运行底座：macOS host + Docker 29.4.0；镜像 `linux/amd64`，base `math-exp:case28-v4` patch layer
- Swarm 规模：Peri Swarm Mini（本轮未启动 gateway/模型；只做 host tests、容器 synthetic gate、image build、无模型 dry-run）
- 范围：`v4/` runtime/scripts/tests + 本文件 + `01_architecture.md` §4/§5/§6/§8；未改 `research/37`；未读 secrets、`.archive/*/private`、REPORT/FINDINGS/board/packets
- 结论：`07_scripts_audit.md` 的 A/D/B2 P0 与相关 P1 已落地；C 的 controller P1 未动

> **2026-12-10 更新（见 `11_probe_report.md`）**：本报告的 `sonnet` short probe 默认是错的。实测 `MINI_MODEL=sonnet` **8/8 turn terminal failure（~6s，0 response）**：`sonnet` 是 host profile alias，不是 Mini model。`sonnet` profile 的 model 是 `deepseek-v4-flash`（旧 raw `deepseek-flash` 正常）。下一轮用 `deepseek-v4-flash`，不要用 alias。

## 1. P0

### P0-1 stale image（已修）

- `v4/src/lab/coop/seats.ts`：`FOCUS_CONFIG.model='sonnet'`；Cases 28–36 仍用 `SWEEP_CONFIG`。
- `v4/experiment/entrypoint.sh`：Case 37 未显式设置时默认 `MINI_MODEL=sonnet`；启动 controller 前静态 preflight，raw model 直接失败。
- `v4/scripts/run-v4-case.ts`：
  - `runV4Case` 对 Case 37 始终要求 profile alias（`fable/opus/sonnet/haiku`），不再只在 `--focus` 时检查；
  - `--focus` 只允许 Case 37；
  - `EXPERIMENT_V4_FOCUS` 与 shell 语义一致：仅 `0/false/no/off` 关闭，未知值报错；
  - CLI 同步校验错误现在由 promise 链捕获，只打印一行错误（不再抛 Node stack）。
- `v4/scripts/sweep-v4.sh`：Case 37 使用 `V4_DECISION_IMAGE=math-exp:v4-decision37-sonnet`、`V4_DECISION_MODEL=sonnet`、`EXPERIMENT_V4_FOCUS=1`，输出到新的 `research/37-decision-<UTC>`，不再复用 `research/37` 或旧镜像。
- `v4/experiment/entrypoint.sh`：Case 37 未给 `DOGFOOD_OUT` 时默认 `research/37-decision-<UTC>`，不再默认 `/research/37`。
- `v4/scripts/report-v4-sweep.ts`：`caseDirs` 能发现 `research/37-decision-*`。

### P0-2 abort 不写状态、同目录 resume 不可用（已修）

`v4/scripts/run-v4-case.ts`：

- 启动即写 `run.json`（`status:'running'`），并在每个 research/verify/review/fork 回合后增量写：
  - `run.json`（含 `status`、`updated_at`、`model_requested`、`model_actual`、`model_source`、`model_seats`、`counts`、`submissions`、`gate_failures`）；
  - `04-output/data/timeline.json`、`checks.json`、`ledger.json`；
  - 30s heartbeat 覆盖长时间未返回的 turn。
- `SIGTERM`/`SIGINT`：写 `status:'aborted'`、`result:'aborted'`、`aborted_signal`、`ended_at`，再以 143/130 退出。
- 同目录重跑：`run.json` 已存在时明确报 `output already contains a <status> run ... use a fresh --out (same-directory resume is not supported)`；非空目录同样拒绝。
- `--resume`：不再静默无效果；明确报 `--resume is not supported for V4 runs ...`，说明 transport 的 same-key 恢复只在同一进程内有效。
- `deployment.json` 记录 `problem_pin`/`frozen_problem_sha256`，`run.json`/`case.json` 记录 `model_source`/`model_seats`。

## 2. P1

- **focus 标志绕过**：shell `${VAR:-1}` 与 TS `=== '1'` 不一致已修；未知值 fail closed。
- **sweep 默认 raw + 旧镜像**：Case 37 单独 image/model/fresh out（见 P0-1）。
- **`model_actual` 不是证据**：改为扫描所有 seat 的 `created.json`，记录 `model_seats[{seat,requested,actual}]`；`model_source` 区分 `gateway_projection`/`env`/`unknown`。
- **transport 严格 model 等值**：`transport.ts` 接受 profile alias 到文档化 resolved model 的映射（`sonnet/haiku → deepseek-v4-flash`，`fable → gpt-6-astra`，`opus → gpt-6.1-sol`）；其他 mismatch 仍报 `session configuration drift`。
- **negative gate 证据被高估**：
  - 控制器生成的 5 个 decision probes 使用 `gateV4Case(..., {skipScreen:true})`，只跳过 source screen，仍完整运行 `AuditDecision`；
  - `badAxiomRejected` 要求两个 added-axiom probe 的 reason 真的包含 `forbidden axiom smoke_bad`；
  - `localLemmaRejected` 要求 `True` probe 报 `solution must prove exactly Claim or Counterexample`；
  - `pass` 还要求 disjunction/negation 同样到达 exact-type 检查；
  - `detail` 不再写“screen 拒绝的 probes 都被 AuditDecision 拒绝”。
- **receipt branch/graph**：`common.run` 对 decision 要求 `branch` 与 `target` 一致；positive 要求无 `branch`；`graph` 必须是非空数组且 `graph[0].name === root`。
- **`PROBLEM_SHA256` pin**：`common.run` final 必须有 pin；`gateV4Case` 传 `prepared.frozenProblem`，`gate28.ts` 传 `prepared.frozenProblem`；缺 pin/不匹配都拒绝。
- **`Target` + decision 歧义**：`detectTarget` 在 `Target` 与 `Claim`/`Counterexample` 并存时直接报 `ambiguous public target`，不再 positive 优先。
- **final gate reason**：decision gate 失败直接返回 `AuditDecision` 的 Lean 诊断（含 `stdout/stderr` 摘要），不再统一成 `AuditDecision.lean failed`。
- **entrypoint short probe**：新增 `EXPERIMENT_V4_TURNS=1..99`，转成 `--turns N`；1–2 回合 probe 不需要改预算或模型。

## 3. 验证

### 3.1 host

```bash
cd v4
npx tsc --noEmit
node --test tests/tools tests/lab tests/mini tests/runtime tests/verify
```

结果：`tsc` 通过；`tests 105 / pass 95 / fail 0 / skipped 10`（10 个跳过均因宿主没有 Lean 4.24.0）。`tests/tools` 单跑 `tests 43 / pass 38 / fail 0 / skipped 5`。

### 3.2 镜像

```bash
cd /Users/konghayao/code/math
docker build --platform linux/amd64 \
  -f v4/experiment/Dockerfile.sweep \
  -t math-exp:v4-decision37-sonnet .
```

- image id：`sha256:6a7d54d9dec908769a0bf34c7c003214bfed75061967950e72afd7775416b545`
- base：`math-exp:case28-v4`（`13ea36bcf548`）
- 镜像内静态核对：`FOCUS_CONFIG.model='sonnet'`、entrypoint Case 37 默认 `sonnet`、focus raw 拒绝、`EXPERIMENT_V4_TURNS` 存在。

### 3.3 容器内 real-Lean

```bash
docker run --rm --platform linux/amd64 \
  -v "$PWD/v4/tests:/app/v4/tests:ro" \
  -v "$PWD/.archive/37/public:/app/.archive/37/public:ro" \
  -v "$PWD/.archive/28/public:/app/.archive/28/public:ro" \
  -w /app/v4 --entrypoint node math-exp:v4-decision37-sonnet \
  --test --test-reporter=spec tests/tools/decision37.test.ts
```

结果：`tests 11 / pass 11 / fail 0 / skipped 0`（Lean 4.24.0）。覆盖 `AuditDecision` 双 branch、五类拒绝、negative gate、screen、scripted bad→good、model-free dry-run、focus CLI raw/非 37 拒绝。

同一镜像内 `tests/tools/v4case.test.ts`（挂载 public 28/29/36/37）结果 `tests 6 / pass 6 / fail 0 / skipped 0`，覆盖 positive Case 29 的真实 Lean gate、Case 37 dry-run、同目录重跑/`--resume` 错误和 fake transport 能力矩阵。

public 37 prepare + negative gate（新镜像）：

```json
{"kind":"decision","target":null,"targets":["Claim","Counterexample"],"claim":"Claim","counterexample":"Counterexample","receipt":null,"reason":"public decision pair Claim / Counterexample used unchanged"}
{"applicable":true,"pass":true,"badAxiomRejected":true,"localLemmaRejected":true,"probes":{"bad_axiom_claim":true,"bad_axiom_counterexample":true,"local_true":true,"disjunction":true,"negation":true},"detail":"five probes reached AuditDecision and were rejected: added-axiom branches report `forbidden axiom smoke_bad`; True, disjunction and negation report `solution must prove exactly Claim or Counterexample`"}
```

### 3.4 无模型 dry-run

host：

```bash
OUT=$(mktemp -d /tmp/v4-host-dry-XXXXXX)
node scripts/run-v4-case.ts --mode dry-run --case-id 37 \
  --case ../.archive/37/public --out "$OUT" --focus --turns 1 --no-mcp
```

容器：同命令，镜像 `math-exp:v4-decision37-sonnet`，public 只读挂载到 `/workspace/case`，`MINI_MODEL=sonnet`。

两者结果一致：`status:'completed'`、`result:'incomplete'`、`target_mode:'decision'`、`process_only:false`、`decision_attempted:false`、`model:'sonnet'`、`model_actual:'unknown'`、预算 `{S:12,I:12,F:12,H:18}`。

### 3.5 synthetic abort（无模型）

用 `turnImpl` 挂起 600s 并写一个 fake `created.json`，3s 后 `kill -TERM`：

- 退出码 143；
- `run.json`：`status:'aborted'`、`result:'aborted'`、`aborted_signal:'SIGTERM'`、`ended_at` 已写；
- `model_actual:'deepseek-v4-flash'`、`model_source:'gateway_projection'`、`model_seats` 有 requested/actual；
- `04-output/data/timeline.json` 存在。

说明：这是 plumbing 验证；fake `created.json` 不代表真实 gateway 解析。真实 alias 解析未验证（本轮不调用 API）。

## 4. Short probe 真实命令（主会话执行，本轮未执行）

在仓库根目录、全新 `OUT`：

```bash
cd /Users/konghayao/code/math
OUT="$PWD/research/37-probe-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
# key 只从环境或既有 sidecar 读取，不打印
if [ -z "${PERI_SWARM_API_KEY:-}" ] && [ -r v4/.exp/dogfood-api-key ]; then
  PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"; export PERI_SWARM_API_KEY
fi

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

Probe 后核对：`run.json.model='sonnet'`、`model_source/model_seats`、`status`、`timeline.json`；1 回合通常 `result:'incomplete'`（turn 1 只做 PLAN）。把 `EXPERIMENT_V4_TURNS` 改为 `2` 可让部分 seat 进入第二次 turn。

## 5. 未修 / 边界

- **C 的 controller P1 未动**：V 不进入 success、fork 冻结/own、branch 全 draft、H/bridge、R/V manifest、prompt leak、submit gate fallback、dry-run hermetic、Δ/cost、四事件（track/first/superseded/proved/delivered）。
- **turn timeout 仍 15min**：feedback 建议 20–30min 或按 profile/effort 校准；本轮未改默认值。
- **poll 状态/429 细节仍丢失**：`transport.ts` 仍不保留 response body/`Retry-After`/`x-request-id`；`turn-failure.json` 仍只有 elapsed/error。
- **alias 解析未做真实 API 验证**：transport 使用文档化映射；若 gateway 实际映射不同，会报 `session configuration drift`，需要主会话最小 probe 校准。
- **不支持 resume**：只保证 abort 可诊断；部分 prompts 使用 `wx`，没有恢复路径。
- **report footer 仍写死 `deepseek-flash`/15min**；Case 37 行已能显示 decision branch，但整体 HTML 文案未按 per-case model 重写。
- 未 commit、未 `git add`；`AGENTS.md` 的既有 staged 修改未触碰。

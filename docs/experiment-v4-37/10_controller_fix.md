# 10 · Controller C 节 P1 修复（V/fork/handoff/H/bridge/manifest/prompt/selection/dry-run/Δ/四事件）

- 日期：2026-12-10
- 角色：代码实现（单会话；不做独立验收，不跑真实模型/API，不 commit）
- 运行底座：macOS host + Docker 29.4.0；镜像 `linux/amd64`，base `math-exp:case28-v4`
- Swarm 规模：Peri Swarm Mini（本轮未启动 gateway/模型；只做 host tests、容器 real-Lean tests、image build）
- 范围：`v4/scripts/run-v4-case.ts`、`v4/scripts/run-case28-v4.ts`、`v4/src/lab/coop/{settle,cocreate,claims,audit}.ts`、`v4/tests/{tools,lab}`；未改 `research/37`，未读 secrets/private/REPORT/FINDINGS/board/packets
- 结论：`07_scripts_audit.md` C 节 P1-1..P1-12 全部落地；未回退 `08` 的 runtime 修复；full clean 37 命令已给出，真实执行留给主会话

## 1. P1 修复清单

| P1 | 修复 | 证据/代码 |
|---|---|---|
| P1-1 V 进入 success | `settleRun` 新增 `verifier` 输入与输出；`mathPass` 要求 verifier `ACCEPT`；V 的 decision/reason 写入 `run.json`/`case.json`/`evidence.json`/`settlement.json`；V `REJECT`/缺失/回合失败均阻止 `result:'proof'` | `settle.ts` `VerifierDecision`、`mathPass`；`run-v4-case.ts` V 阶段、`run.json.verifier` |
| P1-2 fork 冻结/own/all-draft | 在**首次真实 handoff 发生时**抓取快照：frozen index/demand/claims/plans/hs/manifests/checks/lastSubmits + receiver 当前 turn 之前的 own 副本；A/B/C 的 prompt 与实际 materials 只来自快照；C 不复制 handoff artifact；branch own 不再用最终 workspace | `ForkSnapshot`、`onHandoff`、`02-run/forks/frozen.json`、branch root 复制逻辑 |
| P1-3 branch 全 draft | fork 的每个 SUBMIT 立即 gate 并保存结果；`solved = drafts.some(targetGate)`，后一个坏稿不能把 good→bad 变成 false | branch `branchState.drafts[].gate`、`solved` |
| P1-4 handoff 真实使用 | 去掉 `notes`/summary/字符串 mention 触发；要求 check 源码（先 `stripComments`）**重声明 artifact 中的同名、同签名 declaration**；artifact 与 check 的 trivial `True` 声明都不算；注释 mention 不触发 | `declaredNames` / `declarationSignature` / `artifactUse`；测试 `a comment mention is not a handoff` |
| P1-5 H/bridge | `HRecord.checks` 只由 controller 写入；`hGate` 要求 passing controller check + `verification.local` + controller-bound `h-statement-elaborates` obligation；trivial H statement（`True` 等）拒绝；bridge claim 的 `checker` 绑定 `work/sha256/decl`，且必须是已发布、非 trivial 的 bridge artifact；`crossRepresentation` 要求该绑定 | `cocreate.ts` `HCheck`/`trivialLeanStatement`；`claims.ts` checker 字段；`audit.ts` `crossRepresentation` |
| P1-6 R/V manifest | V/R root 复制 `selected/Solution.lean` 与 `selected/grade.json` 并写入 MANIFEST；`auditSeatRoots` 重写为实际 `verifyManifest` + 边界检查（S/I 无 materials/h/demand；R 无 materials；R/V 有 selected；own 只属于自己）；新增 `seat_manifests` capability row，`auditV4` 实际调用 | `buildSeatRoot`、`auditSeatRoots`、`seatManifests` |
| P1-7 prompt 泄露 | S/I prompt 不再包含 pool；R prompt 不再包含 pool/grade；H 只看到 H 席位的 plans；V 不看到 plans；H/V claims 只保留 H arm；`promptLeak` 增加 group-aware 规则，并对 research/V/R/fork prompt 都执行 | `visibleState`、`promptLeak(prompt, group)`、V/R/fork 调用点 |
| P1-8 submit gate transient | 选择改为 `selectDraftWithGate`：优先 recorded pass，但 fresh gate 失败会重试（默认 2 次），recorded fail 也会在需要时重试；只有 fresh pass 能赢；replay 失败会重试并 fallback 到其他候选（fallback 后清空旧 reviews）；gate throw 视为候选失败而不是 controller crash | `selectDraftWithGate`、`safeGateAndRecord`、`replay/fallback` |
| P1-9 dry-run hermetic | `dry-run` 且无 `turnImpl`/`allowNetwork` 时 V/R/fork/缺失 research 回合都用确定性 synthetic 回复；强制不启动 MCP；CLI 只有显式 `--allow-network`/`--mcp` 才在 dry-run 开网络/MCP | `hermetic`、`turnText`、`syntheticText`、CLI |
| P1-10 Δ/fork/cost | Δ 的 `solvedH` 改为最终 `mathPass`（V+双审+replay 全过），incomplete 必为 0；全 0 fork 的 `counterfactual` 失败；`collaborationCost` 对实际执行过 turn 且 token source 非 `mini_summary` 的行 fail closed；fork/V/R token 从 native `proof.json` 累计 | `deltaCase` 调用点、`counterfactual`、`collaborationCost`、`tokensFromProof` |
| P1-11 四事件 | `state.propositions` 真正生成并写入 `evidence.json`、`run.json`、`case.json`、`settlement.json`：public target/H/plan 的 `first`，H 覆盖 plan 的 `superseded`，gate 通过的 `proved`，最终交付的 `delivered`；不再只是 dead code | `track/firstEvent/supersededEvent/provedEvent/deliveredEvent` 调用点 |
| P1-12 unknown 过滤 | 修正反向过滤：`worked = turns>0`，`unknown = worked.filter(source !== 'mini_summary')`，`unknown.length===0` 才 pass；evidence 列出 unknown seat/source | `audit.ts` `collaborationCost` |

## 2. 测试

### 2.1 host（无 Lean 的项 skip）

```bash
cd v4
npx tsc --noEmit
node --test tests/tools tests/lab
node --test tests
```

- `tsc`：通过。
- `tests/tools tests/lab`：**76 tests / 71 pass / 0 fail / 5 skipped**（5 个 skip 均为宿主无 Lean 4.24.0）。
- `tests` 全量：**113 tests / 103 pass / 0 fail / 10 skipped**（10 个 skip 均为宿主无 Lean 4.24.0）。

新增/更新的 host 覆盖：

- V `REJECT` 阻止 proof；V `ACCEPT` 才产生 `proof`、`delta_case:1`、target 的 `first/proved/delivered`。
- dry-run 无 V/R responses 时不调用 transport、不写 `created.json`/read-log。
- submit 瞬时失败 + 后续坏稿：最终仍选中 earlier good draft，并记录 selection attempts。
- fork 冻结：A 收到 handoff artifact、C 完全不收到；C prompt 的 pool 不含 handoff/后发 artifact；A bad→good 仍 solved。
- 注释 mention 不产生 handoff/fork。
- prompt 边界：S/I 无 pool；R 无 pool/grade；H plans 只来自 H 席位；V 无 plans、claims 仅 H arm。
- R/V manifest 含 selected/grade；S/I 无 materials/h；`seat_manifests` row pass。
- H 无 controller check、trivial H、unbound bridge 均 fail closed。
- `promptLeak` 对 pool/grade 的 group-aware 规则。

### 2.2 容器（real Lean 4.24.0）

镜像内挂载 tests + public archives：

- `tests/tools/decision37.test.ts`：**11 tests / 11 pass / 0 fail / 0 skip**。
- `tests/tools/v4case.test.ts`：**13 tests / 13 pass / 0 fail / 0 skip**。

## 3. 新镜像

```bash
cd /Users/konghayao/code/math
docker build --platform linux/amd64 \
  -f v4/experiment/Dockerfile.sweep \
  -t math-exp:v4-decision37-full .
```

- image：`math-exp:v4-decision37-full`
- image id：`sha256:7fcd794530f5ba23f777d0e6f149c421220505355f3eda2ed49241f06e0e33cd`
- created：`2026-12-10T17:01:43.791032049+08:00`
- base：`math-exp:case28-v4`（`sha256:13ea36bcf54840cc3602bcf70cc7f1c2f963c97346688b48df846970b7386e06`）
- size：3,191,797,203 bytes
- 构建取自当前 working tree（含 handoff 签名匹配与 trivial 检测的最终版本）；`08` 的 runtime/model/abort 修复未回退

## 4. full clean 37 真实命令（主会话执行）

前提：`research/37` 不复用；每次用新的 `OUT` 和新的 Mini home volume；key 只从环境或既有 sidecar 读取，不打印。

```bash
cd /Users/konghayao/code/math
OUT="$PWD/research/37-decision-full-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
if [ -z "${PERI_SWARM_API_KEY:-}" ] && [ -r v4/.exp/dogfood-api-key ]; then
  PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"; export PERI_SWARM_API_KEY
fi

docker run --rm --name math-exp-37-full --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=sonnet \
  -e EXPERIMENT_CASE=37 \
  -e EXPERIMENT_FULL=1 \
  -e EXPERIMENT_V4_SWEEP=1 \
  -e EXPERIMENT_V4_FOCUS=1 \
  -e DOGFOOD_OUT="/research/$(basename "$OUT")" \
  -e MATH_EXP_IMAGE=math-exp:v4-decision37-full \
  -v "$PWD/.archive/37/public:/workspace/case:ro" \
  -v "$OUT:/research/$(basename "$OUT"):rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v "math-exp-home-37-full-$(basename "$OUT"):/var/lib/peri-swarm-mini" \
  math-exp:v4-decision37-full
```

跑后核对：`run.json.status/result/model/model_actual/model_source/verifier`、`04-output/data/timeline.json`、`evidence.json`（`propositions`/`selection_attempts`/`seat_roots`）、`03-review/verifier.json`、`03-review/reviews/*.json`。

## 5. 未修 / blocker

1. **模型行集成（主会话并行修改，本任务未触碰）**：镜像构建期间主会话把 `v4/src/lab/coop/seats.ts` 的 `FOCUS_CONFIG.model` 改为 `deepseek-flash`，并在 `run-v4-case.ts` 的 `PROFILE_ALIASES` 中加入 `deepseek-flash`/`gpt-6-astra`/`gpt-6.1-sol`；entrypoint 也已把 Case 37 的 `sonnet` 映射到 `MINI_MODEL=deepseek-flash`。最终镜像 `7fcd7945…` 已包含这些修改，host dry-run 验证：
   ```
   MINI_MODEL=deepseek-flash ... --focus --case-id 37 --dry-run --no-mcp
   → {"case":37,"target":null,"process_only":false,...,"incomplete":true}
   ```
   即模型门不再拒绝。若主会话随后改成 `deepseek-v4-flash` 或再改 entrypoint/transport，需要按同一命令**重建镜像**后再跑 full clean。
2. **handoff 是“同名同签名重声明”，不是 Lean module import**：它能排除注释/notes/字符串 mention 和 trivial 声明，但仍是单文件架构下的语法绑定，不是 import 依赖图。真正 import 级绑定需要多文件 Lean 检查，列为后续重构。
3. **H 的 `proved` 仍为 null**：H gate 只验证 controller elaboration + obligation，不 kernel 证明 H 命题；`propositions` 如实保留 `proved:null`，不把 elaboration 冒充证明。
4. **V/R token 依赖 Mini `proof.json` usage**：若 gateway projection 没有 usage，`collaborationCost` 会按 P1-10 fail closed（unknown token 不能 pass），不会伪造。
5. **未跑真实模型/API**：full clean 37 未执行；镜像 test 只覆盖 real Lean + fake transport。
6. 未 commit、未 `git add`；`AGENTS.md` 既有 staged 修改未触碰；`docs/experiment-v4-37/08`、`09` 未覆盖；`v4/tools/finite-check.ts` 未改。

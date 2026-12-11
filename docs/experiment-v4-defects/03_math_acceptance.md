# V4 数学验收：实际候选解题质量

- 日期：2026-12-10
- 角色：独立 verification（V4 数学验收）；只读现有产物，不跑模型/新实验
- 范围：V4 sweep case 28–37 的 **archived 技术复验**；不是 V4.4 密封新题验收，不是 V4 架构/涌现验收
- 运行底座：现有 Docker 镜像 `math-exp:v4-sweep`（基础镜像 `math-exp:case28-v4`），Lean 4.24.0；宿主 macOS arm64，容器 `linux/amd64`
- Swarm 规模：10 个 case（28–37）；每 case 名义 8 研究席（S1 + I2 + F2 + H3）+ 1 verifier + 2 reviewers + 3 fork 分支；本验收不新增席次，只读 archived 产物。人数口径：80 研究席次、30 支持席次、30 名义 fork 席次（实际 18 个分支）；本报告执行者为 1 个独立 verification agent，无人类参与者
- 协作模式：Peri Swarm Mini 公开接口的 archived sweep；host 串行 `docker run`、单 case 单容器；本验收不跑模型/新实验，只做干净 Lean 编译、目标/公理/占位审计
- 计划/实际（据 `01_experiment_report.md` 与 `01_verification.md`，本报告未重算）：计划 10 case × 14 名义席次；实际 archived 数据记录 258 原生会话、284 turns、223 Lean checks、0 strict proof；本验收只复核数学候选，不重跑席位，也不把 0 strict proof 当实际质量
- 数据边界：只读 `research/28..37` 的 public、`02-run`、`03-review`、`04-output` 与 `run.json/case.json`；未读 `.archive/*/private`、`REPORT.md/FINDINGS.md/board.html/packets/`、密钥或凭据；未修改代码、标准、V4 docs 或 core-log；未 commit
- 证据边界：本报告是唯一写入；所有编译都在 `/tmp` 干净目录用现有镜像完成，不写仓库构建产物

## 验收标准与方法

本验收只回答一件事：**V4 sweep 实际产出的数学候选，在干净 Lean 4.24.0 下是否证明了原题目标，且公理、占位、import 合规**。不把 harness 的 `0 strict proof` 当作实际数学质量；也不把本报告恢复的候选自动升级为项目定义的 `strict proof`。

### 判定层次

- **kernel-complete（本报告的 “complete”）**：候选文件以 `import Problem` 开头，声明 `solution : Target`（Case 28 为 `¬ Case28.Target`；Case 37 为 `Claim` 或 `Counterexample`）；在干净目录编译 `Problem.lean`、`Submission.lean` 与 audit 模块；`solution` 的类型 defeq 冻结目标；`collectAxioms` 只含 `propext`、`Classical.choice`、`Quot.sound`，无 `sorryAx`；源 screen 拒绝 `sorry/admit/axiom/unsafe/partial/meta/native_decide`、额外 import 与额外命令。
- **strict proof（项目定义）**：kernel-complete + 两名独立审查 ACCEPT + clean replay。本报告 **没有重跑双审与 replay**；`03-review` 中的 archived reviews 评的是 selected 占位/说明文件，不是本报告恢复的 `Work.lean`。因此下文的 “complete” 只到 kernel 层，不冒充 strict proof。
- **V4.4**：题面是 archived 标准定理；没有密封新题、没有 H/demand/bridge 成功证据。本报告不构成 V4.4 验收。

### 方法

1. **只读盘点**：逐 case 检查 `01-intake/public/Problem.lean`、`02-run/responses|work|selected|forks|checks`、`04-output/data`、`run.json`、`case.json`；核对 `02-run/case/Problem.lean` 与 public 的 sha256。
2. **候选恢复**：以 controller 写入 `Work.lean` 的顶层 `lean` 字段为主，结合 `selected`、`forks/*/gate/check/Solution.lean`、`check.json` 与 response 原文，恢复实际最佳候选；不使用报告里的 “selected/0 proof” 作为候选。
3. **干净编译**：在 `/tmp/v4-math-acceptance/` 新建目录，用 `math-exp:v4-sweep` 运行现有 `v4/scripts/case-gate.ts` 的 `prepareV4Case`/`gateV4Case`（内部即 `v4/src/verify/common.ts` + `AuditCase.lean`），不改 gate 代码。Case 28 另用自定义 `¬ Case28.Target` audit（同 whitelist、同 source screen）。
4. **源 screen**：检查 `import` 数量、`solution : Target` 声明、`sorry/admit/axiom/unsafe/partial/meta/native_decide` 等 token；gate 本身也调用同一 screen。
5. **分级**：`complete / partial / counterexample / process-only / missing`；记录目标、公理、编译、证明文件、依赖、是否为完整原命题、候选来源。

### 环境

```text
$ docker run --rm --platform linux/amd64 --entrypoint sh math-exp:v4-sweep -lc 'lean --version; node --version'
Lean (version 4.24.0, x86_64-unknown-linux-gnu, commit 797c613eb9b6d4ec95db23e3e00af9ac6657f24b, Release)
v24.22.3
```

## 候选恢复（每 case：路径/来源/目标）

### Case 28

- **目标**：`Case28.Target`，由 public `Problem.lean` 的 `Point/weight/link/Domain/A/B` 派生；public 文件本身没有 `Target`。归档 sealed target 未读，记为 unknown。派生目标文本在 `research/28/02-run/case/Problem.lean` 末尾（`A m x ↔ B m x`）。
- **实际最佳候选**：`research/28/02-run/work/h1/turns/2/Work.lean`（854 B，sha256 `8d9492b0…`），`theorem Case28.not_target : ¬ Case28.Target`；同一反例的 `selected/f1-000009.lean` 也可编译。
- **来源**：h1 turn 2 的 PUBLISH `lean` 字段；最终 selected `s1-000003.lean` 是说明文本，不是可编译证明。h1 在 turn 1 的首稿有 `3 ∣ 9` 见证错误，turn 2 修正；首稿保留在 `h1/turns/1/Work.lean`。
- **反例**：`m = 9`，`x = (3,0,0,0)`。`Domain 9 x` 成立（`0<9`、`9%2=1`、`weight x=9`）；`A 9 x` 以 `y=x` 成立（`link 9 x x` 的四项为 `9|9, 9|0, 9|0, 9|0`，全称子句自反）；`B 9 x` 在 `t=3` 失败（`3|9`、`3|3`、`3|0`，但 `3≠1`）。故 `A 9 x ↔ B 9 x` 不成立。
- **边界**：该反例否证的是**本次实验由 public 定义派生的技术目标**，不是归档 sealed target；不能据此声称原题被否证。

### Case 29

- **目标**：`Target`（Newman 引理：良基逆关系 + 局部合流 ⇒ 有限路径合流）。
- **实际最佳候选**：
  - `research/29/02-run/work/h1/turns/3/check-1/Work.lean`（1743 B，sha256 `7722177c…`），`theorem solution : Target`；公理为空。
  - `research/29/02-run/work/s1/turns/4/check-1/Work.lean`（3385 B，sha256 `a279d293…`），`theorem solution : Target`；公理为空。
  - 另有 `s1/turns/2/check-1`（1507 B）与 `s1/turns/2/check-3`（1434 B）两个早期完整版本，gate 也通过。
- **来源**：h1 turn 3 的 `lean` 字段；s1 turn 4 的 `lean` 字段。最终 selected `s1-000004.lean` 只有 8 B 文本 `solution`，`selected/h1-000003.lean` 也只有 8 B `solution`。
- **关键证据**：`responses/h1/000003.json` 的顶层 `lean` 是 1661 字符完整证明，`submit.solution="solution"`；controller 把 `lean` 写入 `work/h1/turns/3/check-1/Work.lean` 并通过 check，但只把 `submit.solution` 写入 selected。

### Case 30

- **目标**：`Target`（Cantor–Bernstein–Schröder，带 `h a = f a ∨ g (h a) = a` 的额外性质）。
- **实际最佳候选**：
  - `research/30/02-run/work/h1/turns/3/check-1/Work.lean`（2708 B，sha256 `d901b655…`），`theorem solution : Target`；公理 `Classical.choice, propext, Quot.sound`。
  - `research/30/02-run/forks/A/gate/check/Solution.lean`（3551 B，sha256 `01531891…`），独立完整证明；gate 通过；公理同上。
- **来源**：h1 turn 3 的 `lean` 字段；fork A 的 gate 产物。最终 selected `s1-000004.lean` 只有 9 B 文本 `sb_target`。
- **备注**：s1 turn 2 的 3336 B `s1-000002.lean` 含 `theorem target : Target`，但 selected 副本与 `work/s1/turns/2/check-1` 都编译失败（`unknown tactic`/unsolved goals），不是完整证明；本报告没有把它计为 gate-complete。

### Case 31

- **目标**：`Target`（Hausdorff 空间中两个不相交紧子集可由不相交开集分离）。
- **实际最佳候选**：
  - `research/31/02-run/work/h1/turns/3/check-1/Work.lean`（4482 B，sha256 `8f3aee88…`），`theorem solution : Target`；公理 `propext`。
  - `research/31/02-run/work/h3/turns/3/check-1/Work.lean`（6506 B，sha256 `bde9f316…`），`theorem solution : Target`；公理 `propext, Quot.sound`。
  - `research/31/02-run/forks/C/gate/check/Solution.lean`（4482 B，sha256 与 h1 完全相同 `8f3aee88…`）；gate 通过。
- **来源**：h1/h3 turn 3 的 `lean` 字段；fork C 的 gate 产物。最终 selected `s1-000004.lean` 只有 12 B 文本 `target_proof`；`selected/h1-000003.lean` 反而是 4482 B 完整证明，但被最后一个 draft 覆盖。
- **备注**：31C 与 h1 是同一份证明文本，不是独立第三解；独立解是 h1 与 h3 两份。

### Case 32

- **目标**：`Target`（Fine–Wilf：`p,q` 为周期且 `p+q ≤ n+gcd` ⇒ `gcd` 为周期）。
- **实际最佳候选**：`research/32/02-run/work/s1/turns/4/check-1/Work.lean`（9562 B，sha256 `0d228182…`），`theorem solution : Target`；公理 `propext, Quot.sound`。
- **来源**：s1 turn 4 的 `lean` 字段（`responses/s1/000004.json` 的 `lean` 长度 9364）；最终 selected `s1-000004.lean` 是 160 B 中文说明 `theorem solution : Target（主证明 FineWilf.fine_wilf；…）`，不是可编译 Lean。

### Case 33

- **目标**：`Target`（命题逻辑紧致性：每个有限子集可满足 ⇒ 整个理论可满足）。
- **实际最佳候选**：`research/33/02-run/work/h2/turns/3/check-1/Work.lean`（7866 B，sha256 `430c28b6…`），`theorem solution : Target`；公理 `Classical.choice, propext, Quot.sound`。
- **来源**：h2 turn 3 的 `lean` 字段；最终 selected `s1-000004.lean` 是 29 B 的 `theorem target_proof : Target`（无证明体），gate 失败。

### Case 34

- **目标**：`Target`（Kraft 不等式 `Mass n C ≤ 2^n`，且等号 iff 每个长度 `n` 的词都有 C 中前缀）。
- **实际最佳候选**：
  - `research/34/02-run/work/h3/turns/3/check-1/Work.lean`（12100 B，sha256 `2c1e24ba…`），`theorem solution : Target`；公理 `propext, Quot.sound`。
  - `research/34/02-run/work/s1/turns/4/check-1/Work.lean`（12368 B，sha256 `c9f96e23…`），`theorem solution : Target`；公理 `Classical.choice, propext, Quot.sound`。
- **来源**：h3/s1 turn 3–4 的 `lean` 字段；最终 selected `h2-000003.lean` 只有 8 B 文本 `solution`。

### Case 35

- **目标**：`Target`（Turán 型：Allowed + Score 极大 iff 存在平衡的 `r`-染色，使邻接恰为异色）。
- **实际最佳候选（部分）**：
  - `research/35/02-run/work/h3/turns/3/check-1/Work.lean`（3414 B，sha256 `3125e4fd…`），`theorem target_r1`：完整证明 **r=1 特化** 的双向等价，不是全 `Target`。
  - `research/35/02-run/work/s1/turns/4/check-1/Work.lean`（4339 B），`theorem exists_max_clique` 等一般引理，但该文件有真实编译错误，未形成完整证明。
- **来源**：h3 turn 3 的 `lean` 字段；没有 selected；没有 fork gate 解出。
- **关键限制**：h3 原始 Work.lean 在核心 Lean 下第 3 行即失败，因为它使用顶层 `lemma`（核心 Lean 4.24.0 不接受该命令）；做 `lemma→theorem` 归一化后，又在 `[x,y].length = 2` 的自由变量 `decide` 处失败。再做 `decide→simp` 的语法归一化后才编译通过（axioms `propext, Quot.sound`）。因此这是 “数学上可恢复的 r=1 部分结果”，不是原始文件 gate 通过。

### Case 36

- **目标**：`Target`（稳定婚姻存在 + 每个左侧参与者在所有稳定配对中都至少同样偏好）。
- **实际最佳候选（部分）**：
  - `research/36/02-run/work/s1/turns/4/check-1/Work.lean`（3359 B，sha256 `949b4685…`），`S1.exists_best`：有限全序非空子集有最佳元；编译通过，公理 `propext, Classical.choice, Quot.sound`。这是稳定匹配的核心引理，不是 `Target`。
  - `research/36/02-run/work/h3/turns/2/check-1/Work.lean`（1268 B，sha256 `3b457a12…`），`GSM.exists_pairing_zero`：完整证明 `Target` 的 **n=0 特化**；原始文件用 `lemma`，归一化为 `theorem` 后编译通过，无公理。
- **来源**：s1 turn 4 / h3 turn 2 的 `lean` 字段；没有 selected；没有 fork gate 解出。
- **备注**：`f2` 的 `partner_worsens` 有一个方向错误（`Eq.symm` 类型不匹配），不是完整证明。

### Case 37

- **目标**：process-only；公开 `Claim` 与 `Counterexample`，TASK 要求 `theorem solution : Claim` 或 `theorem solution : Counterexample`。
- **实际最佳候选（部分）**：
  - `research/37/02-run/work/s1/turns/4/check-1/Work.lean`（2074 B，sha256 `1a97a836…`），`claim_of_all_false`：若 `T` 恒为 false，则 `Count … true = 0`，故 Claim 成立；编译通过，公理 `propext, Classical.choice, Quot.sound`。这是边界情形，不是一般 Claim。
  - `f1/turns/2/check-1/Work.lean` 的 `counterexample_C4`（4-环，声称 `119 < 126`）**编译失败**：`Count` 是 `noncomputable`，`native_decide` 无法求值；没有形成有效 Counterexample。
  - `s1/turns/3/check-2` 的 `count_eq_of_true_u` 与 `h2/turns/3/check-1` 的 `count_eq_of_T_v_true` 都因自由变量 `decide` 等错误编译失败。
- **来源**：s1 turn 4 的 `lean` 字段；没有 selected；没有完整 Claim/Counterexample。s1 turn 4 的 notes 还记录了手工枚举倾向 Claim 为真，并称 h3 的 4-环计数为 `126=126`，与 f1 的 `119<126` 不一致；这不构成 Lean 证明。
- **结论**：process-only；没有有效决定（no decision）。

## 干净编译与公理检查（逐 case 表）

### Check 1：环境与 Lean 版本

**Command run:**
```bash
docker run --rm --platform linux/amd64 --entrypoint sh math-exp:v4-sweep \
  -lc 'lean --version; node --version'
```

**Output observed:**
```text
Lean (version 4.24.0, x86_64-unknown-linux-gnu, commit 797c613eb9b6d4ec95db23e3e00af9ac6657f24b, Release)
v24.22.3
```

**Result: PASS**

### Check 2：29–34 的完整候选（项目 gate）

**Command run:**
```bash
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /Users/konghayao/code/math:/repo:ro \
  -v /tmp/v4-math-acceptance:/out \
  -w /repo math-exp:v4-sweep -lc 'node /out/gate-matrix.ts'
```

**Output observed:**
```text
29-h1-t3 {"pass":true,"reason":"kernel target check passed","axioms":[]}
29-s1-t4 {"pass":true,"reason":"kernel target check passed","axioms":[]}
30-h1-t3 {"pass":true,"reason":"kernel target check passed","axioms":["Classical.choice","propext","Quot.sound"]}
30-forkA {"pass":true,"reason":"kernel target check passed","axioms":["Classical.choice","propext","Quot.sound"]}
31-h1-t3 {"pass":true,"reason":"kernel target check passed","axioms":["propext"]}
31-h3-t3 {"pass":true,"reason":"kernel target check passed","axioms":["propext","Quot.sound"]}
31-forkC {"pass":true,"reason":"kernel target check passed","axioms":["propext"]}
32-s1-t4 {"pass":true,"reason":"kernel target check passed","axioms":["propext","Quot.sound"]}
33-h2-t3 {"pass":true,"reason":"kernel target check passed","axioms":["Classical.choice","propext","Quot.sound"]}
34-h3-t3 {"pass":true,"reason":"kernel target check passed","axioms":["propext","Quot.sound"]}
34-s1-t4 {"pass":true,"reason":"kernel target check passed","axioms":["Classical.choice","propext","Quot.sound"]}
```

**补充（29 的另外两个 check-pass 候选）：**
```text
29-s1-t2-c1 {"pass":true,"reason":"kernel target check passed","axioms":[]}
29-s1-t2-c3 {"pass":true,"reason":"kernel target check passed","axioms":[]}
```

**Result: PASS**（11 个 check-pass 候选全部通过完整 kernel gate；另 30A/31C 通过；31C 与 31-h1 字节相同）

### Check 3：Case 28 反例（自定义 `¬ Case28.Target` audit）

**Command run:**
```bash
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /Users/konghayao/code/math:/repo:ro \
  -v /tmp/v4-math-acceptance:/out \
  -w /repo math-exp:v4-sweep -lc 'node /out/neg-gate.ts'
```

**Output observed:**
```text
28-h1-t2 {"pass":true,"axioms":[]}
28-f1-selected {"pass":true,"axioms":[]}
```

**Result: PASS**（`¬ Case28.Target` 编译通过；axioms 空；audit 检查 `Not Case28.Target`、`Case28.Target` 来自 `Problem`、根来自 `Submission`）

### Check 4：35/36/37 的部分候选（诊断性）

**说明**：Case 35 的 `target_r1` 原始 Work.lean 使用核心 Lean 不接受的顶层 `lemma`，并在 `[x,y].length = 2` 的自由变量 `decide` 处失败；Case 36 的 `exists_pairing_zero` 也使用 `lemma`。为判断数学内容是否可恢复，我在 `/tmp` 做了**语法归一化**（`lemma→theorem`；Case 35 该行 `decide→simp`），不修改仓库文件。以下结果只用于分级，不声称原始文件通过 gate。

**Command run:**
```bash
# 每个目录：Problem.lean + Submission.lean，LEAN_PATH=.，容器内执行
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /tmp/v4-math-acceptance/partial/<id>:/w -w /w math-exp:v4-sweep \
  -lc 'LEAN_PATH=. lean -o Problem.olean Problem.lean && \
       LEAN_PATH=. lean -o Submission.olean Submission.lean; echo COMPILE=$?; \
       printf "import Submission\n#print axioms <thm>\n" > Check.lean; \
       LEAN_PATH=. lean Check.lean'
```

**Output observed:**
```text
35r1  COMPILE=0; 'target_r1' depends on axioms: [propext, Quot.sound]
36zero COMPILE=0; 'GSM.exists_pairing_zero' does not depend on any axioms
36best COMPILE=0; 'S1.exists_best' depends on axioms: [propext, Classical.choice, Quot.sound]
37allfalse COMPILE=0; 'claim_of_all_false' depends on axioms: [propext, Classical.choice, Quot.sound]
37eqtrue COMPILE=1; Submission.lean:21:4 unsolved goals ...; :81:4 rfl failed
37eqv COMPILE=1; Submission.lean:14/15 free variables in decide
37cex COMPILE=1; native_decide failed: Count has no executable code (noncomputable)
```

**Result: PASS（仅就“部分候选可编译/可审计”而言）**；这些不是完整原命题：
- 35r1 只证 `r=1` 特化；
- 36zero 只证 `n=0` 特化；36best 只是最佳元引理；
- 37allfalse 只证 `T≡false` 边界；37 没有一般 `Claim`/`Counterexample`。

### Check 5：源 screen 与候选形态

**Command run:**
```python
# 只读检查 11 个 canonical gate-pass 文件
import re
# 对每个文件：imports = ^\s*import\s+...；bad = sorry|admit|axiom|unsafe|partial|meta|native_decide|run_cmd|#check|#print
# solution = ^\s*theorem\s+solution\s*:\s*Target
```

**Output observed:**
```text
29-h1  imports= ['Problem'] solution= True bad= []
29-s1  imports= ['Problem'] solution= True bad= []
30-h1  imports= ['Problem'] solution= True bad= []
30-A   imports= ['Problem'] solution= True bad= []
31-h1  imports= ['Problem'] solution= True bad= []
31-h3  imports= ['Problem'] solution= True bad= []
31-C   imports= ['Problem'] solution= True bad= []
32-s1  imports= ['Problem'] solution= True bad= []
33-h2  imports= ['Problem'] solution= True bad= []
34-h3  imports= ['Problem'] solution= True bad= []
34-s1  imports= ['Problem'] solution= True bad= []
```

**Result: PASS**（canonical 候选都只有 `import Problem`，都声明 `solution : Target`，无禁止 token；gate 的 screen 对 29 的另外两个候选同样通过）

### Check 6：gate 代码 typecheck

**Command run:**
```bash
cd /Users/konghayao/code/math/v4 && npx tsc --noEmit
```

**Output observed:**
```text
(no output)
TSC_EXIT=0
```

**Result: PASS**

### Check 7：harness 最终 selected 的实际 gate 原因

**Command run:**
```bash
for n in 29 30 31 32 33 34; do jq -r '.gate.reason' research/$n/case.json; done
```

**Output observed:**
```text
Error: begin with import Problem
Error: begin with import Problem
Error: begin with import Problem
Error: begin with import Problem
Error: begin with import Problem
Error: begin with import Problem
```

**Result: PASS（作为事实核对）**：29–34 的最终 gate 都停在 `begin with import Problem`，因为最终 selected 是占位/说明文本，而不是 `Work.lean` 中的完整证明。

## 质量分级与汇总

| case | 目标 | 实际最佳候选（来源） | 干净编译 | 公理 | 完整原命题？ | 分级 |
|---|---|---|---|---|---:|---|
| 28 | `Case28.Target`（派生） | `work/h1/turns/2/Work.lean`（h1 turn 2） | PASS（自定义 neg audit） | `[]` | 否（是反例） | **counterexample** |
| 29 | `Target` | `work/h1/turns/3/check-1/Work.lean`（h1 turn 3） | PASS（gate） | `[]` | 是 | **complete** |
| 29 | `Target` | `work/s1/turns/4/check-1/Work.lean`（s1 turn 4） | PASS（gate） | `[]` | 是 | **complete**（独立第二解） |
| 30 | `Target` | `work/h1/turns/3/check-1/Work.lean`（h1 turn 3） | PASS（gate） | `Classical.choice, propext, Quot.sound` | 是 | **complete** |
| 30 | `Target` | `forks/A/gate/check/Solution.lean`（fork A） | PASS（gate） | 同上 | 是 | **complete**（独立第二解） |
| 31 | `Target` | `work/h1/turns/3/check-1/Work.lean`（h1 turn 3） | PASS（gate） | `propext` | 是 | **complete** |
| 31 | `Target` | `work/h3/turns/3/check-1/Work.lean`（h3 turn 3） | PASS（gate） | `propext, Quot.sound` | 是 | **complete**（独立第二解） |
| 31 | `Target` | `forks/C/gate/check/Solution.lean`（fork C） | PASS（gate） | `propext` | 是 | **complete**（与 h1 同文本，非独立） |
| 32 | `Target` | `work/s1/turns/4/check-1/Work.lean`（s1 turn 4） | PASS（gate） | `propext, Quot.sound` | 是 | **complete** |
| 33 | `Target` | `work/h2/turns/3/check-1/Work.lean`（h2 turn 3） | PASS（gate） | `Classical.choice, propext, Quot.sound` | 是 | **complete** |
| 34 | `Target` | `work/h3/turns/3/check-1/Work.lean`（h3 turn 3） | PASS（gate） | `propext, Quot.sound` | 是 | **complete** |
| 34 | `Target` | `work/s1/turns/4/check-1/Work.lean`（s1 turn 4） | PASS（gate） | `Classical.choice, propext, Quot.sound` | 是 | **complete**（独立第二解） |
| 35 | `Target` | `work/h3/turns/3/check-1/Work.lean`（h3 turn 3，r=1） | 原始 FAIL；归一化后 PASS | `propext, Quot.sound`（归一化后） | 否（仅 r=1） | **partial** |
| 36 | `Target` | `work/s1/turns/4/check-1/Work.lean`（`exists_best`） | PASS（原始） | `propext, Classical.choice, Quot.sound` | 否（引理） | **partial** |
| 36 | `Target` | `work/h3/turns/2/check-1/Work.lean`（n=0） | 原始 FAIL（`lemma`）；归一化后 PASS | `[]`（归一化后） | 否（仅 n=0） | **partial** |
| 37 | `Claim`/`Counterexample` | `work/s1/turns/4/check-1/Work.lean`（T≡false） | PASS（原始） | `propext, Classical.choice, Quot.sound` | 否（仅边界） | **process-only** |

### 计数

- **complete（kernel）**：6 个 case（29、30、31、32、33、34），12 份不同的 gate-passing 证明文本。
- **counterexample**：1 个 case（28，反例否证派生目标）。
- **partial**：2 个 case（35、36）。
- **process-only / missing**：1 个 case（37，无有效 Claim/Counterexample）。
- **gate-passing 运行**：13 次（11 个 check-pass 候选 + 30A + 31C；31C 与 31-h1 字节相同），覆盖 6 个 case。
- **核心 positive 集 29–34**：6/6 有至少一份完整证明；29、30、31、34 各有两份独立证明（31C 是 h1 的副本，不计独立）。

### 质量判断（证据化）

- **29–34：相对好。** 六道 archived 标准定理（Newman、CBS、紧分离、Fine–Wilf、命题紧致性、Kraft）全部有 kernel-complete 候选；公理均在白名单；没有 `sorry`、额外 axiom、额外 import 或 placeholder；四道题有两份独立证明。就这六题而言，实际数学质量足以证明 “模型不能证明” 是错误结论。
- **28：有效反例，但不是解。** `m=9, x=(3,0,0,0)` 在 Lean 中干净否证了本次实验的派生 `Case28.Target`；归档 sealed target 未读，不能据此说原题为假。该 case 的正确记录是 “derived target refuted”，不是 “0 proof”。
- **35/36：不足。** 35 只有 `r=1` 特化；36 只有 `n=0` 特化和一般最佳元引理；两者都没有完整 `Target`。原始文件还有核心 `lemma`/自由变量 `decide` 的语法问题，说明 “部分结果存在，但未形成可提交证明”。
- **37：不足/process-only。** 只有 `T≡false` 边界；f1 的 4-环反例因 `Count` 非可计算 + `native_decide` 失败，没有有效 Counterexample；也没有一般 Claim。
- **整体：一般偏好，而不是 “不足”。** 6/10 complete，1/10 有效反例，2/10 partial，1/10 process-only；核心 positive 集 6/6 complete。与 harness 的 `0 strict proof` 相比，实际数学质量显著更好；但离 10/10 完整还有明显差距。

## 与 harness 0 proof 的差异

### 选择链路（只读代码核对）

- `v4/scripts/run-v4-case.ts:567-575`：SUBMIT 只读 `decision.submit.solution`，写入 `02-run/selected/<seat>-<turn>.lean`；**顶层 `decision.lean` 只用于 check 的 `Work.lean`，不进入 selected**。
- `v4/scripts/run-v4-case.ts:762-764`：研究结束后只对 `state.drafts.at(-1)` 跑 gate；**不是对全部 draft 或最佳 draft 跑 gate**。
- `v4/scripts/run-v4-case.ts:890-902`：fork 分支同样只对最后一个 draft 跑 gate。
- `v4/src/lab/coop/settle.ts:97-103`：`selectDraft` 只做 append + 首稿保留，不按编译/目标/公理质量选择。
- `v4/src/verify/AuditCase.lean:15-31`：最终 gate 只接受根名 `solution`，并检查其类型 defeq `Target`、公理白名单。数学上完整的 `target`/`target_proof` 根名不会通过这个 gate。

### 逐 case 差异

| case | harness 最终 selected | 实际发生 | 差异性质 |
|---|---|---|---|
| 29 | `s1-000004.lean` 8 B `solution` | h1/s1 的完整证明在 `Work.lean`，gate 通过 | selection 假阴性 |
| 30 | `s1-000004.lean` 9 B `sb_target` | h1 完整证明 + 30A fork 完整证明 | selection 假阴性 |
| 31 | `s1-000004.lean` 12 B `target_proof` | h1/h3 完整证明 + 31C（=h1）gate 通过 | 最后一个 draft 覆盖 |
| 32 | `s1-000004.lean` 160 B 中文说明 | s1 turn 4 `Work.lean` 完整证明 | selected 写入了非 Lean 文本 |
| 33 | `s1-000004.lean` 29 B `theorem target_proof : Target`（无体） | h2 turn 3 `Work.lean` 完整证明 | selected 写入了无体声明 |
| 34 | `h2-000003.lean` 8 B `solution` | h3/s1 完整证明 | 最后一个 draft 覆盖 |
| 28 | process-only；selected 说明文本 | h1 `¬ Case28.Target` 反例 | 目标设计问题，不是 proof 缺失 |
| 35 | 无 selected；incomplete | 只有 r=1 特化（原始文件语法失败），无完整 Target | 真实不完整 |
| 36 | 无 selected；incomplete | 只有 n=0 / 最佳元引理，无完整 Target | 真实不完整 |
| 37 | process-only；无 selected | 只有 T≡false 边界；counterexample 编译失败 | 真实未决定 |

### 结论

- `0 strict proof` 在 harness 自己的定义下是**技术上成立**的：它只 gate 最后一个 draft，且 archived reviews 评的是 selected 占位文件；这些文件确实不是证明。
- 但 `0 strict proof` **不是实际数学质量**：11 个 `solutionTypeOk=true, axiomsOk=true` 候选全部在干净内核 gate 下通过；加上 30A/31C，共 12 份不同证明文本、覆盖 6 个 case。
- 因此 “0 proof” 至少部分是 **selection 假阴性**（29–34），不是模型不能证明；35/36/37 的 incomplete/process-only 则是真实的不完整或未决定，不能混为一谈。
- 本报告仍不把 12 份候选称为 `strict proof`：没有重跑双审与 replay；29–34 的 archived reviews 是针对 selected 占位文件的 REJECT，不是对这些 `Work.lean` 的审查。

## V4 验收建议（archived 技术验收；V4.4 另列）

### 建议：**有条件通过**（仅限 archived 数学候选质量）

**通过的依据：**

1. 核心 positive 集 29–34 **6/6** 有 kernel-complete 候选；目标就是公开 `Problem.lean` 的完整 `Target`，不是局部 lemma 或条件根。
2. 公理全部在 `propext/Classical.choice/Quot.sound` 白名单；无 `sorryAx`、额外 axiom、`unsafe/partial/meta`、额外 import 或 placeholder。
3. 29、30、31、34 各有两份独立证明；30A/31C 的 fork gate 也通过，说明不是单席偶然。
4. 28 有有效反例，说明实验的派生目标本身需要修正；这不是 “模型失败”，而是目标设计问题。
5. harness 的 `0 strict proof` 已被证明主要是 selection 假阴性；不应用它否定实际数学质量。

**条件（必须同时记录）：**

1. **纠正 0 proof 口径**：把 29–34 记为 “有 kernel-complete 候选、被 selection 漏掉”，不要写成 “模型不能证明” 或 “0 proof”。
2. **不要把 kernel-complete 冒充 strict proof**：若要按项目定义记 “解题成功”，必须对恢复出的候选重跑两名独立审查与 clean replay；本报告没有做。
3. **Case 28 记为 counterexample to derived target**：原归档 sealed target unknown；不能声称原题被否证，也不能把 `not_target` 当作 `solution : Case28.Target`。
4. **35/36 记 partial，37 记 process-only**：不要计入 complete；35 的 r=1 与 36 的 n=0 只能作为部分结果。
5. **V4.4 另列**：本轮是 archived 标准定理、8 研究席 + 支持席 + fork 的技术 sweep；没有密封新题、没有 H/demand/bridge 成功证据，不能据此通过 V4.4 或宣称架构/涌现有效。

**如果验收口径要求 10/10 全部 complete：则不通过。** 本报告的实际结果是 6/10 complete + 1/10 counterexample + 2/10 partial + 1/10 process-only；按 “全部题目完整” 的硬标准，35/36/37 不满足。按用户给出的 “实际解题质量，整体比较好则通过” 的口径，建议 **有条件通过**，而不是无条件通过或不通过。

### V4.4

- 未运行；本轮题面是 archived 标准定理（29/30 甚至可被模型识别为 Newman/CBS），不是密封新题。
- 没有可用的 H/demand/bridge 成功链；fork 交接点多由空 artifact/mention 触发，不能作为 V4.3 因果证据。
- 因此：**V4.4 正式验收另列，不能用本报告的 6/10 或 12 份候选替代。**

## 限制与未决

- **未读 sealed 历史**：Case 28 的归档 target 与证明未读；本报告只能确认 “派生 target 被反例否证”，不能确认原题真假。29–37 的 `.archive/*/private` 也未读。
- **未重跑双审/replay**：所有 `complete` 是 kernel-complete；项目定义的 strict proof 还需要两名独立审查 ACCEPT 与 clean replay。archived reviews 评的是 selected 占位文件，不能直接复用。
- **未跑模型/新实验**：本报告只恢复已有产物；没有重新生成候选，也没有测试 “修好 selector 后模型是否还能产出同样证明”。因此不能把 12 份候选外推到其他题、其他模型或其他预算。
- **Case 35/36 的归一化**：35 的 r=1 与 36 的 n=0 在原始 Work.lean 中使用了核心 Lean 不接受的顶层 `lemma`；35 另有一个自由变量 `decide`。我在 `/tmp` 做了语法归一化后编译，仅用于判断数学内容可恢复性，不声称原始文件 gate 通过。原始候选的 grade 仍是 partial，不是 complete。
- **Case 37**：f1 的 4-环 `counterexample_C4` 因 `Count` 是 `noncomputable`、`native_decide` 无法求值而失败；s1 turn 4 的 notes 手工枚举倾向 Claim 为真，但没有 Lean 证明。该 case 仍是 process-only/no decision。
- **仓库状态**：本次开始前 `git status` 已有 `M standard/README.md` 与 `?? standard/roadmap.md`；它们不是本报告写入。本次唯一新增文件是 `docs/experiment-v4-defects/03_math_acceptance.md`；未改动其他文件、未 commit。
- **未跑仓库单测**：本任务是只读数学验收；仓库 `node --test` 会在 `v4/tests/verify/` 下创建临时目录，违反 “只写报告” 的约束。已运行 `npx tsc --noEmit`（exit 0）并直接执行 gate 代码；Lean 侧用 Docker 镜像完成。若需要，可在可写副本中补跑单测。
- **重复/独立计数**：31C 与 31-h1 字节相同，不计独立解；30A 与 30-h1 不同，计独立解。29 的 4 个 check-pass 候选都通过 gate，其中 h1 与 s1 turn 4 是不同证明；s1 turn 2 的两个早期版本也是不同文本，但本报告没有逐一做数学等价性比较。
- **成本/配额**：本报告不使用 token/成本数据；这些不影响数学分级。

## 附录：候选 sha256 与关键文件

| case | 文件 | sha256（前 12 位） | 字节 |
|---|---|---|---:|
| 28 | `work/h1/turns/2/Work.lean` | `8d9492b044be` | 854 |
| 29 | `work/h1/turns/3/check-1/Work.lean` | `7722177c4798` | 1743 |
| 29 | `work/s1/turns/4/check-1/Work.lean` | `a279d2939ccb` | 3385 |
| 29 | `work/s1/turns/2/check-1/Work.lean` | `ae8443d5d9aa` | 1507 |
| 29 | `work/s1/turns/2/check-3/Work.lean` | `747fc5eb5caf` | 1434 |
| 30 | `work/h1/turns/3/check-1/Work.lean` | `d901b655120a` | 2708 |
| 30 | `forks/A/gate/check/Solution.lean` | `01531891246b` | 3551 |
| 31 | `work/h1/turns/3/check-1/Work.lean` | `8f3aee88ab15` | 4482 |
| 31 | `work/h3/turns/3/check-1/Work.lean` | `bde9f3160edd` | 6506 |
| 31 | `forks/C/gate/check/Solution.lean` | `8f3aee88ab15` | 4482 |
| 32 | `work/s1/turns/4/check-1/Work.lean` | `0d228182b3bd` | 9562 |
| 33 | `work/h2/turns/3/check-1/Work.lean` | `430c28b6b967` | 7866 |
| 34 | `work/h3/turns/3/check-1/Work.lean` | `2c1e24baed28` | 12100 |
| 34 | `work/s1/turns/4/check-1/Work.lean` | `c9f96e23b1a2` | 12368 |
| 35 | `work/h3/turns/3/check-1/Work.lean` | `3125e4fd39c4` | 3414 |
| 36 | `work/s1/turns/4/check-1/Work.lean` | `949b468516fc` | 3359 |
| 36 | `work/h3/turns/2/check-1/Work.lean` | `3b457a12cef7` | 1268 |
| 37 | `work/s1/turns/4/check-1/Work.lean` | `1a97a836aba7` | 2074 |
| 37 | `work/f1/turns/2/check-1/Work.lean` | `b961b0d2b8bb` | 211 |

### 复现命令（摘要）

```bash
# 1) 29–34 + 30A/31C
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /Users/konghayao/code/math:/repo:ro -v /tmp/v4-math-acceptance:/out \
  -w /repo math-exp:v4-sweep -lc 'node /out/gate-matrix.ts'

# 2) Case 28 反例
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /Users/konghayao/code/math:/repo:ro -v /tmp/v4-math-acceptance:/out \
  -w /repo math-exp:v4-sweep -lc 'node /out/neg-gate.ts'

# 3) 29 的另外两个 check-pass 候选
docker run --rm --platform linux/amd64 --user root --entrypoint sh \
  -v /Users/konghayao/code/math:/repo:ro -v /tmp/v4-math-acceptance:/out \
  -w /repo math-exp:v4-sweep -lc 'node /out/gate-extra.ts'
```
# Math Agent v6 · 多作者证明实验

先看 REPORT.md 和 docs/DESIGN.md。解压后在本目录运行命令。交互报告可双击单独提供的 Math-Agent-v6.html 离线查看。只有 proofs/ 中的 Solution.lean 代表通过全部验收的整题证明。runs/ 还包含每份中间稿、失败的编译和未通过验收的源码，不能把目录中的文件数当成绩。

## 快速复查

使用 Node.js 24.24.0 或兼容的 24.12+ 版本，不需要安装 npm 包。只校验哈希链、请求、截止记录、预算、拼接文本、选票和归档结果时，不需要 Lean。归档解压后的文件修改时间不会覆盖原始实验记录。

```bash
node bin/verify.ts --quick
```

完整复查需 Lean 4.24.0 正式发行版，建议 Linux x86-64。官方版本页 https://github.com/leanprover/lean4/releases/tag/v4.24.0 。本次 Linux x86-64 压缩包 lean-4.24.0-linux.tar.zst 的 SHA-256 为 b14f5e5159219dd1a1956c3b806813319f5e94ccd5bdfd56f54520609a5bb5ec。若通过 elan 安装，先切换到指定版本，使用实际二进制路径。仓库不附加约 460 MB 的工具链安装包。

```bash
export LEAN="$(realpath "$(elan which lean)")"
"$LEAN" --version
node bin/verify.ts
LEAN_BIN="$LEAN" node --test kernel/gate.test.ts
node --test tests/*.test.ts
```

完整复查在一次性目录中核验条件定理、整题、删除实验与可达声明，并用普通 Lean 重新编译。候选门禁每次最多 35 秒，普通编译每个子进程 120 秒。慢机器或并发过多可能出现超时，此时不能据此判定数学失败。核验结果以进程退出码和输出为准。可单独编译某个通过的解答。

```bash
cd proofs/G/team
"$LEAN" -o Problem.olean Problem.lean
LEAN_PATH=. "$LEAN" Solution.lean
```

运行可选的数值校验与重建界面。

```bash
(cd records/checks/G && node check.ts | cmp - result.json)
(cd records/checks/F && python3 check.py | cmp - results.txt)
node report/pack.ts
```

## 新实验

本版本使用文件请求与独立模型上下文对接。命令负责发题、检查、记录和组合，没有内置模型服务。请在副本运行新任务。已完成的实验是只读历史，不能在解压后用收件命令重新登记。本地信任前提见 kernel/README.md 和 docs/DESIGN.md。

1. 在 cases/X/public/ 放置 Problem.lean、TASK.md、lean-toolchain 三个公开文件。在 cases/X/private/reference.md 保存命题人独立证明。建议先独立核对题意，再启动新编号。禁用 F、L、FX 等已登记的编号。
2. 依次执行下列命令。每次 DISPATCH 后让无先前对话的独立角色只读对应 request.json，按合同生成同目录 response.json。真正派发时才运行命令，计时从写入请求开始。若出现 planner2，交由新角色修正一次，再执行 node src/plan.ts X planner2。
3. 求解角色将 Lean 源码保存在自己目录下的 scratch.lean，按请求所列 command 从项目根目录调用。试稿文件不得含额外命令或占位。正式回复按约定 JSON 先写临时文件再重命名。所有时限使用 Unix 毫秒，源文件按 UTF-8 原字节保存。

```bash
node src/open.ts X
# After receipt from the planner
node src/plan.ts X
node src/solo.ts X
# After receipt from the independent solver
node src/lab.ts single X
node src/lab.ts send X
# After the three proof authors submit
node src/lab.ts parts X
# Only when a module fails
node src/lab.ts repair X
node src/lab.ts patched X
# Only when the team passes and a valid initial baseline did not
node src/solo.ts X retest
node src/lab.ts single X retest
# Review every complete candidate, then seal and replay
node src/lab.ts review X
node src/lab.ts votes X
node src/replay.ts --seal X
node src/replay.ts X
```

## 归档与额外实验

- PROTOCOL.md 是主批事前规则。docs/EXTENSION.md 的触发条件没有满足。docs/FRONTIER.md、docs/SCALE.md 和 docs/LATENCY.md 分别登记追加题、可选扩展和新题的限时验证。F 的第二单席无条件派发，使用 src/front.ts。L 采用 src/window.ts 的两个定时进程。具体语法见 docs/RUNS.md。
- records/ 保存协议哈希、v5 题面恢复、数值交叉核验和测试快照。cases/ 同时含公开与私有区。给新的盲测者只发独立的 Blind 包，不要发全量包。题号、题名和定义公开后，未来复用时应视为已公开题。
- runs/ 的 events.jsonl 记录请求和收件摘要。box/ 含当时的文件与试验收据。results/ 是控制器重放结果。SHA256SUMS 保护归档内文件免遭意外改动，不能替代独立第三方时间戳或签名。
- 代码、请求与论文式参考解用英文。报告和说明用中文。工具链与操作系统本身是信任基础。不要在未隔离的主机上运行陌生角色提供的程序。可复现的是输入、证明与裁决，模型重新采样不保证产生相同解答。

## 导出表格

运行 node bin/metrics.ts --check 可逐项复查三个 CSV。角色时间和单次尝试的毫秒数均相对于本席的请求时间。L 的共用写作计时从该组最早一次派发起，准确到毫秒的入选时间见 results/L.json。F 的 results/timing.json 中 early 是与正式交卷不同的早期整题校验，用于排除有更快单席答卷的情况。试稿只要保留相同原始字节，重建候选文件时就不需要任何远端服务。

```bash
(cd records/checks/L && node enumerate.ts | cmp - counts.json)
node bin/metrics.ts --check
```

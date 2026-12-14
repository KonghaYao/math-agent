# V4 融合控制器 Case 37 复现包（2026-12-11）

## 这是什么

用户提供的 `math-v4-fusion-rebuilt.patch` 在基线 `7723600` 上应用后的工作快照，加上两处本地修复、三次 Case 37 运行归档，供复核或继续开发。

- 基线提交：`7723600`（V4 协作设计文档）
- 融合 patch：`original/math-v4-fusion-rebuilt.patch`（新增入口，不改旧 harness）
- 状态：**未提交**；融合相关文件仍是工作区新增内容。
- 运行：arm B、8 席、4 轮、并发 3、fork 0、模型 `deepseek-flash`、90 分钟上限。

## 内容

| 路径 | 内容 |
|---|---|
| `original/` | 原始融合 patch |
| `code/FUSION.md` | 融合控制器说明 |
| `code/src/lab/fusion/` | 融合源码（不含 node_modules） |
| `code/scripts/` | `run-v4-fusion.ts`、replay/report/worker、本地 Mini 启动器、容器入口 shim |
| `code/tests/fusion/` | 融合测试 |
| `code/fixtures/` | connectivity / smoke 小题 |
| `runs/` | 三次 Case 37 完整归档（config、journal、native、reread） |
| `logs/` | 三次容器日志 |
| `CHANGES.md` | 本地两处修复的说明 |
| `manifest.sha256` | 全包哈希 |

## 三次运行结果

| 次 | 归档 | 中断点 | 性质 |
|---|---|---|---|
| 1 | `runs/37-fusion-20261211T072752Z` | i1/2 只有 `["user"]` | Mini 缺 assistant |
| 2 | `runs/37-fusion-20261211T083257Z` | i2/2 缺 assistant；s1/2 为 `["user","assistant","assistant"]` | 前者 Mini，后者解析器误判 |
| 3 | `runs/37-fusion-20261211T093655Z` | i2/2 五次重读后仍 `["user"]`；h2 round 1 空 action | Mini 缺 final + 模型不守协议 |

三次 round 1 的八个席位都返回 `PLAN`，没有 `PUBLISH`/`SUBMIT`，没有 `result.json`。

## 本地检查

```bash
cd code
npm ci --prefix src/lab/fusion --ignore-scripts --no-audit --no-fund
npm run check --prefix src/lab/fusion
npm test --prefix src/lab/fusion
```

期望：82 tests / 69 pass / 13 skip（skip 因宿主无 Lean）。

## 已知阻塞

1. Mini 偶发 `completed` 但 item 流无 `final_answer` assistant；重读 25 秒也等不到。
2. `workflow.ts` 对任一席位回合失败整体中止，与设计文档“基础设施事件、结算缺测”不一致。
3. `deepseek-flash` 在 round 1 只产出 PLAN；4 轮内是否产出候选未验证。

# 角色与重放

主批三题的每个设计席、求解席、修订席和审阅席均使用单独的上下文，保持相同的 Codex 环境和默认配置。精确模型版本、token 和费用未公开。调度器负责传递任务路径、权限、命令和时间要求，无数学提示。审稿上下文另被要求说明条件参数在推理中具体做了什么，纯粹提及应拒绝。收件合同和输入、原始答卷按角色放在 runs/题号/box/。原始输入可含换行和数学符号，使用标准 JSON 解析器读取。

## F 加压题

以下是控制器入口。设计和首次单席采用主批相同的步骤。第二次单席和初始团队的启动只要求首次答卷已经交付并锁定。第二单席实际在首次答卷封存后、编译判决写入前收到请求。团队在首次判决写入后才收到请求。因此时间比较使用每个上下文自己的起点。

```bash
node src/solo.ts F retest
node src/lab.ts send F
node src/lab.ts parts F
node src/front.ts single F
node src/front.ts review F
node src/lab.ts votes F
node src/replay.ts --seal F
node src/clock.ts --seal
```

若初稿未通过模块，按主批规则插入一次 repair 和 patched。若仍有缺口，扩展实验的入口依次为 src/scale.ts 的 open、send 1、close 1、按需 send 2 与 close 2、send 3 与 close 3、按需 extend 与 baseline、review N、votes、seal。N 是所用轮数。这是后备路线，是否执行看 results/FX.json 是否存在。计时脚本检查截止前的单席替代稿，对每个成功的试稿与最终交卷按 UTF-8 严格比对。

## L 限时题

计时器在启动时写请求，210 秒后保存截止快照。每组的角色须在进程仍运行时立即派发。只允许在截止后补交元数据。第二组在第一组答卷已收齐并封存后派发。运行 grade 和 seal 之间的评审独立于求解。

```bash
node src/open.ts L
node src/plan.ts L
node src/window.ts start S
node src/window.ts freeze S
node src/window.ts start T
node src/window.ts freeze T
node src/window.ts grade
node src/window.ts review
node src/window.ts votes
node src/window-replay.ts seal
```

单题重放使用 node src/window-replay.ts replay，静态校验用 node src/window-replay.ts quick。监测进程根据原始时钟记录截止刻的源文件，不使用解压后文件的修改时间。已提交并锁定的部分答卷保留第一处缺口，不用后续成果反填。每席能否使用额外算力和在截止窗下如何取舍不受控制。

## 对照和污染风险

单席与团队收到相同的英文题面和数学定义。主批和 F 的团队另有自己设计的分工。L 给两边相同的模板和接口，让设计阶段的知识差异不再是首要解释。没有通过检索相似网页来向解题席提供任何线索。旧题原文哈希只用于固定图模型。独立命题、冻结私有解和新上下文只能减少直接记忆的机会，不能认定训练集中没有类似结论。审阅席能从命名风格推断部分作者身份，盲审只承诺未显式提供作者、其他审稿意见和先验结论。

### L 首次重放修正

原始 src/window.ts 在重放区块将局部数组和外层函数都命名为 candidates，首次 seal 在读取候选前发生变量遮蔽错误，未生成结果或改变原始收件。保留原冻结文件、records/L-first-replay.log 和 records/L-replay.diff。重放专用入口 src/window-replay.ts 只把外层函数及其调用改名为 sourceOptions。bin/verify.ts 逐字检查两者仅有这个差异。派发、取样、时间窗、源文件、合同、公理限制、合并与评分条件不变。

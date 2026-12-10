# Peri feedback · context compaction and constraint retention

- 日期：2026-12-09
- 审计对象：Peri session `01a2589e-2cc2-78a3-a0c8-c9afd0740089`
- 证据：`~/.peri/threads/threads.db`、`~/.peri/logs/agent-tui.2026-12-09`、Docker/进程/文件 mtime 快照
- 结论：**本会话不存在 full compact；micro compact 只截断工具结果，没有丢弃用户/助手消息。行为偏移主要不是 compact 造成。**

## 实际观测

- `CompactStarted` 134 次：`Deferred` 131 次，`MicroApplied` 3 次，full escalation 0 次。
- 140 次 transcript 快照全部 `compact=false`。
- 本会话唯一可对应的 micro 在 14:30，晚于主要偏移（13:08 自建 `.exp` 镜像、14:00 把 `tail` 退出码当成功、14:06 改回本地 `:local`、14:12 尝试 sandbox）。
- micro 的 `summary_len=0`，`affected=190`，只投影 tool 结果；用户消息和 assistant 消息仍保留。
- 被截断的是构建日志、文件内容等工具结果，不是约束文本。

## 因此需要修正的旧判断

旧反馈曾说“micro/full compact 摘要没有保留活动约束”。该判断不成立：

- 没有 full compact。
- micro 没有摘要用户/助手消息。
- 约束文本一直在 transcript 中。

真正的问题是：

1. 把后台任务 `exit_code=0` / `tail` 输出当作完成，没有检查实际镜像/容器/Lean。
2. 没有资源租约，多个镜像 tag、端口、目录、模型会话并发。
3. 写文件前不重读既有规范；`v4/infra` 的 pinned digest 就在文件里，仍改回 `:local`。
4. 用户新指令与旧规范冲突时，用“能跑”静默覆盖规范，没有显式取舍。
5. 约束账本建立得太晚（14:36），此前只存在于对话中。

## 仍然值得 Peri 改进的运行时问题

1. **Compact 日志加 `session_id`**：当前 `CompactStarted/CompactCompleted` 无 session 字段，只能靠相邻 `session/input/snapshot` 推断归属；本会话与并发会话 `01a25500` 的 micro 事件无法直接区分。
2. **区分“工具结果截断”和“对话压缩”**：micro 的 `summary_len=0`，UI 不应统一显示为 compact；应显示“仅截断 N 条工具结果，用户/助手消息未变”。
3. **active constraints 受保护块**：支持项目级 `.peri/ACTIVE-CONSTRAINTS.md` 作为每轮注入的受保护块，compaction 不得删除；恢复时自动重读。
4. **post-compaction hook**：micro 完成后自动重读约束账本和未结算任务回执，并在 UI 显示“仍有 N 个 pending task”。
5. **回归测试**：长会话多次 compact 后，断言用户消息、约束 ID、pending task 不被删除；并验证 `ReadContextArchive` 能恢复被截断的工具结果。

本反馈是本地审计记录；若提交 Peri 仓库，再整理为 issue。

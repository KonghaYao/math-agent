#!/usr/bin/env node
// Create a compliant research/<NN>/ skeleton. Dry-run by default; --yes writes.
// It never invents topic content, novelty, review decisions or registration.
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const defaultRoot = path.resolve(scriptDir, '../../../..')

function parseArgs(argv: string[]) {
  const opts: Record<string, string | boolean> = {}
  const positional: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        opts[key] = next
        i++
      } else {
        opts[key] = true
      }
    } else {
      positional.push(arg)
    }
  }
  return {opts, positional}
}

function flag(value: string | boolean | undefined) {
  return value === true || value === 'true'
}

function fail(message: string): never {
  process.stderr.write('error: ' + message + '\n')
  process.exit(1)
}

function readmeTemplate(id: string, title: string, date: string) {
  return `# Case ${id} · ${title}

## 状态

${date} 创建骨架。尚未完成选题、查重、独立复核与登记。本文件不构成研究记录。

## 目录

| 路径 | 内容 |
|---|---|
| \`public/\` | 公开题面、Lean 定义与工具链；不含答案 |
| \`private/\` | 含答案材料，仅复核者可见 |
| \`runs/\` | 逐席原始回合、回执与工作目录；只追加 |
| \`reports/\` | 逐回合报告与索引 |
| \`grades/\` | 判分与编译结果 |
| \`mini/\` | Mini SDK 投影 |
| \`tools/\` | 本题脚本，从 case 根解析路径 |
| \`data/\` | 机器可读汇总，由脚本生成 |
| \`artifacts/\` | 看板、截图与 PDF 等展示产物 |
| \`logs/\` | 运行日志 |

## 复验

冻结后补充。前置条件与全局边界见 [versions/v3/REPRODUCE.md](../../versions/v3/REPRODUCE.md)。

## 证据边界

\`public/\` 是唯一可交给题面读者的目录。\`private/\` 含答案，不能进入盲组投递。原始回合与判分只追加，不改写。根级冻结清单绑定题面与私有材料，迁移前先核对。

## 下一步

1. 完成实质换题与查重，写 \`novelty.json\`。
2. 由独立选题者与独立复核者写 \`topic-review.md\` 与 \`review-decision.json\`。
3. 写 \`registration.json\`，并按 \`AGENTS.md\` 执行 fresh/admit 流程。
4. 在 \`public/\` 放题面，在 \`private/\` 放含答案材料。
5. 冻结后写 \`freeze.sha256\`，覆盖根级契约、\`public/\` 与 \`tools/\`。
6. 运行 \`.claude/skills/clean-up-folder/scripts/audit-layout.ts --strict\`。
`
}

function planTemplate(id: string, date: string) {
  return `# Case ${id} · 预登记

${date} 创建。以下各项必须在派发前填写并由负责人确认。

## 题目与范围

待填。说明要证明或反驳的原命题、精确边界和公开题面位置。

## 底座与预算

待填。写明 Mini、宿主、Lean 版本、人数、回合、检查次数、时间窗口与在途峰值上限。

## 判据

待填。只有完整原命题通过 Lean 与终审才算解题成功。局部成果、首稿通过和生成检查不能升级为解题。

## 分支与停机

待填。列出同题分支、选交规则、主动停机条件和缺卷处理。

## 证据边界

待填。明确哪些材料可以给盲组、哪些含答案、哪些只给复核者。

## 换题声明

本题必须实质更换。新编号、改名、改常数、等价重述或退化特例不能代替换题。历史覆盖与复核记录见 \`novelty.json\`、\`topic-review.md\` 与 \`review-decision.json\`。
`
}

function main() {
  const {opts, positional} = parseArgs(process.argv.slice(2))
  const rawId = positional[0]
  if (!rawId) fail('usage: new-research-case.ts <N> [--title "..."] [--root DIR] [--yes]')
  const number = Number(rawId)
  if (!Number.isInteger(number) || number <= 0) fail('case id must be a positive integer')
  const root = path.resolve(String(opts.root ?? defaultRoot))
  const research = path.join(root, 'research')
  const id = String(number).padStart(2, '0')
  const dir = path.join(research, id)
  if (fs.existsSync(dir)) fail('case directory already exists: ' + dir)

  const titleRaw = opts.title
  if (titleRaw !== undefined && typeof titleRaw !== 'string') fail('--title requires text')
  const title = titleRaw ?? 'Case ' + id
  const date = new Date().toISOString().slice(0, 10)
  const dirs = ['public', 'private', 'runs', 'reports', 'grades', 'mini', 'tools', 'data', 'artifacts', 'logs']
  const files = new Map<string, string>([
    ['README.md', readmeTemplate(id, title, date)],
    ['PLAN.md', planTemplate(id, date)],
  ])

  process.stdout.write('将创建 ' + dir + '\n')
  for (const name of dirs) process.stdout.write('  dir  ' + name + '/\n')
  for (const name of files.keys()) process.stdout.write('  file ' + name + '\n')
  process.stdout.write('  file ' + dirs.filter((name) => name !== 'public' && name !== 'private').map((name) => name + '/.gitkeep').join(', ') + '\n')

  if (!flag(opts.yes)) {
    process.stdout.write('dry-run: 未写入。确认后加 --yes。\n')
    return
  }

  fs.mkdirSync(dir, {recursive: true})
  for (const name of dirs) {
    fs.mkdirSync(path.join(dir, name), {recursive: true})
    fs.writeFileSync(path.join(dir, name, '.gitkeep'), '')
  }
  for (const [name, content] of files) fs.writeFileSync(path.join(dir, name), content)
  process.stdout.write('已创建。下一步：完成选题与复核，填写 PLAN.md 与契约 JSON；在此之前 audit-layout 会报告缺失。\n')
}

main()

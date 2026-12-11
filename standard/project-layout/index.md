```text
math/                                              # 项目仓库根目录
├── README.md
├── AGENTS.md
├── .gitignore
├── standard/                                      # 长期有效的项目标准
│   ├── README.md
│   ├── architecture.md
│   ├── experiment-lifecycle.md
│   ├── multi-agent-roles.md
│   ├── roadmap.md
│   └── project-layout/                            # 目录结构规范
│       └── index.md
├── docs/                                          # 项目说明、状态、决定和调查报告
│   ├── README.md
│   ├── VERSION.md
│   ├── ROADMAP.md
│   ├── history.md
│   ├── feedback/                                  # 对外反馈及后续记录
│   │   └── mini/                                  # Peri Swarm Mini 反馈
│   │       ├── README.md
│   │       └── <yyyy-mm-dd>-<slug>.md
│   ├── investigations/                            # 跨案例工程调查
│   │   └── <slug>/                                # 一项独立调查
│   │       └── README.md
│   └── core-log/                                  # 长期决定和代际认识
│       ├── README.md
│       ├── CHARTER.md
│       ├── CURRENT.md
│       ├── TEMPLATE.md
│       ├── DECISION-TEMPLATE.md
│       ├── decisions/                             # 负责人决定与共同决策原文
│       │   └── <decision-id>-<slug>.md
│       └── entries/                               # 经过案例支持的代际认识
│           └── <entry-id>-<slug>.md
├── v4/                                            # 当前唯一的 TypeScript 与 Lean 源码工程
│   ├── README.md
│   ├── package.json
│   ├── package-lock.json
│   ├── tsconfig.json
│   ├── .gitignore
│   ├── src/                                       # 可复用的产品代码
│   │   ├── protocol/                              # 外部协议、DTO、schema 和边界校验
│   │   │   ├── mini/                              # Mini 公开接口协议
│   │   │   ├── research/                          # 案例、冻结和运行记录协议
│   │   │   └── review/                            # 选交、语义审查和机械验收协议
│   │   ├── domain/                                # 无外部依赖的领域类型、规则和状态机
│   │   │   ├── case/                              # 任务编号、题目状态和冻结规则
│   │   │   ├── experiment/                        # 预算、席位、回合和停机规则
│   │   │   ├── review/                            # 选交、双审和机械验收规则
│   │   │   └── settlement/                        # 结算、归因和完成状态
│   │   ├── application/                           # 用例编排层
│   │   │   ├── ports/                             # 外部能力的稳定接口
│   │   │   └── use-cases/                         # 初始化、执行、选交、审查和结算用例
│   │   ├── persistence/                           # 持久化记录与存储格式
│   │   │   ├── records/                           # 存储记录定义
│   │   │   └── schemas/                           # 数据库和文件 schema
│   │   ├── view-model/                            # 报告、索引和状态的读取模型
│   │   │   ├── reports/                           # 人读报告模型
│   │   │   └── summaries/                         # 状态摘要模型
│   │   ├── adapters/                              # 边界转换和 ports 实现
│   │   │   ├── mini/                              # Peri Swarm Mini 适配器
│   │   │   ├── lean/                              # Lean 4.24.0 适配器
│   │   │   ├── filesystem/                        # 标准目录读写适配器
│   │   │   ├── persistence/                       # 存储记录转换适配器
│   │   │   └── reporting/                         # 报告模型转换适配器
│   │   ├── composition/                           # 依赖装配和适配器选择
│   │   │   └── production.ts
│   │   └── entrypoints/                           # CLI 与容器运行入口
│   │       ├── run-case.ts
│   │       ├── gate-case.ts
│   │       └── check-project.ts
│   ├── tests/                                     # 自动化测试
│   │   ├── unit/                                  # 无外部服务的单元测试
│   │   │   ├── domain/                            # 领域规则测试
│   │   │   └── application/                       # 应用用例测试
│   │   ├── contract/                              # 协议和端口契约测试
│   │   │   ├── protocol/                          # 协议兼容性测试
│   │   │   └── adapters/                          # 适配器契约测试
│   │   ├── integration/                           # 真实边界的集成测试
│   │   │   ├── mini/                              # Mini 集成测试
│   │   │   ├── lean/                              # Lean 编译与审计测试
│   │   │   └── filesystem/                        # 文件落盘和追加约束测试
│   │   └── fixtures/                              # 测试专用的小型合成输入
│   ├── scripts/                                   # 只解析参数的薄命令入口
│   │   ├── run-case.sh
│   │   └── check-all.sh
│   ├── tools/                                     # 不被产品运行时导入的维护工具
│   │   └── <tool-name>.ts
│   ├── experiment/                                # 一轮一容器的正式实验环境
│   │   ├── README.md
│   │   ├── Dockerfile
│   │   ├── Dockerfile.dockerignore
│   │   ├── entrypoint.sh
│   │   ├── prewarm-pg.sh
│   │   └── smoke.ts
│   └── mcp-filesystem/                            # 容器内只读文件服务
│       ├── README.md
│       ├── package.json
│       ├── package-lock.json
│       ├── Dockerfile
│       ├── server.mjs
│       └── test.mjs
├── research/                                      # 可入库、可追溯、可复验的正式案例档案
│   ├── README.md
│   └── <NN>/                                      # 一个不可复用编号对应一个实验任务
│       ├── README.md
│       ├── PLAN.md
│       ├── REPORT.md
│       ├── case.json
│       ├── freeze.sha256
│       ├── 01-intake/                             # 授权、换题、复核、登记和题面冻结
│       │   ├── registration.json
│       │   ├── novelty.json
│       │   ├── topic-review.md
│       │   ├── review-decision.json
│       │   ├── public/                            # 可投递给盲组的公开题包
│       │   │   ├── TASK.md
│       │   │   ├── Problem.lean
│       │   │   └── lean-toolchain
│       │   └── private/                           # 含答案、来源和评分目标的密封材料
│       │       ├── README.md
│       │       ├── reference.lean
│       │       ├── acceptance.json
│       │       └── sources.md
│       ├── 02-run/                                # 实验执行阶段的原始证据
│       │   ├── runs/                              # 按实验臂、席位和回合保存请求与回执
│       │   │   └── <arm>/                         # 一个实验臂的全部运行记录
│       │   │       ├── arm.json
│       │   │       └── <seat>/                    # 一个 Agent 席位的运行记录
│       │   │           ├── seat.json
│       │   │           └── <round-02d>/            # 一个研究回合的完整记录
│       │   │               ├── intent.json
│       │   │               ├── request.md
│       │   │               ├── response.md
│       │   │               ├── receipt.json
│       │   │               ├── timing.json
│       │   │               └── native/             # Mini 原生会话和传输记录
│       │   │                   ├── created.json
│       │   │                   ├── session.json
│       │   │                   └── steps/          # 原生传输步骤
│       │   │                       └── <step-06d>/  # 一个原生传输步骤
│       │   │                           ├── request.json
│       │   │                           ├── ack.json
│       │   │                           └── proof.json
│       │   └── shared/                            # PLAN 允许的组内共享材料
│       │       └── <arm>/                         # 一个实验臂的共享区
│       │           ├── index.json
│       │           └── materials/                 # 已发布的原始材料
│       │               └── <artifact>
│       ├── 03-review/                             # 选交、语义审查、机械验收和复算
│       │   ├── selected/                          # 按预登记规则锁定的正式交卷
│       │   │   └── <arm>/                         # 一个实验臂的正式交卷与验收
│       │   │       ├── selection.json
│       │   │       ├── Solution.lean
│       │   │       ├── semantic/                  # 相互隔离的语义审查
│       │   │       │   ├── v/                     # 第一名独立审查者的原始记录
│       │   │       │   │   ├── request.md
│       │   │       │   │   ├── review.md
│       │   │       │   │   └── receipt.json
│       │   │       │   └── w/                     # 第二名独立审查者的原始记录
│       │   │       │       ├── request.md
│       │   │       │       ├── review.md
│       │   │       │       └── receipt.json
│       │   │       └── gate/                      # 独立干净目录的 Lean 机械验收
│       │   │           ├── verdict.json
│       │   │           ├── Audit.lean
│       │   │           ├── command.txt
│       │   │           ├── stdout.log
│       │   │           ├── stderr.log
│       │   │           └── replay.sha256
│       │   ├── audit/                             # 不回流研究分支的主持独立复算
│       │   │   └── <audit-id>/                    # 一次独立复算
│       │   │       ├── input.sha256
│       │   │       ├── result.json
│       │   │       └── notes.md
│       │   └── feedback/                          # 缺卷、拒绝和改进意见原文
│       │       └── <arm>/                         # 一个实验臂收到的反馈
│       │           └── <review-id>.md
│       ├── 04-output/                             # 从权威证据生成的报告和汇总
│       │   ├── reports/                           # 分臂、分席和专题人读报告
│       │   │   ├── README.md
│       │   │   ├── arms/                          # 按实验臂组织的报告
│       │   │   │   └── <arm>.md
│       │   │   └── corrections/                   # 关闭后的显式纠正记录
│       │   │       └── <correction-id>.md
│       │   ├── data/                              # 可重建的机器汇总和迁移记录
│       │   │   ├── ledger.json
│       │   │   ├── lineage.json
│       │   │   ├── metrics.json
│       │   │   └── migration-<yyyy-mm-dd>.json
│       │   ├── artifacts/                         # HTML、图片、PDF 和截图等展示产物
│       │   │   └── <artifact>
│       │   └── logs/                              # 经选择并脱敏的长期诊断日志
│       │       └── <component>.log
│       └── 05-archive/                            # 迁移和恢复时保留的旧字节
│           ├── migrations/                        # 正式目录迁移历史
│           │   └── <yyyy-mm-dd>/                  # 一次迁移的旧冻结材料
│           │       └── freeze-before.sha256
│           └── recovery/                          # 中断和恢复材料
│               └── <attempt-id>/                  # 一次恢复尝试
├── .exp/                                          # 本地实验工作区，不入 Git
│   └── <exp-id>/                                  # 一轮实验的独立工作目录
│       ├── meta.json
│       ├── mounts.json
│       ├── run.sh
│       ├── REPORT.md
│       ├── runs/                                  # 待迁移的原始运行记录
│       ├── shared/                                # 待迁移的授权共享材料
│       ├── selected/                              # 待迁移的正式选交
│       ├── audit/                                 # 待迁移的独立复算
│       ├── reports/                               # 待迁移的人读报告
│       ├── artifacts/                             # 待筛选的展示产物
│       ├── logs/                                  # 本地服务和控制器日志
│       ├── work/                                  # 席位工作区和临时编译目录
│       └── postgres/                              # 本轮本地数据库文件
├── .cleanup/                                      # 本地清理计划、回滚清单和暂存区
│   ├── plans/                                     # 执行前的清理计划
│   ├── manifests/                                 # 已执行动作和回滚信息
│   └── trash/                                     # 可恢复的待清理文件
├── .archive/                                      # 本机冷存档，不作为唯一入库证据
└── .peri/                                         # 本地 Peri 运行约束、计划和反馈缓存
```

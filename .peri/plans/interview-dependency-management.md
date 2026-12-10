# 依赖管理访谈：mise + Docker 标准实验环境

日期：2026-12-09
状态：访谈进行中；未确认最终方案；未修改项目源码。

## 目标

- 宿主开发与离线复验优先，CI 复用同一套。
- Node 不再使用；Bun 承担运行时、包管理与测试。
- Node 版本由 mise 管理，改为 Bun 由 mise 管理。
- 提供一个 Dockerfile 形式的“实验标准环境”，运行时挂载仓库与输出目录，产物留在宿主。
- docker-compose 是否/何时引入仍待确认。

## 已确认的决策

1. **目标环境**：本机开发 + 离线复验优先；CI 复用同一套。
2. **第一阶段**：mise + 单 Dockerfile；compose 暂缓。
3. **Mini 二进制**：由 Dockerfile 标准环境承载；运行时挂载卷，实验产物留在宿主目录。
4. **mise 范围**：Bun 归 mise；Lean、PostgreSQL、Mini 等归 Docker/宿主。
5. **平台**：宿主自行构建；镜像按宿主架构产出，不额外维护多架构。
6. **工作树**：`research/37` 的 `data/logs/tools` 重组由用户本人进行；在用户确认完成前，任何代理不得写该目录或覆盖未提交改动。
7. **Bun 替换范围**：运行时、包管理、测试全部切到 Bun；不再使用 Node。
8. **Mini 架构**：Docker 强制 `linux/amd64`，接受 Apple Silicon 上的模拟。
9. **Bun 来源**：Dockerfile 通过 mise 安装 Bun，不使用 Bun 官方镜像。

## 待确认

- PostgreSQL 是容器内服务、宿主服务，还是离线复验先不装。
- Mini 私有二进制是运行时挂载、构建时 COPY，还是私有基础镜像。
- `check-all` 主要在宿主、容器，还是两边都跑。
- 密钥（`PERI_SWARM_API_KEY` 等）如何注入。
- 基础镜像与 PostgreSQL 18.7 的安装方式。
- Bun 固定版本与 mise 配置写法。
- 挂载的 UID/GID、仓库可写范围、输出目录约定。
- `node:test` → `bun:test` 的迁移范围；`import.meta.dirname`、`process.versions.node`、`node --test`、内联 Node 脚本的替代方式。
- `platform/mini/package-lock.json` 与离线 SDK 安装是否保留，还是切换 `bun.lock`。

## 已知事实（explorer 2026-12-09）

- 无 `.mise.toml`、`.tool-versions`、Dockerfile、docker-compose、CI 配置。
- 只有一个 Node 包：`platform/mini/package.json` + `package-lock.json`；依赖固定 `openai@7.71.0`；npm 不在流程中，离线安装直接用 vendor tgz + tar。
- 仓库要求 Node >=24；当前宿主 Node 26.9.0（mise shim）。
- Lean 4.24.0 缺失；默认路径为 Linux 版 `tmp/lean-4.24.0-linux/bin/lean`；验收器强制 4.24.0。
- PostgreSQL/psql/initdb/pg_ctl 缺失；V3 实时运行需要 PostgreSQL 18.7。
- Mini 二进制缺失；为 Linux amd64、`peri-swarm --mini 7eee4a7e`、固定 SHA-256。
- Playwright/pdf-lib/Chromium 缺失；看板构建是可选路径。
- macOS 缺 `flock`；`sha256sum` 本机恰好存在；`tar` 可用。
- `check-all` 离线只需 Bun/Node + git + sha256sum + tar + 可写仓库，不需要 Lean/DB/Mini/网络；但当前 `research/37` 正在被用户重组，`route.ts`、`settlement.json` 等已移动，`check-all` 暂时失败。等用户完成后再验收，不要动。
- Mini 二进制是 Linux amd64，当前宿主是 macOS arm64；Docker 需要 `--platform linux/amd64` 或 arm64 二进制。

## Bun 兼容性

待 explorer 返回：`node:` 导入清单、`node:test` 特性、`import.meta.dirname`/`process.versions.node`/`process.execPath`、OpenAI SDK、Mini 适配器、Playwright/pdf-lib、本机 Bun 版本与探针结果。

## 下一步

1. 完成本轮访谈：PostgreSQL、Mini 提供方式、验收位置、密钥注入。
2. 等 Bun 兼容性结果，确认测试迁移范围。
3. 把最终方案写入本文件，等用户确认后再实施。

## Dockerfile 草案（已落到 platform/env/Dockerfile）

> 实际草案已写入 `platform/env/Dockerfile`：按用户要求移除 mise，Bun 改用官方 linux-x64 release asset；Lean 与 pgboxdb 固定版本/URL，不做显式 SHA 校验。下文保留早期形状，不再作为实现依据。

前置：先在 Peri 仓构建基础镜像 `peri-swarm-mini:local`：

```sh
cd /Users/konghayao/code/ai/peri
docker build --platform linux/amd64 \
  -f deploy/peri-swarm-mini/Dockerfile \
  -t peri-swarm-mini:local .
```

```dockerfile
# syntax=docker/dockerfile:1.7
# 形状草案，不是最终可用文件。
# 基础镜像已含 peri-swarm 与 pgx；本镜像用 pgboxdb 起 Postgres，
# 保留 peri-swarm 作为 Mini 网关，不装 sandbox。
ARG PERI_MINI_IMAGE=peri-swarm-mini:local
FROM ${PERI_MINI_IMAGE}

USER root
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

ARG BUN_VERSION=1.4.2
ARG PGBOXDB_VERSION=0.2.0
ARG PGBOXDB_TARGET=linux-amd64
ARG LEAN_VERSION=4.24.0
ARG HOST_UID=10001
ARG HOST_GID=10001

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl git tar zstd coreutils util-linux openssl tini \
      postgresql-client libstdc++6 \
    && rm -rf /var/lib/apt/lists/*

# mise -> Bun（与宿主同一版本）
RUN curl -fsSL https://mise.run | MISE_INSTALL_PATH=/usr/local/bin/mise sh
COPY mise.toml mise.lock /tmp/
RUN cd /tmp && mise trust && mise install --locked \
 && install -Dm0755 "$(mise which bun)" /usr/local/bin/bun \
 && ln -sf /usr/local/bin/bun /usr/local/bin/bunx

# pgboxdb 0.2.0：直接装原生 linux-amd64 发行包（无 Node/npm，运行期离线）
RUN set -eux; \
    mkdir -p /opt/pgboxdb; \
    cd /tmp; \
    curl -fsSL "https://github.com/pgrundev/pgboxdb/releases/download/v${PGBOXDB_VERSION}/pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz" -o "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz"; \
    curl -fsSL "https://github.com/pgrundev/pgboxdb/releases/download/v${PGBOXDB_VERSION}/pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz.sha256" -o "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz.sha256"; \
    sha256sum -c "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz.sha256"; \
    tar -xzf "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz" -C /opt/pgboxdb --strip-components=1; \
    rm -f "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz" "pgboxdb-${PGBOXDB_VERSION}-${PGBOXDB_TARGET}.tar.gz.sha256"
ENV HOME=/var/lib/math-env \
    PGBOXDB_HOME=/var/lib/pgboxdb \
    PGBOXDB_PORT=5432 \
    PGBOXDB_LISTEN=127.0.0.1
RUN mkdir -p "$HOME" "$PGBOXDB_HOME" && chown -R "${HOST_UID}:${HOST_GID}" "$HOME" "$PGBOXDB_HOME"

# Lean 4.24.0（linux/amd64；运行容器固定 --platform linux/amd64）
RUN curl -fsSL -o /tmp/lean.tar.zst \
      "https://github.com/leanprover/lean4/releases/download/v${LEAN_VERSION}/lean-${LEAN_VERSION}-linux.tar.zst" \
 && mkdir -p /opt/lean \
 && tar --zstd -xf /tmp/lean.tar.zst -C /opt/lean --strip-components=1 \
 && ln -sf /opt/lean/bin/lean /usr/local/bin/lean \
 && ln -sf /opt/lean/bin/lake /usr/local/bin/lake \
 && lean --version

# 运行身份 / 挂载点
RUN groupadd -g "${HOST_GID}" math 2>/dev/null || true \
 && useradd -u "${HOST_UID}" -g "${HOST_GID}" -d "$HOME" -M math 2>/dev/null || true \
 && chown -R "${HOST_UID}:${HOST_GID}" "$HOME"
WORKDIR /work
VOLUME ["/var/lib/pgboxdb", "/work"]
USER ${HOST_UID}:${HOST_GID}

# 入口：起 pgboxdb + peri-swarm，等就绪后执行脚本或 shell
COPY standard/entrypoint.sh /usr/local/bin/math-entrypoint.sh
RUN chmod 0755 /usr/local/bin/math-entrypoint.sh
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/math-entrypoint.sh"]
CMD ["bash"]
```

入口脚本的契约（`standard/entrypoint.sh`）：

1. 设置 `HOME=/var/lib/math-env`、`PGBOXDB_HOME=/var/lib/pgboxdb`、`PGBOXDB_PORT=5432`。
2. 后台启动 `/opt/pgboxdb/bin/pgboxdb serve`，轮询 `pgboxdb status`；用 `pgboxdb create` 建 `peri_session` / `peri_swarm_state`，用 `pgboxdb url` 取各自 DSN。
3. 按 Peri `entrypoint.sh` 的方式启动 `peri-swarm`（settings secret、machine-id、DSN、workspace）。
4. 等待 `http://127.0.0.1:8080/healthz` 就绪。
5. 有参数则执行 `"$@"`，无参数则 `exec bash`。
6. 退出时先给 `peri-swarm` 发 SIGINT，再停 pgboxdb，最后以脚本退出码结束。

构建/运行形状：

```sh
docker build --platform linux/amd64 -t math-env .
docker run --rm -it --platform linux/amd64 \
  -v "$PWD:/work" -w /work \
  -v math-env-pg:/var/lib/pgboxdb \
  -e PERI_SWARM_API_KEY \
  -v "$PWD/.peri/settings.json:/run/secrets/swarm_settings:ro" \
  math-env bash
# 或：math-env ./exp.sh
```

### pgboxdb 0.2.0 事实与风险

- 固定 `0.2.0`；原生 linux-amd64 tarball SHA-256 `72fcf76dde297084f146f9fa3475c49de3e77dd1213fcbb6a02d45f0f656cdba`；Debian trixie/glibc 2.41 可用，Alpine 不可用。
- 引擎是 `pgrust 0.3`，自报 PostgreSQL 18.6 兼容，不是官方 PostgreSQL；许可证 AGPL-3.0；不带 `psql`/`pg_dump`/`pg_restore`；默认只监听回环。
- Peri 网关在 Peri 里使用 PostgreSQL 18 + pg_search；pgboxdb 没有扩展，必须 smoke test 网关初始化与最小会话。失败则回退基础镜像里的 `pgx 0.3.0`。
- `serve` 只创建 `postgres` 库；`peri_session` / `peri_swarm_state` 需用 `pgboxdb create` 显式创建。`PGBOXDB_HOME` 决定数据目录，建议挂命名卷 `math-env-pg`。

待确认：`peri-swarm` 单网关启动是否必须 sandbox（已按“不需要”设计，需 smoke test）；AGPL-3.0 是否可接受。

# One Case 26 experiment in one container.
#
# Base: the official public Peri Swarm Mini image, pinned by digest. It carries
# peri-swarm, pgx and the official Mini entrypoint (pgx + gateway), but no Lean,
# Node, MCP server or controller. This layer adds those pieces and a pre-fetched
# PostgreSQL 18 binary set so the experiment is self-contained.
#
# Build from the math repository root:
#   docker build --platform linux/amd64 -f v4/experiment/Dockerfile -t math-exp:case26 .

FROM ghcr.io/konghayao/peri-swarm-mini:5.7.1@sha256:7b5d8b729a64631c8b2cced6e0dc63383d42f7b971c5d295a82240aa40849ae8

USER root
SHELL ["/bin/bash", "-o", "pipefail", "-c"]

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates xz-utils zstd \
    && rm -rf /var/lib/apt/lists/*

# Official Node 24 linux-x64 build. The official tarball is used instead of a
# second Node base image so the build has no dependency on a mutable `node:24`
# tag or a registry mirror.
ARG NODE_VERSION=24.22.3
RUN set -eux; \
    curl -fsSL --retry 5 --retry-delay 3 -o /tmp/node.tar.xz \
      "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz"; \
    tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner; \
    rm -f /tmp/node.tar.xz; \
    node --version; npm --version

# Lean 4.24.0 inside the agent container. Never use a host Lean path.
ARG LEAN_VERSION=4.24.0
RUN set -eux; \
    curl -fsSL --retry 5 --retry-delay 3 -o /tmp/lean.tar.zst \
      "https://github.com/leanprover/lean4/releases/download/v${LEAN_VERSION}/lean-${LEAN_VERSION}-linux.tar.zst"; \
    mkdir -p /opt/lean; \
    tar --zstd -xf /tmp/lean.tar.zst -C /opt/lean --strip-components=1; \
    rm -f /tmp/lean.tar.zst; \
    ln -sf /opt/lean/bin/lean /usr/local/bin/lean; \
    ln -sf /opt/lean/bin/lake /usr/local/bin/lake; \
    lean --version

# Install only from the repository lockfiles. Host node_modules is never used.
WORKDIR /app/v4
COPY v4/package.json v4/package-lock.json ./
RUN npm ci --no-audit --no-fund

WORKDIR /app/v4/mcp-filesystem
COPY v4/mcp-filesystem/package.json v4/mcp-filesystem/package-lock.json ./
RUN npm ci --no-audit --no-fund

# Runtime source. Keep the copy list explicit so host node_modules and caches
# cannot leak into the image.
WORKDIR /app/v4
COPY v4/src ./src
COPY v4/fixtures ./fixtures
COPY v4/scripts ./scripts
COPY v4/mcp-filesystem/server.mjs ./mcp-filesystem/server.mjs
COPY v4/mcp-filesystem/test.mjs ./mcp-filesystem/test.mjs
COPY v4/mcp-filesystem/package.json ./mcp-filesystem/package.json
COPY v4/mcp-filesystem/package-lock.json ./mcp-filesystem/package-lock.json
COPY v4/experiment/smoke.ts ./experiment/smoke.ts
COPY v4/experiment/entrypoint.sh /usr/local/bin/math-exp-entrypoint.sh
COPY v4/experiment/prewarm-pg.sh /usr/local/bin/prewarm-pg.sh
RUN chmod 0755 /usr/local/bin/math-exp-entrypoint.sh /usr/local/bin/prewarm-pg.sh

# PostgreSQL 18.7.0 binaries for pgx. pgx normally downloads these on first
# start; pre-seeding `.theseus` makes the experiment image self-contained and
# avoids a runtime GitHub API dependency. The direct release asset is pinned by
# sha256. The prewarm is best effort: some build networks cannot reach the
# release asset. In that case the image still contains pgx and the official
# entrypoint can use a populated `/var/lib/peri-swarm-mini` cache volume (or
# fetch PostgreSQL itself at runtime).
ARG PG_VERSION=18.7.0
ARG PG_TARBALL=postgresql-${PG_VERSION}-x86_64-unknown-linux-gnu.tar.gz
ARG PG_SHA256=53ca01952cb581145e4fb16b6b3b675da345a82879f350707b9f65863a0642f4
ARG PG_PREWARM_REV=2
RUN set -eux; \
    echo "PostgreSQL prewarm revision ${PG_PREWARM_REV}"; \
    if timeout 600 /usr/local/bin/prewarm-pg.sh "${PG_VERSION}" "${PG_TARBALL}" "${PG_SHA256}"; then \
        echo "PostgreSQL ${PG_VERSION} prewarmed"; \
    else \
        echo "warning: PostgreSQL prewarm skipped (release asset unreachable); mount a populated cache volume or allow pgx to fetch at runtime" >&2; \
        rm -rf "/var/lib/peri-swarm-mini/.theseus/postgresql/${PG_VERSION}"; \
    fi

# Mount points and writable output root. The host bind mounts overlay these;
# /research is writable by the non-root runtime user.
RUN mkdir -p /workspace/case /research/26 /app/.archive/26 /run/secrets \
 && chown -R 10001:10001 /var/lib/peri-swarm-mini /research \
 && chmod 0755 /workspace /research

ENV NODE_ENV=production \
    HOME=/var/lib/peri-swarm-mini \
    PATH=/opt/lean/bin:/usr/local/bin:$PATH \
    PERI_SWARM_BIND=127.0.0.1:8080 \
    PERI_SWARM_BIND_ALLOW_NON_LOOPBACK=0 \
    PERI_SWARM_STORE_ENGINE=postgres \
    LEAN=/usr/local/bin/lean

USER 10001:10001
EXPOSE 8080 18081
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/math-exp-entrypoint.sh"]

# Case 26 experiment container

One Case 26 experiment runs in exactly one container. The container hosts
PostgreSQL 18 (pgx), the Peri Swarm Mini gateway, the read-only Mirage MCP file
server, Lean 4.24.0, and the Case 26 controller. The host only starts the
container, mounts the case/output/settings paths, and reads the output. The host
does not run the gateway, MCP server, or controller, and nothing uses
`host.docker.internal`.

## Topology

```text
Host macOS
└── Docker container: math-exp-26
    ├── official Mini entrypoint        pgx / PostgreSQL 18  127.0.0.1:5432
    ├── official Mini entrypoint        peri-swarm Mini      127.0.0.1:8080/v1
    ├── Mirage MCP file server          127.0.0.1:18081/mcp  (read-only /workspace)
    ├── Lean 4.24.0                     /opt/lean
    ├── smoke: one a1 file-read turn    (default)
    ├── full: v4/scripts/dogfood-case26.ts (explicit EXPERIMENT_FULL=1)
    ├── /workspace/case                 ro bind of .archive/26/public
    ├── /app/.archive/26                ro bind of .archive/26
    ├── /research/26                    rw bind for output
    └── /run/secrets/swarm_settings     ro bind of sanitized settings
```

The base is the official public Mini image:

```text
ghcr.io/konghayao/peri-swarm-mini:5.7.1
sha256:7b5d8b729a64631c8b2cced6e0dc63383d42f7b971c5d295a82240aa40849ae8
```

Its `/usr/local/bin/peri-swarm-mini-entrypoint.sh` starts pgx/PostgreSQL and the
Mini gateway. `v4/experiment/entrypoint.sh` is a wrapper that starts that
official entrypoint, waits for the gateway, starts the MCP server, runs the
smoke or full work, then stops the MCP server and the official entrypoint. The
gateway and MCP server bind loopback addresses inside the container.

The MCP server exposes only `read_text_file` and `list_directory` over the
read-only `/workspace` Mirage mount; the case directory is `/workspace/case`.

## Build

From the repository root:

```sh
docker build --platform linux/amd64 -f v4/experiment/Dockerfile -t math-exp:case26 .
```

The build adds to the official Mini image:

- Node 24.22.3 from the official Node linux-x64 tarball;
- Lean 4.24.0 under `/opt/lean` (never a host Lean);
- `v4/package-lock.json` and `v4/mcp-filesystem/package-lock.json` installed
  with `npm ci` (host `node_modules` is never copied);
- `v4/src`, `v4/fixtures`, `v4/scripts`, `v4/mcp-filesystem/server.mjs`;
- PostgreSQL 18.7.0 binaries are pre-seeded at
  `/var/lib/peri-swarm-mini/.theseus/postgresql/18.7.0` **when the release
  asset is reachable from the build network**. The prewarm is best effort; the
  build logs `PostgreSQL 18.7.0 prewarmed` or a warning. If it is skipped, use a
  cache volume containing `.theseus/postgresql/18.7.0` (see below) or allow pgx
  to fetch PostgreSQL on first start.

## Run (smoke, default)

The default mode is one real a1 file-read turn. It does not start the 33-role
matrix.

```sh
export PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"
docker run --rm --name math-exp-26 --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=deepseek-flash \
  -e MINI_FILE_MODE=1 \
  -e DOGFOOD_OUT=/research/26 \
  -e EXPERIMENT_SMOKE=1 \
  -v "$PWD/.archive/26:/app/.archive/26:ro" \
  -v "$PWD/.archive/26/public:/workspace/case:ro" \
  -v "$PWD/research/26:/research/26:rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home:/var/lib/peri-swarm-mini \
  math-exp:case26
```

The `math-exp-home` volume is the PostgreSQL cache/data volume. It persists
`$HOME` (pgx binaries, password sidecar, PostgreSQL data) across `--rm`
containers; it is not a second service. If the image build prewarmed
PostgreSQL, a fresh cache volume works because the official entrypoint
initializes it. If the build reported `prewarm skipped`, populate the volume
once from a PostgreSQL 18.7.0 `.theseus` tree, or run with network access so pgx
can fetch PostgreSQL. The volume also makes the stale-state cleanup testable
across runs.

The smoke turn asks the agent to read `/workspace/case/TASK.md` through the
`case_files` MCP tool and return its first line plus `SMOKE_OK`. The entrypoint
checks that the answer contains the first line (exact or whitespace-normalized)
and that the gateway proof contains at least one `tool_call` and one
`tool_result`. It writes a real session/proof under:

```text
research/26/smoke/<build>/
├── prompt.txt
├── answer.txt
├── summary.json
├── session.json
├── created.json
└── steps/000001/{request,ack,proof}.json
```

`summary.json` contains the session id, turn id, first line, exact/normalized
match flags, tool-call counts, and the overall `ok` flag. No result is
fabricated: the answer is the gateway's actual assistant message.

## Run (full, explicit)

Only use this after the MCP file-read smoke has passed. It runs the existing
Case 26 controller and the 33-role matrix:

```sh
export PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"
docker run --rm --name math-exp-26 --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=deepseek-flash \
  -e MINI_FILE_MODE=1 \
  -e DOGFOOD_OUT=/research/26 \
  -e EXPERIMENT_FULL=1 \
  -v "$PWD/.archive/26:/app/.archive/26:ro" \
  -v "$PWD/.archive/26/public:/workspace/case:ro" \
  -v "$PWD/research/26:/research/26:rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home:/var/lib/peri-swarm-mini \
  math-exp:case26
```

The controller writes `01-intake/`, `02-run/runs/`, `02-run/materials/`,
`03-review/feedback/`, `04-output/`, `REPORT.md`, `PLAN.md`, `case.json`, and
`freeze.sha256` below `/research/26`. It allows an empty bind-mounted output
root and a prior `smoke/` directory, but refuses any other existing entry, so a
previous full run is never overwritten. The only change outside
`v4/experiment/` is that narrow guard in `v4/scripts/dogfood-case26.ts`.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PERI_SWARM_API_KEY` | required | Deployment Bearer token; never logged |
| `PERI_SWARM_SETTINGS_SECRET` | `/run/secrets/swarm_settings` | Sanitized settings secret path |
| `MINI_MODEL` | `deepseek-flash` | Gateway model name |
| `MINI_FILE_MODE` | `1` | Send case paths, require the MCP file server |
| `DOGFOOD_OUT` | `/research/26` | Output root |
| `EXPERIMENT_SMOKE` | `1` | Run one a1 file-read turn |
| `EXPERIMENT_FULL` | unset | Explicitly run the 33-role controller |
| `MINI_BUILD` | generated timestamp | Run/build label and smoke directory |
| `MINI_CASE` | `26` | Fixed by the entrypoint |
| `PERI_MCP_FILES_URL` | `http://127.0.0.1:18081/mcp` | Fixed loopback MCP URL |
| `PERI_SWARM_BASE_URL` | `http://127.0.0.1:8080/v1` | Fixed loopback gateway URL |

`PERI_SWARM_BIND` is forced to `127.0.0.1:8080`; `PERI_SWARM_BIND_ALLOW_NON_LOOPBACK`
is set to `0`. Do not pass host gateway/MCP URLs.

## Health and shutdown

Before the work starts the entrypoint waits for:

- gateway `GET http://127.0.0.1:8080/healthz`
- MCP `GET http://127.0.0.1:18081/healthz`

To inspect them inside a running container:

```sh
docker exec math-exp-26 curl -fsS http://127.0.0.1:8080/healthz
docker exec math-exp-26 curl -fsS http://127.0.0.1:18081/healthz
docker exec math-exp-26 lean --version
```

The official Mini entrypoint creates `peri_session` and `peri_swarm_state`,
starts PostgreSQL through `pgx`, and starts the Mini gateway. The wrapper starts
MCP, then the selected mode. On exit it sends SIGTERM to the MCP server and to
the official entrypoint; the official entrypoint drains the gateway with SIGINT
and stops pgx with SIGTERM. `/research/26` is preserved.

If a previous container left pgx sidecars behind (for example when `HOME` is a
named volume), `pgx status` can report `running` because
`pg.pgx-state.json` exists even though no postgres process is alive. The wrapper
detects that case before starting the official entrypoint: it refuses to touch a
live `postgres` process, removes only the stale `postmaster.pid` and
`pg.pgx-state.json`, keeps `pg.pgx-password` and a valid `PG_VERSION` data
directory, and moves a half-initialized data directory aside. This is what makes
the official entrypoint's psql step work after a previous container used the
same HOME volume.

Exit status is the smoke/controller status: `0` on success, nonzero on a
verification or controller failure, and `143` when the container is stopped by
SIGTERM. MCP/gateway/pgx logs are at
`/var/lib/peri-swarm-mini/{mini-entrypoint,mcp,pgx}.log` inside the container; on
failure the entrypoint prints a redacted tail and the research output remains on
the host mount.

## Verification (2026-12-09)

The image built locally as `math-exp:case26`
(`sha256:2241eba36935801e787ba0d11125ec3ba3ebd332caaa90eab585a6c3d7425114`,
2.96 GB). Inside it:

- Lean `4.24.0` (`x86_64-unknown-linux-gnu`);
- Node `v24.22.3`, npm `11.19.1`;
- MCP dependencies under `/app/v4/mcp-filesystem/node_modules`;
- controller and Mini transport under `/app/v4/src` and `/app/v4/scripts`.

Two container smoke runs passed with `--rm --name math-exp-26` and the
`math-exp-home` PostgreSQL cache volume. The first used session
`math-f16cbdfa-9a72-4106-a53f-4e28d6374da7` / turn
`turn_input_fdb5d704-5aee-4b65-87fc-8e1060b5f7b3`; the second, after injecting
a stale `postmaster.pid`, used session
`math-36481bdf-3fec-4bbf-9214-fdfe4a40cfe0`. Both returned the exact TASK.md
first line, recorded 2 `tool_call` and 1 `tool_result` items, and exited `0`.
The run records are under
`research/26/smoke/exp26-smoke-20261209T1519Z/` and
`research/26/smoke/exp26-smoke-stale-20261209T1522Z/`. After shutdown the
container is gone and `postmaster.pid` is absent from the volume.

The build network timed out on the PostgreSQL release asset, so this particular
image logged `warning: PostgreSQL prewarm skipped`; the smoke used a
pre-populated PG 18.7.0 `.theseus` cache volume. This is the one environment
limitation: a cache volume (or working runtime network) is required for
PostgreSQL in this build network.

## Notes

- PostgreSQL prewarm is best effort at build time. A build network that cannot
  reach the release asset produces a warning, not a failed image; use a
  pre-populated `math-exp-home` volume or allow pgx to fetch PostgreSQL at
  runtime. Mounting an **empty** volume hides any image-level `.theseus`; the
  official entrypoint then downloads PostgreSQL itself.
- `research/26` is the only writable experiment output mount. `.archive/26` and
  `standard/` are not modified.
- The smoke path is intentionally not the 33-role controller. Run the full mode
  only with `EXPERIMENT_FULL=1` after the smoke session passes.

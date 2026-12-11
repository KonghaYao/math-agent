# V4.x experiment container

A V4.x experiment runs in exactly one container. The container hosts
PostgreSQL 18 (pgx), the Peri Swarm Mini gateway, the read-only Mirage MCP file
server, Lean 4.24.0, and the generic Case 28–37 controller. The host only starts
the container, mounts the case/output/settings paths, and reads the output. The
host does not run the gateway, MCP server, or controller, and nothing uses
`host.docker.internal`.

## Topology

```text
Host macOS
└── Docker container: math-exp-28
    ├── official Mini entrypoint        pgx / PostgreSQL 18  127.0.0.1:5432
    ├── official Mini entrypoint        peri-swarm Mini      127.0.0.1:8080/v1
    ├── Mirage MCP file server          127.0.0.1:18081/mcp  (read-only /workspace)
    ├── Lean 4.24.0                     /opt/lean
    ├── smoke: one a1 file-read turn    (default)
    ├── full: v4/scripts/run-v4-case.ts (explicit EXPERIMENT_V4_SWEEP=1)
    ├── /workspace/case                 ro bind of the case public tree
    ├── /research/28                    rw bind for output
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
docker build --platform linux/amd64 -f v4/experiment/Dockerfile -t math-exp:v4 .
```

The build adds to the official Mini image:

- Node 24.22.3 from the official Node linux-x64 tarball;
- Lean 4.24.0 under `/opt/lean` (never a host Lean);
- `v4/package-lock.json` and `v4/mcp-filesystem/package-lock.json` installed
  with `npm ci` (host `node_modules` is never copied);
- `v4/src`, `v4/scripts`, `v4/mcp-filesystem/server.mjs`;
- PostgreSQL 18.7.0 binaries are pre-seeded at
  `/var/lib/peri-swarm-mini/.theseus/postgresql/18.7.0` **when the release
  asset is reachable from the build network**. The prewarm is best effort; the
  build logs `PostgreSQL 18.7.0 prewarmed` or a warning. If it is skipped, use a
  cache volume containing `.theseus/postgresql/18.7.0` (see below) or allow pgx
  to fetch PostgreSQL on first start.

## Run (smoke, default)

The default mode is one real a1 file-read turn. It does not start the V4
controller.

```sh
export PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"
docker run --rm --name math-exp-28 --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=deepseek-flash \
  -e MINI_FILE_MODE=1 \
  -e DOGFOOD_OUT=/research/28 \
  -e EXPERIMENT_SMOKE=1 \
  -v "$PWD/.archive/28/public:/workspace/case:ro" \
  -v "$PWD/research/28:/research/28:rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home:/var/lib/peri-swarm-mini \
  math-exp:case28-v4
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
research/28/smoke/<build>/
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

Only use this after the MCP file-read smoke has passed. Full mode runs the
generic Case 28–37 controller and requires `EXPERIMENT_V4_SWEEP=1`; without it
the entrypoint exits with `full requires EXPERIMENT_V4_SWEEP=1 (cases 28..37)`.

```sh
export PERI_SWARM_API_KEY="$(cat v4/.exp/dogfood-api-key)"
docker run --rm --name math-exp-28 --platform linux/amd64 \
  -e PERI_SWARM_API_KEY \
  -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
  -e MINI_MODEL=deepseek-flash \
  -e MINI_FILE_MODE=1 \
  -e EXPERIMENT_CASE=28 \
  -e DOGFOOD_OUT=/research/28 \
  -e EXPERIMENT_FULL=1 \
  -e EXPERIMENT_V4_SWEEP=1 \
  -v "$PWD/.archive/28/public:/workspace/case:ro" \
  -v "$PWD/research/28:/research/28:rw" \
  -v "$PWD/v4/.exp/dogfood-settings.json:/run/secrets/swarm_settings:ro" \
  -v math-exp-home:/var/lib/peri-swarm-mini \
  math-exp:case28-v4
```

The controller writes `01-intake/`, `02-run/runs/`, `02-run/materials/`,
`03-review/feedback/`, `04-output/`, `REPORT.md`, `PLAN.md`, `case.json`, and
`freeze.sha256` below `/research/<case>`. It allows an empty bind-mounted output
root and a prior `smoke/` directory, but refuses any other existing entry, so a
previous full run is never overwritten. `EXPERIMENT_V4_TURNS`,
`EXPERIMENT_V4_TURN_TIMEOUT_MS`, and (Case 37 only) `EXPERIMENT_V4_FOCUS` are
passed through to `v4/scripts/run-v4-case.ts`.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PERI_SWARM_API_KEY` | required | Deployment Bearer token; never logged |
| `PERI_SWARM_SETTINGS_SECRET` | `/run/secrets/swarm_settings` | Sanitized settings secret path |
| `MINI_MODEL` | `deepseek-flash` | Gateway model name |
| `MINI_FILE_MODE` | `1` | Send case paths, require the MCP file server |
| `EXPERIMENT_CASE` | `28` | Case id, `28..37` |
| `DOGFOOD_OUT` | `/research/<case>` | Output root |
| `EXPERIMENT_SMOKE` | `1` | Run one a1 file-read turn |
| `EXPERIMENT_V4_SMOKE` | unset | Also run one generic V4 h1 turn |
| `EXPERIMENT_FULL` | unset | Explicitly run the V4 controller |
| `EXPERIMENT_V4_SWEEP` | unset | Required for full mode; enables cases 28..37 |
| `EXPERIMENT_V4_TURNS` | unset | Cap research turns per seat (`1..99`) |
| `EXPERIMENT_V4_TURN_TIMEOUT_MS` | unset | Per-turn poll deadline (`60000..7200000`) |
| `EXPERIMENT_V4_FOCUS` | `1` for Case 37 | Decision focus budget; Case 37 only |
| `MINI_BUILD` | generated timestamp | Run/build label and smoke directory |
| `MINI_CASE` | `28` | Fixed by the entrypoint |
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
docker exec math-exp-28 curl -fsS http://127.0.0.1:8080/healthz
docker exec math-exp-28 curl -fsS http://127.0.0.1:18081/healthz
docker exec math-exp-28 lean --version
```

The official Mini entrypoint creates `peri_session` and `peri_swarm_state`,
starts PostgreSQL through `pgx`, and starts the Mini gateway. The wrapper starts
MCP, then the selected mode. On exit it sends SIGTERM to the MCP server and to
the official entrypoint; the official entrypoint drains the gateway with SIGINT
and stops pgx with SIGTERM. `/research/<case>` is preserved.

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

## Notes

- PostgreSQL prewarm is best effort at build time. A build network that cannot
  reach the release asset produces a warning, not a failed image; use a
  pre-populated `math-exp-home` volume or allow pgx to fetch PostgreSQL at
  runtime. Mounting an **empty** volume hides any image-level `.theseus`; the
  official entrypoint then downloads PostgreSQL itself.
- `/research/<case>` is the only writable experiment output mount.
  `.archive/<case>` and `standard/` are not modified.
- The smoke path is intentionally not the V4 controller. Run the full mode only
  with `EXPERIMENT_FULL=1 EXPERIMENT_V4_SWEEP=1` after the smoke session passes.

#!/usr/bin/env bash
# One Case 26/27 experiment in one container.
#
# The official Peri Swarm Mini entrypoint owns pgx/PostgreSQL and the gateway.
# This wrapper starts that entrypoint, waits for its loopback health endpoint,
# starts the read-only Mirage MCP file server, then runs either the one-turn
# file-read smoke probe (default) or the full Case 26 controller. On exit it
# stops the official entrypoint (gateway drain + pgx stop), then the MCP server.
#
# EXPERIMENT_CASE selects the case (26 default, 27 uses the V3 three-arm controller).
# The host only performs `docker run`; it does not run the controller, gateway
# or MCP. No process here talks to host.docker.internal.
set -Eeuo pipefail

HOME_DIR="${HOME:?HOME must be set}"
PG_DATA_DIR="$HOME_DIR/pg"
PGX=/usr/local/bin/pgx
OFFICIAL_ENTRYPOINT=/usr/local/bin/peri-swarm-mini-entrypoint.sh
APP=/app/v4
MCP_PORT=18081
GATEWAY_PORT=8080
PGX_LOG="$HOME_DIR/pgx.log"
MINI_LOG="$HOME_DIR/mini-entrypoint.log"
MCP_LOG="$HOME_DIR/mcp.log"
SETTINGS_SECRET="${PERI_SWARM_SETTINGS_SECRET:-/run/secrets/swarm_settings}"
CASE="${EXPERIMENT_CASE:-26}"
DOGFOOD_OUT="${DOGFOOD_OUT:-/research/$CASE}"
# Public target name for the smoke's bad-solution check. Cases 29-36 declare a
# root `Target`; Case 37 declares `Claim`/`Counterexample` and has no Target.
case "$CASE" in
    26) TARGET="${TARGET:-Case26.Target}" ;;
    27) TARGET="${TARGET:-Case27.Target}" ;;
    28) TARGET="${TARGET:-Case28.Target}" ;;
    37) TARGET="${TARGET:-Claim}" ;;
    29|30|31|32|33|34|35|36) TARGET="${TARGET:-Target}" ;;
    *) TARGET="${TARGET:-Target}" ;;
esac
if [ "$CASE" = "28" ] && [ -z "${MINI_MODEL:-}" ]; then
    # Stage 1.5 explicit fallback: the h1 PLAN probe completed with
    # deepseek-flash and returned the required plan object; deepseek-v4-pro
    # completed the turn but omitted plan. Both runs used one MCP call per
    # assistant message. See research/28/01-intake/h1-fix-report.md.
    MINI_MODEL=deepseek-flash
fi
MINI_MODEL="${MINI_MODEL:-deepseek-flash}"
MINI_FILE_MODE="${MINI_FILE_MODE:-1}"

export HOME="$HOME_DIR"
export MINI_CASE="$CASE"
export TARGET
export MINI_MODEL
export MINI_FILE_MODE
export DOGFOOD_OUT
export PERI_SWARM_SETTINGS_SECRET="$SETTINGS_SECRET"
export PERI_SWARM_BASE_URL="http://127.0.0.1:${GATEWAY_PORT}/v1"
export PERI_MCP_FILES_URL="http://127.0.0.1:${MCP_PORT}/mcp"
export PERI_SWARM_BIND="127.0.0.1:${GATEWAY_PORT}"
export PERI_SWARM_BIND_ALLOW_NON_LOOPBACK=0
export PERI_SWARM_STORE_ENGINE=postgres

MCP_PID=""
MINI_PID=""
STATUS=0

log() { printf 'math-exp: %s\n' "$*"; }
die() { printf 'math-exp: %s\n' "$*" >&2; exit 1; }

# Never print the deployment key or the settings file. Log tails are only
# printed on failure and pass through this redaction.
redact() {
    if [ -n "${PERI_SWARM_API_KEY:-}" ]; then
        sed "s|${PERI_SWARM_API_KEY}|REDACTED|g"
    else
        cat
    fi
}
show_log() {
    local label="$1" file="$2"
    echo "math-exp: --- $label log (tail) ---" >&2
    tail -n 60 "$file" 2>/dev/null | redact >&2 || true
}

stop_child() {
    local pid="$1" signal="${2:-TERM}"
    [ -n "$pid" ] || return 0
    if ! kill -"$signal" "$pid" 2>/dev/null; then
        wait "$pid" 2>/dev/null || true
        return 0
    fi
    local tries=0 stat=""
    while [ "$tries" -lt 150 ]; do
        kill -0 "$pid" 2>/dev/null || break
        if [ -r "/proc/$pid/stat" ]; then
            read -r stat < "/proc/$pid/stat" || true
            stat="${stat##*) }"
            if [ "${stat%% *}" = "Z" ]; then
                break
            fi
        fi
        tries=$((tries + 1))
        sleep 0.2
    done
    if kill -0 "$pid" 2>/dev/null; then
        kill -KILL "$pid" 2>/dev/null || true
    fi
    wait "$pid" 2>/dev/null || true
}

cleanup() {
    trap - EXIT TERM INT
    stop_child "$MCP_PID" TERM
    # The official entrypoint traps TERM, drains the gateway with SIGINT and
    # stops pgx with SIGTERM.
    stop_child "$MINI_PID" TERM
}

on_signal() {
    STATUS=143
    cleanup
    exit "$STATUS"
}
trap cleanup EXIT
trap on_signal TERM INT

wait_http() {
    local label="$1" url="$2" pid="$3" logfile="$4" limit="${5:-300}" tries=0
    while true; do
        if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
            log "$label healthy at $url"
            return 0
        fi
        if ! kill -0 "$pid" 2>/dev/null; then
            show_log "$label" "$logfile"
            die "$label exited before becoming healthy"
        fi
        tries=$((tries + 1))
        if [ "$tries" -ge "$limit" ]; then
            show_log "$label" "$logfile"
            die "$label was not healthy after $((limit / 2))s"
        fi
        sleep 0.5
    done
}

# A previous container may have left a pgx data directory and sidecars behind
# (for example when HOME is a named volume). pgx reports `running` when
# pg.pgx-state.json exists even if no postgres process is alive, and the
# official entrypoint then fails at psql with "connection refused". Detect the
# stale case, refuse to touch a live postgres, and drop only the stale state
# sidecars. The password and a valid PG_VERSION data directory are retained.
prepare_pg_data() {
    local pid="" cmd="" live=0
    if [ -f "$PG_DATA_DIR/postmaster.pid" ]; then
        pid="$(head -n 1 "$PG_DATA_DIR/postmaster.pid" 2>/dev/null || true)"
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            cmd="$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null || true)"
            case "$cmd" in
                *postgres*) live=1 ;;
            esac
        fi
    fi

    if [ "$live" = "1" ]; then
        die "live postgres process $pid owns $PG_DATA_DIR; refusing to clobber it"
    fi

    if [ -f "$PG_DATA_DIR/postmaster.pid" ] || [ -f "$HOME_DIR/pg.pgx-state.json" ]; then
        log "clearing stale pgx state (no live postgres)"
        rm -f "$PG_DATA_DIR/postmaster.pid" "$HOME_DIR/pg.pgx-state.json"
    fi

    if [ -d "$PG_DATA_DIR" ] && [ ! -f "$PG_DATA_DIR/PG_VERSION" ] \
        && [ -n "$(ls -A "$PG_DATA_DIR" 2>/dev/null || true)" ]; then
        local stale="$PG_DATA_DIR.stale.$(date -u +%Y%m%dT%H%M%SZ)"
        log "moving incomplete pg data directory to $stale"
        mv "$PG_DATA_DIR" "$stale"
    fi
}

# ---------------------------------------------------------------------------
# Preconditions and mode selection
# ---------------------------------------------------------------------------
umask 077
case "$CASE" in
    26|27|28|29|30|31|32|33|34|35|36|37) ;;
    *) die "EXPERIMENT_CASE must be 26..37 (got $CASE)" ;;
esac
mkdir -p "$HOME_DIR/.peri" "$HOME_DIR/workspace" "$DOGFOOD_OUT"

if [ ! -r "$SETTINGS_SECRET" ]; then
    die "model settings not readable at $SETTINGS_SECRET"
fi
if [ -z "${PERI_SWARM_API_KEY:-}" ]; then
    die "PERI_SWARM_API_KEY is required"
fi
command -v lean >/dev/null 2>&1 || die "Lean is missing from the experiment image"
command -v node >/dev/null 2>&1 || die "Node is missing from the experiment image"

if [ "${EXPERIMENT_FULL:-0}" = "1" ]; then
    MODE=full
elif [ "${EXPERIMENT_SMOKE:-1}" = "1" ]; then
    MODE=smoke
else
    die "no mode selected: set EXPERIMENT_SMOKE=1 or EXPERIMENT_FULL=1"
fi

MINI_BUILD="${MINI_BUILD:-exp${CASE}-${MODE}-$(date -u +%Y%m%dT%H%M%SZ)}"
case "$MINI_BUILD" in
    *[!A-Za-z0-9._-]*) die "MINI_BUILD may contain only letters, digits, dot, underscore and dash" ;;
esac
export MINI_BUILD

log "container: $(lean --version | head -n 1); node $(node --version)"
log "mode: $MODE; build: $MINI_BUILD"
if [ "$CASE" = "28" ]; then
    log "case 28 model: $MINI_MODEL (Stage 1.5 fallback evidence in 01-intake/h1-fix-report.md)"
fi

# ---------------------------------------------------------------------------
# Official Mini entrypoint: pgx/PostgreSQL 18 + loopback gateway
# ---------------------------------------------------------------------------
prepare_pg_data
log "starting official Mini entrypoint (pgx + gateway)"
: > "$MINI_LOG"
"$OFFICIAL_ENTRYPOINT" >>"$MINI_LOG" 2>&1 &
MINI_PID=$!

# ---------------------------------------------------------------------------
# Mirage MCP file server (read-only case mount, loopback only)
# ---------------------------------------------------------------------------
log "starting Mirage MCP file server on 127.0.0.1:$MCP_PORT (root /workspace, read-only)"
: > "$MCP_LOG"
FILES_ROOT=/workspace HOST=127.0.0.1 PORT="$MCP_PORT" MIRAGE_SESSION="case${CASE}-files" \
    node "$APP/mcp-filesystem/server.mjs" >>"$MCP_LOG" 2>&1 &
MCP_PID=$!

wait_http "gateway" "http://127.0.0.1:${GATEWAY_PORT}/healthz" "$MINI_PID" "$MINI_LOG" 1200
wait_http "MCP" "http://127.0.0.1:${MCP_PORT}/healthz" "$MCP_PID" "$MCP_LOG" 120

# ---------------------------------------------------------------------------
# Run the requested work. Smoke is one real a1 file-read turn; full is the
# existing Case 26 controller and is only entered with EXPERIMENT_FULL=1.
# ---------------------------------------------------------------------------
set +e
if [ "$MODE" = "smoke" ]; then
    SMOKE_DIR="$DOGFOOD_OUT/smoke/$MINI_BUILD"
    if [ -e "$SMOKE_DIR" ]; then
        die "smoke output already exists: $SMOKE_DIR"
    fi
    # Case 28's public Problem has no target declaration; build the frozen
    # public-definition copy for the smoke's bad-solution rejection. The seat
    # only ever sees public material.
    CASE_DIR=/workspace/case
    if [ "$CASE" = "28" ]; then
        CASE_DIR="$HOME_DIR/case28"
        log "preparing frozen Case 28 target copy at $CASE_DIR"
        node "$APP/scripts/gate28.ts" prepare --case /workspace/case --out "$CASE_DIR" >/dev/null \
            || die "failed to prepare the Case 28 target copy"
    fi
    log "smoke: one a1 file-read turn -> $SMOKE_DIR (target $TARGET)"
    SMOKE_OUT="$SMOKE_DIR" CASE_DIR="$CASE_DIR" \
        node "$APP/experiment/smoke.ts"
    STATUS=$?
    if [ "$CASE" != "28" ] && [ "${EXPERIMENT_V4_SMOKE:-0}" = "1" ]; then
        V4_SMOKE_DIR="$DOGFOOD_OUT/smoke-v4/$MINI_BUILD"
        if [ -e "$V4_SMOKE_DIR" ]; then
            die "V4 smoke output already exists: $V4_SMOKE_DIR"
        fi
        log "smoke: one generic V4 h1 turn -> $V4_SMOKE_DIR (target $TARGET, model $MINI_MODEL)"
        node "$APP/scripts/run-v4-case.ts" --mode smoke --seat h1 --turns 1 \
            --case-id "$CASE" --case /workspace/case --out "$V4_SMOKE_DIR"
        V4_STATUS=$?
        [ "$V4_STATUS" -eq 0 ] || STATUS=$V4_STATUS
    fi
    if [ "$CASE" = "28" ] && [ "${CASE28_H1:-0}" = "1" ]; then
        H1_DIR="$DOGFOOD_OUT/smoke-h1/$MINI_BUILD"
        if [ -e "$H1_DIR" ]; then
            die "h1 smoke output already exists: $H1_DIR"
        fi
        log "smoke: one h1 turn with per-seat MCP -> $H1_DIR (model $MINI_MODEL${CASE28_PROFILE:+, profile $CASE28_PROFILE})"
        H1_ARGS=(--mode smoke --seat h1 --turns 1 --case /workspace/case --out "$H1_DIR")
        if [ -n "${CASE28_PROFILE:-}" ]; then
            H1_ARGS+=(--profile "$CASE28_PROFILE")
        fi
        node "$APP/scripts/run-case28-v4.ts" "${H1_ARGS[@]}"
        H1_STATUS=$?
        [ "$H1_STATUS" -eq 0 ] || STATUS=$H1_STATUS
    fi
else
    # The controller tolerates an empty bind-mounted output root and the
    # `smoke/` record, but refuses any prior full run. Check the same rule
    # before launching so failures are explained without running the matrix.
    # Case 27 may also carry its existing 01-intake registration.
    if [ -f "$DOGFOOD_OUT" ]; then
        die "full mode output root is a file: $DOGFOOD_OUT"
    fi
    allowed="smoke smoke-v4"
    if [ "$CASE" = "27" ]; then
        allowed="smoke 01-intake slices 02-run"
    elif [ "$CASE" = "28" ]; then
        allowed="smoke smoke-h1 01-intake 02-run"
    fi
    if [ -d "$DOGFOOD_OUT" ]; then
        shopt -s nullglob dotglob
        existing=("$DOGFOOD_OUT"/*)
        shopt -u nullglob dotglob
        for entry in "${existing[@]}"; do
            name="$(basename "$entry")"
            case " $allowed " in
                *" $name "*) ;;
                *) die "full mode needs an empty $DOGFOOD_OUT (found $name)" ;;
            esac
        done
    fi
    if [ "${EXPERIMENT_V4_SWEEP:-0}" = "1" ] && [ "$CASE" = "28" ] && [ "$DOGFOOD_OUT" = "/research/28" ]; then
        die "case 28 sweep needs a fresh output subdirectory (e.g. /research/28/v4-sweep)"
    fi
    if [ "${EXPERIMENT_V4_SWEEP:-0}" = "1" ]; then
        # Generic V4.2+V4.3 sweep runner. Cases 29-36 use the public root
        # Target; 28 and 37 have no Target and run process-only. The output
        # root is the case root and receives 01-intake/02-run/03-review/04-output.
        case "$CASE" in
            28|29|30|31|32|33|34|35|36|37) ;;
            *) die "EXPERIMENT_V4_SWEEP supports cases 28..37 (got $CASE)" ;;
        esac
        log "full: Case $CASE V4 sweep -> $DOGFOOD_OUT (model $MINI_MODEL)"
        node "$APP/scripts/run-v4-case.ts" --mode full --confirm-full --fork \
            --case-id "$CASE" --case /workspace/case --out "$DOGFOOD_OUT"
        STATUS=$?
    elif [ "$CASE" = "28" ]; then
        # V4.2+V4.3 technical rerun. The runner is configuration-driven and
        # starts one read-only MCP per seat (18100+slot); no archive/private
        # tree is mounted. Full mode is explicit and never the default.
        CASE28_OUT="${CASE28_OUT:-$DOGFOOD_OUT/02-run}"
        log "full: Case 28 V4 controller -> $CASE28_OUT (model $MINI_MODEL)"
        node "$APP/scripts/run-case28-v4.ts" --mode full --confirm-full --fork \
            --case /workspace/case --out "$CASE28_OUT"
        STATUS=$?
    elif [ "$CASE" = "27" ]; then
        # CASE27_SLICE=a1:1 runs one research turn only and skips b/c/reviews.
        # CASE27_OUT defaults to /research/27; slices should point at a fresh
        # child directory so the arm archive is independent.
        CASE27_ARGS=(--case /workspace/case --out "${CASE27_OUT:-$DOGFOOD_OUT}")
        if [ -n "${CASE27_SLICE:-}" ]; then
            CASE27_ARGS+=(--slice "$CASE27_SLICE" --no-reviews)
        fi
        if [ -n "${CASE27_ARMS:-}" ]; then
            CASE27_ARGS+=(--arms "$CASE27_ARMS")
        fi
        log "full: Case 27 V3 controller -> ${CASE27_OUT:-$DOGFOOD_OUT} (slice ${CASE27_SLICE:-none})"
        node "$APP/scripts/run-case27.ts" "${CASE27_ARGS[@]}"
        STATUS=$?
    else
        log "full: Case 26 controller -> $DOGFOOD_OUT (33-role matrix; this is explicit)"
        node "$APP/scripts/dogfood-case26.ts"
        STATUS=$?
    fi
fi
set -e

log "work finished with status $STATUS; stopping services"
exit "$STATUS"

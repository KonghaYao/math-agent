#!/usr/bin/env bash
# One V4.x experiment in one container.
#
# The official Peri Swarm Mini entrypoint owns pgx/PostgreSQL and the gateway.
# This wrapper starts that entrypoint, waits for its loopback health endpoint,
# starts the read-only Mirage MCP file server, then runs either the one-turn
# file-read smoke probe (default) or the generic V4 sweep controller. On exit it
# stops the official entrypoint (gateway drain + pgx stop), then the MCP server.
#
# EXPERIMENT_CASE selects the case (28..37; 28 default). Full sweeps require
# EXPERIMENT_V4_SWEEP=1. The host only performs `docker run`; it does not run
# the controller, gateway or MCP. No process here talks to host.docker.internal.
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
CASE="${EXPERIMENT_CASE:-28}"
# Case 37 must never default to the old research/37 tree. Use a fresh decision
# directory unless the caller supplies DOGFOOD_OUT.
if [ "$CASE" = "37" ] && [ -z "${DOGFOOD_OUT:-}" ]; then
    DOGFOOD_OUT="/research/37-decision-$(date -u +%Y%m%dT%H%M%SZ)"
fi
DOGFOOD_OUT="${DOGFOOD_OUT:-/research/$CASE}"
# Public target name for the smoke's bad-solution check. Cases 29-36 declare a
# root `Target`; Case 28 is process-only (no Target); Case 37 declares
# `Claim`/`Counterexample` and has no Target either.
case "$CASE" in
    28) TARGET="" ;;   # process-only: no target
    37) TARGET="${TARGET:-Claim}" ;;
    29|30|31|32|33|34|35|36) TARGET="${TARGET:-Target}" ;;
    *) TARGET="${TARGET:-Target}" ;;
esac
if [ "$CASE" = "37" ] && [ -z "${MINI_MODEL:-}" ]; then
    # Decision focus run: use the config profile alias (fable/opus/sonnet/haiku),
    # not a raw model. `sonnet` is the active profile: deepseek-v4-flash / effort
    # max. Raw focus models are rejected by run-v4-case.ts.
    MINI_MODEL=sonnet
fi
MINI_MODEL="${MINI_MODEL:-deepseek-flash}"
MINI_FILE_MODE="${MINI_FILE_MODE:-1}"

# Case 37 must reach the Mini gateway with a profile *model*, not a host
# profile alias. The alias (sonnet/haiku) is not a Mini model: a probe with
# MINI_MODEL=sonnet created a session but the turn terminal-failed in ~6s.
# Map the documented profiles to their resolved models here; the gateway
# receives the model name. `deepseek-flash` is accepted for the old raw path.
if [ "$CASE" = "37" ]; then
    case "$MINI_MODEL" in
        sonnet|haiku|deepseek-flash) MINI_MODEL=deepseek-flash ;;
        deepseek-v4-flash) MINI_MODEL=deepseek-v4-flash ;;
        fable) MINI_MODEL=gpt-6-astra ;;
        opus) MINI_MODEL=gpt-6.1-sol ;;
        *) printf 'math-exp: %s\n' "Case 37 requires a config profile or resolved model (sonnet|haiku|fable|opus|deepseek-v4-flash|deepseek-flash|gpt-6-astra|gpt-6.1-sol), got $MINI_MODEL" >&2; exit 1 ;;
    esac
fi

# Shell and TypeScript must agree on the focus flag. Unset defaults to on for
# Case 37; only 0/false/no/off disable it. The TS CLI rejects other values.
focus_enabled() {
    case "${EXPERIMENT_V4_FOCUS:-1}" in
        0|false|FALSE|False|no|NO|off|OFF) return 1 ;;
        *) return 0 ;;
    esac
}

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
    28|29|30|31|32|33|34|35|36|37) ;;
    *) die "EXPERIMENT_CASE must be 28..37 (got $CASE)" ;;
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
# generic V4 sweep controller and is only entered with EXPERIMENT_V4_SWEEP=1.
# ---------------------------------------------------------------------------
set +e
if [ "$MODE" = "smoke" ]; then
    SMOKE_DIR="$DOGFOOD_OUT/smoke/$MINI_BUILD"
    if [ -e "$SMOKE_DIR" ]; then
        die "smoke output already exists: $SMOKE_DIR"
    fi
    CASE_DIR=/workspace/case
    log "smoke: one a1 file-read turn -> $SMOKE_DIR (target $TARGET)"
    SMOKE_OUT="$SMOKE_DIR" CASE_DIR="$CASE_DIR" \
        node "$APP/experiment/smoke.ts"
    STATUS=$?
    if [ "${EXPERIMENT_V4_SMOKE:-0}" = "1" ]; then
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
else
    # The controller tolerates an empty bind-mounted output root and the
    # `smoke/` record, but refuses any prior full run. Check the same rule
    # before launching so failures are explained without running the matrix.
    if [ -f "$DOGFOOD_OUT" ]; then
        die "full mode output root is a file: $DOGFOOD_OUT"
    fi
    if [ -f "$DOGFOOD_OUT/run.json" ]; then
        previous_status="$(node -e 'const fs=require("fs");const v=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(String(v.status??v.result??"previous"))' "$DOGFOOD_OUT/run.json" 2>/dev/null || printf 'previous')"
        die "output already contains a ${previous_status} run ($DOGFOOD_OUT/run.json); same-directory resume is not supported; use a fresh DOGFOOD_OUT"
    fi
    allowed="smoke smoke-v4"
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
    if [ "${EXPERIMENT_V4_SWEEP:-0}" = "1" ]; then
        # Generic V4.2+V4.3 sweep runner. Cases 29-36 use the public root
        # Target; 28 runs process-only; 37 uses the Claim/Counterexample
        # decision gate. The output root is the case root and receives
        # 01-intake/02-run/03-review/04-output.
        case "$CASE" in
            28|29|30|31|32|33|34|35|36|37) ;;
            *) die "EXPERIMENT_V4_SWEEP supports cases 28..37 (got $CASE)" ;;
        esac
        log "full: Case $CASE V4 sweep -> $DOGFOOD_OUT (model $MINI_MODEL)"
        V4_ARGS=(--mode full --confirm-full --fork --case-id "$CASE" --case /workspace/case --out "$DOGFOOD_OUT")
        if [ "$CASE" = "37" ] && focus_enabled; then
            # Full decision budget (S12/I6/F6/H6), verify 1, review 2. This is
            # applied only to Case 37; Cases 28-36 keep the reduced sweep.
            V4_ARGS+=(--focus)
        fi
        # Short probe: cap every research seat at N turns without changing the
        # model or the decision gate. Validate here so a typo fails before the
        # container starts the controller.
        if [ -n "${EXPERIMENT_V4_TURNS:-}" ]; then
            case "$EXPERIMENT_V4_TURNS" in
                ''|*[!0-9]*) die "EXPERIMENT_V4_TURNS must be an integer 1..99 (got $EXPERIMENT_V4_TURNS)" ;;
            esac
            if [ "$EXPERIMENT_V4_TURNS" -lt 1 ] || [ "$EXPERIMENT_V4_TURNS" -gt 99 ]; then
                die "EXPERIMENT_V4_TURNS must be an integer 1..99 (got $EXPERIMENT_V4_TURNS)"
            fi
            V4_ARGS+=(--turns "$EXPERIMENT_V4_TURNS")
        fi
        # Per-turn poll deadline. Unset keeps the controller default (30 min).
        # Accept 1 minute..2 hours; reject before the controller starts.
        if [ -n "${EXPERIMENT_V4_TURN_TIMEOUT_MS:-}" ]; then
            case "$EXPERIMENT_V4_TURN_TIMEOUT_MS" in
                ''|*[!0-9]*) die "EXPERIMENT_V4_TURN_TIMEOUT_MS must be an integer 60000..7200000 (got $EXPERIMENT_V4_TURN_TIMEOUT_MS)" ;;
            esac
            # Strip leading zeros so the numeric test cannot overflow on a
            # very long digit string; max 7200000 has seven digits.
            timeout_raw="$EXPERIMENT_V4_TURN_TIMEOUT_MS"
            timeout_value="${timeout_raw#"${timeout_raw%%[!0]*}"}"
            if [ -z "$timeout_value" ] || [ "${#timeout_value}" -gt 7 ] \
                || [ "$timeout_value" -lt 60000 ] || [ "$timeout_value" -gt 7200000 ]; then
                die "EXPERIMENT_V4_TURN_TIMEOUT_MS must be an integer 60000..7200000 (got $EXPERIMENT_V4_TURN_TIMEOUT_MS)"
            fi
            V4_ARGS+=(--turn-timeout-ms "$EXPERIMENT_V4_TURN_TIMEOUT_MS")
        fi
        node "$APP/scripts/run-v4-fusion.ts" --local-only --arm "${FUSION_ARM:-B}" --seats "${FUSION_SEATS:-s1,i1,i2,f1,f2,h1,h2,h3}" --turns "${FUSION_TURNS:-4}" --concurrency "${FUSION_CONCURRENCY:-3}" --fork "${FUSION_FORK:-0}" --model "${MINI_MODEL:-deepseek-flash}" --minutes "${FUSION_MINUTES:-90}" --case /workspace/case --out "$DOGFOOD_OUT"
        STATUS=$?
    else
        die "full requires EXPERIMENT_V4_SWEEP=1 (cases 28..37)"
    fi
fi
set -e

log "work finished with status $STATUS; stopping services"
exit "$STATUS"

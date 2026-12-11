#!/usr/bin/env bash
# One-night serial V4.2+V4.3 technical sweep over archived Cases 28-37.
#
# Host-side only: one fresh container per case, one named PostgreSQL cache
# volume per case, no host gateway/MCP/controller. Case 28 writes to
# research/28/v4-sweep so the existing research/28 evidence is never
# overwritten; Cases 29-37 write to research/<NN>. The public archive tree is
# mounted read-only at /workspace/case; private/, REPORT, FINDINGS, board and
# packets are never mounted or read.
#
# This is a technical sweep, not V4.4 acceptance, and not a new math sample.
# A failed case does not stop the next one. The HTML report is generated after
# the loop even if some cases fail.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

IMAGE="${V4_IMAGE:-math-exp:v4-sweep}"
MODEL="${MINI_MODEL:-deepseek-flash}"
# Case 37 is the decision focus run: it uses its own image and the `sonnet`
# profile alias, never the raw sweep model or the old v4-sweep image.
DECISION_IMAGE="${V4_DECISION_IMAGE:-math-exp:v4-decision37-sonnet}"
DECISION_MODEL="${V4_DECISION_MODEL:-sonnet}"
CASES="${V4_CASES:-28 29 30 31 32 33 34 35 36 37}"
FORCE="${FORCE:-0}"
SWEEP_DIR="$ROOT/research/v4-sweep"
LOG="$SWEEP_DIR/sweep.log"
SUMMARY="$SWEEP_DIR/sweep-summary.json"
SETTINGS="$ROOT/v4/.exp/dogfood-settings.json"

mkdir -p "$SWEEP_DIR"
touch "$LOG"
exec > >(tee -a "$LOG") 2>&1

log() { printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "FATAL: $*"; exit 2; }

# The key is read from the environment or the existing local sidecar. It is
# passed to docker by name and never printed.
if [ -z "${PERI_SWARM_API_KEY:-}" ]; then
    if [ -r "$ROOT/v4/.exp/dogfood-api-key" ]; then
        PERI_SWARM_API_KEY="$(cat "$ROOT/v4/.exp/dogfood-api-key")"
        export PERI_SWARM_API_KEY
    else
        die "PERI_SWARM_API_KEY is not set and v4/.exp/dogfood-api-key is unreadable"
    fi
fi
[ -r "$SETTINGS" ] || die "settings file is unreadable: $SETTINGS"
command -v docker >/dev/null 2>&1 || die "docker is not installed"
docker image inspect "$IMAGE" >/dev/null 2>&1 || die "image not found: $IMAGE (build v4/experiment/Dockerfile.sweep)"
case " $CASES " in
    *" 37 "*)
        docker image inspect "$DECISION_IMAGE" >/dev/null 2>&1 || die "decision image not found: $DECISION_IMAGE (build with tag math-exp:v4-decision37-sonnet)"
        ;;
esac

log "sweep start: image=$IMAGE model=$MODEL cases=$CASES"
case " $CASES " in
    *" 37 "*) log "case 37: image=$DECISION_IMAGE model=$DECISION_MODEL focus=1 fresh research/37-decision-*" ;;
esac
log "scope: archived public cases; V4.2+V4.3 technical sweep; not V4.4 acceptance"
log "output: research/<NN>; case 28: research/28/v4-sweep"

statuses=()
for NN in $CASES; do
    CASE_IMAGE="$IMAGE"
    CASE_MODEL="$MODEL"
    CASE_FOCUS=0
    case "$NN" in
        28)
            OUT_HOST="$ROOT/research/28/v4-sweep"
            OUT_CONT="/research/28/v4-sweep"
            MOUNT_HOST="$ROOT/research/28"
            MOUNT_CONT="/research/28"
            ;;
        37)
            # Never reuse research/37 or the old raw-model image. Each run gets
            # a fresh decision directory so abort/rerun checks are meaningful.
            STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
            OUT_HOST="$ROOT/research/37-decision-$STAMP"
            OUT_CONT="/research/37-decision-$STAMP"
            MOUNT_HOST="$ROOT/research"
            MOUNT_CONT="/research"
            CASE_IMAGE="$DECISION_IMAGE"
            CASE_MODEL="$DECISION_MODEL"
            CASE_FOCUS=1
            ;;
        29|30|31|32|33|34|35|36)
            OUT_HOST="$ROOT/research/$NN"
            OUT_CONT="/research/$NN"
            MOUNT_HOST="$ROOT/research/$NN"
            MOUNT_CONT="/research/$NN"
            ;;
        *) log "skip unknown case $NN"; statuses+=("$NN:skipped"); continue ;;
    esac

    if [ "$FORCE" != "1" ] && [ -f "$OUT_HOST/run.json" ]; then
        log "case $NN already has $OUT_HOST/run.json; skip (FORCE=1 archives it first)"
        statuses+=("$NN:skipped_existing")
        continue
    fi
    if [ "$FORCE" = "1" ] && [ -f "$OUT_HOST/run.json" ]; then
        ARCHIVE="$SWEEP_DIR/archive-${NN}-$(date -u +%Y%m%dT%H%M%SZ)"
        log "case $NN FORCE=1: moving existing run to $ARCHIVE"
        mv "$OUT_HOST" "$ARCHIVE"
        mkdir -p "$OUT_HOST"
    fi
    if [ -e "$OUT_HOST" ] && [ ! -d "$OUT_HOST" ]; then
        log "case $NN output is a file: $OUT_HOST"; statuses+=("$NN:failed_output"); continue
    fi

    mkdir -p "$MOUNT_HOST" "$(dirname "$OUT_HOST")"
    VOLUME="math-exp-home-${NN}"
    NAME="math-exp-${NN}-v4"
    CASE_LOG="$SWEEP_DIR/case-${NN}.log"
    log "case $NN start: container=$NAME volume=$VOLUME out=$OUT_CONT image=$CASE_IMAGE model=$CASE_MODEL"
    : > "$CASE_LOG"
    # A previous interrupted run may have left a stopped container with this
    # name. Remove only the stopped container; the named volume and logs stay.
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run --rm --name "$NAME" --platform linux/amd64 \
        -e PERI_SWARM_API_KEY \
        -e PERI_SWARM_SETTINGS_SECRET=/run/secrets/swarm_settings \
        -e MINI_MODEL="$CASE_MODEL" \
        -e EXPERIMENT_CASE="$NN" \
        -e EXPERIMENT_FULL=1 \
        -e EXPERIMENT_V4_SWEEP=1 \
        -e EXPERIMENT_V4_FOCUS="$CASE_FOCUS" \
        -e DOGFOOD_OUT="$OUT_CONT" \
        -e MATH_EXP_IMAGE="$CASE_IMAGE" \
        -v "$ROOT/.archive/$NN/public:/workspace/case:ro" \
        -v "$MOUNT_HOST:$MOUNT_CONT:rw" \
        -v "$SETTINGS:/run/secrets/swarm_settings:ro" \
        -v "$VOLUME:/var/lib/peri-swarm-mini" \
        "$CASE_IMAGE" >"$CASE_LOG" 2>&1
    rc=$?
    if [ "$rc" -eq 0 ]; then
        log "case $NN done rc=0"
        statuses+=("$NN:ok")
    else
        log "case $NN failed rc=$rc; next case continues (log: $CASE_LOG)"
        statuses+=("$NN:failed_rc_$rc")
    fi
done

log "sweep loop finished; statuses: ${statuses[*]:-none}"
{
    printf '{\n  "image": "%s",\n  "model": "%s",\n  "decision_image": "%s",\n  "decision_model": "%s",\n  "finished_at": "%s",\n  "scope": "V4.2+V4.3 technical sweep; not V4.4 acceptance",\n  "cases": [\n' \
        "$IMAGE" "$MODEL" "$DECISION_IMAGE" "$DECISION_MODEL" "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    first=1
    for s in "${statuses[@]:-}"; do
        [ -n "$s" ] || continue
        id="${s%%:*}"; st="${s#*:}"
        [ "$first" -eq 1 ] || printf ',\n'
        first=0
        printf '    {"case": %s, "status": "%s"}' "$id" "$st"
    done
    printf '\n  ]\n}\n'
} > "$SUMMARY"

if [ -f "$ROOT/v4/scripts/report-v4-sweep.ts" ]; then
    log "generating HTML report -> research/v4-sweep/REPORT.html"
    node "$ROOT/v4/scripts/report-v4-sweep.ts" --root "$ROOT/research" --cases "28-37" --out "$SWEEP_DIR/REPORT.html" \
        || log "report generation failed (the per-case archives and sweep.log are intact)"
else
    log "report generator missing: v4/scripts/report-v4-sweep.ts"
fi

log "sweep end"

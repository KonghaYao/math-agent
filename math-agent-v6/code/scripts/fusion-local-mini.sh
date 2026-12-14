#!/usr/bin/env bash
# Run a command against a disposable Peri Swarm Mini 5.7.1 on Linux x86-64.
# Use an unprivileged account, glibc, Bash 4+, GNU coreutils (env with
# --default-signal), GNU tar, gzip, curl 7.58+, jq, openssl and Python 3.
# TMPDIR must be writable, allow execution and have ~400 MiB free.
#
#   bash scripts/fusion-local-mini.sh -- bash -c 'curl -fsS http://127.0.0.1:25738/healthz'
#   bash scripts/fusion-local-mini.sh --cache /path/to/cache -- python3 my_client.py
#
# Passing a command without a cache downloads pinned artifacts from GHCR and
# GitHub into a new temporary directory. No Docker or registry login is needed.
# --cache DIR or FUSION_MINI_CACHE=DIR selects read-only offline mode. Provide
# peri-swarm, pgx and postgres.tar.gz in DIR. Both modes verify all three files.
# Run the trusted command in the caller's directory with a fresh HOME,
# PERI_SWARM_BASE_URL and PERI_SWARM_API_KEY. Do not print the environment.
# Ports 25737 (PostgreSQL) and 25738 (Mini) must be free. This script does not
# start a sandbox (25739) or model relay (25740). Start the local relay before
# sending model input. The sonnet profile targets http://127.0.0.1:25740/v1.
# Save outputs outside the temporary HOME. The stores, workspace and private
# logs are removed on exit. This is a local test harness, not a security sandbox.
if [[ ${BASH_SOURCE[0]} != "$0" ]]; then
    printf '%s\n' 'Run this script with bash instead of sourcing it.' >&2
    return 2
fi
set +x
set -euo pipefail
umask 077
usage() {
    printf '%s\n' 'Usage: bash fusion-local-mini.sh [--cache DIR] -- COMMAND [ARG...]' \
        'No cache selects verified downloads. Offline DIR must contain peri-swarm, pgx and postgres.tar.gz.'
}
fail() { printf 'fusion-local-mini: %s\n' "$*" >&2; exit 1; }
cache=${FUSION_MINI_CACHE:-}
case ${1:-} in
    -h|--help) usage; exit 0 ;;
    --cache) [[ $# -ge 2 && -n $2 ]] || { usage >&2; exit 2; }; cache=$2; shift 2 ;;
esac
if [[ ${1:-} == -- ]]; then shift; fi
[[ $# -gt 0 ]] || { usage >&2; exit 2; }
[[ $(uname -sm) == 'Linux x86_64' ]] || fail 'Linux x86-64 is required.'
(( EUID != 0 )) || fail 'PostgreSQL requires an unprivileged account.'
for tool in curl jq openssl python3 mktemp sha256sum tar gzip env; do
    command -v "$tool" >/dev/null || fail "Missing dependency: $tool"
done
env --default-signal=INT true || fail 'GNU env with --default-signal is required.'
[[ -z $cache || -d $cache ]] || fail 'The offline cache directory is unavailable.'
python3 - <<'PY'
import socket
for port in (25737, 25738):
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(('127.0.0.1', port))
        except OSError as e:
            raise SystemExit(f'Cannot reserve loopback port {port}: {e}')
PY

tmp_parent=$(cd -- "${TMPDIR:-/tmp}" && pwd -P) || fail 'Set TMPDIR to a writable directory.'
run=$(mktemp -d "$tmp_parent/fusion-mini.XXXXXXXXXX") || fail 'Cannot create temporary HOME.'
export HOME="$run/home" TMPDIR="$run"
pgdir="$HOME/.theseus/postgresql/18.7.0"
pgdata="$HOME/db37"
swarm_pid= pgx_pid= client_pid=
stop_child() {
    local pid=$1 signal=$2 i
    [[ $pid ]] || return 0
    kill -"$signal" "$pid" 2>/dev/null || true
    for i in {1..100}; do
        kill -0 "$pid" 2>/dev/null || break
        sleep .1
    done
    kill -KILL "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
}
cleanup() {
    local result=$?
    trap - EXIT
    trap '' INT TERM HUP
    set +e
    stop_child "$client_pid" TERM
    stop_child "$swarm_pid" INT
    stop_child "$pgx_pid" TERM
    if [[ -s $pgdata/postmaster.pid && -x $pgdir/bin/pg_ctl ]]; then
        "$pgdir/bin/pg_ctl" -D "$pgdata" -m fast -w -t 10 stop >/dev/null 2>&1
    fi
    if [[ -e $pgdata/postmaster.pid ]]; then
        printf 'Check PostgreSQL shutdown manually. Temporary data retained in %s\n' "$run" >&2
        result=1
    else
        rm -rf -- "$run"
    fi
    exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
mkdir -p "$pgdir" "$HOME/.peri" "$HOME/workspace" "$HOME/sandboxes"
verify() {
    local actual
    actual=$(sha256sum < "$1")
    [[ ${actual%% *} == "$2" ]] || fail "SHA-256 mismatch for ${1##*/}."
}
download() {
    curl -q --proto '=https' --proto-redir '=https' -fsSL --connect-timeout 20 \
        --max-time 240 --retry 2 "$@"
}
oci() {
    local kind=$1 digest=$2 accept=$3 file=$4
    download -H "@$run/auth" -H "Accept: $accept" \
        "https://ghcr.io/v2/konghayao/peri-swarm-mini/$kind/sha256:$digest" -o "$run/$file"
    verify "$run/$file" "$digest"
}
if [[ -n $cache ]]; then
    for file in peri-swarm pgx postgres.tar.gz; do
        [[ -f $cache/$file ]] || fail "Missing $file in offline cache."
        cp -- "$cache/$file" "$run/$file"
    done
else
    echo 'Downloading pinned Peri Swarm Mini 5.7.1 and PostgreSQL 18.7.' >&2
    download 'https://ghcr.io/token?service=ghcr.io&scope=repository:konghayao/peri-swarm-mini:pull' |
        jq -er '.token | select(type=="string" and length>0 and (test("[\\r\\n]")|not)) | "Authorization: Bearer " + .' >"$run/auth"
    index=7b5d8b729a64631c8b2cced6e0dc63383d42f7b971c5d295a82240aa40849ae8
    amd64=a16b18da8703b750bc6ad032cf7ae7c805334b173e92a64a3f680f211def97eb
    oci manifests "$index" application/vnd.oci.image.index.v1+json index.json
    jq -e --arg digest "sha256:$amd64" '.manifests[] | select(.platform.os=="linux"
        and .platform.architecture=="amd64" and .digest==$digest)' "$run/index.json" >/dev/null
    oci manifests "$amd64" application/vnd.oci.image.manifest.v1+json amd64.json
    # The verified manifest pins both compressed layers. Extract only the two binaries.
    for file in peri-swarm pgx; do
        if [[ $file == peri-swarm ]]; then layer=2; else layer=3; fi
        hash=$(jq -er ".layers[$layer].digest" "$run/amd64.json")
        oci blobs "${hash#sha256:}" application/octet-stream "$file.tar.gz"
        tar -xOzf "$run/$file.tar.gz" "usr/local/bin/$file" >"$run/$file"
    done
    rm -f -- "$run/auth"
    download 'https://github.com/theseus-rs/postgresql-binaries/releases/download/18.7.0/postgresql-18.7.0-x86_64-unknown-linux-gnu.tar.gz' -o "$run/postgres.tar.gz"
fi
verify "$run/peri-swarm" 1ee0380defd8f1701b83cb80b1772756b90cf2c4af88564630c5e449d01beb52
verify "$run/pgx" 0eeac91f5a0b8c5fd5cb9e771a33ccc5752b1e7426481352c546d72266164bfb
verify "$run/postgres.tar.gz" 53ca01952cb581145e4fb16b6b3b675da345a82879f350707b9f65863a0642f4
chmod 700 "$run/peri-swarm" "$run/pgx"
tar -xzf "$run/postgres.tar.gz" --no-same-owner --strip-components=1 -C "$pgdir"

# Keep existing PostgreSQL clients, services, providers and remote stores out of this run.
for name in "${!PERI_SWARM_@}" "${!PG@}"; do
    if [[ -n $name ]]; then unset "$name"; fi
done
export NO_PROXY=127.0.0.1,localhost,::1 no_proxy=127.0.0.1,localhost,::1
export PERI_SWARM_BASE_URL=http://127.0.0.1:25738/v1
export PERI_SWARM_BIND=127.0.0.1:25738 PERI_SWARM_BIND_ALLOW_NON_LOOPBACK=0
export PERI_SWARM_SANDBOX_BASE_URL=http://127.0.0.1:25739
export PERI_SWARM_WORKSPACE_ROOT="$HOME/workspace" PERI_SWARM_SANDBOXES_ROOT="$HOME/sandboxes"
export PERI_SWARM_STORE_ENGINE=postgres
jq -n '{config:{active_alias:"sonnet", providers:[{id:"openai", type:"openai",
    baseUrl:"http://127.0.0.1:25740/v1", apiKey:"unused-local-only"}],
    profiles:(["fable","opus","sonnet","haiku"] | map({key:.,value:{
        provider:"openai", model:"codex-local-relay"}}) | from_entries)}}' >"$HOME/.peri/settings.json"

# Preinitialize the pgx data directory so even the first start is TCP loopback only.
openssl rand -hex 24 > "$pgdata.pgx-password"
"$pgdir/bin/initdb" -D "$pgdata" -U postgres --auth=scram-sha-256 --encoding=UTF8 \
    --locale=C --pwfile="$pgdata.pgx-password" >"$run/init.log" 2>&1 || fail 'initdb failed.'
printf "\nlisten_addresses='127.0.0.1'\nunix_socket_directories=''\n" >>"$pgdata/postgresql.conf"
"$run/pgx" start --data-dir "$pgdata" --host 127.0.0.1 --port 25737 >/dev/null 2>"$run/pgx.log" &
pgx_pid=$!
pg_ready=false
for i in {1..200}; do
    kill -0 "$pgx_pid" 2>/dev/null || break
    if [[ -s $pgdata/postmaster.pid ]] &&
       "$pgdir/bin/pg_isready" -q -h 127.0.0.1 -p 25737 -U postgres -d postgres; then
        pg_ready=true
        break
    fi
    sleep .1
done
[[ $pg_ready == true ]] || fail 'Private PostgreSQL did not start.'
printf '127.0.0.1:25737:*:postgres:%s\n' "$(<"$pgdata.pgx-password")" >"$run/pgpass"
query() {
    PGPASSFILE="$run/pgpass" "$pgdir/bin/psql" -X -w -h 127.0.0.1 -p 25737 -U postgres \
        -d postgres -v ON_ERROR_STOP=1 -Atc "$1"
}
[[ $(query 'SHOW data_directory') == "$pgdata" ]] || fail 'Unexpected database path.'
query 'CREATE DATABASE peri_session' >/dev/null
query 'CREATE DATABASE peri_swarm_state' >/dev/null

PERI_SWARM_API_KEY=$(openssl rand -hex 32)
PERI_SWARM_BUN_TOKEN=$(openssl rand -hex 32)
PERI_SWARM_MACHINE_ID=$(python3 -c 'import uuid; print(uuid.uuid4())')
export PERI_SWARM_API_KEY PERI_SWARM_BUN_TOKEN PERI_SWARM_MACHINE_ID
(
    cd "$PERI_SWARM_WORKSPACE_ROOT"
    unset OPENAI_API_KEY OPENAI_BASE_URL ANTHROPIC_API_KEY ANTHROPIC_BASE_URL
    pgbase="postgresql://postgres:$(<"$pgdata.pgx-password")@127.0.0.1:25737"
    export PERI_SWARM_SESSION_STORE="$pgbase/peri_session"
    export PERI_SWARM_STATE_STORE="$pgbase/peri_swarm_state"
    exec env --default-signal=INT "$run/peri-swarm" --mini
) >"$run/mini.log" 2>&1 &
swarm_pid=$!
for i in {1..300}; do
    kill -0 "$swarm_pid" 2>/dev/null || break
    if curl -q --noproxy '*' -fs --max-time 2 "http://$PERI_SWARM_BIND/healthz" |
       jq -e '.status=="ok"' >/dev/null; then
        echo "Peri Swarm Mini ready at $PERI_SWARM_BASE_URL" >&2
        "$@" <&0 &
        client_pid=$!
        status=0
        wait "$client_pid" || status=$?
        client_pid=
        exit "$status"
    fi
    sleep .1
done
fail 'Mini health check failed.'

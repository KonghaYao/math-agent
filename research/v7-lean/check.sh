#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
docker run --rm --platform linux/amd64 --user 0 --entrypoint /bin/sh \
  -v "$ROOT:/work" -w /work math-exp:v4-pruned3 -c '
  set -e
  BUILD=/tmp/v7-build
  rm -rf "$BUILD"
  mkdir -p "$BUILD/V7"
  export LEAN_PATH="$BUILD:/work"
  for f in V7/Formula.lean V7/Graph.lean V7/Proof.lean V7/Protocol.lean V7/Budget.lean V7/Review.lean V7/Fixtures.lean V7.lean; do
    /opt/lean/bin/lean -o "$BUILD/${f%.lean}.olean" "$f"
  done
  /opt/lean/bin/lean --version
  /opt/lean/bin/lean Axioms.lean
'

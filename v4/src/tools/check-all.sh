#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
node v4/src/tools/core-log.ts check
(cd v4 && npm run typecheck && npm test)

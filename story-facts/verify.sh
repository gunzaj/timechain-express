#!/usr/bin/env bash
# Verify every Milestones card's height, date, amounts and txids against mempool.space.
# Wrapper around tools/verify-story.ts (spec section 9A). Exits non-zero on any mismatch.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -x ./node_modules/.bin/tsx ]; then
  exec ./node_modules/.bin/tsx tools/verify-story.ts "$@"
fi
exec npx tsx tools/verify-story.ts "$@"

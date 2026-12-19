#!/usr/bin/env bash
# Full local verification: type checks, unit tests, classifier audit, build,
# bundle/copy budgets, and browser tests (Chrome via playwright-core).
# Usage: npm run verify            (everything)
#        SKIP_BROWSER=1 npm run verify   (skip tests that need Chrome)
#        SKIP_NETWORK=1 npm run verify   (skip the live mempool.space story check)
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m== %s ==\033[0m\n' "$1"; }

step "TypeScript"
npx tsc --noEmit -p tsconfig.json

step "Svelte check"
npm run check

step "Unit tests"
npm test

step "Classic tool tests"
for s in test:market test:explain test:find test:classifier; do
  step "$s"
  npm run "$s"
done

step "Classifier audit (bundled real fixtures)"
npm run audit

step "Copy centralisation check"
npm run check:copy

step "Production build"
npm run build

step "Bundle budget"
npm run check:bundle

if [ "${SKIP_BROWSER:-0}" != "1" ]; then
  step "Browser tests (Chrome)"
  npm run test:429
  npm run test:phone
  npm run test:live
  npm run test:experience
else
  echo "Skipping browser tests (SKIP_BROWSER=1)."
fi

if [ "${SKIP_NETWORK:-0}" != "1" ]; then
  step "Story facts against mempool.space"
  ./story-facts/verify.sh
else
  echo "Skipping live story check (SKIP_NETWORK=1)."
fi

printf '\nAll verification steps passed.\n'

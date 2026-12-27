#!/bin/sh
# Runs the browser tests against dist/ and dist-mock-apple/ in Playwright's own container image, so
# no browser is needed on this machine. Arguments are passed to Playwright.
#
# The container has no network. Tests can't reach Apple by accident, and
# several worktrees can run their tests at once without sharing a port.
set -eu
cd "$(dirname "$0")/.."

if [ ! -f dist/index.html ] || [ ! -f dist-mock-apple/index.html ]; then
  echo "No test builds found. Run 'npm run build:tests' first." >&2
  exit 1
fi

# The image must match the installed Playwright version exactly.
version=$(node -p "require('@playwright/test/package.json').version")

exec podman run --rm --init --network=none --shm-size=1g \
  --volume "$PWD:/work:Z" --workdir /work \
  "mcr.microsoft.com/playwright:v$version-noble" \
  npx --no-install playwright test "$@"

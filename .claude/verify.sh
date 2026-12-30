#!/usr/bin/env bash
# One command that proves the repo is green: lint, typecheck, unit tests, browser tests.
# Run from anywhere: bash .claude/verify.sh
set -euo pipefail
cd "$(dirname "$0")/.."

echo "== lint"
pnpm lint
echo "== typecheck"
pnpm typecheck
echo "== unit tests"
pnpm test
echo "== browser tests"
pnpm test:e2e
echo "== verify: all green"

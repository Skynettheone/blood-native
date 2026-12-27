#!/usr/bin/env bash
set -euo pipefail

if [[ -d "$HOME/.blood/bin" ]]; then
  export PATH="$HOME/.blood/bin:$PATH"
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export BLOOD_TOOLCHAIN="${BLOOD_TOOLCHAIN:-0.0.23}"

BLOOD_ONLY=false
if [[ "${1:-}" == "--blood-only" ]]; then
  BLOOD_ONLY=true
fi

echo "==> blood --version"
blood --version

echo "==> blood/ check"
(cd "$REPO_ROOT/blood" && blood check)

echo "==> blood/ lint"
(cd "$REPO_ROOT/blood" && blood lint)

echo "==> blood/ test"
(cd "$REPO_ROOT/blood" && blood test)

echo "==> blood/ test --release --guard"
(cd "$REPO_ROOT/blood" && blood test --release --guard)

echo "==> blood/ test --asan"
(cd "$REPO_ROOT/blood" && blood test --asan)

if [[ "$BLOOD_ONLY" == "false" ]]; then
  echo "==> TypeScript check"
  (cd "$REPO_ROOT" && npm run check)

  echo "==> Host tests"
  (cd "$REPO_ROOT" && npm run test:host)

  echo "==> Example workspace tests"
  (cd "$REPO_ROOT" && npm run test:examples)

  echo "==> Docs examples check"
  (cd "$REPO_ROOT" && npm run test:docs)
fi

echo "==> verify.sh passed"

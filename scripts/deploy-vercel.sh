#!/usr/bin/env bash
set -euo pipefail

START_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree sujo. Commit ou stash antes." >&2
  exit 1
fi

restore() { git checkout master >/dev/null 2>&1 || true; }
trap restore EXIT

git checkout vercel-prod
git merge master --no-edit
git push origin vercel-prod
git checkout master
trap - EXIT
echo "Deploy enviado (vercel-prod). Voltou ao master."

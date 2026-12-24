#!/usr/bin/env bash
set -euo pipefail

START_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$START_BRANCH" != "master" ]; then
  echo "Execute o deploy na branch master (atual: $START_BRANCH)." >&2
  exit 1
fi

if [ -n "$(git ls-files --unmerged)" ]; then
  echo "Resolva os conflitos do Git antes de executar o deploy." >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Criando commit com todas as alterações pendentes..."
  git add -A
  git commit -m "${DEPLOY_COMMIT_MESSAGE:-chore: save pending changes before deploy}"
fi

echo "Enviando master para origin..."
git push origin master

restore() { git checkout master >/dev/null 2>&1 || true; }
trap restore EXIT

git checkout vercel-prod
git merge master --no-edit
git push origin vercel-prod
git checkout master
trap - EXIT
echo "Deploy enviado (vercel-prod). Voltou ao master."

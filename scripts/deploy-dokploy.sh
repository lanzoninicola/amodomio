#!/usr/bin/env bash
set -euo pipefail

fail() { echo "$*" >&2; exit 1; }
TARGET=${1:-}
if [ "$#" -ne 1 ] || [[ "$TARGET" != "public" && "$TARGET" != "zeus" && "$TARGET" != "all" ]]; then
  fail "Uso: bash scripts/deploy-dokploy.sh <public|zeus|all>"
fi

cd "$(git rev-parse --show-toplevel)"
BRANCH=$(git symbolic-ref --quiet --short HEAD || true)
[ "$BRANCH" = "master" ] || fail "Execute na branch master (atual: ${BRANCH:-HEAD destacado})."
[ -z "$(git ls-files --unmerged)" ] || fail "Resolva os conflitos antes de publicar."
if [ -n "$(git status --porcelain)" ]; then
  [ "$TARGET" != "public" ] || fail "Existem alterações pendentes. Execute deploy:zeus primeiro para fazer commit e publicar master."
  echo "Criando commit com todas as alterações pendentes..."
  git add -A
  git commit -m "${DEPLOY_COMMIT_MESSAGE:-chore: save pending changes before deploy}"
fi
COMMIT=$(git rev-parse HEAD)

# Atualiza apenas referências remotas; nunca troca a branch de trabalho.
git fetch --prune --no-tags origin '+refs/heads/*:refs/remotes/origin/*'
git show-ref --verify --quiet refs/remotes/origin/master || fail "origin/master não existe."
git merge-base --is-ancestor refs/remotes/origin/master "$COMMIT" || fail "master está atrás ou divergiu de origin/master. Integre as alterações primeiro."

if [ "$TARGET" != "zeus" ]; then
  if git show-ref --verify --quiet refs/remotes/origin/deploy/public; then
    git merge-base --is-ancestor refs/remotes/origin/deploy/public "$COMMIT" || fail "deploy/public não pode avançar diretamente até master. Resolva a divergência antes de publicar."
  fi
  if [ "$TARGET" = "public" ]; then
    [ "$(git rev-parse refs/remotes/origin/master)" = "$COMMIT" ] || fail "Este commit ainda não está em origin/master. Execute deploy:zeus primeiro (isso dispara o Zeus)."
  fi
fi

publish() {
  local destination=$1
  local label=$2
  if [ "$(git rev-parse --verify "refs/remotes/origin/$destination" 2>/dev/null || true)" = "$COMMIT" ]; then
    echo "$label já aponta para $COMMIT. Nenhum novo deploy foi solicitado."
    return
  fi
  echo "Enviando $COMMIT para origin/$destination ($label)..."
  git push origin "$COMMIT:refs/heads/$destination"
  echo "$label: push concluído; gatilho de deploy enviado ao Dokploy. Acompanhe a execução no painel."
}

if [ "$TARGET" != "public" ]; then publish master Zeus; fi
if [ "$TARGET" != "zeus" ]; then publish deploy/public Public; fi

#!/bin/bash
set -euo pipefail

BRANCH="${1:?Usage: $0 <branch> [env_file]}"
ENV_FILE="${2:-docker/.env}"

cd "$(dirname "$0")"

# Защита от параллельных деплоев.
# FD 200 держит эксклюзивный lock на файле; снимается автоматически
# при выходе скрипта (закрытие FD). flock -n — не блокироваться,
# а сразу упасть, если другой деплой уже идёт.
LOCK_FILE="/tmp/photochem-deploy.lock"
exec 200>"$LOCK_FILE"
if ! flock -n 200; then
    echo "ERROR: Another deploy is already running (lock: $LOCK_FILE)"
    exit 1
fi

[ -f "$ENV_FILE" ] || { echo "ERROR: $ENV_FILE not found"; exit 1; }

echo "==> Fetching origin..."
git fetch origin

echo "==> Checking out $BRANCH..."
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

VERSION=$(git describe --tags --always --dirty 2>/dev/null || git rev-parse --short HEAD)
export APP_VERSION="$VERSION"
echo "==> Version: $VERSION"

ENV_BASENAME=$(basename "$ENV_FILE")

# Образ помечен версией, из которой он собран (LABEL в docker/Dockerfile).
# Если метка совпадает с текущей версией и в рабочем дереве нет локальных
# изменений, пересборка ничего не изменит — пропускаем её.
# `up -d` ниже всё равно выполняется: он подхватит изменения в .env
# и поднимет остановленные контейнеры.
IMAGE_NAME="photochem"
BUILT_VERSION=$(docker image inspect \
    -f '{{ index .Config.Labels "org.opencontainers.image.version" }}' \
    "$IMAGE_NAME" 2>/dev/null || true)
LOCAL_CHANGES=$(git status --porcelain --untracked-files=normal)

cd docker

if [ "$BUILT_VERSION" = "$VERSION" ] && [ -z "$LOCAL_CHANGES" ]; then
    echo "==> Image $IMAGE_NAME:$VERSION already built, skipping rebuild"
else
    if [ -n "$LOCAL_CHANGES" ]; then
        echo "==> WARNING: local changes in working tree, rebuild is forced"
    fi
    echo "==> Building image..."
    docker compose --env-file "$ENV_BASENAME" build
fi

echo "==> Starting services..."
docker compose --env-file "$ENV_BASENAME" up -d --remove-orphans

echo "==> Pruning old images (older than 24h)..."
docker image prune -f --filter "until=24h" >/dev/null || true

echo "==> Done: $BRANCH @ $VERSION"
#!/usr/bin/env bash
# make-screenshots.sh — снимки для справки одной командой (Linux/macOS/Git Bash).
#
# Поднимает бэкенд и фронтенд (если они ещё не запущены), засеивает демо-данные
# нужного языка, выпускает токен и снимает спек. Серверы, которые поднял сам,
# в конце гасит.
#
#   ./frontend/scripts/make-screenshots.sh                  # ru и en
#   ./frontend/scripts/make-screenshots.sh --lang ru        # только русские
#   ./frontend/scripts/make-screenshots.sh --only films     # часть спека
#   ./frontend/scripts/make-screenshots.sh --no-seed        # не трогать базу
#   ./frontend/scripts/make-screenshots.sh --keep-servers   # оставить серверы

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONTEND="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKEND="$(cd "$SCRIPT_DIR/../../backend" && pwd)"
BACKEND_PORT=8001
FRONTEND_PORT=3000
LANGS="ru en"
ONLY=""
SEED=1
KEEP=0

usage() {
  cat <<'TEXT'
Снимки для справки: поднимает серверы, засеивает данные, снимает спек.

  --lang <ru|en>     языки через запятую или пробел (по умолчанию «ru en»)
  --only <строка>    только снимки, в имени которых есть подстрока
  --no-seed          не засеивать базу демо-данными
  --keep-servers     не гасить серверы после съёмки
  -h, --help         эта справка
TEXT
}

while [ $# -gt 0 ]; do
  case "$1" in
    --lang) LANGS="${2//,/ }"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    --no-seed) SEED=0; shift ;;
    --keep-servers) KEEP=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Неизвестный параметр: $1" >&2; usage; exit 1 ;;
  esac
done

if [ -x "$BACKEND/venv/Scripts/python.exe" ]; then
  PY="$BACKEND/venv/Scripts/python.exe"
elif [ -x "$BACKEND/venv/bin/python" ]; then
  PY="$BACKEND/venv/bin/python"
else
  echo "Не найден venv в backend/venv — создайте окружение и поставьте зависимости" >&2
  exit 1
fi

LOGS="${TMPDIR:-/tmp}"

port_open() {
  # Оба loopback-адреса: Vite слушает ::1, Django — 127.0.0.1.
  (exec 3<>"/dev/tcp/127.0.0.1/$1") >/dev/null 2>&1 && return 0
  (exec 3<>"/dev/tcp/::1/$1") >/dev/null 2>&1 && return 0
  return 1
}

wait_port() {
  local port=$1 what=$2 i
  for i in $(seq 1 240); do
    port_open "$port" && return 0
    sleep 0.5
  done
  echo "$what не поднялся на порту $port" >&2
  return 1
}

BACK_PID=""
FRONT_PID=""

cleanup() {
  if [ "$KEEP" -eq 0 ]; then
    [ -n "$FRONT_PID" ] && kill "$FRONT_PID" 2>/dev/null || true
    [ -n "$BACK_PID" ] && kill "$BACK_PID" 2>/dev/null || true
  elif [ -n "$BACK_PID$FRONT_PID" ]; then
    echo "Серверы оставлены работать (PID: ${BACK_PID:-} ${FRONT_PID:-})"
  fi
}
trap cleanup EXIT

new_token() {
  (
    cd "$BACKEND" && "$PY" - <<'PY'
import os
import json
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'photochem_backend.settings')
django.setup()

from importlib import import_module
from django.conf import settings
from django.contrib.auth import (
    BACKEND_SESSION_KEY,
    HASH_SESSION_KEY,
    SESSION_KEY,
    get_user_model,
)
from rest_framework_simplejwt.tokens import RefreshToken

user = get_user_model().objects.get(
    username=os.environ.get('PHOTOCHEM_USER', 'admin')
)
refresh = RefreshToken.for_user(user)
# Единая сессия браузера (SSO): JWT принимается только при активной
# Django-сессии того же пользователя, поэтому кладём в файл её ключ.
session = import_module(settings.SESSION_ENGINE).SessionStore()
session[SESSION_KEY] = str(user.pk)
session[BACKEND_SESSION_KEY] = 'django.contrib.auth.backends.ModelBackend'
session[HASH_SESSION_KEY] = user.get_session_auth_hash()
session.create()
base = os.environ.get('TEMP') or os.environ.get('TMPDIR') or '/tmp'
path = os.path.join(base, 'photochem_token.json')
with open(path, 'w', encoding='utf-8') as handle:
    json.dump(
        {
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'token_type': 'Bearer',
            'username': user.username,
            'sessionId': session.session_key,
        },
        handle,
        ensure_ascii=False,
    )
print('токен:', path)
PY
  )
}

if port_open "$BACKEND_PORT"; then
  echo "Бэкенд уже слушает :$BACKEND_PORT"
else
  echo "Запускаю бэкенд на :$BACKEND_PORT"
  ( cd "$BACKEND" && exec "$PY" manage.py runserver "$BACKEND_PORT" --noreload ) \
    >"$LOGS/photochem-backend.log" 2>&1 &
  BACK_PID=$!
  wait_port "$BACKEND_PORT" "Бэкенд"
fi

if port_open "$FRONTEND_PORT"; then
  echo "Фронтенд уже слушает :$FRONTEND_PORT"
else
  if [ ! -f "$FRONTEND/node_modules/vite/bin/vite.js" ]; then
    echo "Не найден Vite — выполните npm install в frontend" >&2
    exit 1
  fi
  echo "Запускаю фронтенд на :$FRONTEND_PORT"
  ( cd "$FRONTEND" && exec node node_modules/vite/bin/vite.js ) \
    >"$LOGS/photochem-frontend.log" 2>&1 &
  FRONT_PID=$!
  wait_port "$FRONTEND_PORT" "Фронтенд"
fi

for lang in $LANGS; do
  echo
  echo "=== $lang ==="
  if [ "$SEED" -eq 1 ]; then
    ( cd "$BACKEND" && "$PY" manage.py seed_demo --data-lang "$lang" )
  fi
  new_token
  if [ -n "$ONLY" ]; then
    node "$SCRIPT_DIR/screenshots.mjs" --lang "$lang" --only "$ONLY"
  else
    node "$SCRIPT_DIR/screenshots.mjs" --lang "$lang"
  fi
done

echo
echo "Готово: снимки в frontend/public/content/{ru,en}/features/images"

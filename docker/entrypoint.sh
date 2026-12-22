#!/bin/bash
set -e

MODE="${1:-web}"

cd /app/backend

case "$MODE" in
    web)
        echo "[entrypoint] applying migrations..."
        until python manage.py migrate --noinput; do
            echo "[entrypoint] db not ready, retry in 2s..."
            sleep 2
        done
        echo "[entrypoint] starting nginx + gunicorn..."
        nginx
        exec gunicorn photochem_backend.wsgi:application \
            --bind 127.0.0.1:8000 \
            --workers 3 \
            --timeout 600 \
            --graceful-timeout 600 \
            --access-logfile - \
            --error-logfile -
        ;;
    worker|beat)
        # bind-mount ./logs/... перекрывает chown из Dockerfile — правим на старте.
        # /app/backend/celerybeat-schedule тоже: если в образе случайно оказался
        # root-овский state-файл, app не сможет его перезаписать.
        chown -R app:app /app/backend/logs /app/backend/celerybeat-schedule* 2>/dev/null || true
        chown -R app:app /app/backend/logs || true
        exec su-exec app celery -A photochem_backend "$MODE" -l info
        ;;
    *) exec "$@" ;;
esac
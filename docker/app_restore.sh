#!/bin/bash
set -euo pipefail

# === VARS ======
BACKUP_DIR="${BACKUP_DIR:-}"
FORCE=0
START_ALL=1

# ===============

# Parse args: [backup_dir] [--force] [--no-start]
for arg in "$@"; do
    case "$arg" in
        --force)    FORCE=1 ;;
        --no-start) START_ALL=0 ;;
        --*)        echo "Unknown flag: $arg"; exit 1 ;;
        *)          BACKUP_DIR="$arg" ;;
    esac
done

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "${SCRIPT_DIR}"

CONFIG_ENV="${SCRIPT_DIR}/.env"
if [ ! -f "$CONFIG_ENV" ]; then
    echo "FATAL: .env not found in ${SCRIPT_DIR}"
    exit 1
fi

# Parse .env manually, same as backup.sh: do not `source` untrusted config,
# and keep passwords with spaces/quotes intact.
load_env() {
    local file="$1" line key value
    while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"                       # strip CRLF
        [[ -z "$line" || "$line" == \#* ]] && continue
        key="${line%%=*}"
        value="${line#*=}"
        [[ -z "$key" ]] && continue
        if [[ "$value" =~ ^\"(.*)\"$ ]]; then
            value="${BASH_REMATCH[1]}"
        elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
            value="${BASH_REMATCH[1]}"
        fi
        export "$key=$value"
    done < "$file"
}
load_env "$CONFIG_ENV"

# === CHECKS ===
if [ "$(id -u)" != "0" ]; then
    echo "FATAL: root access is mandatory!"
    exit 1
fi

if ! (docker ps >/dev/null 2>&1); then
    echo "FATAL: docker daemon not running!"
    exit 1
fi

[ -z "${DB_HOST:-}" ] && { echo "FATAL: DB_HOST not set in .env"; exit 1; }
[ -z "${DB_NAME:-}" ] && { echo "FATAL: DB_NAME not set in .env"; exit 1; }
[ -z "${DB_USER:-}" ] && { echo "FATAL: DB_USER not set in .env"; exit 1; }

# Resolve relative paths against SCRIPT_DIR (not the caller's CWD).
resolve_path() {
    case "$1" in
        /*) printf '%s\n' "$1" ;;
        *)  printf '%s\n' "${SCRIPT_DIR}/$1" ;;
    esac
}

# Backup location precedence:
#   1. positional argument
#   2. BACKUP_DIR from the shell environment
#   3. backup_dir from .env
#   4. directory containing app_restore.sh
if [ -z "${BACKUP_DIR:-}" ]; then
    if [ -n "${backup_dir:-}" ]; then
        BACKUP_DIR="$backup_dir"
    else
        BACKUP_DIR="$SCRIPT_DIR"
    fi
fi
BACKUP_DIR="$(resolve_path "$BACKUP_DIR")"
INSTANCE_NAME="${SERVER_NAME:-photochem}"

# backup.sh stores dumps as <backup_dir>/<SERVER_NAME>/db_dump/*.sql.gz.
# Also accept the legacy <backup_dir>/db_dump layout and a direct path to
# the db_dump directory.
find_dump() {
    local root="$1"
    local -a candidates=()
    if [ "$(basename "$root")" = "db_dump" ]; then
        candidates+=("$root")
    else
        candidates+=(
            "$root/db_dump"
            "$root/$INSTANCE_NAME/db_dump"
            "$root/backup/db_dump"
            "$root/backup/$INSTANCE_NAME/db_dump"
        )
    fi

    local candidate dump
    for candidate in "${candidates[@]}"; do
        [ -d "$candidate" ] || continue
        dump=$(ls -1t "$candidate"/*.sql.gz 2>/dev/null | head -n 1 || true)
        if [ -n "$dump" ]; then
            printf '%s\n' "$dump"
            return 0
        fi
    done
    return 1
}

if ! DUMP="$(find_dump "$BACKUP_DIR")"; then
    # Recovery convenience: the copied app_restore.sh may live in the
    # instance backup directory, while .env still contains a relative
    # backup_dir from the original stack. Try the script directory too.
    if [ "$BACKUP_DIR" != "$SCRIPT_DIR" ] && DUMP="$(find_dump "$SCRIPT_DIR")"; then
        echo "WARNING: dump not found under ${BACKUP_DIR}; using ${SCRIPT_DIR}"
    else
        echo "FATAL: no *.sql.gz found for instance '${INSTANCE_NAME}' under ${BACKUP_DIR}"
        echo "       also checked the db_dump layouts under ${SCRIPT_DIR}"
        exit 1
    fi
fi

echo "=== Restore photochem ==="
echo "Backup dir:  ${BACKUP_DIR}"
echo "Dump file:   ${DUMP}"
echo "Container:   ${DB_HOST}"
echo "Database:    ${DB_NAME}"
echo "User:        ${DB_USER}"
echo "Mode:        $([ "${FORCE}" = "1" ] && echo "force (drop DB)" || echo "safe")"
echo "After:       $([ "${START_ALL}" = "1" ] && echo "start all services" || echo "keep only DB running (--no-start)")"
echo

# === STOP APP, KEEP DB ===
echo ">> Stopping application services (keeping db)..."
docker compose stop photochem celery-worker celery-beat photochem-redis 2>/dev/null || true

# === START DB ===
echo ">> Starting database..."
docker compose up -d db

echo ">> Waiting for PostgreSQL..."
for i in $(seq 1 60); do
    if docker exec "${DB_HOST}" pg_isready -U "${DB_USER}" >/dev/null 2>&1; then
        echo "   ready after $((i*2))s"
        break
    fi
    sleep 2
    if [ "$i" -eq 60 ]; then
        echo "FATAL: PostgreSQL not ready after 120s"
        exit 1
    fi
done

# === HANDLE EXISTING DB ===
TABLE_COUNT=$(docker exec "${DB_HOST}" psql -U "${DB_USER}" -d "${DB_NAME}" -tAc \
    "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'" 2>/dev/null || echo 0)
TABLE_COUNT=$(echo "${TABLE_COUNT}" | tr -d '[:space:]')

echo ">> Existing tables: ${TABLE_COUNT}"

if [ "${TABLE_COUNT}" -gt 0 ]; then
    if [ "${FORCE}" = "1" ]; then
        echo ">> --force: DROPPING database ${DB_NAME} and recreating"
        # WITH (FORCE) terminates active connections; requires PostgreSQL 13+.
        docker exec "${DB_HOST}" psql -U "${DB_USER}" -d postgres -c "DROP DATABASE IF EXISTS \"${DB_NAME}\" WITH (FORCE);"
        docker exec "${DB_HOST}" psql -U "${DB_USER}" -d postgres -c "CREATE DATABASE \"${DB_NAME}\" OWNER \"${DB_USER}\";"
    else
        echo "FATAL: DB already has tables. Refusing (would conflict)."
        echo "       Re-run with --force to DROP and recreate DB."
        exit 1
    fi
fi

# === RESTORE ===
# Фильтр PG17-only параметра — на случай дампа с PG17, заливаемого в PG16.
# На PG17 безвреден (sed просто не находит строку).
echo ">> Restoring from ${DUMP}..."
gunzip -c "${DUMP}" \
    | sed '/^SET transaction_timeout/d' \
    | docker exec -i "${DB_HOST}" psql -U "${DB_USER}" -d "${DB_NAME}" --set ON_ERROR_STOP=1

echo ">> Restore complete"

# === START OR NOT ===
if [ "${START_ALL}" = "1" ]; then
    echo ">> Starting all services (web, celery, redis)..."
    docker compose up -d
    echo
    echo "=== Done. All services started ==="
else
    echo
    echo "=== Done. Only db is running ==="
    echo "    Inspect with:"
    echo "      docker exec -it ${DB_HOST} psql -U ${DB_USER} -d ${DB_NAME}"
    echo "    Start the rest with:"
    echo "      docker compose up -d"
    echo "    or:"
    echo "      cd .. && ./deploy.sh master"
fi
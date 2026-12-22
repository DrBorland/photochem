#!/bin/bash
set -euo pipefail

# === VARS ======

# Self-locate: script may be run from any CWD (cron, systemd, manually).
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Host config lives next to the script — same .env docker-compose reads.
CONFIG_ENV="${SCRIPT_DIR}/.env"
if [ ! -f "$CONFIG_ENV" ]; then
    echo "FATAL: $CONFIG_ENV not found" >&2
    exit 1
fi

# Parse .env manually (not `source`): passwords containing $, backticks,
# or unquoted spaces must survive intact.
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

# Resolve relative paths against SCRIPT_DIR (not the caller's CWD).
resolve_path() {
    case "$1" in
        /*) printf '%s\n' "$1" ;;
        *)  printf '%s\n' "${SCRIPT_DIR}/$1" ;;
    esac
}

# Defaults — every one may be overridden in .env.
# Instance name (SERVER_NAME) is used in backup subdir and dump filenames
# so prod/test/home instances don't collide on a shared host.
containers_dir="${containers_dir:-$SCRIPT_DIR}"       # where compose+app_restore live
backup_dir="${backup_dir:-${containers_dir}/backup}"  # where backups go
dumps_to_keep="${dumps_to_keep:-3}"
logs_to_keep="${logs_to_keep:-14}"

containers_dir="$(resolve_path "$containers_dir")"
backup_dir="$(resolve_path "$backup_dir")"

# Required credentials (must already be present in .env for docker-compose).
: "${DB_HOST:?DB_HOST must be set in .env}"
: "${DB_NAME:?DB_NAME must be set in .env}"
: "${DB_USER:?DB_USER must be set in .env}"
: "${DB_PASSWORD:?DB_PASSWORD must be set in .env}"

# Instance name — same fallback as docker-compose hostname.
instance_name="${SERVER_NAME:-photochem}"

VERSION=3.4

# ===============

# === LOGGING ===
LOG_DIR="${backup_dir}/logs"
mkdir -p "${LOG_DIR}"
LOG_FILE="${LOG_DIR}/backup-$(date '+%Y-%m-%d').log"
LAST_LOG="${backup_dir}/last-run.log"

exec > >(tee "${LAST_LOG}" "${LOG_FILE}") 2>&1

echo "===== $(date '+%Y-%m-%d %H:%M:%S %Z') ====="
echo "Host:           $(hostname)"
echo "Instance:       ${instance_name}"
echo "Script dir:     ${SCRIPT_DIR}"
echo "Containers dir: ${containers_dir}"
echo "Backup dir:     ${backup_dir}"
echo

function cleanup_dumps {
    echo "Cleaning up dumps folder ${dumps_dir}"
    # Remove stale *.tmp dumps left by an interrupted previous run.
    shopt -s nullglob dotglob
    local stale_tmp=( "${dumps_dir}"/.tmp-*.sql*.gz )
    shopt -u nullglob dotglob
    for f in "${stale_tmp[@]:-}"; do
        [ -n "$f" ] && { echo "Removing stale temp dump: ${f}"; rm -f "$f"; }
    done

    # Sort by mtime (newest first) — robust against any filename format,
    # including SERVER_NAME containing '_' or other separators.
    shopt -s nullglob
    local dumps=( "${dumps_dir}"/*.sql*.gz )
    shopt -u nullglob
    local count=${#dumps[@]}
    echo "Found ${count} dump(s), last ${dumps_to_keep} will be kept"
    if [ "$count" -gt "$dumps_to_keep" ]; then
        # ls -1t: newest first. tail -n +N keeps from Nth onward → removes oldest.
        while IFS= read -r f; do
            echo "Removing dump file: ${f}"
            rm -f "$f"
        done < <(ls -1t "${dumps[@]}" | tail -n +$((dumps_to_keep + 1)))
    fi
}

function cleanup_logs {
    echo ">> Cleaning up old logs (keep ${logs_to_keep})"
    mapfile -t OLD_LOGS < <(find "${LOG_DIR}" -maxdepth 1 -name 'backup-*.log' \
        | sort | head -n -"${logs_to_keep}")
    for f in "${OLD_LOGS[@]:-}"; do
        [ -n "$f" ] && { echo "   rm $f"; rm -f "$f"; }
    done
}

function show_info {
    echo
    echo "> Making backup of ${instance_name}..."
    echo "Source:      ${containers_dir}"
    echo "Destination: ${dest_dir}"
}

function prepare_backup {
    dest_dir="${backup_dir}/${instance_name}/"
    mkdir -p "${dest_dir}"
    show_info
}

function backup_docker_compose {
    echo "Copying docker compose files & restore script"
    local compose_file=""
    for f in docker-compose.yml docker-compose.yaml compose.yml compose.yaml; do
        if [ -f "${containers_dir}/${f}" ]; then
            compose_file="${f}"
            break
        fi
    done
    if [ -n "$compose_file" ]; then
        cp --preserve=timestamps "${containers_dir}/${compose_file}" "${dest_dir}"
    else
        echo "WARNING: docker-compose file not found in ${containers_dir}"
    fi
    # Back up the exact .env that was loaded above. If containers_dir is
    # overridden, its .env may be a different file; copying CONFIG_ENV keeps
    # the backup consistent with the credentials/paths used by this script.
    if [ -f "${CONFIG_ENV}" ]; then
        cp --preserve=mode,timestamps "${CONFIG_ENV}" "${dest_dir}/.env"
        chmod 600 "${dest_dir}/.env"
    else
        echo "WARNING: .env not found in ${CONFIG_ENV}"
    fi
    if [ -f "${containers_dir}/app_restore.sh" ]; then
        cp --preserve=timestamps "${containers_dir}/app_restore.sh" "${dest_dir}"
    else
        echo "WARNING: app_restore.sh not found in ${containers_dir}"
    fi
}

function dump_postgresql {
    if [ "$(docker container inspect -f '{{.State.Status}}' "${DB_HOST}")" != "running" ]; then
        echo "Container: ${DB_HOST} is not running, skipping DB dump"
        return
    fi

    echo "Making dump of PostgreSQL database..."
    echo "Container: ${DB_HOST}"
    echo "Database:  ${DB_NAME}"
    echo "User:      ${DB_USER}"

    dumps_dir="${dest_dir}/db_dump/"
    mkdir -p "${dumps_dir}"

    local tmp_dump="${dumps_dir}/.tmp-${instance_name}-db_$(date '+%Y-%m-%d').sql.gz"
    local final_dump="${dumps_dir}/${instance_name}-db_$(date '+%Y-%m-%d').sql.gz"
    # Remove a half-written dump if pg_dump or the script is interrupted.
    trap 'rm -f "${tmp_dump:-}"' EXIT

    # pg_dump без полного пути: в PG16-Alpine лежит в /usr/bin,
    # в PG17-Alpine — в /usr/local/bin, в PG17-bookworm — в /usr/bin.
    # PATH найдёт нужный.
    if docker exec -e PGPASSWORD="${DB_PASSWORD}" "${DB_HOST}" \
        pg_dump --clean --if-exists -U "${DB_USER}" "${DB_NAME}" \
        | gzip > "${tmp_dump}"; then

        local size
        size=$(stat -c%s "${tmp_dump}")
        if [ "${size}" -lt 1024 ]; then
            echo "FATAL: dump size is ${size} bytes, looks broken (pg_dump failed?)"
            rm -f "${tmp_dump}"
            exit 1
        fi

        mv "${tmp_dump}" "${final_dump}"
        trap - EXIT
        echo "   dump size: ${size} bytes"
        cleanup_dumps
    else
        echo "FATAL: pg_dump failed (see error above)"
        rm -f "${tmp_dump}"
        exit 1
    fi
}

# === CHECKS ===
if [ "$(id -u)" != "0" ]; then
    echo "FATAL ERROR: root access is mandatory!"
    exit 1
fi

if ! (docker ps >/dev/null 2>&1); then
    echo "FATAL ERROR: docker daemon not running, will exit here!"
    exit 1
fi

echo "Backup script ver ${VERSION} started on $(date)"

start=$(date +%s)

# Backup the backup script itself into backup_dir (so a host restore
# can recover it even if the repo is gone). Guard: if the script is
# already sitting in backup_dir (e.g. someone runs it from there),
# skip the copy — same-file `cp` under `set -e` would kill the run.
SELF="$(realpath "$0")"
SELF_DEST="$(realpath -m "${backup_dir}")/$(basename "$SELF")"
if [ "$SELF" != "$SELF_DEST" ]; then
    cp --preserve=timestamps "$SELF" "${backup_dir}/"
else
    echo "Script already in ${backup_dir}, skipping self-copy"
fi

# === PHOTOCHEM ===
prepare_backup
dump_postgresql
backup_docker_compose

# ================================
echo Docker cleanup...
# Do not use `docker system prune`: it is host-wide and can remove resources
# belonging to other stacks. Remove only dangling images and build cache.
docker image prune -f
docker builder prune -f
# ================================

end=$(date +%s)
echo
echo "Time elapsed $((end-start)) seconds"

# === LOG CLEANUP ===
cleanup_logs

echo "Done."
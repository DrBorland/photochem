# syntax=docker/dockerfile:1
# check=skip=SecretsUsedInArgOrEnv
# NPM_PASSWORD — осознанный build-arg: нужен только в промежуточном stage
# сборки фронтенда и в итоговый образ не попадает (см. комментарий ниже).

# Префикс реестра базовых образов — зеркало Docker Hub (Nexus и т.п.):
#   DOCKER_REGISTRY_PREFIX=registry.example.local/library/
# Пусто — образы берутся с Docker Hub. Значение приходит из docker/.env
# (build-arg, см. x-app-build в docker-compose.yaml).
ARG DOCKER_REGISTRY_PREFIX=

# ===== Stage 1: фронтенд =====
FROM ${DOCKER_REGISTRY_PREFIX}node:20-alpine AS frontend-builder

ARG http_proxy
ARG https_proxy
ARG no_proxy

# Корпоративное зеркало npm (Nexus): NPM_REGISTRY — URL без кредов,
# NPM_USER/NPM_PASSWORD — read-only пользователь зеркала.
# Пустые значения — npm ходит на публичный registry.npmjs.org.
ARG NPM_REGISTRY=
ARG NPM_USER=
ARG NPM_PASSWORD=

WORKDIR /app/frontend

COPY frontend/package*.json ./
# .npmrc создаётся только в этом (промежуточном) stage и в итоговый образ
# не попадает: наружу копируется лишь каталог build/.
RUN if [ -n "${NPM_REGISTRY}" ]; then \
      { printf 'registry=%s\n' "${NPM_REGISTRY}"; \
        if [ -n "${NPM_USER}" ]; then \
          printf '%s:_auth=%s\n' \
            "$(printf '%s' "${NPM_REGISTRY}" | sed -E 's#^https?:##')" \
            "$(printf '%s:%s' "${NPM_USER}" "${NPM_PASSWORD}" | base64 | tr -d '\n')"; \
        fi; } > /root/.npmrc; \
    fi && \
    http_proxy=${http_proxy} https_proxy=${https_proxy} no_proxy=${no_proxy} \
    npm install

COPY frontend/ ./

ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION
RUN npm run build

# ===== Stage 2: рантайм =====
FROM ${DOCKER_REGISTRY_PREFIX}python:3.15-alpine

ARG http_proxy
ARG https_proxy
ARG no_proxy

# Необязательное зеркало пакетов Alpine (Nexus/корпоративный mirror):
#   ALPINE_MIRROR=https://nexus.example.local/repository/alpine-proxy
# Пусто — стандартные репозитории базового образа (cdn.alpinelinux.org или
# dl-cdn.alpinelinux.org — зависит от версии Alpine).
ARG ALPINE_MIRROR=

# Публичный ключ зеркала — нужен, если зеркало подписывает метаданные APKINDEX
# своим ключом (Nexus требует RSA signing key даже для proxy-репозитория):
#   ALPINE_MIRROR_KEY_NAME=key-xxxxxxxx.rsa.pub
#   ALPINE_MIRROR_KEY=<base64 от PEM публичного ключа>
# Имя файла — из настроек зеркала (в Nexus: key- + последние 8 hex sha256
# от тела приватного ключа). Ключ публичный, не секрет; приватный ключ
# хранится только в Nexus.
ARG ALPINE_MIRROR_KEY_NAME=
ARG ALPINE_MIRROR_KEY=

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/venv/bin:$PATH"

RUN if [ -n "${ALPINE_MIRROR}" ]; then \
        sed -i -E "s#^https?://[^/]+(/alpine)?/#${ALPINE_MIRROR%/}/#g" \
            /etc/apk/repositories; \
    fi && \
    if [ -n "${ALPINE_MIRROR_KEY}" ] && [ -n "${ALPINE_MIRROR_KEY_NAME}" ]; then \
        case "${ALPINE_MIRROR_KEY_NAME}" in \
            key-*.rsa.pub) ;; \
            *) echo "ALPINE_MIRROR_KEY_NAME must match key-*.rsa.pub" >&2; exit 1 ;; \
        esac; \
        printf '%s' "${ALPINE_MIRROR_KEY}" | base64 -d \
            > "/etc/apk/keys/${ALPINE_MIRROR_KEY_NAME}"; \
    fi && \
    http_proxy=${http_proxy} https_proxy=${https_proxy} no_proxy=${no_proxy} \
    apk add --no-cache \
        build-base \
        postgresql-dev \
        libffi-dev \
        jpeg-dev \
        zlib-dev \
        libxml2-dev \
        libxslt-dev \
        gettext \
        nginx \
        bash \
        tzdata \
        curl \
        su-exec \
    && rm -rf /var/cache/apk/*

RUN python -m venv /app/venv

# Устойчивость к «холодному» кэшу зеркала: большие simple-страницы PyPI могут
# отдаваться дольше стандартного таймаута pip (15 с).
ENV PIP_DEFAULT_TIMEOUT=60 \
    PIP_RETRIES=5

# Необязательное корпоративное PyPI-зеркало (Nexus), например:
#   PIP_INDEX_URL=https://user:password@nexus.example.local/repository/pypi-proxy/simple/
# Пусто — публичный pypi.org. pip читает переменную окружения PIP_INDEX_URL сам.
ARG PIP_INDEX_URL=

COPY backend/requirements.txt /app/backend/requirements.txt
RUN http_proxy=${http_proxy} https_proxy=${https_proxy} no_proxy=${no_proxy} \
    pip install --upgrade pip && \
    pip install --no-cache-dir -r /app/backend/requirements.txt && \
    pip install --no-cache-dir gunicorn

COPY backend/ /app/backend/
COPY --from=frontend-builder /app/frontend/build /app/frontend

# Переводы (.po) компилируются в образе; .mo в репозиторий не коммитим.
RUN python /app/backend/manage.py compilemessages --ignore=venv

RUN python /app/backend/manage.py collectstatic --noinput

COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/entrypoint.sh /app/entrypoint.sh
RUN chmod +x /app/entrypoint.sh

RUN mkdir -p /var/log/nginx /app/backend/media /app/backend/logs \
    && adduser -D -H -u 1000 -s /sbin/nologin app \
    && chown -R app:app /app/backend

# Метка версии, из которой собран образ. deploy.sh сравнивает её с текущей
# git-версией и пропускает пересборку, если они совпадают.
# ARG/LABEL стоят максимально поздно, чтобы смена версии не инвалидировала
# кеш предыдущих слоёв.
ARG APP_VERSION=dev
LABEL org.opencontainers.image.title="photochem" \
      org.opencontainers.image.version="$APP_VERSION"

WORKDIR /app/backend

EXPOSE 80
ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["web"]
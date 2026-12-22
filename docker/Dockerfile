# syntax=docker/dockerfile:1

# ===== Stage 1: фронтенд =====
FROM node:20-alpine AS frontend-builder

ARG http_proxy
ARG https_proxy
ARG no_proxy

WORKDIR /app/frontend

COPY frontend/package*.json ./
RUN http_proxy=${http_proxy} https_proxy=${https_proxy} no_proxy=${no_proxy} \
    npm install

COPY frontend/ ./

ARG APP_VERSION=dev
ENV VITE_APP_VERSION=$APP_VERSION
RUN npm run build

# ===== Stage 2: рантайм =====
FROM python:3.15-alpine

ARG http_proxy
ARG https_proxy
ARG no_proxy

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/venv/bin:$PATH"

RUN http_proxy=${http_proxy} https_proxy=${https_proxy} no_proxy=${no_proxy} \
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
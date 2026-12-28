# Photochem — analog photography toolkit

**English** | [Русский](README.ru.md)

> A self-hosted web app for film photographers who develop their own film.

## Contents

- [About](#about)
- [Features](#features)
- [Internationalization (RU/EN)](#internationalization-ruen)
- [Tech stack](#tech-stack)
- [Docker deployment](#docker-deployment)
  - [Layout](#layout)
  - [Services](#services)
  - [First run](#first-run)
  - [Image build: proxy and mirrors](#image-build-proxy-and-mirrors)
- [Updating](#updating)
- [Backup and restore](#backup-and-restore)
  - [backup.sh](#backupsh)
  - [app_restore.sh](#app_restoresh)
  - [Backup/restore variables](#backuprestore-variables)
- [Environment variables](#environment-variables)
- [Important notes](#important-notes)
- [Scan catalog numbering](#scan-catalog-numbering)
- [Local development](#local-development)
  - [Backend](#backend)
  - [Frontend](#frontend)
- [Email notifications: how it works](#email-notifications-how-it-works)
- [Rate limiting](#rate-limiting)
- [API (main endpoints)](#api-main-endpoints)
- [License](#license)

## About

Photochem started as a personal tool to make analog photography less tedious.
It combines a **personal recipe library**, a **multi-stage development timer**,
film/chemistry **inventory tracking**, a **scan catalog**, a set of
**calculators** and a **knowledge base** (cameras, lenses, developers, films) —
all in one place, mobile-friendly.

You can try the timer, the calculators and the in-app help **without
registration**. An account is only needed to save recipes, keep film and
chemistry inventory, track scans and receive notifications.

![Development timer](frontend/public/content/en/features/images/timer.png)

## Features

### Development timer

- A multi-stage timer for the whole process: pre-soak, developer, stop bath,
  fixer, wash, bleach, re-exposure, redeveloper, second fixer, stabilizer,
  wetting agent
- **Flexible agitation per stage**: standard (interval and duration, optional
  first/last minute), rotary, or none
- **Q10 temperature correction** right in the setup form — recalculates times
  when the solution is warmer or colder than the recipe says
- **Push/pull correction** next to it: stops and a factor per stop (1.3 / 1.4 /
  1.5) stretch or shorten only the developer stage; both corrections are
  computed from the original times, so they don't cancel each other
- Audible cues on stage transitions
- **Wake Lock** — the screen stays on during development
- Auto-advance with a configurable delay
- Save the setup as a recipe preset or as a personal preset

### Recipe library

- Personal collection of “film + developer + dilution” recipes with times for
  135 / 120 / sheet formats
- Four process types: **B&W**, **B&W reversal**, **E-6 (slide)**,
  **C-41 (negative)**
- Autocomplete from the reference: **400+ films** and **200+ developers**
- A timer preset attached to a recipe, duplication, search and filters

### Scan catalog

- A catalog of your scans tied to the physical negative archive
- Links to scans in your own cloud storage, camera and lens metadata
- Home vs. lab development
- **QR labels for sleeves (eTone format)** — printable PDF
- Catalog numbering stays contiguous: inserting or deleting an entry renumbers
  the tail automatically
- **Scan drafts**: the write-off dialog has a “create a scan draft” checkbox
  (clear it if the roll was given away); the draft shows up as a row in the
  catalog with a “Draft” badge, “Complete” opens the prefilled form, and a
  draft never takes a catalog number

### Knowledge base

The `/knowledge/cameras`, `/knowledge/lenses`, `/knowledge/developers` and
`/knowledge/films` pages hold personal cards for cameras, lenses, developers and
films. The only required field is the **name**; every card has Markdown notes,
a 1–5 rating and tags. Cameras and lenses additionally keep format, mount,
production years, condition, status (in use / borrowed / wishlist / sold / not
working), price and serial number; a lens also has type, focal lengths and
aperture. A film has ISO, colour type and film type; a developer card keeps
formulas and dilutions in its notes.

- **Lists combine history and cards.** Developers unite `Scan.developer`,
  `ScanDraft.developer`, `UserRecipe.developer_name` and cards; films also
  include `FilmStock.name`. Matching uses the normalized `name_key` (case and
  extra spaces do not matter); there are no foreign keys.
- **A card is optional.** A derived row disappears when the source record is
  fixed; a saved card lives on its own.
- **Stock badge on film cards:** film cards show the quantity/formats from
  `FilmStock` right in the list.
- **Renaming with cascade.** The form runs a dry-run and shows how many records
  will be updated: for a developer — scans, drafts, recipes and
  `ChemicalProduct.name`; for a film — scans, drafts, recipes and
  `FilmStock.name`; for cameras/lenses — scans. Replacement is exact, by
  `name_key`.
- **Merge button in the row:** when a card name is fully contained in a history
  name, the row shows a “Merge with «…»” button; the card and related records
  are renamed to the history spelling.
- **Manual merge:** the actions column has a merge button (“Merge with…”),
  which picks a second row from the list — also for names that are not nested
  (“Nikkor 85 1.8” ↔ “Nikon 85/1.8”). `POST /api/knowledge/merge/` with
  `source_name` + `target_name` renames related records and merges the cards:
  the target wins (empty fields are filled from the source, notes are appended,
  tags are combined) and the extra card is deleted.
- **Bidirectional prefill:** a new film card prefills ISO/colour/type from
  `FilmStock`; the stock form (`/films/new`) autocompletes from cards and
  prefills those fields without overwriting user edits.
- **Cameras and lenses** keep their table, filters, summary and name parsing.
- **XLSX export and import** is available in all four sections: cameras and
  lenses, developers (`Name`, `Rating`, `Tags`, `Notes`) and films (`Name`,
  `ISO`, `Color type`, `Film type`, `Rating`, `Tags`, `Notes`), with English
  headers, “Append”/“Replace all” modes and a template with drop-down lists.
- **Global references removed:** recipes and scans use personal lists via
  `/api/knowledge/suggestions/?kind=…`; the old `/api/films/` and
  `/api/developers/` no longer exist.
- Prices are stored as numbers and shown in the profile currency
  (`UserProfile.currency`); there is no conversion between currencies.

### Film inventory

- Full catalog of your film stock with a per-format breakdown
- Roll count, remaining quantity, expiry dates
- Financial accounting (cost per roll, total investment)
- Excel import/export and PDF export

### Chemistry inventory

- Catalog of your photo chemicals grouped by type
- **Two accounting modes**: volumetric (powders, concentrates) and
  resource-based (working solutions with a limited number of uses)
- Expiry dates and storage locations
- Financial accounting, PDF export, Excel import/export

### Calculators

- **Development time** from a film test strip
- **Temperature correction** (Q10) for development times
- **Volume mixer** — component volumes by dilution ratio for a target volume
- **Exposure** with reciprocity failure compensation for long exposures
- **Push/pull** — time from EI: stops = log2(EI/ISO), factor per stop 1.3 / 1.4 /
  1.5; the result can be saved straight as a recipe
- Each calculator is a separate page in the “Calculators” menu
  (`/calc/development`, `/calc/volume`, `/calc/temperature`, `/calc/exposure`,
  `/calc/pushPull`), so a link can be shared and a reload brings you back to it

### Email notifications

All emails are **off by default** and configured on the profile page:

- Film and chemistry consumption (transactional emails)
- Inventory digest: stock levels, expiry dates, a “needs attention” block
- Admin notifications: new user registration, application startup
- Welcome email for new users

Emails are HTML with a plain-text fallback; each one links to the notification
settings and can be unsubscribed in one click.

The project keeps evolving, with new features added to make analog photography
workflows easier.
The system is especially useful for photographers working with many different
films and developing materials on their own.

A detailed feature overview is available in the in-app help:
[“About the project”](frontend/public/content/en/about.md).

In the app the help lives at `/about`, and every section has its own URL
(for example, `/about/features/timer`) — you can link to an article from an
external resource, and reloading the page keeps you in the same section. Main
pages (recipes, catalog, films, chemistry, knowledge base, timer, calculators)
carry a “?” icon next to the heading that opens the matching article.

### Registration and access

- **Registration is open** by default. `REGISTRATION_ENABLED=False` closes it:
  the `/register` page explains that registration is closed, and accounts are
  created in the admin (invite mode).
- **Email confirmation** (`EMAIL_VERIFICATION_REQUIRED=True`) blocks sign-in
  until the link from the email is followed: login answers
  `403 {"code": "email_not_verified"}`, and the login form offers to resend the
  email. It is **off by default** — accounts are active immediately, email is
  optional, and the app works without SMTP.
- **Changing the address in the profile** revokes the confirmation: the address
  is saved, `email_verified_at` is cleared, and a letter goes to the new
  address. The current session is not dropped, but after signing out the login
  will require confirmation; the profile shows a banner with the status and a
  resend button. With verification off (`EMAIL_VERIFICATION_REQUIRED=False`)
  nothing is revoked — there is nothing to confirm.
- **Password reset**: `/forgot-password` → email → `/reset-password`. The link
  is one-time; after the password changes all previous sessions are dropped.
- **Changing the password in the profile**: “Security” → “Change password” →
  the current and the new password (8+ characters, Django validators) →
  `POST /api/profile/password/`. The current session and the admin sign-in stay
  alive; this is a separate action — the “Save profile changes” button does not
  touch the password.
- **An instance without SMTP stays usable**: accounts are confirmed with the
  “Confirm email manually” action in the admin or with
  `python manage.py verify_user <login>`; the confirmation and reset links are
  printed by `resend_verification` and `send_password_reset`, so they can be
  passed on by any means.
- **Two-factor authentication (TOTP)** is enabled in the profile: password
  sign-in plus a code from an authenticator app (Google Authenticator, Aegis,
  1Password, iOS Passwords; RFC 6238, 6 digits, 30 s step). The profile shows a
  QR code and the secret, and after confirming with a code hands out 8
  one-time recovery codes (only their SHA-256 hashes are stored). Sign-in has
  two steps: with TOTP enabled `/api/token/` answers
  `{"otp_required": true, "challenge": "..."}` (the challenge lives 5 minutes),
  and `POST /api/token/totp/` issues the tokens after checking the code or a
  recovery code. Lost phone: a recovery code, the “Reset TOTP” action in the
  admin, or `python manage.py totp_reset <login>`. The same code is requested
  when signing in to the Django admin (`/admin/login/`) if TOTP is enabled for
  that staff user; by default the protection is off and the admin sign-in
  stays single-step. `TOTP_ENABLED=False` turns the second factor off for the
  whole instance (secrets are kept).
- **One browser session shared with the admin (SSO).** Signing in to the app
  also opens the Django session: a staff user reaches `/admin/` without typing
  the password again, while signing in to the admin as another user or signing
  out of it immediately ends app access (`401`, the frontend re-syncs with the
  session). The other way round: after signing in to `/admin/` the app gets
  its tokens without a password via `POST /api/token/session/` (active
  session); `GET /api/session-state/` is a cheap identity check used when a
  tab regains focus. `POST /api/LogoutUser/` closes the admin session too.
  A JWT is accepted only while a session of the same user is active — so after
  upgrading you have to sign in once more, and third-party scripts that send a
  bare JWT without browser cookies will no longer be accepted. Behind an HTTPS
  proxy set `DJANGO_SESSION_COOKIE_SECURE=True` and
  `DJANGO_CSRF_COOKIE_SECURE=True`.
- Instance state (flags, SMTP, number of unconfirmed accounts, TOTP accounts):
  `python manage.py auth_status`.
- Tokens are stored as SHA-256 hashes only, are one-time and expiring; the link
  keeps the token in the fragment (`#token=...`), so it never reaches access
  logs or the `Referer` header.

## Internationalization (RU/EN)

The interface is fully bilingual: **Russian** and **English**. The switch is in
the navbar and on the profile page; the choice is stored in
`UserProfile.language` (so API errors, emails and dashboards follow it) and in
`localStorage` for anonymous visitors.

Backend messages, validation errors, emails and dashboard labels follow the
user's language: Django i18n (`LocaleMiddleware`, `UserLanguageMiddleware`,
`LanguageAwareJWTAuthentication`, `gettext` in serializers, views and Celery
tasks). `.mo` files are built when the image is built (`compilemessages`); on
Windows run `python backend/tools/compile_po.py`. The in-app help switches with
the interface too and keeps the current section open.

The source msgids are Russian (`LANGUAGE_CODE = 'ru'`); English translations
live in `backend/locale/en/LC_MESSAGES/django.po`. After adding or changing
`_('...')` / `{% translate %}`:

1. `python backend/tools/check_translations.py` — reports untranslated, empty
   and fuzzy entries (the same check runs in `manage.py test`);
2. in Docker (GNU gettext is available there) refresh the catalog, mounting
   `backend` so the changes stay on the host:
   `docker compose -f docker/docker-compose.yaml run --rm --no-deps -v "${PWD}/backend:/app/backend" photochem python manage.py makemessages -l en`,
   translate the new strings and run `python backend/tools/compile_po.py`
   (or `compilemessages` inside the container).

The language list lives in two places: `backend/photochem_backend/core/languages.py`
and `frontend/src/i18n/languages.js`. To add, for example, Spanish: add the
code to both lists, create `frontend/src/i18n/locales/es/*.json`,
`backend/locale/es/LC_MESSAGES/django.po`, help pages in
`frontend/public/content/es/` and, if needed, a translation column/row for
editable reference data (`ChemicalType`). Help URLs and language detection pick
up the new code automatically.

Excel **headers and template text are always English** — a fixed file format
independent of the interface language. Import accepts this canonical set
(`COLUMN_MAP` / `*_ALIASES`).

Currency is a profile setting (`RUB`, `USD`, `EUR`): it is used for display
only; stored prices are not converted when the currency changes.

## Tech stack

- **Backend:** Python 3.15, Django 6.1, Django REST Framework, SimpleJWT,
  Celery, PostgreSQL 17, Redis
- **Frontend:** React 19, Bootstrap 5, Vite, Vitest
- **Infrastructure:** Docker Compose, Nginx, Gunicorn

---



## Docker deployment

### Requirements

- Docker and Docker Compose (https://docs.docker.com/engine/install/)
- Git
- A Linux host (recommended; Windows/WSL works but is not tested in production)

### Layout

The `docker/` directory holds everything container-related:

```text
docker/
├── Dockerfile               # multi-stage: node (Vite build) + python (runtime)
├── docker-compose.yaml      # 5 services
├── entrypoint.sh            # shared entrypoint for web/worker/beat
├── nginx.conf               # nginx config inside the container
├── backup.sh                # database and config backup (v3.4)
├── app_restore.sh           # restore from a backup
├── .env.example             # environment template
├── data/                    # PostgreSQL and Redis bind mounts (not in git)
└── logs/                    # log bind mounts (not in git)
```

### Services

| Service | Purpose |
| --- | --- |
| `db` | PostgreSQL 17 |
| `photochem` | Web app: nginx + gunicorn + Django |
| `celery-worker` | Asynchronous tasks |
| `celery-beat` | Periodic stock digest schedule check |
| `photochem-redis` | Redis: Celery broker, cache, sessions |

All services share the `photochem_network`. Only the `photochem` port is exposed
to the host (default `8082:80`).

### First run

```bash
git clone https://github.com/DrBorland/photochem.git /opt/stacks/photochem
cd /opt/stacks/photochem

cp docker/.env.example docker/.env
nano docker/.env         # fill in real values (see below)

chmod +x deploy.sh
./deploy.sh develop
```

What `deploy.sh` does:

`git fetch && git checkout <branch> && git pull --ff-only`

`docker compose build` (image build, once for all services)

`docker compose up -d --remove-orphans`

Cleanup of images older than 24h

If the git version did not change (and the working tree has no local edits),
the build step is skipped: the image is tagged with the version it was built
from, and `deploy.sh` compares that tag with the current `git describe`.
`up -d` always runs — it picks up changes in `docker/.env` and starts stopped
containers.

### Image build: proxy and mirrors

Optional settings that only apply to `docker compose build`. Empty = public
sources: Docker Hub, registry.npmjs.org, PyPI and the Alpine CDN. There is no
proxy or mirror in the container runtime (deliberate: the image is built in a
corporate network and deployed anywhere). CI builds (GitHub Actions) leave
these variables unset.

| Variable | Purpose |
| --- | --- |
| `http_proxy`, `https_proxy`, `no_proxy` | HTTP proxy for downloading base images and packages during the build |
| `DOCKER_REGISTRY_PREFIX` | Base image registry prefix — a Docker Hub mirror (`…/library/`); private mirrors need `docker login` |
| `NPM_REGISTRY`, `NPM_USER`, `NPM_PASSWORD` | npm mirror and read-only credentials; used only in the intermediate frontend build stage and never reach the final image |
| `PIP_INDEX_URL` | PyPI mirror (credentials may be part of the URL) |
| `ALPINE_MIRROR` | apk package mirror; URL up to the root of the Alpine repository |
| `ALPINE_MIRROR_KEY_NAME`, `ALPINE_MIRROR_KEY` | Mirror public key: file name `key-<hash>.rsa.pub` and the PEM key in base64 |

`ALPINE_MIRROR_KEY_NAME`/`ALPINE_MIRROR_KEY` are needed when the mirror signs
metadata with its own key: Nexus requires an RSA signing key (PKCS#8 PEM) even
for an Alpine proxy repository and re-signs `APKINDEX` with it. The public key
is placed into the image at `/etc/apk/keys/` under the exact file name from the
repository settings (in Nexus: `key-` + the last 8 hex chars of sha256 over the
private key body); the private key stays in Nexus only and never goes into
`.env` or the repo. Signatures of the `.apk` files themselves are still
verified with the Alpine keys from the base image. The Alpine repository format
requires Nexus Repository 3.93+, and apk must access the mirror anonymously.

npm passwords and credentials in `PIP_INDEX_URL` are passed as build args: they
never reach the final image, but are visible to the local build cache — use a
read-only mirror user.

To check that the apk mirror is actually used: `docker run --rm --entrypoint
cat photochem /etc/apk/repositories` should list the mirror URLs; during
`docker compose build --progress=plain` apk prints `fetch <URL>` lines.

Example for `docker/.env` (detailed comments live in `docker/.env.example`):

```dotenv
http_proxy=http://proxy.example.com:8080
https_proxy=http://proxy.example.com:8080
no_proxy=localhost,127.0.0.1
DOCKER_REGISTRY_PREFIX=registry.example.com/library/
NPM_REGISTRY=https://nexus.example.com/repository/npm-proxy/
NPM_USER=readonly
NPM_PASSWORD=secret
PIP_INDEX_URL=https://user:secret@nexus.example.com/repository/pypi-proxy/simple/
ALPINE_MIRROR=https://nexus.example.com/repository/alpine-proxy
ALPINE_MIRROR_KEY_NAME=key-a1b2c3d4.rsa.pub
ALPINE_MIRROR_KEY=LS0tLS1CRUdJTiBQVUJMSUMgS0VZ...
```

If a value contains credentials or special characters (`$`, `#`), wrap it in
single quotes: `VAR='...'`.

`APP_VERSION` from `deploy.sh` is passed into the Docker build and ends up in
the frontend footer as `VITE_APP_VERSION` and in the image label
`org.opencontainers.image.version` — that is how the deploy script decides
whether a rebuild is needed.

## Updating

```bash

./deploy.sh develop    # or ./deploy.sh main

```

One command. Build, migrations (through the entrypoint), restart.


## Backup and restore

`docker/` contains two separate scripts:

- `backup.sh` — dumps PostgreSQL and stores the configs next to the dump;
- `app_restore.sh` — restores the database from the latest dump.

Both scripts run as `root` and use `docker/.env`.

### backup.sh

```bash
cd docker
sudo ./backup.sh
```

What goes into a backup:

- `db_dump/<SERVER_NAME>-db_YYYY-MM-DD.sql.gz` — compressed PostgreSQL dump;
- `docker-compose.yaml`;
- `.env` (a copy with `600` permissions, because it holds passwords and the
  JWT secret);
- `app_restore.sh`;
- backup script logs.

Structure:

```text
<backup_dir>/
├── last-run.log
├── logs/
└── <SERVER_NAME>/
    ├── .env
    ├── docker-compose.yaml
    ├── app_restore.sh
    └── db_dump/
        └── <SERVER_NAME>-db_YYYY-MM-DD.sql.gz
```

By default `backup_dir=docker/backup` (relative to the script directory).
The script keeps the last `dumps_to_keep` dumps and `logs_to_keep` logs.
Incomplete `.tmp-*` dumps are removed on the next run. The Docker cleanup
after a backup is limited to dangling images and the build cache — containers
and networks of other stacks are not touched.


### app_restore.sh

The script looks for the latest `*.sql.gz` in this order:

1. the path passed as an argument;
2. `BACKUP_DIR` from the environment;
3. `backup_dir` from `docker/.env`;
4. the directory where `app_restore.sh` itself lives.

Both layout variants are supported: `<backup_dir>/db_dump/` and
`<backup_dir>/<SERVER_NAME>/db_dump/`. So restore works with the old layout
and with the current `backup.sh` structure.

If the database is empty (a new host or a test database), you can restore only
the database and not start the app:

```bash
cd docker
sudo ./app_restore.sh --no-start
```

If the database already has tables, the script refuses to run without
`--force`. To replace an existing database:

```bash
sudo ./app_restore.sh --force
```

`--force` drops the existing database (`DROP DATABASE ... WITH (FORCE)`) and
creates it anew, then loads the dump. This is a **destructive operation**:
take a fresh backup first. Active connections are terminated; PostgreSQL 13+
is required (the project uses PG17).

You can point the script at a backup directory explicitly:

```bash
sudo ./app_restore.sh /backup/photochem/photochem --force
```

### Backup/restore variables

In `docker/.env` (see `docker/.env.example`):

```dotenv
containers_dir=.
backup_dir=./backup

dumps_to_keep=3
logs_to_keep=14
```

`backup_dir` is used both for creating and for restoring. If it is not set,
`backup.sh` writes to `docker/backup/`, while `app_restore.sh` looks for a dump
in the script directory and in `./backup/<SERVER_NAME>/db_dump/`. Relative
paths are resolved from the script directory.


## Environment variables

`docker/.env` is created from `docker/.env.example` on every host separately
and is never committed to git. The base template:

```dotenv
# Database
DB_HOST=photochem-db
DB_PORT=5432
DB_NAME=photochem
DB_USER=photochem
DB_PASSWORD=change_me

# Application
DEBUG=False
TIME_ZONE=Europe/Moscow
APP_ADDRESS=localhost
APP_PORT=

# Public links in emails:
# by default APP_SCHEME://APP_ADDRESS[:APP_PORT], SITE_URL can be set explicitly
# APP_SCHEME=https
# SITE_URL=https://photochem.example.com
SERVER_NAME=photochem

# Security
JWT_SECRET=change_me_to_long_random_string

# Superuser (created on migrate)
SUPERUSER_USERNAME=admin
SUPERUSER_PWD=change_me

# Redis
REDIS_URL=redis://photochem-redis:6379/0

# Email (SMTP)
EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend
# EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
# EMAIL_HOST=smtp.example.com
# EMAIL_PORT=465
# EMAIL_HOST_USER=noreply@example.com
# EMAIL_HOST_PASSWORD=
# EMAIL_USE_TLS=False
# EMAIL_USE_SSL=True
# SMTP connection timeout, seconds
EMAIL_TIMEOUT=10
DEFAULT_FROM_EMAIL=photochem@localhost
ADMIN_EMAIL=

# Registration and access
REGISTRATION_ENABLED=True
# Email confirmation: off by default (works without SMTP too)
EMAIL_VERIFICATION_REQUIRED=False
EMAIL_VERIFICATION_TIMEOUT_HOURS=48
PASSWORD_RESET_TIMEOUT_HOURS=2

# Two-factor authentication (TOTP): instance-wide switch and QR issuer name
TOTP_ENABLED=True
TOTP_ISSUER=Photochem

```

Proxy and mirror settings for the image build (optional) are described in
[Image build: proxy and mirrors](#image-build-proxy-and-mirrors).

## Important notes

`DB_HOST` is used as the container name of the database service — do not use
`localhost`, use the container name (`photochem-db`).

`REDIS_URL` is also a container name (`photochem-redis`), not `localhost`.

`EMAIL_BACKEND=console` (default) prints emails into the container logs.
For real delivery, uncomment the SMTP variant and fill in
`EMAIL_HOST`/`EMAIL_PORT`/`EMAIL_HOST_USER`/`EMAIL_HOST_PASSWORD`.

`ADMIN_EMAIL` — who receives admin notifications. Several comma-separated
addresses are allowed. Empty = notifications are not sent.

`SITE_URL` — the base for links in emails. If unset, it is built from
`APP_SCHEME` + `APP_ADDRESS` + `APP_PORT` (`http` with `DEBUG=True`, `https`
with `DEBUG=False`). In production, set it explicitly if the app is reachable
via a non-standard domain or port.

`SERVER_NAME` — the instance name in the startup email and in backup file names
(handy to tell prod/test/home apart).

## Scan catalog numbering

`catalog_number` is the sleeve number in the physical catalog: contiguous
(1..n without gaps), ordered by `(scan_date, id)` chronology.

- a new entry takes its chronological position, the following sleeve numbers
  shift by one;
- deleting an entry closes the gap;
- changing the date moves the sleeve to a new position.

Only the tail of the catalog is rewritten (from the changed position to the
end), not every row. Uniqueness of `(user, catalog_number)` is declared
`DEFERRABLE INITIALLY DEFERRED`, so a range shift is a single `UPDATE` (see
`backend/scans/numbering.py`); on SQLite, which is used in tests, Django does
not create such a constraint.

`POST/PUT/DELETE /api/scans/...` responses include
`"renumbered": {"from": 47, "to": 312}` — which numbers shifted. The UI shows
a warning and a reprint button for exactly that range; the labels endpoint
accepts `?from=47&to=312`.


## Local development

### Requirements

- Python 3.15+
- Node.js 20+
- PostgreSQL 17+
- Redis 7+ (can be run with
  `docker run -d --name redis-dev -p 6379:6379 redis`)

### Backend

Create `backend/photochem_backend/.env` (or `backend/.env` — wherever you
like; `settings.py` looks in `backend/photochem_backend/.env` by default):

```dotenv
DB_HOST=localhost
DB_PORT=5432
DB_USER=photochem
DB_PASSWORD=your_password
DB_NAME=photochem

SUPERUSER_USERNAME=admin
SUPERUSER_PWD=your_admin_password

APP_ADDRESS=127.0.0.1
APP_PORT=8001

JWT_SECRET=generate_with_openssl_rand_hex_32

REDIS_URL=redis://localhost:6379/0

EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend
DEFAULT_FROM_EMAIL=photochem@localhost
ADMIN_EMAIL=admin@example.com
```

Create a venv and install dependencies:

```bash
cd backend
python -m venv venv
source venv/bin/activate          # Linux/macOS
venv\Scripts\activate             # Windows
pip install -r requirements.txt
```

#### Migrations and running

```bash
python manage.py makemigrations   # only when the models changed
python manage.py migrate
python manage.py runserver 0.0.0.0:8001
```

#### Tests

```bash
python manage.py test
```

By default the tests use `settings_test`: SQLite in-memory, LocMemCache and a
locmem email backend, so PostgreSQL and Redis are not required. To run against
PostgreSQL, set the settings explicitly:

```bash
DJANGO_SETTINGS_MODULE=photochem_backend.settings python manage.py test
```

The database role then needs the `CREATEDB` privilege.


#### Celery worker

In a separate terminal (venv activated):

```bash
cd backend

# Linux
celery -A photochem_backend worker -l info

# Windows
celery -A photochem_backend worker -l info -P solo
```

For periodic tasks, one more terminal:

```bash
celery -A photochem_backend beat -l info
```

Celery is only needed for asynchronous email delivery and background
processing (for example, scheduled digest delivery). In development you can
skip it: emails will be sent synchronously from the web process (tasks queued
through `.delay()` will simply pile up in Redis if no worker is running).

### Frontend

Node.js 20+.

```bash
cd frontend
npm i
npm run dev        # Vite, http://localhost:3000
```

`npm start` is an alias for `npm run dev`.

Vite proxies `/api/*` to `http://localhost:8001` — see `server.proxy` in
`frontend/vite.config.js`.

Log in with `SUPERUSER_USERNAME` / `SUPERUSER_PWD` from `.env`.

#### Scripts

```bash
npm run dev        # Vite dev server (port 3000)
npm run build      # production build into frontend/build/
npm run preview    # preview the built build/ locally
npm test           # Vitest (unit tests)
npm run test:watch # Vitest in watch mode
npm run lint       # ESLint
```

Configuration notes:

- Vite compiles JSX from `.js` files (a CRA legacy) — configured in
  `vite.config.js`;
- assets go to `build/static/...`, so the Dockerfile and nginx keep working
  unchanged;
- `VITE_APP_VERSION` is a build-time variable; the Dockerfile receives it from
  the `APP_VERSION` build-arg (`deploy.sh` → compose → Dockerfile).

#### Help screenshots

Screenshots in the help pages (`frontend/public/content/{ru,en}/features/images`)
are taken by `frontend/scripts/screenshots.mjs`. It pulls no dependencies: it
drives the Chrome already installed on the machine over the DevTools Protocol
using Node 20+ built-in `fetch` and `WebSocket`.

```bash
node frontend/scripts/screenshots.mjs --only films   # a subset of shots
node frontend/scripts/screenshots.mjs --lang en      # English captions
node frontend/scripts/screenshots.mjs --help         # every option
```

How to mint the token (no password, nothing is written to the database), what
the spec steps can do and which shots still need manual setup — see
`frontend/scripts/README.md`. The script never reaches the container image
(`.dockerignore`).


## Email notifications: how it works

Emails are built with Django `EmailMultiAlternatives`: a plain-text version
plus HTML with inline CSS (table layout, 600–640 px, a footer with a link to
the settings). Events are Celery tasks (`.delay()`), so a running
`celery-worker` is required for real delivery; the periodic digest schedule
check (`check_digests`) is triggered by `celery-beat` every 15 minutes.
Without a worker the tasks stay in Redis.

### User settings

Settings live at `/profile#notifications`. All emails are off by default: the
master switch `enable_all_notifications` is enabled first, then the individual
flags. The digest time is set in the user's time zone (`profile.timezone`); if
it is missing or invalid, `TIME_ZONE` from `.env` is used.

Main `NotificationSettings` fields:

- `notify_film_spent`, `notify_chemical_spent` — transactional emails;
- `digest_enabled` — the combined stock digest;
- `digest_frequency` — `daily` or `weekly` (default `weekly`);
- `digest_time`, `digest_weekday` — local time and weekday;
- `digest_include_films`, `digest_include_chemicals`,
  `digest_include_value`, `digest_include_attention` — digest contents;
- `notify_new_users`, `notify_startup` — admin notifications.

### What is sent and when

- **Film write-off** (`notify_film_spent`) — right after a roll is consumed
  (`use_one`), if the master switch and the flag are on. The email shows the
  remaining quantity and the expiry date.
- **Chemistry write-off** (`notify_chemical_spent`) — right after volume or
  resource is consumed. A separate flag, not tied to the digest.
- **Stock digest** (`check_digests` → `send_digest_task`) — a single email
  with a summary: film and chemistry counts, stock value, stock tables and a
  separate “Needs attention” block (low stock, expired, expiring soon). The
  digest is not sent if the user has neither film nor chemistry. Repeated
  sending for the same day/week is blocked by the `digest_last_sent_at` field.
- **Welcome email** — once after registration, if the user has an email. This
  is onboarding and does **not** depend on `NotificationSettings`.
- **New user (to admins)** — the `post_save` signal queues
  `notify_new_user_task`; the email goes to staff users with the master switch
  and `notify_new_users` enabled.
- **Application startup (to admins)** — from the web process only
  (gunicorn/runserver, not from migrate/celery). Repeated sending within 120
  seconds is blocked via the Redis cache. Requires the `notify_startup` flag.

### Who receives emails

- User emails go to `user.email`; if the email is empty, the event is skipped.
- Admin emails go to every `is_staff=True` user with the master switch and the
  flag enabled. If there are no such recipients, `ADMIN_EMAIL` from `.env` is
  used (comma-separated). If that is empty too, the email is not sent.
- The email footer links to notification management
  (`/profile#notifications`); the digest also adds a `List-Unsubscribe` header.
  Links are built from `SITE_URL`.


### SMTP

By default `EMAIL_BACKEND=console` — emails are printed into the container logs
(handy in development). For real delivery, uncomment the SMTP variant and fill
in `EMAIL_*` in `.env`. Example for Yandex Mail:

```dotenv
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp.yandex.ru
EMAIL_PORT=465
EMAIL_HOST_USER=photochem@yandex.ru
EMAIL_HOST_PASSWORD=<app_password>    # an app password, not the account password
EMAIL_USE_SSL=True
EMAIL_USE_TLS=False
DEFAULT_FROM_EMAIL=photochem@yandex.ru
```

`DEFAULT_FROM_EMAIL` is the sender; `ADMIN_EMAIL` is the recipient of admin
emails. `EMAIL_TIMEOUT` defaults to 10 seconds.

Check via the API:

```text
POST /api/notification-settings/test-email/
Authorization: Bearer <access>
```

→ an email is sent to the current user's `user.email`. If no email is set, the
endpoint returns 400 asking to fill in the profile.

If the Celery worker is not running, emails are not delivered: tasks wait in
Redis and run once the worker starts. Periodic digests additionally need
`celery-beat`.

## Rate limiting

DRF throttling is enabled globally (`REST_FRAMEWORK` in
`backend/photochem_backend/settings.py`):

| Scope | Limit | Applies to |
|---|---|---|
| `anon` | 60/hour per IP | unauthenticated requests |
| `user` | 10 000/day | requests of an authenticated user |
| `login` | 5/min per IP | `POST /api/token/` — brute-force protection |
| `register` | 10/hour per IP | `POST /api/register/` — mass registration protection |

`login` and `register` are attached to their views via `ScopedRateThrottle` and
replace the default throttles (DRF does not merge a view's `throttle_classes`
with `DEFAULT_THROTTLE_CLASSES`). Going over a limit returns `429 Too Many
Requests` with `Retry-After`; the frontend shows a “too many attempts” message.

Counters live in `CACHES['default']` (Redis). That cache has
`IGNORE_EXCEPTIONS=True`, so a Redis outage does not raise errors but disables
the limits (fail-open) — a deliberate trade-off: Redis being down must not
block sign-in.

In tests (`settings_test.py`) the limits are disabled (`rate=None`), otherwise
counters of the shared LocMem cache would leak between tests;
`LoginThrottleTests` / `RegisterThrottleTests` enable the scope they need.

If a limit is exhausted anyway, the app looks broken: the server is up but
**every** request returns `429` and no data arrives. Counters can be reset
without restarting the server:

```bash
cd backend
python manage.py reset_throttle
```

Where the overrun comes from during development: running the suite with the
production settings (`DJANGO_SETTINGS_MODULE=photochem_backend.settings python
manage.py test`, PostgreSQL + Redis) charges the limits to real users — test
users get the same `pk` as the real ones. That is why `manage.py test` defaults
to `settings_test`, and `settings.py` now forces a local cache (LocMemCache)
whenever `test` is among the arguments, leaving the production Redis untouched.

## API (main endpoints)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/token/` | Get a JWT (access in JSON, refresh in an HttpOnly cookie); opens the browser session for `/admin/` |
| POST | `/api/token/totp/` | Second sign-in step: the authenticator code (or a recovery code) |
| POST | `/api/token/session/` | Get a JWT from the active Django session (single sign-on from `/admin/`) |
| GET | `/api/session-state/` | Who is in the browser's Django session right now (checked when returning to a tab) |
| POST | `/api/token/refresh/` | Refresh the access token from the cookie |
| POST | `/api/register/` | Registration (with confirmation on — `201 {"detail": "check_email"}`) |
| GET | `/api/auth-config/` | Login mode: whether registration is open and email is required |
| POST | `/api/verify-email/` | Confirm the email with the token from the letter |
| POST | `/api/resend-verification/` | Send the confirmation email again |
| POST | `/api/password-reset/` | Request a password reset link |
| POST | `/api/password-reset/confirm/` | Set a new password from the link |
| POST | `/api/LogoutUser/` | Sign out (clears the cookie, outstanding tokens and the admin session) |
| GET/PUT | `/api/profile/` | User profile |
| POST | `/api/profile/password/` | Change the password (current + new; session stays alive) |
| GET/PUT | `/api/notification-settings/` | Notification settings |
| POST | `/api/notification-settings/test-email/` | Test email |
| — | `/api/scans/*` | Scan catalog: entries and drafts in one list (`kind`: `scan`/`draft`), multi-select filters |
| GET | `/api/scans/filter_options/` | Catalog filter values (scans + drafts) and `catalog_count` |
| GET | `/api/scans/export-labels/file/?from=&to=` | PDF labels (current filter or a number range; drafts excluded) |
| POST | `/api/scans/rename_value/` | Replace a camera/lens name inside scans (`dry_run` — count only) |
| — | `/api/materials/*` | Films, chemicals, types, usage tracking |
| — | `/api/knowledge/*` | Knowledge base: camera, lens, developer and film cards, overview, suggestions, rename |
| — | `/api/recipes/*`, `/api/timer-presets/*` | Recipes and timer presets |
| — | `/admin/` | Django admin (Jazzmin) |

## License

[MIT](LICENSE) © 2026 Vladimir Posadov

The project can be freely used, modified and distributed as long as the
attribution notice is kept.


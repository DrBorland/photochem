# Веб-приложение «Фотохимия»

**Русский** | [English](README.md)

## Содержание

- [О проекте](#о-проекте)
- [Возможности](#возможности)
- [Языки интерфейса (RU/EN)](#языки-интерфейса-ruen)
- [Стек технологий](#стек-технологий)
- [Развёртывание через Docker](#развёртывание-через-docker)
  - [Структура](#структура)
  - [Сервисы](#сервисы)
  - [Первый запуск](#первый-запуск)
  - [Сборка образа: прокси и зеркала](#сборка-образа-прокси-и-зеркала)
- [Обновление](#обновление)
- [Резервное копирование и восстановление](#резервное-копирование-и-восстановление)
  - [backup.sh](#backupsh)
  - [app_restore.sh](#app_restoresh)
  - [Переменные backup/restore](#переменные-backuprestore)
- [Переменные окружения](#переменные-окружения)
- [Важные моменты](#важные-моменты)
- [Нумерация каталога сканов](#нумерация-каталога-сканов)
- [Самостоятельная разработка](#самостоятельная-разработка)
  - [Backend](#backend)
  - [Frontend](#frontend)
- [Уведомления (email): как это работает](#уведомления-email-как-это-работает)
- [Лимиты частоты запросов (rate limiting)](#лимиты-частоты-запросов-rate-limiting)
- [API (основные эндпоинты)](#api-основные-эндпоинты)
- [Лицензия](#лицензия)

## О проекте

Проект родился из идеи сделать для себя удобный инструмент, который облегчает
жизнь при работе с аналоговой фотографией.
Он объединяет в себе базу знаний по процессам проявки, калькуляторы,
база знаний (камеры, объективы, проявители и плёнки) и органайзер фотоплёнок для эффективного управления
материалами — всё в одном месте и удобно с телефона.

Таймер, калькуляторы и справку можно попробовать **без регистрации** — аккаунт
нужен, чтобы сохранять рецепты, вести учёт плёнок и химии, каталог сканов и
получать уведомления.

![Таймер проявки](frontend/public/content/ru/features/images/timer.png)

## Возможности

### Таймер проявки

- Многоэтапный таймер на весь процесс: предзамачивание, проявитель, стоп-ванна,
  фиксаж, промывка, отбеливание, повторная экспозиция, повторная проявка,
  второй фиксаж, стабилизатор, смачиватель
- **Гибкая агитация для каждого этапа**: стандартная (интервал и длительность,
  опционально первая и последняя), ротационная, без агитации
- **Температурная коррекция по Q10** прямо в форме запуска — пересчитывает
  времена, если раствор теплее или холоднее, чем в рецепте
- **Push/pull-коррекция** рядом с температурной: стопы и коэффициент на стоп
  (1.3 / 1.4 / 1.5) удлиняют или сокращают только этап проявителя; обе
  коррекции считаются от исходных времён и не «съедают» друг друга
- Звуковые сигналы при смене этапов
- **Wake Lock** — экран устройства не гаснет во время проявки
- Автопереход между этапами с настраиваемой задержкой
- Сохранение настройки в пресет рецепта или в личный пресет

### Рецепты

- Личная коллекция рецептов «плёнка + проявитель + разбавление» с временами
  для 135 / 120 / листовой
- Четыре типа процесса: **Ч/Б**, **Ч/Б обращаемый**, **E-6 (слайд)**,
  **C-41 (негатив)**
- Автодополнение из справочника: **400+ плёнок** и **200+ проявителей**
- Привязка пресета таймера к рецепту, дублирование, поиск и фильтры

### Каталог сканов

- Каталог сканов, привязанный к физическому архиву негативов
- Ссылки на сканы в своём облаке, метаданные камеры и объективов
- Домашняя и лабораторная проявка
- **QR-этикетки для сливеров (формат eTone)** — PDF для печати
- Нумерация каталога остаётся непрерывной: вставка или удаление записи
  пересчитывает хвост автоматически
- **Черновики сканов**: в окне списания есть галочка «создать черновик»
  (снимите её, если плёнку подарили); черновик показывается строкой в каталоге
  с пометкой «Черновик», «Оформить» открывает предзаполненную форму, номер
  листа черновик не занимает
### База знаний

Разделы `/knowledge/cameras`, `/knowledge/lenses`, `/knowledge/developers` и
`/knowledge/films` — личные карточки камер, объективов, проявителей и плёнок.
Единственное обязательное поле — **название**; у всех карточек есть заметки
(Markdown), рейтинг 1–5 и теги. Камеры и объективы дополнительно хранят
формат, байонет, годы выпуска, состояние, статус (в работе / взято на тест /
хотелка / продано / не работает), цену и серийный номер; у объектива — тип,
фокусные и диафрагму. У плёнки есть ISO, цветность и тип, у проявителя —
свободные заметки (рецепт и разведения удобно держать там).

- **Списки собираются из истории и карточек.** Проявители объединяют
  `Scan.developer`, `ScanDraft.developer`, `UserRecipe.developer_name` и
  карточки; плёнки — ещё и `FilmStock.name`. Совпадение — по нормализованному
  `name_key` (регистр и лишние пробелы не важны), FK нет.
- **Карточка не обязательна.** Производная строка исчезнет вместе с
  исправленной записью; сохранённая карточка живёт отдельно.
- **Склад на карточке плёнки:** у плёнки показывается бейдж остатка из
  `FilmStock` (количество и форматы), чтобы видеть запас прямо в списке.
- **Переименование с обновлением связей.** Форма делает dry-run и показывает,
  сколько записей будет обновлено: для проявителя — сканы, черновики, рецепты
  и `ChemicalProduct.name`; для плёнки — сканы, черновики, рецепты и
  `FilmStock.name`; для камер/объективов — сканы. Замена точная, по `name_key`.
- **Предложение объединения:** если название карточки целиком входит в
  название из истории, в строке появляется «Объединить с «…»»; карточка и
  связанные записи переименовываются в написание из истории.
- **Предзаполнение в обе стороны:** новая карточка плёнки подставляет
  ISO/цветность/тип из `FilmStock`; форма запаса (`/films/new`) автодополняет
  название из карточек и подставляет эти поля, не перезаписывая правки
  пользователя.
- **Камеры и объективы** сохраняют прежние возможности: таблица, фильтры,
  сводка, заполнение полей из названия.
- **Экспорт и импорт XLSX** есть во всех четырёх разделах: камеры и объективы,
  проявители (`Name`, `Rating`, `Tags`, `Notes`) и плёнки (`Name`, `ISO`,
  `Color type`, `Film type`, `Rating`, `Tags`, `Notes`); английские заголовки,
  режимы «Дополнить» и «Заменить всё», шаблон с выпадающими списками.
- **Глобальные справочники удалены:** рецепты и сканы используют личные
  списки через `/api/knowledge/suggestions/?kind=…`; старые `/api/films/` и
  `/api/developers/` больше не существуют.
- Цена хранится числом, валюта — настройка профиля (`UserProfile.currency`);
  конвертации между валютами нет.



### Учёт плёнок

- Полный каталог запаса с разбивкой по форматам
- Количество катушек, остаток, сроки годности
- Финансовый учёт (цена за катушку, общие инвестиции)
- Импорт и экспорт Excel, выгрузка в PDF

### Учёт химии

- Каталог фотохимии с группировкой по типам
- **Два режима учёта**: объёмный (порошки, концентраты) и ресурсный (рабочие
  растворы с ограниченным числом использований)
- Сроки годности и места хранения
- Финансовый учёт, выгрузка в PDF, импорт и экспорт Excel

### Калькуляторы

- **Время проявки** по тестовому фрагменту плёнки
- **Температурная коррекция** (Q10) времени проявки
- **Смешивание растворов** — объёмы компонентов по пропорции
- **Экспозиция** с компенсацией эффекта взаимности на длинных выдержках
- **Push/pull** — время по EI: стопы = log2(EI/ISO), коэффициент на стоп
  1.3 / 1.4 / 1.5; результат можно сразу сохранить рецептом
- Каждый калькулятор — отдельная страница в меню «Калькуляторы»
  (`/calc/development`, `/calc/volume`, `/calc/temperature`, `/calc/exposure`,
  `/calc/pushPull`): ссылкой можно поделиться, перезагрузка возвращает на неё же

### Уведомления (email)

Все письма **выключены по умолчанию** и настраиваются в профиле:

- Списание плёнки и химикатов (транзакционные письма)
- Дайджест запаса: остатки, сроки годности, блок «Требует внимания»
- Админские уведомления: регистрация пользователя, запуск приложения
- Welcome-письмо новому пользователю

Письма — HTML с plain-text fallback; в каждом есть ссылка на настройки
уведомлений, отписаться можно в один клик.

Проект постоянно развивается, добавляются новые функции для удобства работы
с аналоговой фотографией.
Приложение особенно полезно для фотографов, работающих с большим количеством
разных плёнок и проявляющих материалы самостоятельно.

Подробное описание функционала приложения можно посмотреть в файле справки
[«О проекте»](frontend/public/content/ru/about.md)

В приложении справка доступна по адресу `/about`, и у каждого раздела есть
свой URL (например, `/about/features/timer`) — на статью можно сослаться
с внешнего ресурса, а обновление страницы оставит вас в том же разделе.
С основных страниц (рецепты, каталог, плёнки, химия, база знаний, таймер,
калькуляторы) на нужную статью ведёт значок «?» рядом с заголовком.

### Регистрация и доступ

- **Регистрация открыта** по умолчанию. `REGISTRATION_ENABLED=False` закрывает
  её: форма на `/register` объясняет, что регистрация закрыта, а аккаунты
  создаются в админке (режим инвайтов).
- **Подтверждение email** (`EMAIL_VERIFICATION_REQUIRED=True`) не пускает в
  аккаунт до перехода по ссылке из письма: вход отвечает
  `403 {"code": "email_not_verified"}`, а форма входа предлагает отправить
  письмо ещё раз. По умолчанию **выключено** — аккаунт активен сразу, email
  необязателен, и приложение работает без SMTP.
- **Смена адреса в профиле** отзывает подтверждение: адрес сохраняется,
  `email_verified_at` сбрасывается, на новый адрес уходит письмо. Текущую
  сессию не обрываем, но после выхода вход потребует подтверждения; профиль
  показывает баннер со статусом и кнопкой повторной отправки. При выключенной
  проверке (`EMAIL_VERIFICATION_REQUIRED=False`) смена адреса ничего не
  отзывает — подтверждать нечего.
- **Восстановление пароля**: `/forgot-password` → письмо → `/reset-password`.
  Ссылка одноразовая, после смены пароля все прежние сессии сбрасываются.
- **Смена пароля в профиле**: «Безопасность» → «Изменить пароль» → текущий и
  новый пароль (от 8 символов, валидаторы Django) → `POST /api/profile/password/`.
  Текущая сессия и вход в админку сохраняются; это отдельное действие — кнопка
  «Сохранить изменения профиля» пароль не трогает.
- **Инстанс без SMTP** остаётся работоспособным: аккаунты подтверждаются
  действием «Подтвердить email вручную» в админке или командой
  `python manage.py verify_user <логин>`; ссылку подтверждения и ссылку сброса
  печатают команды `resend_verification` и `send_password_reset` — её можно
  передать пользователю любым способом.
- **Двухфакторная защита (TOTP)** включается в профиле: вход по паролю плюс
  код из приложения-аутентификатора (Google Authenticator, Aegis, 1Password,
  «Пароли» iOS; RFC 6238, 6 цифр, шаг 30 с). Профиль показывает QR и секрет,
  после подтверждения кодом выдаёт 8 одноразовых резервных кодов (в базе —
  только их SHA-256-хеши). Вход идёт в два шага: `/api/token/` при включённой
  защите отвечает `{"otp_required": true, "challenge": "..."}` (вызов живёт
  5 минут), а токены выдаёт `POST /api/token/totp/` после проверки кода или
  резервного кода. Потерянный телефон: резервный код, действие «Сбросить TOTP»
  в админке или `python manage.py totp_reset <логин>`. Тот же код спрашивается
  и при входе в Django-админку (`/admin/login/`), если TOTP включён у этого
  staff-пользователя; по умолчанию защита выключена, и вход в админку
  одношаговый. `TOTP_ENABLED=False` выключает второй фактор на инстансе
  целиком (секреты сохраняются).
- **Единая сессия браузера с админкой (SSO).** Вход в приложение открывает
  и Django-сессию: staff-пользователь попадает в `/admin/` без повторного
  пароля, а вход в админку под другим пользователем или выход из неё
  завершает доступ приложения (`401`, фронтенд пересинхронизируется по
  сессии). Обратно: после входа в `/admin/` приложение получает токены без
  пароля — `POST /api/token/session/` по активной сессии;
  `GET /api/session-state/` — дешёвая сверка личности при возврате на
  вкладку. `POST /api/LogoutUser/` закрывает и сессию админки. JWT
  принимается только при активной сессии того же пользователя, поэтому
  после обновления нужно один раз войти заново, а сторонним скриптам,
  работающим одним JWT без cookie браузера, API больше не подойдёт.
  За HTTPS-прокси включите `DJANGO_SESSION_COOKIE_SECURE=True` и
  `DJANGO_CSRF_COOKIE_SECURE=True`.
- Состояние режима (флаги, SMTP, число неподтверждённых, аккаунты с TOTP):
  `python manage.py auth_status`.
- Токены в базе — только в виде SHA-256-хеша, одноразовые, с ограниченным
  сроком; ссылка содержит токен во фрагменте (`#token=...`), поэтому он не
  попадает в access-логи и `Referer`.

## Языки интерфейса (RU/EN)

Интерфейс полностью двуязычный: **русский** и **английский**. Переключатель —
в навигационной панели и в профиле; выбор сохраняется в `UserProfile.language`
(на него опираются ошибки API, письма и дашборды) и в `localStorage` для
неавторизованных посетителей.

Сообщения бэкенда, ошибки валидации, письма и подписи дашбордов приходят на
языке пользователя: Django i18n (`LocaleMiddleware`,
`UserLanguageMiddleware`, `LanguageAwareJWTAuthentication`, `gettext` в
сериализаторах, вьюхах и Celery-задачах). `.mo` собираются при сборке образа
(`compilemessages`); на Windows — `python backend/tools/compile_po.py`.
Справка тоже переключается вместе с интерфейсом и сохраняет открытый раздел.

Исходный язык msgid — русский (`LANGUAGE_CODE = 'ru'`), английские переводы
лежат в `backend/locale/en/LC_MESSAGES/django.po`. После добавления или
изменения `_('...')` / `{% translate %}`:

1. `python backend/tools/check_translations.py` — покажет строки без перевода,
   пустые и fuzzy-записи (тот же тест выполняется в `manage.py test`);
2. в Docker (там есть GNU gettext) обновите каталог, примонтировав `backend`,
   чтобы изменения остались на хосте:
   `docker compose -f docker/docker-compose.yaml run --rm --no-deps -v "${PWD}/backend:/app/backend" photochem python manage.py makemessages -l en`,
   переведите новые строки и выполните `python backend/tools/compile_po.py`
   (или `compilemessages` в контейнере).

Список языков задаётся в двух местах: `backend/photochem_backend/core/languages.py`
и `frontend/src/i18n/languages.js`. Чтобы добавить, например, испанский:
добавьте код в оба списка, создайте `frontend/src/i18n/locales/es/*.json`,
`backend/locale/es/LC_MESSAGES/django.po`, статьи справки
`frontend/public/content/es/` и, при необходимости, колонку/строку перевода
для редактируемых справочников (`ChemicalType`). URL справки и определение
языка подхватят новый код автоматически.

В Excel-файлах **заголовки и текст шаблонов всегда английские** — это
фиксированный формат, не зависящий от языка интерфейса. Импорт принимает
этот канонический набор (`COLUMN_MAP` / `*_ALIASES`).

Валюта — настройка профиля (`RUB`, `USD`, `EUR`): она используется только
для отображения сумм, цены в БД не конвертируются при смене валюты.

## Стек технологий

- **Backend:** Python 3.15, Django 6.1, Django REST Framework, SimpleJWT,
  Celery, PostgreSQL, Redis
- **Frontend:** React 19, Bootstrap 5, Vite, Vitest
- **Инфраструктура:** Docker Compose, Nginx, Gunicorn

---

## Развёртывание через Docker

### Требования

- Docker и Docker Compose (https://docs.docker.com/engine/install/)
- Git
- Linux-хост (рекомендуется; на Windows/WSL работает, но не тестировалось в проде)

### Структура

Каталог `docker/` содержит всё, что относится к контейнеризации:

```text
docker/
├── Dockerfile               # multi-stage: node (Vite-сборка фронта) + python (рантайм)
├── docker-compose.yaml      # 5 сервисов
├── entrypoint.sh            # общий entrypoint для web/worker/beat
├── nginx.conf               # конфиг nginx внутри контейнера
├── backup.sh                # бэкап БД и конфигов (v3.4)
├── app_restore.sh           # восстановление из бэкапа
├── .env.example             # шаблон переменных окружения
├── data/                    # bind-mount PostgreSQL и Redis (не в git)
└── logs/                    # bind-mount логов (не в git)
```

### Сервисы

| Сервис | Назначение |
| --- | --- |
| `db` | PostgreSQL 17 |
| `photochem` | Web-приложение: nginx + gunicorn + Django |
| `celery-worker` | Асинхронные задачи |
| `celery-beat` | Периодическая проверка расписания дайджестов запаса |
| `photochem-redis` | Redis: брокер Celery, кэш, сессии |

Все сервисы объединены в сеть `photochem_network`. Наружу открыт только
порт `photochem` (по умолчанию `8082:80`).

### Первый запуск

```bash
git clone https://github.com/DrBorland/photochem.git /opt/stacks/photochem
cd /opt/stacks/photochem

cp docker/.env.example docker/.env
nano docker/.env         # заполнить реальные значения (см. ниже)

chmod +x deploy.sh
./deploy.sh develop
```

Скрипт `deploy.sh` делает:

`git fetch && git checkout <branch> && git pull --ff-only`

`docker compose build` (сборка образа, один раз для всех сервисов)

`docker compose up -d --remove-orphans`

Очистку образов старше 24h

Если git-версия не изменилась (и в рабочем дереве нет локальных правок),
шаг сборки пропускается: образ помечен версией, из которой он собран,
и `deploy.sh` сравнивает эту метку с текущим `git describe`. `up -d`
при этом выполняется всегда — он подхватывает изменения в `docker/.env`
и поднимает остановленные контейнеры.

### Сборка образа: прокси и зеркала

Необязательные настройки, которые действуют только при `docker compose build`.
Пусто = публичные источники: Docker Hub, registry.npmjs.org, PyPI и Alpine CDN.
В рантайме контейнера прокси и зеркал нет (это сделано специально: образ
собирается в корпоративной сети, а разворачивается где угодно). При сборке
в CI (GitHub Actions) эти переменные не задаются.

| Переменная | Назначение |
| --- | --- |
| `http_proxy`, `https_proxy`, `no_proxy` | HTTP-прокси для скачивания базовых образов и пакетов при сборке |
| `DOCKER_REGISTRY_PREFIX` | Префикс реестра базовых образов — зеркало Docker Hub (`…/library/`); для приватного зеркала нужен `docker login` |
| `NPM_REGISTRY`, `NPM_USER`, `NPM_PASSWORD` | Зеркало npm и read-only креды; используются только в промежуточном stage сборки фронтенда и в итоговый образ не попадают |
| `PIP_INDEX_URL` | Зеркало PyPI (креды можно указать в URL) |
| `ALPINE_MIRROR` | Зеркало apk-пакетов; URL до корня alpine-репозитория |
| `ALPINE_MIRROR_KEY_NAME`, `ALPINE_MIRROR_KEY` | Публичный ключ зеркала: имя файла `key-<hash>.rsa.pub` и PEM ключа в base64 |

`ALPINE_MIRROR_KEY_NAME`/`ALPINE_MIRROR_KEY` нужны, если зеркало подписывает
метаданные своим ключом: Nexus требует RSA signing key (PKCS#8 PEM) даже для
proxy-репозитория Alpine и переподписывает им `APKINDEX`. Публичный ключ
кладётся в образ в `/etc/apk/keys/` под точным именем файла из настроек
репозитория (в Nexus — `key-` + последние 8 hex sha256 от тела приватного
ключа); приватный ключ хранится только в Nexus, в `.env` и репозиторий он не
попадает. Подписи самих `.apk` по-прежнему проверяются ключами Alpine из
базового образа. Формат Alpine-репозитория есть в Nexus Repository 3.93+,
а apk должен ходить на зеркало без авторизации.

Пароли npm и креды в `PIP_INDEX_URL` передаются как build-аргументы: в
итоговый образ они не попадают, но видны локальному build-кэшу — используйте
read-only пользователя зеркала.

Проверить, что зеркало apk реально используется: `docker run --rm --entrypoint
cat photochem /etc/apk/repositories` — в строках должен быть URL зеркала; при
сборке `docker compose build --progress=plain` apk печатает `fetch <URL>`.

Пример для `docker/.env` (подробные комментарии — в `docker/.env.example`):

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

Если в значении есть креды или спецсимволы (`$`, `#`), берите его в одинарные
кавычки: `VAR='...'`.

`APP_VERSION` из `deploy.sh` передаётся в Docker build и попадает в футер
фронтенда как `VITE_APP_VERSION`, а также в метку образа
`org.opencontainers.image.version` — по ней deploy-скрипт понимает,
нужна ли пересборка.

## Обновление

```bash

./deploy.sh develop    # или ./deploy.sh main

```

Одна команда. Сборка, миграции (через entrypoint), перезапуск.

## Резервное копирование и восстановление

В `docker/` есть два отдельных скрипта:

- `backup.sh` — делает дамп PostgreSQL и складывает рядом конфиги;
- `app_restore.sh` — восстанавливает БД из последнего дампа.

Оба скрипта запускаются от `root` и используют `docker/.env`.

### backup.sh

```bash
cd docker
sudo ./backup.sh
```

Что попадает в бэкап:

- `db_dump/<SERVER_NAME>-db_YYYY-MM-DD.sql.gz` — сжатый дамп PostgreSQL;
- `docker-compose.yaml`;
- `.env` (копия с правами `600`, потому что в ней пароли и JWT-секрет);
- `app_restore.sh`;
- логи работы backup-скрипта.

Структура:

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

По умолчанию `backup_dir=docker/backup` (относительно папки скрипта).
Скрипт хранит последние `dumps_to_keep` дампов и `logs_to_keep` логов.
Незавершённые `.tmp-*` дампы удаляются при следующем запуске. Docker-очистка
после бэкапа ограничена dangling-образами и build cache — контейнеры и сети
других стеков не затрагиваются.

### app_restore.sh

Скрипт ищет последний `*.sql.gz` в таком порядке:

1. путь, переданный аргументом;
2. `BACKUP_DIR` из окружения;
3. `backup_dir` из `docker/.env`;
4. папка, где лежит сам `app_restore.sh`.

Поддерживаются оба варианта структуры: `<backup_dir>/db_dump/` и
`<backup_dir>/<SERVER_NAME>/db_dump/`. Поэтому restore работает и со старой
раскладкой, и с текущей структурой `backup.sh`.

Если БД пустая (новый хост или тестовая база), можно сначала восстановить
только базу и не запускать приложение:

```bash
cd docker
sudo ./app_restore.sh --no-start
```

Если БД уже содержит таблицы, без `--force` скрипт откажется работать.
Для замены существующей БД:

```bash
sudo ./app_restore.sh --force
```

`--force` удаляет существующую БД (`DROP DATABASE ... WITH (FORCE)`) и создаёт
её заново, после чего разворачивает дамп. Это **разрушительная операция**:
перед запуском сделайте свежий backup. Активные подключения к БД будут
принудительно закрыты; нужен PostgreSQL 13+ (в проекте используется PG17).

Можно указать папку бэкапа явно:

```bash
sudo ./app_restore.sh /backup/photochem/photochem --force
```

### Переменные backup/restore

В `docker/.env` (см. `docker/.env.example`):

```dotenv
containers_dir=.
backup_dir=./backup

dumps_to_keep=3
logs_to_keep=14
```

`backup_dir` используется и при создании, и при восстановлении. Если он не
задан, `backup.sh` пишет в `docker/backup/`, а `app_restore.sh` ищет дамп в
папке скрипта и в `./backup/<SERVER_NAME>/db_dump/`. Относительные пути
считаются от папки скрипта.

## Переменные окружения

Файл `docker/.env` создаётся из `docker/.env.example` на каждом хосте
отдельно и никогда не коммитится в git. Базовый шаблон:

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

# Публичные ссылки в письмах:
# по умолчанию APP_SCHEME://APP_ADDRESS[:APP_PORT], можно задать SITE_URL явно
# APP_SCHEME=https
# SITE_URL=https://photochem.example.com
SERVER_NAME=photochem

# Security
JWT_SECRET=change_me_to_long_random_string

# Superuser (создаётся при migrate)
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
# Таймаут SMTP-соединения, секунды
EMAIL_TIMEOUT=10
DEFAULT_FROM_EMAIL=photochem@localhost
ADMIN_EMAIL=

# Регистрация и доступ
REGISTRATION_ENABLED=True
# Подтверждение email: по умолчанию выключено (работает и без SMTP)
EMAIL_VERIFICATION_REQUIRED=False
EMAIL_VERIFICATION_TIMEOUT_HOURS=48
PASSWORD_RESET_TIMEOUT_HOURS=2

# Двухфакторная защита (TOTP): глобальный выключатель и имя в QR
TOTP_ENABLED=True
TOTP_ISSUER=Photochem

```

Прокси и зеркала для сборки образа (необязательные) описаны в разделе
[«Сборка образа: прокси и зеркала»](#сборка-образа-прокси-и-зеркала).

## Важные моменты

`DB_HOST` используется как container_name для сервиса БД — не ставьте
`localhost`, используйте имя контейнера (`photochem-db`).

`REDIS_URL` — тоже имя контейнера (`photochem-redis`), не `localhost`.

`EMAIL_BACKEND=console` (по умолчанию) — письма печатаются в логи контейнера.
Для реальной отправки раскомментируйте smtp-вариант и заполните
`EMAIL_HOST`/`EMAIL_PORT`/`EMAIL_HOST_USER`/`EMAIL_HOST_PASSWORD`.

`ADMIN_EMAIL` — кому слать административные уведомления. Можно несколько
адресов через запятую. Пусто = уведомления не отправляются.

`SITE_URL` — база для ссылок в письмах. Если не задан, собирается из
`APP_SCHEME` + `APP_ADDRESS` + `APP_PORT` (`http` при `DEBUG=True`,
`https` при `DEBUG=False`). В проде лучше задать явно, если приложение
доступно по нестандартному домену/порту.

`SERVER_NAME` — имя инстанса в письме о запуске и в именах бэкапов
(удобно различать prod/test/home).

## Нумерация каталога сканов

`catalog_number` — номер сливера в физическом каталоге: непрерывный
(1..n без пропусков), порядок совпадает с хронологией `(scan_date, id)`.

- новая запись встаёт в хронологическую позицию, номера следующих сливеров
  сдвигаются на 1;
- при удалении «дырка» закрывается;
- при изменении даты сливер переезжает на новую позицию.

БД переписывает только хвост каталога (от позиции изменения до конца), а не
все строки. Уникальность `(user, catalog_number)` объявлена
`DEFERRABLE INITIALLY DEFERRED`, поэтому сдвиг диапазона выполняется одним
`UPDATE` (см. `backend/scans/numbering.py`); на SQLite, который
используется в тестах, Django такой констрейнт не создаёт.

Ответы `POST/PUT/DELETE /api/scans/...` содержат
`"renumbered": {"from": 47, "to": 312}` — какие номера сдвинулись.
Интерфейс показывает предупреждение и кнопку перепечатки только этого
диапазона; эндпоинт этикеток принимает `?from=47&to=312`.

## Самостоятельная разработка

### Требования

- Python 3.15+
- Node.js 20+
- PostgreSQL 17+
- Redis 7+ (можно через `docker run -d --name redis-dev -p 6379:6379 redis`)

### Backend

Создать `backend/photochem_backend/.env` (или `backend/.env` — где удобно,
`settings.py` ищет в `backend/photochem_backend/.env` по умолчанию):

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

Создать venv и установить зависимости:

```bash
cd backend
python -m venv venv
source venv/bin/activate          # Linux/macOS
venv\Scripts\activate             # Windows
pip install -r requirements.txt
```

#### Миграции и запуск

```bash
python manage.py makemigrations   # только если менялась структура моделей
python manage.py migrate
python manage.py runserver 0.0.0.0:8001
```

#### Тесты

```bash
python manage.py test
```

По умолчанию тесты используют `settings_test`: SQLite in-memory, LocMemCache
и locmem email backend, поэтому PostgreSQL/Redis для них не нужны. Для
PostgreSQL-прогона задайте настройки явно:

```bash
DJANGO_SETTINGS_MODULE=photochem_backend.settings python manage.py test
```

Для этого у роли БД должно быть право `CREATEDB`.

#### Celery Worker

В отдельном терминале (venv активирован):

```bash
cd backend

# Linux
celery -A photochem_backend worker -l info

# Windows
celery -A photochem_backend worker -l info -P solo
```

Для периодических задач — ещё один терминал:

```bash
celery -A photochem_backend beat -l info
```

Celery нужен только для асинхронной отправки email и фоновой обработки
(например, рассылка дайджестов по расписанию). Для разработки можно обойтись
без него: письма будут отправляться синхронно из web-процесса (задачи через
`.delay()` просто накопятся в Redis, если worker не запущен).

### Frontend

Node.js 20+.

```bash
cd frontend
npm i
npm run dev        # Vite, http://localhost:3000
```

`npm start` — алиас для `npm run dev`.

Vite проксирует `/api/*` на `http://localhost:8001` — настройка
`server.proxy` в `frontend/vite.config.js`.

Логин — `SUPERUSER_USERNAME` / `SUPERUSER_PWD` из `.env`.

#### Скрипты

```bash
npm run dev        # dev-сервер Vite (порт 3000)
npm run build      # production-сборка в frontend/build/
npm run preview    # локальный просмотр собранного build/
npm test           # Vitest (unit-тесты)
npm run test:watch # Vitest в watch-режиме
npm run lint       # ESLint
```

Особенности конфигурации:

- Vite собирает JSX из `.js`-файлов (наследие CRA) — это настроено в
  `vite.config.js`;
- ассеты складываются в `build/static/...`, поэтому Dockerfile и nginx
  продолжают работать без изменений;
- `VITE_APP_VERSION` — build-time переменная; Dockerfile получает её из
  build-arg `APP_VERSION` (`deploy.sh` → compose → Dockerfile).

#### Скриншоты для справки

Картинки в справке (`frontend/public/content/{ru,en}/features/images` и лендинг
`content/{ru,en}/images/about-main.png`) снимает скрипт
`frontend/scripts/screenshots.mjs`. Зависимостей он не тянет: управляет уже
установленным Chrome по DevTools Protocol через штатные `fetch` и `WebSocket`
из Node 20+.

Одной командой (поднимает бэкенд и фронтенд, засеивает данные, снимает спек и
гасит то, что поднял):

```bash
frontend\scripts\make-screenshots.cmd            # Windows: ru + en
./frontend/scripts/make-screenshots.sh           # Linux/macOS: ru + en
```

Тонкая настройка — частями и без пересъёмки базы:

```bash
cd backend && ./venv/Scripts/python.exe manage.py seed_demo --data-lang en  # данные

node frontend/scripts/screenshots.mjs --only films   # часть снимков
node frontend/scripts/screenshots.mjs --lang en      # английские подписи
node frontend/scripts/screenshots.mjs --check        # проверить спек
node frontend/scripts/screenshots.mjs --help         # все параметры
```

Снимки делаются на демо-данных (`manage.py seed_demo`): иначе в справку попадает
то, что случайно оказалось в тестовой базе. Для ручного прогона проще всего
`node frontend/scripts/screenshots.mjs --login admin:пароль` — скрипт сам
залогинится и снимет страницы под авторизацией. Подробно (как устроена
авторизация, сроки жизни токенов, что делать если снимки «как у анонима», как
добавить снимок новой страницы, как обрезать блок и снять длинную страницу) —
в `frontend/scripts/README.md`. В образ контейнера скрипт не попадает
(`.dockerignore`).

## Уведомления (email): как это работает

Письма собираются через Django `EmailMultiAlternatives`: plain-text версия
плюс HTML с inline-CSS (табличная вёрстка, 600–640 px, подвал со ссылкой на
настройки). События оформлены как Celery-задачи (`.delay()`), поэтому для
реальной отправки нужен запущенный `celery-worker`; периодическую проверку
расписания дайджестов (`check_digests`) запускает `celery-beat` каждые
15 минут. Без worker задачи остаются в Redis.

### Настройки пользователя

Настройки находятся на `/profile#notifications`. По умолчанию все письма
выключены: сначала включается мастер-переключатель
`enable_all_notifications`, затем нужные флаги. Время дайджеста задаётся в
часовом поясе пользователя (`profile.timezone`); если он не задан или
некорректен — используется `TIME_ZONE` из `.env`.

Основные поля `NotificationSettings`:

- `notify_film_spent`, `notify_chemical_spent` — транзакционные письма;
- `digest_enabled` — общий дайджест запаса;
- `digest_frequency` — `daily` или `weekly` (по умолчанию `weekly`);
- `digest_time`, `digest_weekday` — локальное время и день недели;
- `digest_include_films`, `digest_include_chemicals`,
  `digest_include_value`, `digest_include_attention` — состав дайджеста;
- `notify_new_users`, `notify_startup` — админские уведомления.

### Что и когда отправляется

- **Списание плёнки** (`notify_film_spent`) — сразу после списания катушки
  (`use_one`), если включён мастер и флаг. В письме остаток и срок годности.
- **Списание химиката** (`notify_chemical_spent`) — сразу после списания
  объёма или ресурса. Это отдельный флаг, не связанный с дайджестом.
- **Дайджест запаса** (`check_digests` → `send_digest_task`) — одно письмо
  со сводкой: количество плёнок и химикатов, стоимость запаса, таблицы
  остатков и отдельный блок «Требует внимания» (мало, просрочено, скоро
  истекает). Дайджест не отправляется, если у пользователя нет ни плёнок,
  ни химикатов. Повторная отправка за тот же день/неделю блокируется полем
  `digest_last_sent_at`.
- **Welcome email** — один раз после регистрации, если у пользователя указан
  email. Это онбординг, он **не зависит** от `NotificationSettings`.
- **Новый пользователь (админам)** — сигнал `post_save` ставит задачу
  `notify_new_user_task`; письмо уходит staff-пользователям с включённым
  мастером и `notify_new_users`.
- **Запуск приложения (админам)** — только из web-процесса
  (gunicorn/runserver, не из migrate/celery). Повторная отправка в течение
  120 секунд блокируется через Redis-cache. Нужен флаг `notify_startup`.

### Кому уходят письма

- Пользовательские — на `user.email`; если email пуст, событие пропускается.
- Административные — всем `is_staff=True`, у кого включён мастер и нужный
  флаг. Если таких получателей нет, используется `ADMIN_EMAIL` из `.env`
  (несколько адресов через запятую). Если и он пуст — письмо не отправляется.
- В подвале писем есть ссылка на управление уведомлениями
  (`/profile#notifications`); для дайджеста добавляется заголовок
  `List-Unsubscribe`. Ссылки строятся от `SITE_URL`.


### SMTP

По умолчанию `EMAIL_BACKEND=console` — письма печатаются в логи контейнера
(удобно для разработки). Для реальной отправки раскомментируйте SMTP-вариант
и заполните `EMAIL_*` в `.env`. Пример для Яндекс.Почты:

```dotenv
EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend
EMAIL_HOST=smtp.yandex.ru
EMAIL_PORT=465
EMAIL_HOST_USER=photochem@yandex.ru
EMAIL_HOST_PASSWORD=<app_password>    # не пароль от аккаунта, а app-password
EMAIL_USE_SSL=True
EMAIL_USE_TLS=False
DEFAULT_FROM_EMAIL=photochem@yandex.ru
```

`DEFAULT_FROM_EMAIL` — отправитель; `ADMIN_EMAIL` — получатель
административных писем. `EMAIL_TIMEOUT` по умолчанию 10 секунд.

Проверка через API:

```text
POST /api/notification-settings/test-email/
Authorization: Bearer <access>
```

→ письмо на `user.email` текущего пользователя. Если email не указан,
эндпоинт вернёт 400 с просьбой заполнить профиль.

Если Celery worker не запущен, письма не отправляются: задачи ждут в Redis
и будут выполнены после старта worker'а. Для периодических сводок нужен ещё
и `celery-beat`.

## Лимиты частоты запросов (rate limiting)

Троттлинг DRF включён глобально (`REST_FRAMEWORK` в
`backend/photochem_backend/settings.py`):

| Скоуп | Лимит | Где действует |
|---|---|---|
| `anon` | 60/час с одного IP | запросы без авторизации |
| `user` | 10 000/сутки | запросы авторизованного пользователя |
| `login` | 5/мин с одного IP | `POST /api/token/` — защита от подбора пароля |
| `register` | 10/час с одного IP | `POST /api/register/` — защита от массовых регистраций |

`login` и `register` включаются на своих вьюхах через `ScopedRateThrottle` и
заменяют базовые лимиты (DRF не суммирует `throttle_classes` вьюхи и
`DEFAULT_THROTTLE_CLASSES`). Превышение — `429 Too Many Requests` с
`Retry-After`; фронт показывает «слишком много попыток».

Счётчики хранятся в `CACHES['default']` (Redis). У кэша включён
`IGNORE_EXCEPTIONS=True`: если Redis недоступен, ошибки не всплывают, но и
лимиты перестают работать (fail-open). Это осознанный выбор —
недоступность Redis не должна мешать входу в приложение.

В тестах (`settings_test.py`) лимиты выключены (`rate=None`), иначе счётчики
общего LocMem-кэша переносились бы между тестами;
`LoginThrottleTests` / `RegisterThrottleTests` включают нужный скоуп сами.

Если лимит всё-таки выбран, приложение выглядит «сломанным»: сервер жив, но
**все** запросы отвечают `429`, и данные не приходят. Счётчики сбрасываются без
перезапуска сервера:

```bash
cd backend
python manage.py reset_throttle
```

Откуда берётся перебор при разработке: прогон тестов на боевых настройках
(`DJANGO_SETTINGS_MODULE=photochem_backend.settings python manage.py test`,
PostgreSQL + Redis) считает лимиты за реальных пользователей — у тестовых
пользователей те же `pk`, что и у настоящих. Поэтому по умолчанию
`manage.py test` берёт `settings_test`, а в `settings.py` добавлена страховка:
если в аргументах есть `test`, кэш принудительно локальный (LocMemCache) и
боевой Redis не затрагивается.

## API (основные эндпоинты)

| Метод | Endpoint | Назначение |
| --- | --- | --- |
| POST | `/api/token/` | Получить JWT (access в JSON, refresh — в HttpOnly-cookie); открывает сессию браузера для `/admin/` |
| POST | `/api/token/totp/` | Второй шаг входа: код из аутентификатора (или резервный код) |
| POST | `/api/token/session/` | Получить JWT по активной Django-сессии (сквозной вход из `/admin/`) |
| GET | `/api/session-state/` | Кто сейчас в Django-сессии браузера (сверка при возврате на вкладку) |
| POST | `/api/token/refresh/` | Обновить access по cookie |
| POST | `/api/register/` | Регистрация (при включённом подтверждении — `201 {"detail": "check_email"}`) |
| GET | `/api/auth-config/` | Режим входа: открыта ли регистрация, нужен ли email |
| POST | `/api/verify-email/` | Подтвердить email по токену из письма |
| POST | `/api/resend-verification/` | Повторное письмо о подтверждении |
| POST | `/api/password-reset/` | Запросить ссылку сброса пароля |
| POST | `/api/password-reset/confirm/` | Задать новый пароль по ссылке |
| POST | `/api/LogoutUser/` | Выход (чистит cookie, outstanding-токены и сессию админки) |
| GET/PUT | `/api/profile/` | Профиль пользователя |
| POST | `/api/profile/password/` | Смена пароля (текущий + новый; сессия сохраняется) |
| GET/PUT | `/api/notification-settings/` | Настройки уведомлений |
| POST | `/api/notification-settings/test-email/` | Тестовое письмо |
| — | `/api/scans/*` | Каталог сканов: записи и черновики в одном списке (`kind`: `scan`/`draft`), мультифильтры |
| GET | `/api/scans/filter_options/` | Значения фильтров каталога (сканы + черновики) и `catalog_count` |
| GET | `/api/scans/export-labels/file/?from=&to=` | PDF-этикетки (по текущему фильтру или диапазону номеров; черновики не входят) |
| POST | `/api/scans/rename_value/` | Заменить название камеры/объектива в сканах (`dry_run` — только подсчёт; основной endpoint — `/api/knowledge/rename/`) |
| — | `/api/materials/*` | Плёнки, химикаты, типы, учёт использования |
| — | `/api/knowledge/*` | База знаний: карточки камер, объективов, проявителей и плёнок, сводка (`overview`), подсказки (`suggestions`), переименование (`rename`) |
| — | `/api/recipes/*`, `/api/timer-presets/*` | Рецепты и пресеты таймера |
| — | `/admin/` | Django admin (Jazzmin) |

## Лицензия

[MIT](LICENSE) © 2026 Владимир Посадов

Проект можно свободно использовать, изменять и распространять при сохранении
уведомления об авторстве.

# Скриншоты для справки

Снимки экранов в `frontend/public/content/{ru,en}/features/images` (и
`content/{ru,en}/images/about-main.png` — лендинг) делаются скриптом
`screenshots.mjs`. Он **не тянет зависимостей**: управляет уже установленным
Chrome/Chromium по DevTools Protocol (CDP) через штатные `fetch` и `WebSocket`
из Node 18+. В образ контейнера скрипт не попадает (`.dockerignore`).

## Одной командой

Скрипт сам поднимет бэкенд и фронтенд (если они ещё не запущены), засеет
демо-данные нужного языка, выпустит токен, снимет спек и погасит то, что поднял:

```bash
# Windows (из корня репозитория)
frontend\scripts\make-screenshots.cmd                  # русские и английские
frontend\scripts\make-screenshots.cmd -Lang ru         # только русские
frontend\scripts\make-screenshots.cmd -Only films      # часть спека
frontend\scripts\make-screenshots.cmd -NoSeed          # не трогать базу
frontend\scripts\make-screenshots.cmd -KeepServers     # оставить серверы

# Linux/macOS (или Git Bash)
chmod +x frontend/scripts/make-screenshots.sh   # один раз
./frontend/scripts/make-screenshots.sh --lang ru
./frontend/scripts/make-screenshots.sh --only films --no-seed --keep-servers
```

Требования те же, что ниже: venv в `backend/`, `npm install` в `frontend/`,
Chrome, запущенные Postgres и Redis (их скрипт не поднимает).

## Что нужно

- Node 18+ (в проекте — Node 20);
- установленный Chrome или Chromium (путь можно задать `--chrome` или
  переменной `CHROME_PATH`);
- запущенный фронтенд (`npm start` → `http://localhost:3000`) и бэкенд;
- **демо-данные в базе** (см. ниже) — иначе в справку попадёт то, что
  случайно оказалось в тестовой базе: «тест 1», пустые списки, чужие записи;
- токен для страниц под авторизацией.

## Демо-данные

Снимки должны быть предсказуемыми, поэтому перед прогоном аккаунт заполняется
правдоподобным набором: плёнка на складе (в том числе просроченная), химия с
историей использования, каталог сканов за полтора года, справочник техники
(с карточкой, которая предлагает объединение), карточки проявителей, плёнок и
лабораторий с рейтингами, тегами, заметками и контактами, а также рецепты с
пресетами таймера.
Имя и почта аккаунта заменяются на нейтральные (`Demo User`), чтобы личные
данные не попали в документацию.

```bash
cd backend
./venv/Scripts/python.exe manage.py seed_demo                   # admin, данные на русском
./venv/Scripts/python.exe manage.py seed_demo --data-lang en     # английские данные
./venv/Scripts/python.exe manage.py seed_demo --user demo --keep # ничего не удалять
```

`--data-lang en` переводит то, что относится к данным пользователя: места
съёмки, комментарии, заметки о плёнке и химии, названия лабораторий и этапов
таймера. Без этого английские снимки показывали бы русские названия мест —
приложение их не переводит.

Зачистка удаляет сканы, черновики, плёнку, химию с историей, карточки техники,
рецепты и пресеты таймера **указанного аккаунта**; справочники и профиль не
трогаются. При `DEBUG=False` (стенд без отладки) зачистка требует `--force` —
это защита от случайного запуска на боевой базе.

Отдельные снимки зависят от конкретного набора: `gear-merge.png` и
`gear-rename.png` появляются только на карточках «Nikon FM2 Black» / «Nikon
FM2» из сида, `knowledge-lab-form.png` и `knowledge-lab-detail.png` — на
карточке «Фотолаборатория «Плёнка»», а `timer-format-modal.png` — у рецепта
«Tri-X + D-76» (разные времена для 135 и 120). Если сид менялся, поправьте
селекторы в спеке.

## Авторизация: страницы под логином

Часть страниц закрыта (`AuthGuard`): каталог, плёнки, химия, техника, рецепты,
таймер. Чтобы снять их, скрипт должен представиться приложению. Ниже — как это
устроено и что делать, если снимки вышли «как у анонима».

### Что ждёт приложение

- SPA хранит токены в `localStorage` под ключом `access_token` — это JSON
  `{"access": "...", "refresh": "..."}` (см. `frontend/src/api/api.js` и
  `frontend/src/utils/authStorage.js`). Каждый запрос уходит с заголовком
  `Authorization: Bearer <access>`.
- Refresh-токен приложение дополнительно держит в httpOnly-куке
  `refresh_token`: её ставит `POST /api/token/`, и по ней SPA обновляет access
  через `POST /api/token/refresh/`, когда 10-минутный access истёк.
- Приложение делит Django-сессию с `/admin/` (SSO): запросы с JWT принимаются,
  только пока активна сессия того же пользователя (кука `sessionid`,
  httpOnly). Без неё API отвечает 401, даже если токен валиден. `--login`
  забирает `refresh_token` и `sessionid` из `Set-Cookie` ответа
  `POST /api/token/`, а файл токена должен содержать поле `sessionId`.
- Значит скрипту нужны три вещи, и он делает их сам, как только получает
  токен: положить JSON в `localStorage.access_token`, записать `username`
  (навбар показывает имя) и поставить куки `refresh_token` и `sessionid`,
  чтобы длинный прогон жил с активной сессией и не упирался в истёкший access.

Без токена скрипт снимает как анонимный посетитель: авторизованные адреса
редиректят на `/login`, и в кадр попадает форма входа или пустой список — такие
снимки в справку класть нельзя. В консоли это видно по предупреждению
«Токен не найден … снимаю как анонимный посетитель».

### Три способа дать скрипту токен

| Способ | Когда | Как |
|---|---|---|
| Скрипт «одной командой» | обычный случай | `frontend\scripts\make-screenshots.cmd` — токен выпускает сам, пароль не нужен |
| `--login пользователь:пароль` | снимаете вручную и пароль знаете | `node scripts/screenshots.mjs --login admin:change_me` — тот же `POST /api/token/`, что у формы входа |
| `--token-file <json>` | пароля нет, нужен другой пользователь, CI | файл `{"access": "...", "refresh": "...", "username": "...", "sessionId": "..."}` |

Пароль по умолчанию — `SUPERUSER_PWD` из `backend/photochem_backend/.env`: при
первом `migrate` из него создаётся суперпользователь `SUPERUSER_USERNAME`.
Если пароль меняли в профиле — используйте новый.

### Пошагово: снимок страницы под логином (вручную)

1. **Postgres и Redis** уже запущены (скрипт их не поднимает). Проверка:
   `docker ps` показывает базу, а `manage.py` при старте пишет
   `Redis connection OK`.
2. **Бэкенд** (терминал 1):
   ```powershell
   cd backend
   .\venv\Scripts\python.exe manage.py runserver 8001
   ```
3. **Фронтенд** (терминал 2):
   ```powershell
   cd frontend
   npm start
   ```
4. **Проверка на одном снимке** (терминал 3) — быстрее, чем гонять весь спек:
   ```powershell
   cd frontend
   node scripts/screenshots.mjs --login admin:change_me --only films
   ```
   В выводе должно быть «Токен получен логином «admin»», а не «Токен не найден».
5. **Полный прогон** — данные под язык, токен, спек, язык профиля:
   ```powershell
   node scripts/screenshots.mjs --login admin:change_me             # русские
   node scripts/screenshots.mjs --login admin:change_me --lang en   # английские
   ```
   Для `--lang en` скрипт ещё и переключает язык в профиле (для этого нужен
   рабочий токен) и возвращает прежний в конце: в выводе будет
   «Язык профиля: ru → en», а в конце «Язык профиля возвращён: ru». Если
   появилось «Не удалось переключить язык профиля … 401» — токен не работает,
   английские снимки выйдут с русскими подписями.
6. **Проверьте кадр**: откройте PNG — в навбаре должно быть имя пользователя
   (например, `Demo User`), а в таблице данные, а не «нет записей».

Всё то же одной командой (серверы поднимет и погасит сам):

```powershell
frontend\scripts\make-screenshots.cmd                 # ru + en
frontend\scripts\make-screenshots.cmd -Only films     # только часть спека
frontend\scripts\make-screenshots.cmd -KeepServers    # не гасить серверы
```

### Файл токена (если пароля нет)

Токен можно выпустить прямо в Django — в БД при этом ничего не пишется:

```bash
cd backend
./venv/Scripts/python.exe -c "import os,json,django;os.environ.setdefault('DJANGO_SETTINGS_MODULE','photochem_backend.settings');django.setup();from importlib import import_module;from django.conf import settings as s;from django.contrib.auth import get_user_model,SESSION_KEY,BACKEND_SESSION_KEY,HASH_SESSION_KEY;from rest_framework_simplejwt.tokens import RefreshToken;u=get_user_model().objects.get(username='admin');r=RefreshToken.for_user(u);sess=import_module(s.SESSION_ENGINE).SessionStore();sess[SESSION_KEY]=str(u.pk);sess[BACKEND_SESSION_KEY]='django.contrib.auth.backends.ModelBackend';sess[HASH_SESSION_KEY]=u.get_session_auth_hash();sess.create();open(os.path.join(os.environ['TEMP'],'photochem_token.json'),'w').write(json.dumps({'access':str(r.access_token),'refresh':str(r),'username':u.username,'sessionId':sess.session_key},ensure_ascii=False));print('ok')"
```

Сессия хранится в Redis (`SESSION_ENGINE = cached`), поэтому Redis должен быть
запущен — скрипт `make-screenshots` и `--login` делают то же самое сами.
Запускать **из `backend/`** — иначе получите
`ModuleNotFoundError: photochem_backend`. Файл по умолчанию —
`<tmp>/photochem_token.json`, другой путь задаётся `--token-file` или
`PHOTOCHEM_TOKEN_FILE`. Формат:

```json
{ "access": "eyJ…", "refresh": "eyJ…", "username": "admin", "sessionId": "…" }
```

`sessionId` — ключ Django-сессии (значение куки `sessionid`), без него JWT не
принимается: приложение и `/admin/` делят одну сессию браузера.

### Сроки жизни и ротация

| Что | Сколько живёт | Что это значит на практике |
|---|---|---|
| access | 10 минут | после истечения запросы отвечают 401, пока SPA не обновит токен по куке |
| refresh | 8 часов | пока жив, прогон может обновлять access по ходу |
| ротация refresh | включена | использованный refresh одноразовый: старый файл для нового прогона не годится |

Отсюда правило: **перед каждым прогоном берите свежий токен** (или `--login` —
он выдаёт новый). Скрипт предупреждает, если access осталось меньше 5 минут:
«Access-токену осталось N мин». Если токен всё-таки истёк посреди прогона,
снимки после этого места выйдут «анонимными» — перевыпустите токен и повторите
нужную часть через `--only <подстрока>`.

### Если снимок получился «как у анонима»

| Симптом | Причина | Что делать |
|---|---|---|
| «Токен не найден … снимаю как анонимный посетитель» | нет файла токена и не передан `--login` | `--login пользователь:пароль` или файл токена |
| «Логин не удался (логин admin → HTTP 401)» | неверный пароль или пользователь | пароль — `SUPERUSER_PWD` из `.env`; если меняли в профиле — новый |
| «Логин не удался (…) → HTTP 429» | лимит `login: 5/min` | подождать минуту |
| «Access-токену осталось N мин» | токен старый | выпустить новый |
| В навбаре «Войти», списки пустые | токен протух или не тот пользователь | новый токен; проверить `username` в файле |
| «Не удалось переключить язык профиля: GET /profile/ → HTTP 401» | токен не работает | новый токен (иначе английские снимки будут русскими) |
| «В токене нет sessionId …» и все запросы 401 при валидном токене | SSO: JWT работает только с активной сессией браузера | `--login` или выпустите токен с `sessionId` (см. выше) |
| «Не удалось выпустить токен», `ModuleNotFoundError: photochem_backend` | команда запущена не из `backend/` | `cd backend` перед командой или `--login` |
| Снимок есть, но данных нет | сид не запускался, база пустая | `manage.py seed_demo --data-lang ru` (или `en`) |

### Как добавить снимок новой страницы под логином

1. Откройте страницу руками под тем же пользователем и найдите устойчивый
   якорь, который появляется **после** загрузки данных: таблица (`#...-table`),
   форма (`form`), карточка.
2. Добавьте объект в `screenshots.spec.json`:
   ```json
   {
     "file": "pushpull-page.png",
     "url": "/pushpull",
     "actions": [
       { "waitFor": "#pushpull-table tbody tr" },
       { "clickText": ["Применить", "Apply"] }
     ],
     "clip": { "selector": "#pushpull-panel", "padding": 8 }
   }
   ```
   `waitFor` обязателен: без него в кадр попадёт лоадер вместо данных. `clip` —
   если в справке нужен блок, а не вся страница; для длинной страницы —
   `"fullPage": true`.
3. Прогоните `--only pushpull` и посмотрите PNG: имя пользователя в навбаре,
   данные на месте, нужный блок в кадре.
4. `node scripts/screenshots.mjs --check` предупредит, если у двух снимков
   одинаковые `url` и шаги: это признак шага, который молча не сработал.

### Безопасность

Токен — это полный доступ к аккаунту, и пароль в команде тоже. Файл токена
лежит во временной папке (`%TEMP%`), в репозиторий его не кладём. `--login`
с паролем остаётся в истории консоли — для локальной машины это нормально, для
общего стенда лучше файл токена или `make-screenshots`.


## Язык

Язык интерфейса хранится в профиле пользователя и перетирает `localStorage`,
поэтому `--lang en` на время прогона **переключает язык в профиле** и
возвращает прежний в конце (даже если что-то упало — блок `finally`).
Не трогать профиль: `--no-profile-language`.

Папка вывода по умолчанию берётся из спека (`../public/content/ru/...`), но при
`--lang en` скрипт сам меняет `ru` на `en` — английский прогон больше не
перезаписывает русские снимки. `--out-dir` отменяет это правило.

## Запуск

```bash
# весь спек в русскую папку (по умолчанию)
node frontend/scripts/screenshots.mjs

# только часть — по подстроке в имени файла
node frontend/scripts/screenshots.mjs --only films

# английские подписи в английскую папку (подставится сама)
node frontend/scripts/screenshots.mjs --lang en

# проверить спек без браузера и без съёмки
node frontend/scripts/screenshots.mjs --check

# видимый браузер, чтобы поймать селектор шага
node frontend/scripts/screenshots.mjs --only gear-rename --headless=false
```

Все параметры — `node frontend/scripts/screenshots.mjs --help`.

Отчёт в конце показывает, сколько файлов совпало с предыдущими: одинаковые PNG
почти всегда означают, что шаг не сработал и в кадре оказалась та же страница.
Это же ловит `--check` — по одинаковым `url` и шагам.

## Спек

`screenshots.spec.json` — список снимков: адрес, тема и шаги, которые нужно
сделать до снимка. Шаги выполняются по порядку:

| Шаг | Что делает |
|---|---|
| `{ "wait": 800 }` | пауза, мс |
| `{ "scroll": 700 }` | прокрутка страницы |
| `{ "click": "селектор" }` | `element.click()` |
| `{ "clickText": "Фильтры" }` | клик по кнопке/ссылке с таким текстом |
| `{ "waitFor": "селектор" }` | ждать появления элемента (`timeout` в мс) |
| `{ "waitForText": ["В таймер"] }` | ждать появления текста на странице |
| `{ "fill": { "selector": "input#name", "value": "Nikon FM2" } }` | ввести значение в поле так, как это делает пользователь; `values: [...]` заполняет все найденные поля по порядку (калькуляторы) |
| `{ "openSelect": "селектор" }` | настоящий клик мышью — раскрывает нативный список `<select>` |
| `{ "select": { "selector": "…", "value": "20" } }` | выбрать значение в `<select>` с событиями для React |
| `{ "hover": "селектор" }` | навести курсор |
| `{ "eval": "js-выражение" }` | выполнить скрипт на странице (`false` — шаг не удался) |
| `{ "probe": "js-выражение", "label": "…" }` | напечатать результат (отладка селекторов), страницу не меняет |

Если шаг не сработал, в консоли будет предупреждение, но снимок всё равно
сохранится — так видно, что селектор устарел.

### Обрезка снимка

У снимка можно задать `clip` — тогда в кадр попадёт нужный блок, а не вся
страница:

```json
{
  "file": "films-filters.png",
  "url": "/films?color_type=bw",
  "clip": { "union": ["#films-filters-panel", "#films-table"], "padding": 8 }
}
```

- `selector` — один элемент;
- `union` — общий прямоугольник нескольких элементов (панель фильтров + таблица);
- `padding` — отступ вокруг, px;
- `maxHeight` — ограничение высоты, px.

### Длинные снимки

Если красота не влезает в экран (калькуляторы с результатом, лендинг), снимаем
всю страницу:

```json
{
  "file": "calc-volume-mixer.png",
  "url": "/calc",
  "actions": [
    { "fill": { "selector": ".card-body input.form-control", "values": ["1", "2", "0", "1000"] } },
    { "click": "button.btn-primary.w-100", "after": 700 }
  ],
  "fullPage": true
}
```

`fullPage: true` снимает всю высоту содержимого, `fullPageMaxHeight` (px)
ограничивает её сверху — лендинг уходит в `content/<язык>/images/about-main.png`
именно так.

Стабильные якоря в разметке: `#films-filters-panel`, `#scans-filters-panel`,
`#chemicals-filters-panel`, `#recipes-filters-panel`, `#films-table`,
`#scans-table`, `#chemicals-table`, `#recipes-table`, `#gear-table`,
`#gear-rename-block`, `#recipe-stages-preview`, `.modal.show .modal-content`.

## Что снимается только руками

- `scans-label.png` — это не экран приложения, а напечатанный PDF с этикетками
  каталога: снимок делается из просмотрщика PDF и кладётся в папку вручную.

Остальное делает скрипт, включая то, что раньше требовало подготовки данных:
блок переименования в карточке техники (`gear-rename.png`), предложение
объединить карточку (`gear-merge.png`), превью этапов таймера в форме рецепта
(`devchart-form-stages-preview.png`) и лендинг (`about-main.png`) — всё это
появляется на демо-данных из `seed_demo`.

// frontend/scripts/screenshots.mjs
//
// Снимки экранов для справки (frontend/public/content/*/features/images).
// Без npm-зависимостей: только Node 18+ и уже установленный Chrome/Chromium —
// скрипт управляет браузером по DevTools Protocol (CDP).
//
// Почему не Playwright/Selenium: они тянут в проект десятки пакетов и браузеры,
// которые нужны раз в сто лет. Здесь же ни одной записи в package.json.
// В образ контейнера скрипт не попадает (см. .dockerignore).
//
// Использование:
//   node frontend/scripts/screenshots.mjs                 # весь спек
//   node frontend/scripts/screenshots.mjs --only films    # только совпадающие файлы
//   node frontend/scripts/screenshots.mjs --lang en       # английские подписи
//   node frontend/scripts/screenshots.mjs --headless=false # видимый браузер (отладка)
//
// Токен (страницы под авторизацией): путь к JSON вида
//   {"access": "...", "refresh": "...", "username": "..."}
// задаётся через --token-file, PHOTOCHEM_TOKEN_FILE или по умолчанию
// <tmp>/photochem_token.json. Как выпустить токен — см. scripts/README.md.
// Без токена снимаются только публичные страницы.
//
// Шаги в спеке: wait, scroll, click, clickText, waitFor, waitForText, fill,
// openSelect, select, hover, eval, probe — этого хватает, чтобы открыть
// модалку, вкладку или фильтр, дождаться данных и заполнить поле.
//
// Снимок можно обрезать: `clip: { selector, padding, maxHeight }` или
// `clip: { union: [selA, selB] }` — тогда в кадр попадает только нужный блок
// (панель фильтров, модалка, строка таблицы), а не вся страница.

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

const DEFAULTS = {
  spec: path.join(HERE, "screenshots.spec.json"),
  outDir: null,
  lang: "ru",
  theme: "light",
  tokenFile:
    process.env.PHOTOCHEM_TOKEN_FILE || path.join(os.tmpdir(), "photochem_token.json"),
  headless: true,
  profileLang: true,
  only: null,
  baseUrl: null,
  settleMs: 1500,
  width: 1600,
  height: 1000,
  check: false,
  login: null,
};

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const parseArgs = (argv) => {
  const args = { ...DEFAULTS };
  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (!raw.startsWith("--")) continue;
    const [flag, inline] = raw.slice(2).split("=");
    const value = inline !== undefined ? inline : argv[i + 1];
    const hasInline = inline !== undefined;
    if (!hasInline && argv[i + 1] && !argv[i + 1].startsWith("--")) i += 1;
    switch (flag) {
      case "spec":
        args.spec = path.resolve(value);
        break;
      case "out-dir":
        args.outDir = path.resolve(value);
        break;
      case "lang":
        args.lang = value;
        break;
      case "theme":
        args.theme = value;
        break;
      case "token-file":
        args.tokenFile = path.resolve(value);
        break;
      case "only":
        args.only = value;
        break;
      case "base-url":
        args.baseUrl = value;
        break;
      case "settle":
        args.settleMs = Number(value);
        break;
      case "headless":
        args.headless = value !== "false";
        break;
      case "no-profile-language":
        args.profileLang = false;
        break;
      case "check":
        args.check = true;
        break;
      case "login":
        args.login = value;
        break;
      case "chrome":
        args.chrome = value;
        break;
      case "help":
        args.help = true;
        break;
      default:
        break;
    }
  }
  return args;
};
// ---------------------------------------------------------------------------
// Чистые помощники — их проверяют тесты (scripts/screenshots.test.mjs).
// ---------------------------------------------------------------------------

// Куда писать снимки: --out-dir важнее спека, иначе папка языка из спека.
// Иначе `--lang en` падал бы в русскую папку и молча перезаписывал её.
export const deriveOutDir = (specDir, spec, { lang, outDir } = {}) => {
  if (outDir) return outDir;
  const base = spec.outDir || ".";
  if (!lang || lang === "ru") return path.join(specDir, base);
  return path.join(specDir, base.replace(/([\\/])ru([\\/])/, `$1${lang}$2`));
};

// Отпечаток снимка: одинаковые адрес, шаги и обрезка почти всегда означают,
// что шаг не сработал и в кадре оказалась та же страница, что у соседнего.
export const shotFingerprint = (shot) =>
  JSON.stringify({
    url: shot.url,
    actions: shot.actions || [],
    clip: shot.clip || null,
  });

export const validateSpec = (spec) => {
  const errors = [];
  const warnings = [];
  const shots = spec.shots || [];

  if (!shots.length) errors.push("в спеке нет ни одного снимка");

  const files = new Set();
  const fingerprints = new Map();

  shots.forEach((shot, index) => {
    const label = shot.file || `#${index}`;
    if (!shot.file) errors.push(`снимок #${index}: нет поля file`);
    if (!shot.url) errors.push(`${label}: нет поля url`);
    if (shot.file && files.has(shot.file)) {
      errors.push(`${label}: имя файла повторяется`);
    }
    if (shot.file) files.add(shot.file);

    if (shot.clip) {
      const selectors = shot.clip.union || [shot.clip.selector];
      if (!selectors.filter(Boolean).length) {
        errors.push(`${label}: в clip нет selector или union`);
      }
    }

    const fingerprint = shotFingerprint(shot);
    if (fingerprints.has(fingerprint)) {
      warnings.push(
        `${label}: те же url и шаги, что у «${fingerprints.get(fingerprint)}» — снимки, скорее всего, совпадут`
      );
    } else {
      fingerprints.set(fingerprint, label);
    }
  });

  return { errors, warnings };
};

// Область снимка: padding расширяет границы, maxHeight ограничивает высоту,
// чтобы в документацию не попадал «пол-экрана».
export const normalizeClip = (rect, { padding = 0, maxHeight } = {}) => {
  if (!rect) return null;
  const pad = Number(padding) || 0;
  const x = Math.max(0, Math.round(rect.x - pad));
  const y = Math.max(0, Math.round(rect.y - pad));
  const width = Math.max(1, Math.round(rect.width + pad * 2));
  let height = Math.max(1, Math.round(rect.height + pad * 2));
  if (maxHeight && height > maxHeight) height = Math.round(maxHeight);
  return { x, y, width, height, scale: 1 };
};

// Выражение для страницы: прямоугольник обрезки в координатах документа.
// union — общий bounding box нескольких блоков (панель фильтров + таблица).
export const buildClipExpression = (clip) => {
  const selectors = (clip.union || [clip.selector]).filter(Boolean);
  return `(() => {
    const selectors = ${JSON.stringify(selectors)};
    const boxes = selectors
      .map((selector) => document.querySelector(selector))
      .filter(Boolean)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          left: rect.left + window.scrollX,
          top: rect.top + window.scrollY,
          right: rect.right + window.scrollX,
          bottom: rect.bottom + window.scrollY,
        };
      });
    if (!boxes.length) return null;
    const left = Math.min(...boxes.map((box) => box.left));
    const top = Math.min(...boxes.map((box) => box.top));
    const right = Math.max(...boxes.map((box) => box.right));
    const bottom = Math.max(...boxes.map((box) => box.bottom));
    // Правее видимой области содержимое не отрисовано (скролл внутри
    // контейнера), поэтому кадр не должен вылезать за clientWidth.
    const visibleRight = window.scrollX + document.documentElement.clientWidth;
    return {
      x: left,
      y: top,
      width: Math.max(1, Math.min(right, visibleRight) - left),
      height: bottom - top,
    };
  })()`;
};

// Заполнение полей «как пользователь»: React слушает input/change, поэтому
// значение ставится нативным сеттером, а не присваиванием el.value.
// `values` заполняет все найденные поля по порядку (калькуляторы), `value` —
// только первое.
export const fillExpression = ({ selector, value, values }) => {
  const list = (Array.isArray(values) ? values : [value])
    .filter((item) => item !== undefined)
    .map((item) => String(item));

  if (!list.length) return "false";

  return `(() => {
    const elements = [...document.querySelectorAll(${JSON.stringify(selector)})];
    if (!elements.length) return false;
    const values = ${JSON.stringify(list)};
    elements.forEach((element, index) => {
      const next = values[index] !== undefined ? values[index] : values[values.length - 1];
      const proto = element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : element instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(element, next);
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    });
    return true;
  })()`;
};

// Куки из ответа логина: приложение делит Django-сессию с админкой (SSO),
// поэтому JWT принимается, только пока активна сессия того же пользователя.
// `sessionid` (httpOnly) нужно положить и в браузер, и в запросы скрипта;
// `refresh_token` — чтобы длинный прогон сам продлевал access.
export const authCookiesFromResponse = (response) => {
  const headers = response?.headers;
  const list =
    typeof headers?.getSetCookie === "function"
      ? headers.getSetCookie()
      : [headers?.get?.("set-cookie")].filter(Boolean);
  const cookies = {};
  for (const raw of list) {
    const text = String(raw);
    for (const name of ["refresh_token", "sessionid"]) {
      const match = new RegExp(`(?:^|,\\s*)${name}=([^;]+)`).exec(text);
      if (match) cookies[name] = match[1];
    }
  }
  return cookies;
};

// Логин по паролю: POST /api/token/ — тот же путь, что у формы входа
// приложения. Возвращает объект в формате файла токена:
// {access, refresh, username, sessionId}. Нужен, чтобы ручная съёмка не
// требовала запускать Django из консоли и выпускать токен вручную.
export const loginForToken = async (baseUrl, credentials) => {
  const separator = String(credentials).indexOf(":");
  if (separator <= 0) {
    throw new Error("--login ждёт «пользователь:пароль»");
  }
  const username = credentials.slice(0, separator);
  const password = credentials.slice(separator + 1);

  const response = await fetch(`${baseUrl}/api/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    throw new Error(`логин ${username} → HTTP ${response.status}`);
  }

  const data = await response.json();
  if (!data.access) {
    throw new Error("в ответе на логин нет access-токена");
  }

  const cookies = authCookiesFromResponse(response);
  const refresh = data.refresh || cookies.refresh_token || null;
  const sessionId = cookies.sessionid || null;

  return {
    access: data.access,
    ...(refresh ? { refresh } : {}),
    username: data.username || username,
    ...(sessionId ? { sessionId } : {}),
  };
};

const readToken = (file) => {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    return raw.access ? raw : null;
  } catch {
    return null;
  }
};

// Срок жизни access-токена — 10 минут. Предупреждаем заранее: штраф за
// просрочку — пустые списки и «как будто не залогинен».
const accessTokenMinutesLeft = (access) => {
  try {
    const payload = JSON.parse(
      Buffer.from(String(access).split(".")[1], "base64url").toString("utf8")
    );
    if (!payload.exp) return null;
    return Math.round((payload.exp * 1000 - Date.now()) / 60000);
  } catch {
    return null;
  }
};

const findChrome = (explicit) => {
  const candidates = explicit ? [explicit, ...CHROME_CANDIDATES] : CHROME_CANDIDATES;
  const found = candidates.find((candidate) => candidate && fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      "Не найден Chrome. Укажите путь: --chrome \"C:/Program Files/Google/Chrome/Application/chrome.exe\" " +
        "или переменную окружения CHROME_PATH."
    );
  }
  return found;
};

// Запуск браузера. Порт сообщает сама Chrome строкой
// "DevTools listening on ws://127.0.0.1:PORT/devtools/browser/<id>",
// поэтому фиксированный порт не нужен и конфликтов не будет.
const launchChrome = async (chromePath, { headless, width, height }) => {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "photochem-shot-"));
  const args = [
    "--remote-debugging-port=0",
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-features=Translate",
    "about:blank",
  ];
  if (headless) args.unshift("--headless=new");

  const child = spawn(chromePath, args, { stdio: ["ignore", "pipe", "pipe"] });
  const browserWs = await new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(
      () => reject(new Error("Chrome не сообщил адрес CDP за 20 секунд")),
      20000
    );
    const onData = (chunk) => {
      buffer += chunk.toString();
      const match = buffer.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    };
    child.stderr.on("data", onData);
    child.stdout.on("data", onData);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });

  return {
    child,
    browserWs,
    // Chrome на Windows не всегда успевает освободить файлы профиля сразу:
    // ждём выхода процесса и только потом удаляем каталог (и не падаем, если
    // не получилось — он всё равно во временной папке).
    close: async () => {
      try {
        child.kill();
      } catch {
        /* процесс уже завершился */
      }
      await new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", resolve);
        setTimeout(resolve, 3000);
      });
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          fs.rmSync(profileDir, { recursive: true, force: true });
          return;
        } catch {
          await sleep(400);
        }
      }
    },
  };
};

// Минимальный CDP-клиент: запрос-ответ по id + шина событий страницы.
class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Set();
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
      }
      this.listeners.forEach((listener) => listener(message));
    });
  }

  static async open(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    return new CdpSession(ws);
  }

  send(method, params = {}) {
    this.seq += 1;
    const id = this.seq;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`Таймаут вызова ${method}`));
        }
      }, 30000);
    });
  }

  once(method, timeout = 15000) {
    return new Promise((resolve) => {
      const listener = (message) => {
        if (message.method !== method) return;
        this.listeners.delete(listener);
        resolve(message.params);
      };
      this.listeners.add(listener);
      setTimeout(() => {
        this.listeners.delete(listener);
        resolve(null);
      }, timeout);
    });
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Ошибка выполнения в странице");
    }
    return result.result.value;
  }
}

// Поиск кликабельного элемента по тексту: удобнее, чем селекторы в спеке.
// Принимает строку или массив строк — один спек работает и для ru, и для en.
const clickByTextExpr = (text) => {
  const targets = JSON.stringify(Array.isArray(text) ? text : [text]);
  return `(() => {
    const targets = ${targets};
    const nodes = [
      ...document.querySelectorAll(
        "button, a, [role=tab], [role=button], .nav-link, .accordion-button, .card-header, label"
      ),
    ];
    for (const target of targets) {
      const el = nodes.find((node) => (node.innerText || "").trim().includes(target));
      if (el) {
        el.click();
        return true;
      }
    }
    return false;
  })()`;
};

// Ожидание состояния страницы: вместо «магических» пауз в спеке.
// Возвращает false по таймауту — вызывающий код предупредит, что шаг не сработал.
const waitForCondition = async (page, expression, timeout = 8000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(expression)) return true;
    await sleep(200);
  }
  return false;
};

// Шаги из спеки. Шаг возвращает false, если не сработал — печатаем предупреждение,
// но снимок всё равно делаем (лучше картинка без модалки, чем ничего).
const runAction = async (page, action) => {
  if (action.wait) {
    await sleep(action.wait);
    return true;
  }
  if (action.scroll !== undefined) {
    await page.evaluate(`window.scrollTo(0, ${Number(action.scroll)}); true`);
    await sleep(400);
    return true;
  }
  if (action.eval) {
    const result = await page.evaluate(action.eval);
    await sleep(action.after || 400);
    // Скрипт может вернуть false — тогда шаг считается невыполненным.
    return result === undefined ? true : Boolean(result);
  }
  // Отладка спека: печатает результат выражения (например, число найденных
  // элементов), не влияя на страницу.
  if (action.probe) {
    const value = await page.evaluate(action.probe);
    console.log(`  probe ${action.label || ""}: ${JSON.stringify(value)}`);
    return true;
  }
  if (action.click) {
    const ok = await page.evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(action.click)}); if (!el) return false; el.click(); return true; })()`
    );
    await sleep(action.after || 700);
    return ok;
  }
  if (action.clickText) {
    const ok = await page.evaluate(clickByTextExpr(action.clickText));
    await sleep(action.after || 700);
    return ok;
  }
  if (action.hover) {
    const point = await page.evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(action.hover)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
    );
    if (!point) return false;
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
    await sleep(action.after || 400);
    return true;
  }
  // Нативный список <select> раскрывается только настоящим кликом мыши.
  if (action.openSelect) {
    const moved = await page.evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(action.openSelect)}); if (!el) return false; el.scrollIntoView({ block: "center" }); return true; })()`
    );
    if (!moved) return false;
    await sleep(400);
    const point = await page.evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(action.openSelect)}); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`
    );
    for (const type of ["mousePressed", "mouseReleased"]) {
      await page.send("Input.dispatchMouseEvent", {
        type,
        x: point.x,
        y: point.y,
        button: "left",
        clickCount: 1,
      });
    }
    await sleep(action.after || 600);
    return true;
  }
  if (action.select) {
    const { selector, value } = action.select;
    const ok = await page.evaluate(
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
        setter.call(el, ${JSON.stringify(String(value))});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
      })()`
    );
    await sleep(action.after || 900);
    return ok;
  }
  // Ждём, пока элемент появится: после клика данные приходят по сети, и
  // фиксированная пауза либо слишком короткая, либо слишком длинная.
  if (action.waitFor) {
    return waitForCondition(
      page,
      `Boolean(document.querySelector(${JSON.stringify(action.waitFor)}))`,
      action.timeout || 8000
    );
  }
  if (action.waitForText) {
    const targets = JSON.stringify(
      Array.isArray(action.waitForText)
        ? action.waitForText
        : [action.waitForText]
    );
    return waitForCondition(
      page,
      `(() => {
        const text = document.body.innerText || "";
        const targets = ${targets};
        return targets.some((target) => text.includes(target));
      })()`,
      action.timeout || 8000
    );
  }
  if (action.fill) {
    const ok = await page.evaluate(fillExpression(action.fill));
    await sleep(action.after || 600);
    return ok;
  }
  return false;
};

// Размер вьюпорта, достаточный, чтобы clip целиком попал в область отрисовки
// фиксированного фона body.
export const viewportForClip = (clip, { width, height }) => ({
  width: Math.max(width, Math.ceil(clip.x + clip.width)),
  height: Math.max(height, Math.ceil(clip.y + clip.height)),
});

// Длинный снимок: расширяем «экран» до высоты страницы и снимаем обычным
// способом. Через captureBeyondViewport нельзя: у body стоит
// background-attachment: fixed, и за пределами вьюпорта фон не отрисовывается
// — низ снимка оставался пустым.
const captureFullPage = async (page, { width, height, maxHeight }) => {
  const measure = async () => {
    const metrics = await page.send("Page.getLayoutMetrics");
    const size = metrics.cssContentSize || metrics.contentSize;
    return { width: Math.ceil(size.width), height: Math.ceil(size.height) };
  };

  let size = await measure();
  let target = maxHeight ? Math.min(size.height, Math.round(maxHeight)) : size.height;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width: Math.max(width, size.width),
      height: target,
      deviceScaleFactor: 1,
      mobile: false,
    });
    // Ждём reflow и подгрузку ленивых картинок под новый размер.
    await sleep(350);
    const next = await measure();
    if (!maxHeight && next.height > target + 8) {
      target = next.height;
      continue;
    }
    break;
  }

  const image = await page.send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: false,
  });

  // Возвращаем обычный вьюпорт: следующий снимок снимается как раньше.
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  return image;
};

// Снимок обрезанной области. Если блок выше/ниже вьюпорта, временно
// расширяем вьюпорт до его границ: иначе fixed-фон body обрывается на высоте
// окна, и нижняя часть длинного снимка получает чужой/пустой фон.
const captureClip = async (page, { width, height, clip, clipSpec }) => {
  const needed = viewportForClip(clip, { width, height });
  const needsExpand = needed.width > width || needed.height > height;
  if (!needsExpand) {
    return page.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip,
    });
  }

  const previousScroll = await page.evaluate(
    "({ x: window.scrollX, y: window.scrollY })"
  );
  await page.evaluate("window.scrollTo(0, 0)");
  await page.send("Emulation.setDeviceMetricsOverride", {
    width: needed.width,
    height: needed.height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(350);

  let finalClip = clip;
  if (clipSpec) {
    const rect = await page.evaluate(buildClipExpression(clipSpec));
    if (rect) finalClip = normalizeClip(rect, clipSpec);
  }

  try {
    return await page.send("Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: finalClip,
    });
  } finally {
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.evaluate(
      `window.scrollTo(${previousScroll.x}, ${previousScroll.y})`
    );
    await sleep(150);
  }
};

// Профильные запросы нужны ради языка: приложение берёт язык из профиля и
// перетирает localStorage, поэтому «английские» снимки без правки профиля
// получаются русскими. Ставим язык на время прогона и возвращаем обратно.
const apiRequest = async (baseUrl, token, method, path, body) => {
  const response = await fetch(`${baseUrl}/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token.access}`,
      // SSO: JWT принимается только при активной Django-сессии того же
      // пользователя — без cookie запрос получит 401.
      ...(token.sessionId ? { Cookie: `sessionid=${token.sessionId}` } : {}),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${method} ${path} → HTTP ${response.status}`);
  return response.status === 204 ? null : response.json();
};

const help = () => {
  console.log(`Снимки экранов для справки.

  node frontend/scripts/screenshots.mjs [параметры]

  --spec <файл>         спек (по умолчанию scripts/screenshots.spec.json)
  --out-dir <папка>     переопределить папку вывода (по умолчанию — папка
                        языка из спека: --lang en → content/en/.../images)
  --only <подстрока>    снимать только файлы, в имени которых есть подстрока
  --lang <ru|en>        язык интерфейса (по умолчанию ru); переключается в
                        профиле на время прогона и возвращается после
  --no-profile-language не трогать язык профиля
  --theme <light|dark>  тема для снимков без явной темы в спеке
  --token-file <файл>   JSON с access/refresh/sessionId (см. scripts/README.md)
  --login <user:пароль> залогиниться через POST /api/token/ и снимать от имени
                        этого пользователя (проще, чем выпускать токен руками)
  --base-url <url>      адрес приложения (по умолчанию из спека или localhost:3000)
  --settle <мс>         пауза после загрузки страницы
  --headless=false      показать окно браузера (для отладки)
  --chrome <путь>       путь к Chrome/Chromium
  --check               только проверить спек (без браузера и снимков)
`);
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    help();
    return;
  }

  const specPath = path.resolve(args.spec);
  // BOM снимаем: JSON.parse на нём падает, а Windows-редакторы его добавляют.
  const specText = fs.readFileSync(specPath, "utf8").replace(/^\uFEFF/, "");
  const spec = JSON.parse(specText);
  const baseUrl = (args.baseUrl || spec.baseUrl || "http://localhost:3000").replace(/\/$/, "");
  const outDir = deriveOutDir(path.dirname(specPath), spec, {
    lang: args.lang,
    outDir: args.outDir,
  });

  // Проверка спека без браузера: --check ловит повторяющиеся файлы и снимки
  // с одинаковыми шагами (признак того, что шаг молча не срабатывает).
  const report = validateSpec(spec);
  if (args.check) {
    console.log(
      `Спек ${path.relative(process.cwd(), specPath)}: снимков ${spec.shots?.length || 0}`
    );
    report.warnings.forEach((warning) => console.warn(`  ! ${warning}`));
    report.errors.forEach((error) => console.error(`  x ${error}`));
    if (report.errors.length) {
      process.exitCode = 1;
      return;
    }
    console.log("Проверка спека пройдена.");
    return;
  }
  report.warnings.forEach((warning) => console.warn(`  ! ${warning}`));
  if (report.errors.length) {
    report.errors.forEach((error) => console.error(`  x ${error}`));
    throw new Error("Спек не прошёл проверку: исправьте ошибки выше");
  }

  let token = readToken(args.tokenFile);

  // Самый простой ручной путь: залогиниться паролем, без Django в консоли.
  if (!token && args.login) {
    try {
      token = await loginForToken(baseUrl, args.login);
      console.log(`Токен получен логином «${token.username}»`);
    } catch (error) {
      console.warn(
        `Логин не удался (${error.message}) — снимаю как анонимный посетитель.`
      );
    }
  }

  if (!token) {
    console.warn(
      `Токен не найден (${args.tokenFile}) — снимаю как анонимный посетитель. ` +
        "Передайте --login пользователь:пароль или выпустите токен — " +
        "см. frontend/scripts/README.md."
    );
  } else {
    const left = accessTokenMinutesLeft(token.access);
    if (left !== null && left < 5) {
      console.warn(
        `Access-токену осталось ${left} мин. Перевыпустите его (см. scripts/README.md), ` +
          "иначе снимки будут с пустыми списками."
      );
    }
    if (!token.sessionId) {
      console.warn(
        "В токене нет sessionId — API требует активную сессию браузера (SSO), " +
          "запросы получат 401. Используйте --login или выпустите токен с sessionId " +
          "(см. scripts/README.md)."
      );
    }
  }

  const shots = (spec.shots || []).filter(
    (shot) => !args.only || shot.file.includes(args.only)
  );
  if (!shots.length) {
    console.warn("В спеке нет подходящих снимков.");
    return;
  }

  // Язык интерфейса берётся из профиля пользователя, поэтому на время прогона
  // переключаем его и возвращаем исходный в finally.
  let profileLanguage = null;
  if (token && args.profileLang !== false) {
    try {
      const profile = await apiRequest(baseUrl, token, "GET", "/profile/");
      profileLanguage = profile?.language || null;
      if (profileLanguage && profileLanguage !== args.lang) {
        await apiRequest(baseUrl, token, "PUT", "/profile/", { language: args.lang });
        console.log(`Язык профиля: ${profileLanguage} → ${args.lang} (вернём после прогона)`);
      }
    } catch (error) {
      console.warn(`Не удалось переключить язык профиля: ${error.message}`);
      profileLanguage = null;
    }
  }

  const width = spec.viewport?.width || args.width;
  const height = spec.viewport?.height || args.height;
  const browser = await launchChrome(findChrome(args.chrome), {
    headless: args.headless,
    width,
    height,
  });

  let page = null;
  try {
    const { port } = new URL(browser.browserWs.replace("ws://", "http://"));
    const target = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
      method: "PUT",
    }).then((response) => response.json());

    page = await CdpSession.open(target.webSocketDebuggerUrl);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Network.enable");
    // Ошибки страницы не должны теряться: без них непонятно, почему waitFor
    // не дождался элемента и в справку попал экран «Что-то пошло не так».
    page.listeners.add((message) => {
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params?.exceptionDetails;
        const description =
          details?.exception?.description || details?.text || "unknown error";
        console.warn(`  ! JS-исключение на странице: ${description}`);
      }
      if (
        message.method === "Runtime.consoleAPICalled" &&
        message.params?.type === "error"
      ) {
        const text = (message.params.args || [])
          .map((arg) => arg.value ?? arg.description ?? "")
          .join(" ");
        console.warn(`  ! console.error: ${text}`);
      }
    });
    await page.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // Refresh-токен приложение держит в httpOnly-куке `refresh_token` и по ней
    // само продлевает access-токен (он живёт 10 минут). Кладём куку руками —
    // тогда длинный прогон спека не упирается в истёкший токен.
    if (token?.refresh) {
      await page.send("Network.setCookie", {
        name: "refresh_token",
        value: token.refresh,
        url: baseUrl,
        path: "/",
        httpOnly: true,
        secure: baseUrl.startsWith("https"),
        sameSite: "Lax",
      });
    }
    // Сессия браузера, общая с /admin/ (SSO): без неё API отвечает 401 на
    // каждый запрос с JWT, и вместо данных в кадр попадёт экран входа.
    if (token?.sessionId) {
      await page.send("Network.setCookie", {
        name: "sessionid",
        value: token.sessionId,
        url: baseUrl,
        path: "/",
        httpOnly: true,
        secure: baseUrl.startsWith("https"),
        sameSite: "Lax",
      });
    }

    // Один раз открываем приложение, чтобы получить доступ к localStorage
    // своего origin: дальше только выставляем тему/язык/токен и навигируем.
    const bootstrap = page.once("Page.loadEventFired");
    await page.send("Page.navigate", { url: `${baseUrl}/` });
    await bootstrap;
    await sleep(500);

    // Одинаковые файлы в одном прогоне — почти всегда «шаг не сработал»:
    // в кадре оказалась та же страница, что и у соседнего снимка.
    const seenHashes = new Map();
    let duplicates = 0;

    for (const shot of shots) {
      const theme = shot.theme || args.theme;
      const lang = shot.lang || args.lang;
      const storedTokens = token
        ? JSON.stringify({ access: token.access, refresh: token.refresh })
        : null;

      await page.evaluate(
        `(() => {
          localStorage.setItem("theme", ${JSON.stringify(theme)});
          localStorage.setItem("photochem_lang", ${JSON.stringify(lang)});
          ${storedTokens ? `localStorage.setItem("access_token", ${JSON.stringify(storedTokens)});` : ""}
          ${token ? `localStorage.setItem("username", ${JSON.stringify(token.username || "")});` : ""}
          return true;
        })()`
      );

      const url = shot.url.startsWith("http") ? shot.url : baseUrl + shot.url;
      const navigated = page.once("Page.loadEventFired");
      await page.send("Page.navigate", { url });
      await navigated;
      await sleep(shot.settleMs || args.settleMs);

      for (const action of shot.actions || []) {
        const ok = await runAction(page, action);
        if (!ok) console.warn(`  ! шаг ${JSON.stringify(action)} не сработал: ${shot.file}`);
      }

      const file = path.resolve(outDir, shot.file);
      fs.mkdirSync(path.dirname(file), { recursive: true });

      let image;
      if (shot.fullPage) {
        image = await captureFullPage(page, {
          width,
          height,
          maxHeight: shot.fullPageMaxHeight,
        });
      } else {
        // Обрезка: в документацию попадает нужный блок (панель фильтров,
        // модалка, строка), а не вся страница.
        let clip = null;
        if (shot.clip) {
          const rect = await page.evaluate(buildClipExpression(shot.clip));
          if (rect) {
            clip = normalizeClip(rect, shot.clip);
          } else {
            console.warn(
              `  ! не найдена область обрезки ${JSON.stringify(shot.clip)}: ${shot.file} — снимаю всю страницу`
            );
          }
        }

        if (clip) {
          image = await captureClip(page, {
            width,
            height,
            clip,
            clipSpec: shot.clip,
          });
        } else {
          image = await page.send("Page.captureScreenshot", {
            format: "png",
            captureBeyondViewport: false,
          });
        }
      }
      const bytes = Buffer.from(image.data, "base64");
      fs.writeFileSync(file, bytes);

      const hash = crypto.createHash("sha1").update(bytes).digest("hex");
      const twin = seenHashes.get(hash);
      if (twin) {
        duplicates += 1;
        console.warn(
          `  ! ${shot.file} совпал с ${twin} — вероятно, шаг не сработал`
        );
      } else {
        seenHashes.set(hash, shot.file);
      }

      console.log(`  ${path.relative(process.cwd(), file)}`);
    }

    console.log(
      `Готово: ${shots.length} снимков в ${path.relative(process.cwd(), outDir)}` +
        (duplicates ? `, совпадающих файлов: ${duplicates}` : "")
    );
  } finally {
    if (page) page.ws.close();
    await browser.close();
    if (token && profileLanguage && profileLanguage !== args.lang) {
      try {
        await apiRequest(baseUrl, token, "PUT", "/profile/", {
          language: profileLanguage,
        });
        console.log(`Язык профиля возвращён: ${profileLanguage}`);
      } catch (error) {
        console.warn(`Не удалось вернуть язык профиля: ${error.message}`);
      }
    }
  }
};

// Скрипт запускается и как CLI, и импортируется тестами (scripts/screenshots.test.mjs):
// поэтому main() вызываем только при прямом запуске.
const invokedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(
      new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")
    );

if (invokedDirectly) {
  main().catch((error) => {
    console.error("Ошибка:", error.message);
    process.exitCode = 1;
  });
}


// frontend/scripts/screenshots.test.mjs
//
// Скрипт снимков — часть инструментов, а не «одноразовый файл»: он падал
// молча (шаг не срабатывал, в документацию уезжал полный экран вместо панели),
// поэтому проверяем валидатор спека, обрезку и вычисление папки вывода.
import { afterEach, describe, expect, test, vi } from "vitest";

import spec from "./screenshots.spec.json";
import {
  authCookiesFromResponse,
  buildClipExpression,
  deriveOutDir,
  fillExpression,
  loginForToken,
  normalizeClip,
  parseArgs,
  shotFingerprint,
  validateSpec,
  viewportForClip,
} from "./screenshots.mjs";

afterEach(() => {
  vi.unstubAllGlobals();
});

const shotByFile = (file) => spec.shots.find((shot) => shot.file === file);

describe("screenshots.spec.json", () => {
  test("проходит валидацию без ошибок", () => {
    const { errors } = validateSpec(spec);

    expect(errors).toEqual([]);
  });

  test("нет снимков с одинаковыми шагами (признак несработавшего шага)", () => {
    const { warnings } = validateSpec(spec);

    expect(warnings).toEqual([]);
  });

  test("снимки фильтров обрезаны до самой панели", () => {
    const filtersShots = spec.shots.filter((shot) =>
      shot.file.endsWith("-filters.png")
    );

    expect(filtersShots.length).toBeGreaterThan(0);
    for (const shot of filtersShots) {
      // Панель фильтров — самостоятельный снимок, а не «вся страница».
      expect(shot.clip?.selector, shot.file).toMatch(/-filters-panel$/);
    }
  });

  test("снимок диалога ручного слияния открывает модалку и выбирает цель", () => {
    const shot = shotByFile("knowledge-merge-dialog.png");

    expect(shot, "knowledge-merge-dialog.png").toBeTruthy();
    expect(shot.clip?.selector).toBe(".modal.show .modal-content");
    expect(
      shot.actions?.some(
        (action) => action.select?.selector === "#mergeTargetSelect"
      )
    ).toBe(true);
  });

  test("снимки лабораторий покрывают список, форму и карточку просмотра", () => {
    for (const file of [
      "knowledge-labs.png",
      "knowledge-lab-form.png",
      "knowledge-lab-detail.png",
    ]) {
      expect(shotByFile(file), file).toBeTruthy();
    }
  });

  test("снимок таймера запускает процесс, а не показывает пустой экран", () => {
    const shot = shotByFile("timer.png");

    expect(shot.url).toBe("/timer-setup");
    expect(shot.actions?.some((action) => action.clickText)).toBe(true);
  });

  test("каждый снимок имеет адрес и уникальное имя файла", () => {
    const files = spec.shots.map((shot) => shot.file);

    expect(new Set(files).size).toBe(files.length);
    for (const shot of spec.shots) {
      expect(shot.url, shot.file).toBeTruthy();
    }
  });
});

describe("validateSpec", () => {
  test("ловит повторяющиеся шаги", () => {
    const { warnings } = validateSpec({
      shots: [
        { file: "a.png", url: "/films" },
        { file: "b.png", url: "/films" },
      ],
    });

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("b.png");
  });

  test("ловит отсутствие file/url и повторы имён", () => {
    const { errors } = validateSpec({
      shots: [
        { file: "a.png", url: "/" },
        { file: "a.png" },
        { url: "/films" },
      ],
    });

    expect(errors.join("\n")).toMatch(/нет поля url/);
    expect(errors.join("\n")).toMatch(/нет поля file/);
    expect(errors.join("\n")).toMatch(/имя файла повторяется/);
  });

  test("пустой спек — ошибка", () => {
    expect(validateSpec({ shots: [] }).errors).not.toHaveLength(0);
  });
});

describe("normalizeClip", () => {
  test("padding расширяет область, maxHeight ограничивает высоту", () => {
    const clip = normalizeClip(
      { x: 10, y: 20, width: 100, height: 400 },
      { padding: 5, maxHeight: 200 }
    );

    expect(clip).toEqual({ x: 5, y: 15, width: 110, height: 200, scale: 1 });
  });

  test("не пускает область за левый и верхний край", () => {
    const clip = normalizeClip(
      { x: 2, y: 3, width: 50, height: 50 },
      { padding: 10 }
    );

    expect(clip.x).toBe(0);
    expect(clip.y).toBe(0);
    expect(clip.width).toBe(70);
  });

  test("без прямоугольника — null", () => {
    expect(normalizeClip(null)).toBeNull();
  });
});

describe("viewportForClip", () => {
  test("расширяет вьюпорт под высокий/широкий clip", () => {
    expect(
      viewportForClip(
        { x: 10, y: 50, width: 500, height: 1200 },
        { width: 1600, height: 1000 }
      )
    ).toEqual({ width: 1600, height: 1250 });
    expect(
      viewportForClip(
        { x: 200, y: 10, width: 1500, height: 300 },
        { width: 1600, height: 1000 }
      )
    ).toEqual({ width: 1700, height: 1000 });
  });

  test("не уменьшает вьюпорт для маленького clip", () => {
    expect(
      viewportForClip(
        { x: 0, y: 0, width: 400, height: 200 },
        { width: 1600, height: 1000 }
      )
    ).toEqual({ width: 1600, height: 1000 });
  });
});

describe("deriveOutDir", () => {
  const specDir = "/repo/frontend/scripts";
  // На Windows path.join даёт обратные слэши — сравниваем без них.
  const slashes = (value) => value.replace(/\\/g, "/");

  test("по умолчанию — папка из спека (ru)", () => {
    expect(slashes(deriveOutDir(specDir, spec, { lang: "ru" }))).toContain(
      "content/ru/features/images"
    );
  });

  test("для другого языка — папка этого языка, а не перезапись ru", () => {
    expect(slashes(deriveOutDir(specDir, spec, { lang: "en" }))).toContain(
      "content/en/features/images"
    );
  });

  test("явный --out-dir важнее всего", () => {
    expect(deriveOutDir(specDir, spec, { lang: "en", outDir: "/tmp/shots" })).toBe(
      "/tmp/shots"
    );
  });
});

describe("shotFingerprint и выражения для страницы", () => {
  test("отпечаток учитывает url, шаги и обрезку", () => {
    const base = { url: "/films" };

    expect(shotFingerprint(base)).toBe(shotFingerprint({ url: "/films" }));
    expect(shotFingerprint(base)).not.toBe(
      shotFingerprint({ url: "/films", clip: { selector: "#a" } })
    );
  });

  test("buildClipExpression объединяет несколько блоков", () => {
    const expression = buildClipExpression({
      union: ["#films-filters-panel", "#films-table"],
    });

    expect(expression).toContain("#films-filters-panel");
    expect(expression).toContain("#films-table");
  });

  test("fillExpression ставит значение нативным сеттером (React это видит)", () => {
    const expression = fillExpression({
      selector: "input#name",
      value: "Nikon FM2",
    });

    expect(expression).toContain("HTMLInputElement.prototype");
    expect(expression).toContain("Nikon FM2");
    expect(expression).toContain("new Event(\"input\"");
  });
});

describe("parseArgs", () => {
  test("читает --lang, --only и --check", () => {
    const args = parseArgs(["--lang", "en", "--only", "films", "--check"]);

    expect(args.lang).toBe("en");
    expect(args.only).toBe("films");
    expect(args.check).toBe(true);
  });

  test("читает --login", () => {
    const args = parseArgs(["--login", "admin:secret"]);

    expect(args.login).toBe("admin:secret");
  });

  test("понимает --headless=false и --no-profile-language", () => {
    const args = parseArgs(["--headless=false", "--no-profile-language"]);

    expect(args.headless).toBe(false);
    expect(args.profileLang).toBe(false);
  });
});

describe("loginForToken", () => {
  const respond = (payload, { ok = true, status = 200 } = {}) =>
    vi.fn(async () => ({
      ok,
      status,
      json: async () => payload,
    }));

  test("логинится через /api/token/ и отдаёт токен в формате файла", async () => {
    const fetchMock = respond({ access: "a", refresh: "r", username: "admin" });
    vi.stubGlobal("fetch", fetchMock);

    const token = await loginForToken("http://localhost:3000", "admin:p@ss:word");

    expect(token).toEqual({ access: "a", refresh: "r", username: "admin" });
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/token/",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ username: "admin", password: "p@ss:word" }),
      })
    );
  });

  test("сообщает об отказе во входе", async () => {
    vi.stubGlobal("fetch", respond({}, { ok: false, status: 401 }));

    await expect(loginForToken("http://localhost:3000", "admin:bad")).rejects.toThrow(
      "HTTP 401"
    );
  });

  test("требует формат «пользователь:пароль»", async () => {
    await expect(loginForToken("http://localhost:3000", "admin")).rejects.toThrow(
      "пользователь:пароль"
    );
  });

  // Приложение делит Django-сессию с админкой (SSO): без sessionid JWT не
  // принимается, а refresh теперь приходит только кукой (в теле — access).
  test("берёт refresh и sessionid из кук ответа (SSO)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ access: "a" }),
        headers: {
          getSetCookie: () => [
            "refresh_token=r; Path=/; HttpOnly; SameSite=Lax",
            "sessionid=sess123; Path=/; HttpOnly; SameSite=Lax",
          ],
        },
      }))
    );

    const token = await loginForToken("http://localhost:3000", "admin:p@ss");

    expect(token).toEqual({
      access: "a",
      refresh: "r",
      username: "admin",
      sessionId: "sess123",
    });
  });
});

describe("authCookiesFromResponse", () => {
  test("достаёт refresh_token и sessionid из отдельных Set-Cookie", () => {
    const response = {
      headers: {
        getSetCookie: () => [
          "refresh_token=refresh-value; Path=/; HttpOnly; SameSite=Lax",
          "sessionid=session-value; Path=/; HttpOnly; SameSite=Lax",
        ],
      },
    };

    expect(authCookiesFromResponse(response)).toEqual({
      refresh_token: "refresh-value",
      sessionid: "session-value",
    });
  });

  test("переваривает склеенный заголовок set-cookie с датой в Expires", () => {
    const response = {
      headers: {
        get: () => (
          "refresh_token=refresh-value; Expires=Tue, 01 Jan 2030 00:00:00 GMT; Path=/, " +
          "sessionid=session-value; Path=/; HttpOnly"
        ),
      },
    };

    expect(authCookiesFromResponse(response)).toEqual({
      refresh_token: "refresh-value",
      sessionid: "session-value",
    });
  });
});

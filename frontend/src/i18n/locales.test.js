// frontend/src/i18n/locales.test.js
// JSON.parse молча перезаписывает повторяющиеся ключи: в объекте остаётся
// последнее значение. Именно так тост «Запись успешно обновлена!» превратился
// в «Обновлено: {{value}}» — второй `updated` перекрыл первый.
//
// Поэтому файлы словарей читаются как текст: повторяющиеся ключи ищем по
// отступу (файлы отформатированы по одному ключу на строку).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

// В jsdom-окружении `import.meta.url` — http-адрес, поэтому путь берём от cwd
// (vitest запускается из каталога frontend).
const localesDir = join(process.cwd(), "src", "i18n", "locales");

const findDuplicateKeys = (text) => {
  const stack = [{ indent: -1, path: "", keys: new Set() }];
  const duplicates = [];

  text.split(/\r?\n/).forEach((line, index) => {
    const match = line.match(/^(\s*)"((?:[^"\\]|\\.)+)"\s*:/);
    if (!match) return;

    const indent = match[1].length;
    const key = match[2];

    while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
      stack.pop();
    }

    const parent = stack[stack.length - 1];
    if (parent.keys.has(key)) {
      duplicates.push(`${parent.path}${key} (строка ${index + 1})`);
    }
    parent.keys.add(key);
    stack.push({ indent, path: `${parent.path}${key}.`, keys: new Set() });
  });

  return duplicates;
};

const localeFiles = (language) =>
  readdirSync(join(localesDir, language))
    .filter((name) => name.endsWith(".json"))
    .map((name) => ({ name, path: join(localesDir, language, name) }));

describe("findDuplicateKeys", () => {
  test("находит повтор ключа внутри одного объекта", () => {
    const text = [
      "{",
      '  "a": {',
      '    "b": "1",',
      '    "b": "2"',
      "  }",
      "}",
    ].join("\n");

    expect(findDuplicateKeys(text)).toEqual(["a.b (строка 4)"]);
  });

  test("одинаковые ключи в разных объектах — не дубликат", () => {
    const text = [
      "{",
      '  "one": { "name": "1" },',
      '  "two": { "name": "2" }',
      "}",
    ].join("\n");

    expect(findDuplicateKeys(text)).toEqual([]);
  });
});

describe("словари locales/*.json", () => {
  test.each(["ru", "en"])("%s: нет повторяющихся ключей", (language) => {
    const problems = localeFiles(language).flatMap(({ name, path }) =>
      findDuplicateKeys(readFileSync(path, "utf8")).map(
        (problem) => `${name}: ${problem}`
      )
    );

    expect(problems).toEqual([]);
  });
});

// frontend/src/i18n/i18n.test.js
import { describe, test, expect, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useTranslation } from "react-i18next";
import i18n, {
  LANGUAGE_STORAGE_KEY,
  domainDictionaries,
  resources,
} from "./index";
import LanguageSwitcher from "../components/LanguageSwitcher";

// Плоский список путей ключей: 'nav.films', 'language.names.ru', ...
const flattenKeys = (value, prefix = "") =>
  Object.entries(value).flatMap(([key, nested]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return nested && typeof nested === "object"
      ? flattenKeys(nested, path)
      : [path];
  });

// Русский язык требует форм _few/_many, английский обходится _one/_other —
// при сравнении состава словарей суффиксы плюрализации отбрасываем.
const withoutPluralSuffix = (key) =>
  key.replace(/_(zero|one|two|few|many|other)$/, "");

// Уникальные базовые ключи словаря (без форм плюрализации).
const dictionaryKeys = (dictionary) =>
  [...new Set(flattenKeys(dictionary).map(withoutPluralSuffix))].sort();

const Probe = () => {
  const { t } = useTranslation();
  return <span data-testid="probe">{t("nav.films")}</span>;
};

// i18next меняет язык асинхронно, поэтому ждём завершения внутри act(),
// иначе React ругается на обновление состояния вне act.
const switchLanguage = async (name) => {
  await act(async () => {
    await userEvent.click(screen.getByRole("button", { name }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

describe("i18n", () => {
  // Смена языка триггерит ре-рендер подписанных компонентов, поэтому
  // и в before/afterEach она тоже идёт через act().
  beforeEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  });

  afterEach(async () => {
    await act(async () => {
      await i18n.changeLanguage("ru");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    window.localStorage.clear();
  });

  test("словари ru и en совпадают по составу ключей", () => {
    expect(dictionaryKeys(resources.en.common)).toEqual(
      dictionaryKeys(resources.ru.common)
    );
  });

  test("доменные файлы не перекрывают ключи верхнего уровня", () => {
    Object.entries(domainDictionaries).forEach(([language, dictionaries]) => {
      const seen = new Set();
      dictionaries.forEach((dictionary) => {
        Object.keys(dictionary).forEach((key) => {
          expect(
            seen.has(key),
            `${language}: ключ "${key}" объявлен в нескольких доменных файлах`
          ).toBe(false);
          seen.add(key);
        });
      });
    });
  });

  test("в словарях нет пустых значений", () => {
    const emptyPaths = (value, prefix = "") =>
      Object.entries(value).flatMap(([key, nested]) => {
        const path = prefix ? `${prefix}.${key}` : key;
        if (nested && typeof nested === "object") {
          return emptyPaths(nested, path);
        }
        return typeof nested === "string" && nested.trim() === "" ? [path] : [];
      });

    Object.entries(resources).forEach(([language, namespaces]) => {
      Object.entries(namespaces).forEach(([namespace, dictionary]) => {
        expect(
          emptyPaths(dictionary),
          `${language}/${namespace}: пустые переводы`
        ).toEqual([]);
      });
    });
  });

  test("переключатель меняет язык интерфейса и запоминает выбор", async () => {
    render(
      <>
        <LanguageSwitcher />
        <Probe />
      </>
    );

    expect(screen.getByTestId("probe")).toHaveTextContent("Фотоплёнки");
    expect(document.documentElement.lang).toBe("ru");

    await switchLanguage("EN");

    expect(screen.getByTestId("probe")).toHaveTextContent("Films");
    expect(document.documentElement.lang).toBe("en");
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("en");

    await switchLanguage("RU");

    expect(screen.getByTestId("probe")).toHaveTextContent("Фотоплёнки");
    expect(document.documentElement.lang).toBe("ru");
  });

  test("переключатель — текстовый сегмент без классов btn", () => {
    render(<LanguageSwitcher variant="on-light" />);

    const ruButton = screen.getByRole("button", { name: "RU" });
    const enButton = screen.getByRole("button", { name: "EN" });

    // Тонкий вид: свои классы темы вместо «коробочных» .btn/.btn-group.
    expect(ruButton).toHaveClass("language-switcher__btn", "is-active");
    expect(ruButton).not.toHaveClass("btn");
    expect(enButton).not.toHaveClass("is-active");
    expect(ruButton).toHaveAttribute("aria-pressed", "true");
    expect(enButton).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("group")).toHaveClass(
      "language-switcher--on-light"
    );
  });

  test("отсутствующий ключ возвращает сам ключ, а не падает", () => {
    expect(i18n.t("nav.__missing_key__")).toBe("nav.__missing_key__");
  });
});

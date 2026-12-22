// frontend/src/i18n/index.js
// Каркас мультиязычности RU/EN.
//
// Язык выбирается в таком порядке:
//   1. localStorage['photochem_lang'] — явный выбор пользователя;
//   2. язык браузера (navigator.language);
//   3. fallback — русский.
//
// Все словари лежат в бандле, поэтому инициализация синхронная
// (initAsync: false) и t() доступен сразу при первом рендере.
//
// Словари разложены по доменам (locales/<lang>/*.json) и мержатся в один
// namespace 'common': ключи верхнего уровня в файлах не должны совпадать.
//
// Плюрализация: используйте Intl.PluralRules-суффиксы i18next
// (_one/_few/_many/_other) прямо в JSON, например:
//   "films_one": "{{count}} плёнка",
//   "films_few": "{{count}} плёнки",
//   "films_many": "{{count}} плёнок"
import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import ruCommon from "./locales/ru/common.json";
import ruAuth from "./locales/ru/auth.json";
import ruComponents from "./locales/ru/components.json";
import ruLanding from "./locales/ru/landing.json";
import ruProfile from "./locales/ru/profile.json";
import ruFilms from "./locales/ru/films.json";
import ruChemicals from "./locales/ru/chemicals.json";
import ruRecipes from "./locales/ru/recipes.json";
import ruScans from "./locales/ru/scans.json";
import ruTimer from "./locales/ru/timer.json";
import ruCalculators from "./locales/ru/calculators.json";
import ruAbout from "./locales/ru/about.json";
import ruImport from "./locales/ru/import.json";
import ruKnowledge from "./locales/ru/knowledge.json";

import enCommon from "./locales/en/common.json";
import enAuth from "./locales/en/auth.json";
import enComponents from "./locales/en/components.json";
import enLanding from "./locales/en/landing.json";
import enProfile from "./locales/en/profile.json";
import enFilms from "./locales/en/films.json";
import enChemicals from "./locales/en/chemicals.json";
import enRecipes from "./locales/en/recipes.json";
import enScans from "./locales/en/scans.json";
import enTimer from "./locales/en/timer.json";
import enCalculators from "./locales/en/calculators.json";
import enAbout from "./locales/en/about.json";
import enImport from "./locales/en/import.json";
import enKnowledge from "./locales/en/knowledge.json";

export {
  LANGUAGE_STORAGE_KEY,
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  LOCALES,
  normalizeLanguage,
  localeForLanguage,
} from "./languages";

import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  localeForLanguage,
} from "./languages";

// Доменные словари. Экспортируем их списком, чтобы тесты могли проверить
// уникальность ключей верхнего уровня до мержа (см. i18n.test.js).
export const domainDictionaries = {
  ru: [
    ruCommon,
    ruAuth,
    ruComponents,
    ruLanding,
    ruProfile,
    ruFilms,
    ruChemicals,
    ruRecipes,
    ruScans,
    ruTimer,
    ruCalculators,
    ruAbout,
    ruImport,
    ruKnowledge,
  ],
  en: [
    enCommon,
    enAuth,
    enComponents,
    enLanding,
    enProfile,
    enFilms,
    enChemicals,
    enRecipes,
    enScans,
    enTimer,
    enCalculators,
    enAbout,
    enImport,
    enKnowledge,
  ],
};

// Мерж доменных словарей в один namespace. Ключи верхнего уровня
// в файлах одного языка должны быть уникальны.
const mergeDictionaries = (dictionaries) =>
  dictionaries.reduce((acc, dictionary) => ({ ...acc, ...dictionary }), {});

export const resources = {
  ru: { common: mergeDictionaries(domainDictionaries.ru) },
  en: { common: mergeDictionaries(domainDictionaries.en) },
};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    ns: ["common"],
    defaultNS: "common",
    // 'en-US' → 'en': иначе ресурс en-US не найдётся и уйдёт в fallback.
    load: "languageOnly",
    initAsync: false,
    interpolation: {
      // React сам экранирует значения, двойное экранирование не нужно.
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ["localStorage"],
    },
    react: {
      // Ресурсы в бандле — Suspense-обёртки не нужны.
      useSuspense: false,
    },
  });

// Локаль для Intl.DateTimeFormat / Intl.NumberFormat по текущему языку.
export const currentLocale = () =>
  localeForLanguage(i18n.resolvedLanguage || i18n.language);

export default i18n;

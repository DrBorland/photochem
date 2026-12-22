// frontend/src/i18n/languages.js
// Единый список поддерживаемых языков и связанные с ним константы.
// Файл намеренно не импортирует i18next: его используют и утилиты
// (например, aboutPathUtils), которым не нужна инициализация i18n.

export const LANGUAGE_STORAGE_KEY = "photochem_lang";

// Язык, выбранный авторизованным пользователем, но ещё не сохранённый
// в UserProfile (например, PUT не прошёл из-за сети). Повторяем при логине.
export const LANGUAGE_PENDING_STORAGE_KEY = "photochem_lang_pending";

export const DEFAULT_LANGUAGE = "ru";
export const SUPPORTED_LANGUAGES = ["ru", "en"];

// Локаль для Intl.* — отдельно от кода языка i18next ('ru' → 'ru-RU').
export const LOCALES = { ru: "ru-RU", en: "en-US" };

// 'en-US' / 'EN' → 'en'; всё неподдерживаемое → 'ru'.
export const normalizeLanguage = (language) => {
  if (!language || typeof language !== "string") return DEFAULT_LANGUAGE;
  const base = language.toLowerCase().split("-")[0];
  return SUPPORTED_LANGUAGES.includes(base) ? base : DEFAULT_LANGUAGE;
};

export const localeForLanguage = (language) =>
  LOCALES[normalizeLanguage(language)] || LOCALES[DEFAULT_LANGUAGE];

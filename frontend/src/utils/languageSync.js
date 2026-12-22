// frontend/src/utils/languageSync.js
// Отложенная синхронизация языка с UserProfile: если PUT не прошёл,
// запоминаем выбор и повторяем при следующем входе.
import {
  LANGUAGE_PENDING_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
} from "../i18n/languages";

export const getPendingLanguage = () => {
  try {
    const language = window.localStorage.getItem(LANGUAGE_PENDING_STORAGE_KEY);
    return SUPPORTED_LANGUAGES.includes(language) ? language : null;
  } catch {
    return null;
  }
};

export const setPendingLanguage = (language) => {
  try {
    window.localStorage.setItem(LANGUAGE_PENDING_STORAGE_KEY, language);
  } catch {
    // Приватный режим — просто не сможем повторить синхронизацию.
  }
};

export const clearPendingLanguage = () => {
  try {
    window.localStorage.removeItem(LANGUAGE_PENDING_STORAGE_KEY);
  } catch {
    // Ничего не делаем: ключа может не быть.
  }
};

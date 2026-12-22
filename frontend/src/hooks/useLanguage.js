// frontend/src/hooks/useLanguage.js
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import api from "../api/api";
import { hasStoredAuth } from "../utils/authStorage";
import {
  clearPendingLanguage,
  setPendingLanguage,
} from "../utils/languageSync";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  localeForLanguage,
  normalizeLanguage,
} from "../i18n";

// Текущий язык интерфейса + переключение.
// useTranslation подписывается на languageChanged, поэтому компонент
// перерисовывается сам, а <html lang> синхронизируется в эффекте.
export const useLanguage = () => {
  const { i18n } = useTranslation();
  const language = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
  // Локаль для Intl.DateTimeFormat / Intl.NumberFormat.
  const locale = localeForLanguage(language);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = language;
  }, [language]);

  const changeLanguage = useCallback(
    async (nextLanguage) => {
      if (!SUPPORTED_LANGUAGES.includes(nextLanguage)) {
        return;
      }

      const current = normalizeLanguage(i18n.resolvedLanguage || i18n.language);
      if (nextLanguage === current) {
        return;
      }

      await i18n.changeLanguage(nextLanguage);

      // Детектор уже кэширует язык, но пишем явно: так переключение
      // не зависит от настроек detection в i18n/index.js.
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
      } catch {
        // Приватный режим / запрет на localStorage — язык просто
        // не сохранится между сессиями.
      }

      // Этап 5: если пользователь авторизован — продублировать выбор в
      // UserProfile.language, чтобы язык применялся к API-ошибкам и письмам.
      // Если PUT не прошёл, запоминаем выбор и повторим его при следующем
      // входе (см. AuthContext), чтобы профиль не перебил язык пользователя.
      if (!hasStoredAuth()) {
        return;
      }

      setPendingLanguage(nextLanguage);
      try {
        await api.put("/profile/", { language: nextLanguage });
        clearPendingLanguage();
      } catch {
        // Не блокируем смену языка; pending останется до следующего входа.
        console.warn("Language preference was not saved to the profile");
      }
    },
    [i18n]
  );

  return {
    language: language || DEFAULT_LANGUAGE,
    locale,
    changeLanguage,
    languages: SUPPORTED_LANGUAGES,
  };
};

export default useLanguage;

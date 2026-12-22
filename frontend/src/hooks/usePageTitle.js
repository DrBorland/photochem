// frontend/src/hooks/usePageTitle.js
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

// document.title = "<Заголовок страницы> — <Название приложения>".
// titleKey — ключ словаря; без аргумента остаётся только название приложения.
export const usePageTitle = (titleKey) => {
  const { t } = useTranslation();

  useEffect(() => {
    const appName = t("app.name");
    const pageTitle = titleKey ? t(titleKey) : "";
    document.title = pageTitle ? `${pageTitle} — ${appName}` : appName;
  }, [t, titleKey]);
};

export default usePageTitle;

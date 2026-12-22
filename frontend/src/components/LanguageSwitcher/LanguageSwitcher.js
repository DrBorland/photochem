// frontend/src/components/LanguageSwitcher.js
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { useLanguage } from "../../hooks/useLanguage";

// Тонкий текстовый переключатель RU/EN: без рамок и «коробочек», активный язык
// выделен плотностью текста. variant="on-light" — для светлых карточек
// (страница профиля).
const LanguageSwitcher = ({ variant = "on-dark", className = "" }) => {
  const { t } = useTranslation();
  const { language, changeLanguage, languages } = useLanguage();

  const classNames = [
    "language-switcher",
    variant === "on-light" ? "language-switcher--on-light" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classNames} role="group" aria-label={t("language.label")}>
      {languages.map((code, index) => {
        const isActive = language === code;
        const languageName = t(`language.names.${code}`);

        return (
          <Fragment key={code}>
            {index > 0 && (
              <span className="language-switcher__sep" aria-hidden="true" />
            )}
            <button
              type="button"
              className={`language-switcher__btn${
                isActive ? " is-active" : ""
              }`}
              aria-pressed={isActive}
              title={
                isActive
                  ? t("language.current", { language: languageName })
                  : t("language.switchTo", { language: languageName })
              }
              onClick={() => {
                if (!isActive) {
                  changeLanguage(code);
                }
              }}
            >
              {t(`language.short.${code}`)}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
};

export default LanguageSwitcher;

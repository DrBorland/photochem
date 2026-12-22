// frontend/src/components/AuthLayout.js
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BiStopwatch,
  BiBook,
  BiLockAlt,
} from "react-icons/bi";

const FEATURES = [
  {
    icon: BiStopwatch,
    titleKey: "authLayout.features.timer.title",
    textKey: "authLayout.features.timer.text",
  },
  {
    icon: BiBook,
    titleKey: "authLayout.features.library.title",
    textKey: "authLayout.features.library.text",
  },
  {
    icon: BiLockAlt,
    titleKey: "authLayout.features.selfHosted.title",
    textKey: "authLayout.features.selfHosted.text",
  },
];

const AuthLayout = ({ children, title, subtitle }) => {
  const { t } = useTranslation();
  const appName = t("app.name");

  return (
    <div className="auth-layout">
      {/* Левая панель — только на десктопе */}
      <div
        className="auth-left d-none d-lg-flex"
        style={{
          backgroundImage: "url(/content/images/auth-bg.jpg)",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="auth-left-overlay" />
        <div className="auth-left-content">
          <div className="auth-left-top">
            <Link to="/" className="text-decoration-none">
              <div className="d-flex align-items-center mb-4">
                <img
                  src="/logo.png"
                  alt={appName}
                  className="me-3 auth-logo"
                  style={{ width: "56px", height: "56px" }}
                  onError={(e) => {
                    e.target.style.display = "none";
                  }}
                />
                <h2 className="text-white mb-0 fw-bold">{appName}</h2>
              </div>
            </Link>
            <p
              className="text-white-50 mb-5"
              style={{ fontSize: "1.1rem" }}
            >
              {t("authLayout.tagline")}
            </p>

            <div className="auth-features">
              {FEATURES.map((feature, idx) => {
                const Icon = feature.icon;
                return (
                  <div className="d-flex align-items-start mb-4" key={idx}>
                    <div className="auth-feature-icon me-3">
                      <Icon size="1.3em" />
                    </div>
                    <div>
                      <div className="text-white fw-semibold mb-1">
                        {t(feature.titleKey)}
                      </div>
                      <div className="text-white-50 small">
                        {t(feature.textKey)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          {/* Копирайт убран */}
        </div>
      </div>

      {/* Правая панель — форма */}
      <div className="auth-right">
        <div className="auth-form-container">
          {/* Логотип на мобильных */}
          <div className="d-lg-none text-center mb-4">
            <Link to="/" className="text-decoration-none">
              <img
                src="/logo.png"
                alt={appName}
                className="auth-logo"
                style={{ width: "64px", height: "64px" }}
                onError={(e) => {
                  e.target.style.display = "none";
                }}
              />
              <h3
                className="mt-2 mb-0"
                style={{ color: "var(--text-primary)" }}
              >
                {appName}
              </h3>
            </Link>
          </div>

          <div className="mb-4">
            <h1 className="mb-2" style={{ fontSize: "1.75rem" }}>
              {title}
            </h1>
            {subtitle && <p className="text-muted mb-0">{subtitle}</p>}
          </div>

          {children}
        </div>
      </div>
    </div>
  );
};

export default AuthLayout;

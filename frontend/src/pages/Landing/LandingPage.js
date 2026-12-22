// frontend/src/pages/LandingPage.js
import { useContext } from "react";
import { Link } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import {
  BiBook,
  BiCollection,
  BiFilm,
  BiSolidFlask,
  BiStopwatch,
  BiCalculator,
  BiLogIn,
  BiRightArrowAlt,
  BiLockAlt,
  BiEnvelope,
  BiQr,
  BiTime,
  BiMobileAlt,
  BiInfoCircle,
  BiLibrary,
} from "react-icons/bi";
import AuthContext from "../../contexts/AuthContext";
import ScrollToTopButton from "../../components/ScrollToTopButton";
import { usePageTitle } from "../../hooks/usePageTitle";

// Тексты — в словаре: landing.features.items.<key>
const FEATURES = [
  { icon: BiBook, key: "recipes", link: "/devchart", color: "#0d6efd" },
  { icon: BiCollection, key: "scans", link: "/catalog", color: "#20c997" },
  { icon: BiFilm, key: "films", link: "/films", color: "#6f42c1" },
  { icon: BiSolidFlask, key: "chemistry", link: "/chemicals", color: "#fd7e14" },
  { icon: BiLibrary, key: "knowledge", link: "/knowledge/cameras", color: "#ffc107" },
  {
    icon: BiStopwatch,
    key: "timer",
    link: "/timer-setup",
    color: "#dc3545",
    isPublic: true,
  },
  {
    icon: BiCalculator,
    key: "calculators",
    link: "/calc/development",
    color: "#198754",
    isPublic: true,
  },
];

// Тексты — в словаре: landing.why.items.<key>
const WHY_ITEMS = [
  { icon: BiLockAlt, key: "selfHosted" },
  { icon: BiEnvelope, key: "notifications" },
  { icon: BiQr, key: "qr" },
  { icon: BiTime, key: "temperature" },
  { icon: BiMobileAlt, key: "mobile" },
  { icon: BiInfoCircle, key: "open" },
];

const LandingPage = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useContext(AuthContext);

  usePageTitle();

  return (
    <div>
      {/* Hero */}
      <section
        className="text-center py-5"
        style={{
          background:
            "linear-gradient(135deg, var(--bg-secondary) 0%, var(--bg-primary) 100%)",
        }}
      >
        <div className="container py-4 pb-5">
          <div className="mb-4">
            <img
              src="/logo.png"
              alt={t("app.name")}
              className="landing-logo"
              style={{ width: "80px", height: "80px" }}
              onError={(e) => {
                e.target.style.display = "none";
              }}
            />
          </div>
          <h1 className="display-4 fw-bold mb-3">{t("app.name")}</h1>
          <p className="lead mb-2" style={{ fontSize: "1.4rem" }}>
            {t("landing.hero.tagline")}
          </p>
          <p
            className="text-muted mb-4 mx-auto"
            style={{ maxWidth: "680px", fontSize: "1.05rem" }}
          >
            {t("landing.hero.subtitle")}
          </p>

          <div className="d-flex gap-2 justify-content-center flex-wrap">
            {isAuthenticated ? (
              <Link to="/devchart" className="btn btn-primary btn-lg px-4">
                {t("landing.hero.openRecipes")}
                <BiRightArrowAlt className="ms-2" />
              </Link>
            ) : (
              <>
                <Link
                  to="/timer-setup"
                  className="btn btn-primary btn-lg px-4"
                >
                  <BiStopwatch className="me-2" />
                  {t("landing.hero.openTimer")}
                </Link>
                <Link
                  to="/login"
                  className="btn btn-outline-primary btn-lg px-4"
                >
                  <BiLogIn className="me-2" />
                  {t("landing.hero.login")}
                </Link>
              </>
            )}
          </div>
          {!isAuthenticated && (
            <div className="mt-3 small text-muted">
              <Trans
                i18nKey="landing.hero.registerHint"
                components={{ registerLink: <Link to="/register" /> }}
              />
            </div>
          )}
        </div>
      </section>

      {/* Features */}
      <section className="py-5">
        <div className="container">
          <h2 className="text-center mb-5">{t("landing.features.title")}</h2>
          <div className="row g-4 justify-content-center">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div className="col-md-6 col-lg-4" key={feature.key}>
                  <Link
                    to={feature.link}
                    className="text-decoration-none"
                    style={{ color: "inherit" }}
                  >
                    <div
                      className="card h-100 shadow-sm border-0 feature-card"
                      style={{
                        transition: "transform 0.2s, box-shadow 0.2s",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = "translateY(-4px)";
                        e.currentTarget.style.boxShadow =
                          "0 8px 24px rgba(0,0,0,0.15)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = "";
                        e.currentTarget.style.boxShadow = "";
                      }}
                    >
                      <div className="card-body p-4">
                        <div
                          className="mb-3 d-inline-flex align-items-center justify-content-center rounded-circle"
                          style={{
                            width: "56px",
                            height: "56px",
                            backgroundColor: feature.color + "20",
                            color: feature.color,
                          }}
                        >
                          <Icon size="1.8em" />
                        </div>
                        <h5 className="card-title mb-2">
                          {t(`landing.features.items.${feature.key}.title`)}
                        </h5>
                        <p className="card-text text-muted small mb-3">
                          {t(
                            `landing.features.items.${feature.key}.description`
                          )}
                        </p>
                        <div
                          className="small fw-semibold"
                          style={{ color: feature.color }}
                        >
                          {feature.isPublic
                            ? t("landing.cardOpen")
                            : t("landing.cardMore")}{" "}
                          →
                        </div>
                      </div>
                    </div>
                  </Link>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Try without registration */}
      {!isAuthenticated && (
        <section
          className="py-5"
          style={{ backgroundColor: "var(--bg-secondary)" }}
        >
          <div className="container text-center">
            <h2 className="mb-3">{t("landing.tryNow.title")}</h2>
            <p className="text-muted mb-4">{t("landing.tryNow.subtitle")}</p>
            <div className="d-flex gap-3 justify-content-center flex-wrap">
              <Link to="/timer-setup" className="btn btn-lg btn-outline-primary">
                <BiStopwatch className="me-2" />
                {t("landing.tryNow.timer")}
              </Link>
              <Link to="/calc/development" className="btn btn-lg btn-outline-primary">
                <BiCalculator className="me-2" />
                {t("landing.tryNow.calculators")}
              </Link>
              <Link to="/about" className="btn btn-lg btn-outline-primary">
                <BiInfoCircle className="me-2" />
                {t("landing.tryNow.help")}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Why */}
      <section className="py-5">
        <div className="container">
          <h2 className="text-center mb-5">
            {t("landing.why.title", { app: t("app.name") })}
          </h2>
          <div className="row g-4">
            {WHY_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div className="col-md-6 col-lg-4" key={item.key}>
                  <div className="d-flex align-items-start">
                    <div
                      className="me-3 flex-shrink-0 text-primary"
                      style={{ fontSize: "1.5rem" }}
                    >
                      <Icon />
                    </div>
                    <div>
                      <h6 className="mb-1">
                        {t(`landing.why.items.${item.key}.title`)}
                      </h6>
                      <p className="text-muted small mb-0">
                        {t(`landing.why.items.${item.key}.text`)}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      {!isAuthenticated && (
        <section className="py-5 text-center">
          <div className="container">
            <h3 className="mb-3">{t("landing.cta.title")}</h3>
            <p className="text-muted mb-4">{t("landing.cta.text")}</p>
            <Link to="/register" className="btn btn-primary btn-lg px-5">
              {t("landing.cta.button")}
              <BiRightArrowAlt className="ms-2" />
            </Link>
          </div>
        </section>
      )}

      <ScrollToTopButton />
    </div>
  );
};

export default LandingPage;

// frontend/src/pages/VerifyEmail.js
// Страница перехода по ссылке из письма: /verify-email#token=...
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiCheckCircle, BiEnvelope, BiErrorCircle } from "react-icons/bi";
import api from "../../api/api";
import AuthLayout from "../../components/AuthLayout";
import { usePageTitle } from "../../hooks/usePageTitle";
import { VERIFY_EMAIL_API } from "../../constants";
import { readTokenFromUrl } from "../../utils/authTokenFromUrl";

const STATUS_TITLES = {
  loading: "verifyEmail.title",
  success: "verifyEmail.successTitle",
  already: "verifyEmail.successTitle",
  invalid: "verifyEmail.invalidTitle",
  expired: "verifyEmail.expiredTitle",
  missing: "verifyEmail.invalidTitle",
  error: "verifyEmail.errorTitle",
};

const VerifyEmail = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [status, setStatus] = useState("loading");
  // useEffect в StrictMode выполняется дважды: одного перехода по ссылке
  // достаточно, второй запрос не нужен.
  const requested = useRef(false);

  usePageTitle("verifyEmail.title");

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;

    const token = readTokenFromUrl(location);
    if (!token) {
      setStatus("missing");
      return;
    }

    api
      .post(VERIFY_EMAIL_API, { token })
      .then((response) => {
        setStatus(
          response.data?.detail === "already_verified" ? "already" : "success"
        );
      })
      .catch((error) => {
        const code = error.response?.data?.code;
        if (code === "expired_token") setStatus("expired");
        else if (code === "invalid_token") setStatus("invalid");
        else setStatus("error");
      });
  }, [location]);

  const isOk = status === "success" || status === "already";

  return (
    <AuthLayout
      title={t(STATUS_TITLES[status] || "verifyEmail.title")}
      subtitle={t("verifyEmail.subtitle")}
    >
      {status === "loading" && (
        <div className="d-flex align-items-center gap-2 text-muted">
          <span className="spinner-border spinner-border-sm" role="status" />
          {t("verifyEmail.loading")}
        </div>
      )}

      {isOk && (
        <div className="alert alert-success d-flex align-items-start" role="alert">
          <BiCheckCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            <strong>{t("verifyEmail.successTitle")}</strong>
            <div className="small">
              {status === "already"
                ? t("verifyEmail.already")
                : t("verifyEmail.success")}
            </div>
          </div>
        </div>
      )}

      {status === "expired" && (
        <div className="alert alert-warning d-flex align-items-start" role="alert">
          <BiEnvelope className="me-2 mt-1 flex-shrink-0" />
          <div>
            <strong>{t("verifyEmail.expiredTitle")}</strong>
            <div className="small">{t("verifyEmail.expired")}</div>
          </div>
        </div>
      )}

      {(status === "invalid" || status === "missing") && (
        <div className="alert alert-danger d-flex align-items-start" role="alert">
          <BiErrorCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            <strong>{t("verifyEmail.invalidTitle")}</strong>
            <div className="small">
              {status === "missing"
                ? t("verifyEmail.missingToken")
                : t("verifyEmail.invalid")}
            </div>
          </div>
        </div>
      )}

      {status === "error" && (
        <div className="alert alert-danger d-flex align-items-start" role="alert">
          <BiErrorCircle className="me-2 mt-1 flex-shrink-0" />
          <div>
            <strong>{t("verifyEmail.errorTitle")}</strong>
            <div className="small">{t("verifyEmail.error")}</div>
          </div>
        </div>
      )}

      {!isOk && status !== "loading" && (
        <p className="text-muted small">{t("verifyEmail.resendHint")}</p>
      )}

      <div className="d-grid mt-3">
        <Link to="/login" className="btn btn-primary btn-lg">
          {t("verifyEmail.login")}
        </Link>
      </div>

      <div className="text-center mt-3">
        <Link to="/" className="text-decoration-none small text-muted">
          {t("login.backHome")}
        </Link>
      </div>
    </AuthLayout>
  );
};

export default VerifyEmail;

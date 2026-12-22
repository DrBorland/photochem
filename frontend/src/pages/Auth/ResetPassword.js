// frontend/src/pages/ResetPassword.js
// Установка нового пароля по ссылке: /reset-password#token=...
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiCheckCircle, BiErrorCircle } from "react-icons/bi";
import api from "../../api/api";
import AuthLayout from "../../components/AuthLayout";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PASSWORD_RESET_CONFIRM_API } from "../../constants";
import { readTokenFromUrl } from "../../utils/authTokenFromUrl";

const ResetPassword = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const token = readTokenFromUrl(location);

  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState("");

  usePageTitle("resetPassword.title");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if (password !== password2) {
      setError(t("resetPassword.mismatch"));
      return;
    }
    if (password.length < 8) {
      setError(t("resetPassword.tooShort"));
      return;
    }

    setIsLoading(true);
    try {
      await api.post(PASSWORD_RESET_CONFIRM_API, {
        token,
        password,
        password2,
      });
      setIsDone(true);
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === "expired_token") setError(t("resetPassword.expired"));
      else if (code === "invalid_token") setError(t("resetPassword.invalid"));
      else if (err.response?.status === 429)
        setError(t("resetPassword.tooManyAttempts"));
      else if (err.response?.status === 400)
        setError(t("resetPassword.weak"));
      else setError(t("resetPassword.connectionError"));
    } finally {
      setIsLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout
        title={t("resetPassword.invalidTitle")}
        subtitle={t("resetPassword.subtitle")}
      >
        <div className="alert alert-danger d-flex align-items-start" role="alert">
          <BiErrorCircle className="me-2 mt-1 flex-shrink-0" />
          <div>{t("resetPassword.missingToken")}</div>
        </div>
        <div className="d-grid">
          <Link to="/forgot-password" className="btn btn-primary btn-lg">
            {t("resetPassword.forgotAgain")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (isDone) {
    return (
      <AuthLayout
        title={t("resetPassword.successTitle")}
        subtitle={t("resetPassword.subtitle")}
      >
        <div className="alert alert-success d-flex align-items-start" role="status">
          <BiCheckCircle className="me-2 mt-1 flex-shrink-0" />
          <div>{t("resetPassword.success")}</div>
        </div>
        <div className="d-grid">
          <Link to="/login" className="btn btn-primary btn-lg">
            {t("resetPassword.login")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("resetPassword.title")}
      subtitle={t("resetPassword.subtitle")}
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger small" role="alert">
            {error}
          </div>
        )}

        <div className="mb-3">
          <label htmlFor="password" className="form-label">
            {t("resetPassword.password")}
          </label>
          <input
            type="password"
            className="form-control"
            id="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoFocus
          />
        </div>

        <div className="mb-2">
          <label htmlFor="password2" className="form-label">
            {t("resetPassword.confirmPassword")}
          </label>
          <input
            type="password"
            className="form-control"
            id="password2"
            value={password2}
            onChange={(event) => setPassword2(event.target.value)}
            required
          />
        </div>

        <div className="form-text mb-4">{t("resetPassword.passwordHint")}</div>

        <div className="d-grid">
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <span
                  className="spinner-border spinner-border-sm me-2"
                  aria-hidden="true"
                />
                {t("resetPassword.submitting")}
              </>
            ) : (
              t("resetPassword.submit")
            )}
          </button>
        </div>
      </form>

      <div className="text-center mt-4">
        <Link to="/forgot-password" className="text-decoration-none small text-muted">
          {t("resetPassword.forgotAgain")}
        </Link>
      </div>
    </AuthLayout>
  );
};

export default ResetPassword;

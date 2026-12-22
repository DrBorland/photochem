// frontend/src/pages/ForgotPassword.js
// Запрос ссылки на сброс пароля: /forgot-password
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiEnvelope } from "react-icons/bi";
import api from "../../api/api";
import AuthLayout from "../../components/AuthLayout";
import { usePageTitle } from "../../hooks/usePageTitle";
import { PASSWORD_RESET_API } from "../../constants";

const ForgotPassword = () => {
  const { t } = useTranslation();
  const [identifier, setIdentifier] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState("");

  usePageTitle("forgotPassword.title");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      await api.post(PASSWORD_RESET_API, { identifier });
      // Ответ одинаковый для существующего и несуществующего аккаунта —
      // показываем нейтральный текст.
      setIsSent(true);
    } catch (err) {
      if (err.response?.status === 429) {
        setError(t("forgotPassword.tooManyAttempts"));
      } else {
        setError(t("forgotPassword.connectionError"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (isSent) {
    return (
      <AuthLayout
        title={t("forgotPassword.sentTitle")}
        subtitle={t("forgotPassword.subtitle")}
      >
        <div className="alert alert-info d-flex align-items-start" role="status">
          <BiEnvelope className="me-2 mt-1 flex-shrink-0" />
          <div>
            <div>{t("forgotPassword.sent")}</div>
            <div className="small text-muted mt-1">
              {t("forgotPassword.sentHint")}
            </div>
          </div>
        </div>

        <div className="d-grid">
          <Link to="/login" className="btn btn-primary btn-lg">
            {t("forgotPassword.backToLogin")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("forgotPassword.title")}
      subtitle={t("forgotPassword.subtitle")}
    >
      <form onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger small" role="alert">
            {error}
          </div>
        )}

        <div className="mb-4">
          <label htmlFor="identifier" className="form-label">
            {t("forgotPassword.identifier")}
          </label>
          <input
            type="text"
            className="form-control"
            id="identifier"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder={t("forgotPassword.identifierPlaceholder")}
            required
            autoFocus
          />
        </div>

        <div className="d-grid">
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={isLoading || !identifier.trim()}
          >
            {isLoading ? (
              <>
                <span
                  className="spinner-border spinner-border-sm me-2"
                  aria-hidden="true"
                />
                {t("forgotPassword.submitting")}
              </>
            ) : (
              t("forgotPassword.submit")
            )}
          </button>
        </div>
      </form>

      <div className="text-center mt-4">
        <Link to="/login" className="text-decoration-none small text-muted">
          {t("forgotPassword.backToLogin")}
        </Link>
      </div>
    </AuthLayout>
  );
};

export default ForgotPassword;

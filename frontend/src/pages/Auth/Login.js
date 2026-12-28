// frontend/src/pages/Login.js
import { useEffect, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BiLogIn, BiEnvelope, BiShieldQuarter } from "react-icons/bi";
import { toast } from "react-toastify";
import api from "../../api/api";
import { useAuth } from "../../hooks/useAuth";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import { usePageTitle } from "../../hooks/usePageTitle";
import AuthLayout from "../../components/AuthLayout";
import { RESEND_VERIFICATION_API } from "../../constants";

const Login = () => {
  const { t } = useTranslation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // Аккаунт существует и пароль верный, но адрес не подтверждён.
  const [unverifiedEmail, setUnverifiedEmail] = useState("");
  const [isResending, setIsResending] = useState(false);
  // Второй шаг входа: пароль верный, включена двухфакторная защита.
  // challenge приходит от /token/ и живёт 5 минут.
  const [totpChallenge, setTotpChallenge] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpError, setTotpError] = useState("");
  const { isAuthenticated, loginUser, verifyTotpLogin } = useAuth();
  const authConfig = useAuthConfig();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/devchart";

  usePageTitle("login.title");

  // Параметр session_expired остался от прежнего редиректа при истёкшей
  // сессии: показываем сообщение, если ссылка с ним открыта, — оно должно
  // быть переведено на текущий язык страницы.
  const sessionExpired =
    new URLSearchParams(location.search).get("session_expired") === "true";

  useEffect(() => {
    if (isAuthenticated) {
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, from]);

  // AuthContext сообщает кодом, что мешает входу: показываем подсказку и
  // кнопку повторной отправки, не теряя введённые логин и пароль.
  const handleSubmit = async (event) => {
    setUnverifiedEmail("");
    const result = await loginUser(event, setIsLoading);
    if (result?.code === "email_not_verified") {
      setUnverifiedEmail(result.email || username);
    } else if (result?.code === "otp_required") {
      // Пароль верный, но включён второй фактор — просим код.
      setTotpChallenge(result.challenge || "");
      setTotpCode("");
      setTotpError("");
    }
  };

  // Второй шаг: код из приложения-аутентификатора или резервный код.
  const handleTotpSubmit = async (event) => {
    event.preventDefault();
    setTotpError("");
    const result = await verifyTotpLogin(
      totpChallenge,
      totpCode.trim(),
      setIsLoading
    );
    if (result?.ok) return;
    if (result?.code === "email_not_verified") {
      // Адрес перестал быть подтверждённым — возвращаемся к шагу пароля,
      // где страница покажет баннер с кнопкой повторной отправки письма.
      setUnverifiedEmail(result.email || username);
      setTotpChallenge("");
      return;
    }
    if (result?.code === "too_many_attempts") {
      setTotpError(t("login.otp.tooManyAttempts"));
      return;
    }
    if (result?.code === "no_connection") {
      setTotpError(t("login.otp.noConnection"));
      return;
    }
    if (result?.code === "invalid_challenge") {
      setTotpError(t("login.otp.sessionExpired"));
      setTotpChallenge("");
      return;
    }
    setTotpError(t("login.otp.invalidCode"));
  };

  const handleTotpBack = () => {
    setTotpChallenge("");
    setTotpCode("");
    setTotpError("");
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      await api.post(RESEND_VERIFICATION_API, {
        identifier: unverifiedEmail || username,
      });
      toast.success(t("login.resendSent"));
    } catch (error) {
      if (error.response?.status === 429) {
        toast.error(t("login.errors.tooManyAttempts"));
      } else {
        toast.error(t("login.resendFailed"));
      }
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthLayout title={t("login.title")} subtitle={t("login.subtitle")}>
      {sessionExpired && (
        <div className="alert alert-warning small" role="alert">
          {t("login.sessionExpired")}
        </div>
      )}

      {unverifiedEmail && (
        <div className="alert alert-warning" role="alert">
          <div className="d-flex align-items-start">
            <BiEnvelope className="me-2 mt-1 flex-shrink-0" />
            <div>
              <strong>{t("login.emailNotVerifiedTitle")}</strong>
              <div className="small">
                {t("login.emailNotVerified", { email: unverifiedEmail })}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-outline-dark mt-2"
            onClick={handleResend}
            disabled={isResending}
          >
            {isResending ? t("login.resending") : t("login.resend")}
          </button>
        </div>
      )}

      {totpChallenge ? (
        <form onSubmit={handleTotpSubmit}>
          <div className="alert alert-info small" role="status">
            {t("login.otp.hint")}
          </div>
          <div className="mb-3">
            <label htmlFor="totpCode" className="form-label">
              {t("login.otp.label")}
            </label>
            <input
              type="text"
              className={`form-control ${totpError ? "is-invalid" : ""}`}
              id="totpCode"
              name="totpCode"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder={t("login.otp.placeholder")}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
            />
            {totpError ? (
              <div className="invalid-feedback">{totpError}</div>
            ) : (
              <div className="form-text">{t("login.otp.backupHint")}</div>
            )}
          </div>
          <div className="d-grid mb-2">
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
                  ></span>
                  {t("login.otp.submitting")}
                </>
              ) : (
                <>
                  <BiShieldQuarter className="me-2" />
                  {t("login.otp.submit")}
                </>
              )}
            </button>
          </div>
          <div className="text-center">
            <button
              type="button"
              className="btn btn-link btn-sm text-decoration-none"
              onClick={handleTotpBack}
            >
              {t("login.otp.back")}
            </button>
          </div>
        </form>
      ) : (
      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label htmlFor="username" className="form-label">
            {t("login.username")}
          </label>
          <input
            type="text"
            className="form-control"
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={t("login.usernamePlaceholder")}
            required
            autoFocus
          />
        </div>
        <div className="mb-2">
          <label htmlFor="password" className="form-label">
            {t("login.password")}
          </label>
          <input
            type="password"
            className="form-control"
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t("login.passwordPlaceholder")}
            required
          />
        </div>
        <div className="text-end mb-4">
          <Link to="/forgot-password" className="small text-decoration-none">
            {t("login.forgotPassword")}
          </Link>
        </div>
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
                ></span>
                {t("login.submitting")}
              </>
            ) : (
              <>
                <BiLogIn className="me-2" />
                {t("login.submit")}
              </>
            )}
          </button>
        </div>
      </form>
      )}

      {authConfig.registration_enabled && (
        <div className="text-center mt-4">
          <span className="text-muted">{t("login.noAccount")} </span>
          <Link
            to="/register"
            state={location.state}
            className="text-decoration-none fw-semibold"
          >
            {t("login.registerLink")}
          </Link>
        </div>
      )}

      <hr className="my-4" />

      <div className="text-center">
        <Link to="/" className="text-decoration-none small text-muted">
          {t("login.backHome")}
        </Link>
      </div>
    </AuthLayout>
  );
};

export default Login;

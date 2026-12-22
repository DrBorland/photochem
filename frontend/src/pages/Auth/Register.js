// frontend/src/pages/Register.js
import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "react-toastify";
import { BiUserPlus, BiCheckCircle, BiEnvelope } from "react-icons/bi";
import api from "../../api/api";
import AuthLayout from "../../components/AuthLayout";
import { usePageTitle } from "../../hooks/usePageTitle";
import { useAuthConfig } from "../../hooks/useAuthConfig";
import { GET_REGISTER_API, RESEND_VERIFICATION_API } from "../../constants";

function Register() {
  const { t } = useTranslation();
  const authConfig = useAuthConfig();
  const [formData, setFormData] = useState({
    username: "",
    password: "",
    password2: "",
    email: "",
    first_name: "",
    last_name: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState({});
  // Адрес, на который ушло письмо подтверждения: пока он задан, показываем
  // экран «проверьте почту» вместо формы.
  const [pendingEmail, setPendingEmail] = useState("");
  const [isResending, setIsResending] = useState(false);
  const navigate = useNavigate();

  usePageTitle("register.title");

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
    if (errors[e.target.name]) {
      setErrors({
        ...errors,
        [e.target.name]: "",
      });
    }
  };

  const validate = () => {
    const newErrors = {};
    if (formData.password !== formData.password2) {
      newErrors.password2 = t("register.errors.passwordMismatch");
    }
    if (formData.password.length < 8) {
      newErrors.password = t("register.errors.passwordTooShort");
    }
    if (!formData.email.includes("@")) {
      newErrors.email = t("register.errors.invalidEmail");
    }
    if (formData.username.length < 3) {
      newErrors.username = t("register.errors.usernameTooShort");
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});

    try {
      const response = await api.post(GET_REGISTER_API, formData);

      // При включённом подтверждении адреса бэкенд не выдаёт токены и
      // просит проверить почту — показываем ожидание, а не форму входа.
      if (response.data?.detail === "check_email") {
        setPendingEmail(response.data.email || formData.email);
        return;
      }

      toast.success(t("register.successToast"));
      navigate("/login");
    } catch (err) {
      if (err.response?.status === 429) {
        toast.error(t("register.errors.tooManyAttempts"));
        return;
      }
      if (err.response?.data?.code === "registration_closed") {
        toast.error(t("register.closedText"));
        return;
      }
      const backendErrors = err.response?.data;
      if (backendErrors && typeof backendErrors === "object") {
        const newErrs = {};
        Object.keys(backendErrors).forEach((key) => {
          newErrs[key] = Array.isArray(backendErrors[key])
            ? backendErrors[key].join(", ")
            : backendErrors[key];
        });
        setErrors(newErrs);
      } else {
        toast.error(t("register.connectionError"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    setIsResending(true);
    try {
      await api.post(RESEND_VERIFICATION_API, { identifier: pendingEmail });
      toast.success(t("register.checkEmailSent"));
    } catch (err) {
      if (err.response?.status === 429) {
        toast.error(t("register.errors.tooManyAttempts"));
      } else {
        toast.error(t("register.checkEmailFailed"));
      }
    } finally {
      setIsResending(false);
    }
  };

  // Регистрация закрыта администратором инстанса: форму не показываем.
  if (!authConfig.registration_enabled) {
    return (
      <AuthLayout
        title={t("register.closedTitle")}
        subtitle={t("register.closedText")}
      >
        <div className="d-grid">
          <Link to="/login" className="btn btn-primary btn-lg">
            {t("register.loginLink")}
          </Link>
        </div>
        <div className="text-center mt-3">
          <Link to="/" className="text-decoration-none text-muted small">
            {t("register.homeLink")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  // Аккаунт создан, ждём подтверждения адреса.
  if (pendingEmail) {
    return (
      <AuthLayout
        title={t("register.checkEmailTitle")}
        subtitle={t("register.checkEmailSubtitle")}
      >
        <div className="alert alert-info d-flex align-items-start" role="status">
          <BiEnvelope className="me-2 mt-1 flex-shrink-0" />
          <div>
            <div>{t("register.checkEmailText", { email: pendingEmail })}</div>
            <div className="small text-muted mt-1">
              {t("register.checkEmailHint")}
            </div>
          </div>
        </div>

        <div className="d-grid gap-2">
          <button
            type="button"
            className="btn btn-outline-primary"
            onClick={handleResend}
            disabled={isResending}
          >
            {isResending
              ? t("register.checkEmailResending")
              : t("register.checkEmailResend")}
          </button>
          <Link to="/login" className="btn btn-link">
            {t("register.loginLink")}
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("register.title")} subtitle={t("register.subtitle")}>
      <form onSubmit={handleSubmit}>
        <div className="row">
          <div className="col-md-6 mb-3">
            <label className="form-label small">{t("register.firstName")}</label>
            <input
              type="text"
              className={`form-control ${errors.first_name ? "is-invalid" : ""}`}
              name="first_name"
              value={formData.first_name}
              onChange={handleChange}
              required
            />
            {errors.first_name && <div className="invalid-feedback">{errors.first_name}</div>}
          </div>
          <div className="col-md-6 mb-3">
            <label className="form-label small">{t("register.lastName")}</label>
            <input
              type="text"
              className={`form-control ${errors.last_name ? "is-invalid" : ""}`}
              name="last_name"
              value={formData.last_name}
              onChange={handleChange}
              required
            />
            {errors.last_name && <div className="invalid-feedback">{errors.last_name}</div>}
          </div>
        </div>

        <div className="mb-3">
          <label className="form-label small">{t("register.email")}</label>
          <input
            type="email"
            className={`form-control ${errors.email ? "is-invalid" : ""}`}
            name="email"
            value={formData.email}
            onChange={handleChange}
            placeholder={t("register.emailPlaceholder")}
            required
          />
          {errors.email && <div className="invalid-feedback">{errors.email}</div>}
        </div>

        <div className="mb-3">
          <label className="form-label small">{t("register.username")}</label>
          <input
            type="text"
            className={`form-control ${errors.username ? "is-invalid" : ""}`}
            name="username"
            value={formData.username}
            onChange={handleChange}
            placeholder={t("register.usernamePlaceholder")}
            required
          />
          {errors.username && <div className="invalid-feedback">{errors.username}</div>}
        </div>

        <div className="row">
          <div className="col-md-6 mb-3">
            <label className="form-label small">{t("register.password")}</label>
            <input
              type="password"
              className={`form-control ${errors.password ? "is-invalid" : ""}`}
              name="password"
              value={formData.password}
              onChange={handleChange}
              required
            />
            {errors.password && <div className="invalid-feedback">{errors.password}</div>}
          </div>
          <div className="col-md-6 mb-3">
            <label className="form-label small">{t("register.confirmPassword")}</label>
            <input
              type="password"
              className={`form-control ${errors.password2 ? "is-invalid" : ""}`}
              name="password2"
              value={formData.password2}
              onChange={handleChange}
              required
            />
            {errors.password2 && <div className="invalid-feedback">{errors.password2}</div>}
          </div>
        </div>
        <div className="form-text mb-4 mt-n2">
          {t("register.passwordHint")}
        </div>

        <div className="d-grid mb-4">
          <button
            type="submit"
            className="btn btn-primary btn-lg"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>
                {t("register.submitting")}
              </>
            ) : (
              <>
                <BiUserPlus className="me-2" />
                {t("register.submit")}
              </>
            )}
          </button>
        </div>
      </form>

      <div className="text-center mb-3">
        <span className="text-muted small">
          <BiCheckCircle className="text-success me-1" />
          {t("register.benefits")}
        </span>
      </div>
      <div className="text-center border-top pt-3">
        <span className="text-muted small">{t("register.haveAccount")} </span>
        <Link to="/login" className="text-decoration-none fw-semibold small">
          {t("register.loginLink")}
        </Link>
        <span className="text-muted mx-2">|</span>
        <Link to="/" className="text-decoration-none text-muted small">
          {t("register.homeLink")}
        </Link>
      </div>
    </AuthLayout>
  );
}

export default Register;
